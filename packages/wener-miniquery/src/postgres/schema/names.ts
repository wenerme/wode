import type { PostgresDdlStatement } from '../types';
import type { BuildPostgresSchemaOptions, PostgresSchema } from './types';

type NameResolution = { schema?: string; name: string } | { reason: string };

export function own<T>(record: Readonly<Record<string, T>>, name: string): T | undefined {
	return Object.hasOwn(record, name) ? record[name] : undefined;
}

export function resolveName(path: readonly string[], options: BuildPostgresSchemaOptions): NameResolution {
	switch (path.length) {
		case 1:
			return options.defaultSchema === undefined
				? { name: path[0]! }
				: { schema: options.defaultSchema, name: path[0]! };
		case 2:
			return { schema: path[0]!, name: path[1]! };
		case 3:
			if (path[0] === options.database) return { schema: path[1]!, name: path[2]! };
			return { reason: `Unknown or different database in ${JSON.stringify(path)}` };
		default:
			return { reason: `Expected an object name with one to three components, got ${JSON.stringify(path)}` };
	}
}

export function resolveDeclaration(
	statement: Extract<PostgresDdlStatement, { type: 'CreateTable' | 'CreateView' | 'CreateSequence' }>,
	options: BuildPostgresSchemaOptions,
): NameResolution {
	const temporary = statement.type === 'CreateView' ? statement.temporary : statement.persistence === 'TEMPORARY';
	if (temporary && statement.name.length === 1) return { schema: 'pg_temp', name: statement.name[0] };
	return resolveName(statement.name, options);
}

export function resolveRelationName(
	path: readonly string[],
	options: BuildPostgresSchemaOptions,
	temporaryNames: ReadonlySet<string>,
): NameResolution {
	if (path.length === 1 && options.defaultSchema !== 'pg_temp' && temporaryNames.has(path[0]!)) {
		return { reason: `Unqualified relation ${JSON.stringify(path[0])} may resolve to a temporary declaration` };
	}
	return resolveName(path, options);
}

/** Collect forward evidence of relation names, including explicitly named backing indexes. */
export function collectTemporaryRelationNames(schema: Readonly<PostgresSchema>): ReadonlySet<string> {
	const temporary = own(schema.schemas, 'pg_temp');
	const names = new Set<string>();
	if (temporary) {
		for (const [name, entry] of Object.entries(temporary.tables)) if (entry.definitions.length) names.add(name);
		for (const [name, entry] of Object.entries(temporary.views)) if (entry.definitions.length) names.add(name);
	}

	function possiblyTemporaryTable(path: readonly string[]): boolean {
		if (path.length === 1 && temporary && own(temporary.tables, path[0])?.definitions.length) return true;
		const address = resolveName(path, schema);
		return !('reason' in address) && address.schema === 'pg_temp';
	}

	function addBackingIndex({ kind, name }: { kind: string; name?: string }): void {
		if (name !== undefined && (kind === 'PrimaryKey' || kind === 'Unique')) names.add(name);
	}

	for (const statement of schema.statements) {
		switch (statement.type) {
			case 'CreateSequence': {
				const address = resolveDeclaration(statement, schema);
				if (!('reason' in address) && address.schema === 'pg_temp') names.add(address.name);
				break;
			}
			case 'CreateIndex':
				if (statement.name !== undefined && possiblyTemporaryTable(statement.table)) names.add(statement.name);
				break;
			case 'CreateTable': {
				if (statement.kind !== 'Definition') break;
				const address = resolveDeclaration(statement, schema);
				if ('reason' in address || address.schema !== 'pg_temp') break;
				for (const element of statement.elements) {
					if (element.kind === 'Column') element.constraints.forEach(addBackingIndex);
					else if (element.kind !== 'Like') addBackingIndex(element);
				}
				break;
			}
			case 'AlterTable':
				if (!possiblyTemporaryTable(statement.table)) break;
				for (const action of statement.actions) {
					if (action.kind === 'AddConstraint') addBackingIndex(action.constraint);
					else if (action.kind === 'AddColumn') action.column.constraints.forEach(addBackingIndex);
				}
				break;
		}
	}
	return names;
}
