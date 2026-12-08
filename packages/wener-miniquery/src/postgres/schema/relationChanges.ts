import { crossesNameChange, hasPosition, recordPosition } from '../../schema/statementOrder';
import { resolveDeclaration, resolveName, resolveRelationName } from './names';
import type { PostgresSchema } from './types';

type Address = { schema?: string; name: string };

function key({ schema, name }: Address): string {
	return JSON.stringify([schema, name]);
}

function triggerKey({ schema, name }: Address, trigger: string): string {
	return JSON.stringify([schema, name, trigger]);
}

/** Name changes can invalidate a CREATE candidate, but do not teach us the resulting schema. */
export function collectRelationChanges(schema: Readonly<PostgresSchema>, temporaryNames: ReadonlySet<string>) {
	const declarations = new Map<string, number>();
	const changes = new Map<string, number[]>();
	const temporaryArrivals = new Map<string, number[]>();
	let uncertainTriggers: Set<string> | undefined;

	function possibleAddresses(path: readonly string[]): Address[] {
		const address = resolveName(path, schema);
		if ('reason' in address) return [];
		if (path.length === 1 && address.schema !== 'pg_temp') {
			const temp = { schema: 'pg_temp', name: address.name };
			if (temporaryNames.has(address.name) || temporaryArrivals.has(address.name)) return [address, temp];
		}
		return [address];
	}

	for (const [position, statement] of schema.statements.entries()) {
		switch (statement.type) {
			case 'CreateTable':
			case 'CreateView': {
				const address = resolveDeclaration(statement, schema);
				if ('reason' in address) break;
				const id = key(address);
				if (!declarations.has(id)) declarations.set(id, position);
				break;
			}
			case 'AlterTable':
				for (const action of statement.actions) {
					if (action.kind !== 'RenameTable' && action.kind !== 'SetSchema') continue;
					for (const from of possibleAddresses(statement.table)) {
						const to =
							action.kind === 'RenameTable' ? { ...from, name: action.name } : { ...from, schema: action.name };
						const fromKey = key(from);
						const toKey = key(to);
						if (fromKey === toKey) continue;
						recordPosition(changes, fromKey, position);
						recordPosition(changes, toKey, position);
						// Dropping a temporary name, or renaming away from one, cannot introduce a shadow there.
						if (to.schema === 'pg_temp') recordPosition(temporaryArrivals, to.name, position);
					}
				}
				break;
			case 'Drop':
				if (statement.kind !== 'TABLE' && statement.kind !== 'VIEW') break;
				for (const path of statement.names) {
					for (const address of possibleAddresses(path)) recordPosition(changes, key(address), position);
				}
				break;
		}
	}

	function conflicts(address: Address, path: readonly string[], position: number): boolean {
		if (!changes.size) return false;
		const id = key(address);
		const declaration = declarations.get(id);
		if (declaration === undefined) return false;
		const unscoped = address.schema === undefined ? undefined : changes.get(key({ name: address.name }));
		return (
			crossesNameChange(changes.get(id), declaration, position) ||
			crossesNameChange(unscoped, declaration, position) ||
			// A renamed temporary object can shadow a permanent one regardless of when the latter was declared.
			(path.length === 1 &&
				address.schema !== 'pg_temp' &&
				hasPosition(temporaryArrivals.get(address.name), 0, Math.max(declaration, position)))
		);
	}

	function triggerOwnerUncertain(address: Address, name: string): boolean {
		if (!changes.size) return false;
		if (!uncertainTriggers) {
			uncertainTriggers = new Set();
			for (const [position, statement] of schema.statements.entries()) {
				if (statement.type !== 'CreateTrigger') continue;
				const target = resolveRelationName(statement.table, schema, temporaryNames);
				if (!('reason' in target) && conflicts(target, statement.table, position)) {
					uncertainTriggers.add(triggerKey(target, statement.name));
				}
			}
		}
		return uncertainTriggers.has(triggerKey(address, name));
	}
	return { conflicts, triggerOwnerUncertain };
}
