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

/** Record changes to names, not the identity of the objects after a rename or drop. */
export function collectRelationChanges(schema: Readonly<MysqlSchema>) {
	const declarations = new Map<string, number[]>();
	const changes = new Map<string, number[]>();
	const temporaryDrops = new Map<string, number[]>();
	let database = schema.defaultDatabase;
	let catalog = schema.defaultCatalog;
	const address = (name: QualifiedName) => key(tableAddress(name, database, catalog));
	for (const [position, statement] of schema.statements.entries()) {
		switch (statement.type) {
			case 'Use':
				database = statement.db;
				catalog = statement.catalog ?? catalog;
				break;
			case 'Create':
				if (statement.object === 'TABLE') recordPosition(declarations, address(statement.name), position);
				break;
			case 'Rename':
				for (const { from, to } of statement.renames) {
					recordPosition(changes, address(from), position);
					recordPosition(changes, address(to), position);
				}
				break;
			case 'AlterTable':
				for (const { renameTo } of statement.actions ?? [statement]) {
					if (renameTo === undefined) continue;
					recordPosition(changes, address(statement.table), position);
					// An unqualified destination uses USE even if the old table was qualified (MySQL 8.4).
					recordPosition(changes, address(renameTo), position);
				}
				break;
			case 'Drop': {
				if (statement.object !== 'TABLE' && statement.object !== 'VIEW') break;
				const recorded = statement.temporary ? temporaryDrops : changes;
				for (const name of statement.names) recordPosition(recorded, address(name), position);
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
		if (!changes.size && !temporaryDrops.size) return false;
		const id = key(address);
		const declaration = declarations.get(id)?.[definitionIndex];
		if (declaration === undefined) return false;
		const { name, database, catalog } = address;
		const changed = (key: string) =>
			crossesNameChange(changes.get(key), declaration, position) ||
			(!permanentOnly && crossesNameChange(temporaryDrops.get(key), declaration, position));
		return (
			changed(id) ||
			(database !== undefined && changed(key({ catalog, name }))) ||
			(catalog !== undefined && changed(key({ database, name }))) ||
			(catalog !== undefined && database !== undefined && changed(key({ name })))
		);
	};
}
