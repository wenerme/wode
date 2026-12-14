import { crossesNameChange, recordPosition } from '../../schema/statementOrder';
import type { QualifiedName } from '../ast/types';
import type { MysqlSchemaTableAddress } from './resolve';
import type { MysqlSchema } from './types';

export function tableAddress({ name, db, catalog }: QualifiedName, defaultDatabase?: string, defaultCatalog?: string) {
	const address: MysqlSchemaTableAddress = { name };
	const database = db ?? defaultDatabase;
	const catalogName = catalog ?? defaultCatalog;
	if (database !== undefined) address.database = database;
	if (catalogName !== undefined) address.catalog = catalogName;
	return address;
}

function key({ catalog, database, name }: MysqlSchemaTableAddress): string {
	return JSON.stringify([catalog, database, name]);
}

function changeIndex() {
	return {
		byAddress: new Map<string, number[]>(),
		byCatalog: new Map<string, number[]>(),
		byDatabase: new Map<string, number[]>(),
		byName: new Map<string, number[]>(),
	};
}

/** Record changes to names, not the identity of the objects after a rename or drop. */
export function collectRelationChanges(schema: Readonly<MysqlSchema>) {
	const declarations = new Map<string, number[]>();
	const changes = changeIndex();
	const temporaryDrops = changeIndex();
	let database = schema.defaultDatabase;
	let catalog = schema.defaultCatalog;
	const locate = (name: QualifiedName) => tableAddress(name, database, catalog);

	function recordChange(index: ReturnType<typeof changeIndex>, relation: QualifiedName, position: number): void {
		const address = locate(relation);
		const { catalog, database, name } = address;
		recordPosition(index.byAddress, key(address), position);
		recordPosition(index.byCatalog, key({ catalog, name }), position);
		recordPosition(index.byDatabase, key({ database, name }), position);
		recordPosition(index.byName, name, position);
	}

	for (const [position, statement] of schema.statements.entries()) {
		switch (statement.type) {
			case 'Use':
				database = statement.db;
				catalog = statement.catalog ?? catalog;
				break;
			case 'Create':
				if (statement.object === 'TABLE') recordPosition(declarations, key(locate(statement.name)), position);
				break;
			case 'Rename':
				for (const { from, to } of statement.renames) {
					recordChange(changes, from, position);
					recordChange(changes, to, position);
				}
				break;
			case 'AlterTable':
				for (const { renameTo } of statement.actions ?? [statement]) {
					if (renameTo === undefined) continue;
					recordChange(changes, statement.table, position);
					// An unqualified destination uses USE even if the old table was qualified (MySQL 8.4).
					recordChange(changes, renameTo, position);
				}
				break;
			case 'Drop': {
				if (statement.object !== 'TABLE' && statement.object !== 'VIEW') break;
				const recorded = statement.temporary ? temporaryDrops : changes;
				for (const name of statement.names) recordChange(recorded, name, position);
				break;
			}
		}
	}

	return function conflicts(
		address: MysqlSchemaTableAddress,
		definitionIndex: number,
		position: number,
		permanentOnly: boolean,
	): boolean {
		if (!changes.byName.size && !temporaryDrops.byName.size) return false;
		const id = key(address);
		const declaration = declarations.get(id)?.[definitionIndex];
		if (declaration === undefined) return false;
		const { name, database, catalog } = address;
		const crosses = (positions: readonly number[] | undefined) => crossesNameChange(positions, declaration, position);
		const changed = (index: ReturnType<typeof changeIndex>) => {
			if (!index.byName.size) return false;
			if (catalog === undefined && database === undefined) return crosses(index.byName.get(name));
			// Known components must agree, but an unknown component on either side can overlap a known one.
			const unscoped = key({ name });
			if (catalog === undefined) return crosses(index.byDatabase.get(id)) || crosses(index.byDatabase.get(unscoped));
			if (database === undefined) return crosses(index.byCatalog.get(id)) || crosses(index.byCatalog.get(unscoped));
			return (
				crosses(index.byAddress.get(id)) ||
				crosses(index.byAddress.get(key({ catalog, name }))) ||
				crosses(index.byAddress.get(key({ database, name }))) ||
				crosses(index.byAddress.get(unscoped))
			);
		};
		return changed(changes) || (!permanentOnly && changed(temporaryDrops));
	};
}
