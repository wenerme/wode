import { definitionCount, describeColumns } from '../../schema/description';
import type {
	SchemaIndexDescription,
	SchemaIndexTerm,
	SchemaKeyDescription,
	SchemaNamespace,
	SchemaObjectDescription,
	SchemaRelationDescription,
} from '../../schema/types';
import type { SqliteName, SqliteOrdering } from '../ast/types';
import type { SqliteCreateIndex, SqliteCreateTable } from '../ddl/types';
import { formatSqliteExpr } from '../formatQuery';
import { formatSqliteTypeName } from '../names';
import type { DescribeSqliteSchemaOptions, SqliteSchemaDescription } from './descriptionTypes';
import { explicitDatabase, identifierKey, scanRelationEvidence } from './relation-evidence';
import { resolveSqliteSchema, type SqliteSchemaLink } from './resolve';
import type { SqliteSchema } from './types';

function own<T>(dict: Readonly<Record<string, T>> | undefined, name: string): T | undefined {
	return dict && Object.hasOwn(dict, name) ? dict[name] : undefined;
}

function objectName(name: SqliteName): string {
	return name[name.length - 1].name;
}

function sourceQualifier({ name, temporary }: { name: SqliteName; temporary?: true }): string | undefined {
	return name.length === 2 ? name[0].name : temporary ? 'temp' : undefined;
}

function statedNamespace<T>(
	definitions: readonly T[],
	qualifier: (definition: T) => string | undefined,
): SchemaNamespace {
	if (!definitions.length) return {};
	const schema = qualifier(definitions[0]!);
	return schema !== undefined && definitions.every((definition) => qualifier(definition) === schema) ? { schema } : {};
}

function indexTerm({ expr, direction }: SqliteOrdering): SchemaIndexTerm {
	let atom = expr;
	while (atom.type === 'Collate') atom = atom.expr;
	const order = direction === undefined ? {} : { direction };
	const column =
		atom.type === 'Column' && atom.name.length === 1
			? atom.name[0].name
			: atom.type === 'Literal' && atom.kind === 'string'
				? atom.value // SQLite accepts a single-quoted name at the top level of an index term.
				: undefined;
	return column === undefined
		? { expression: formatSqliteExpr(expr), ...order }
		: { column, ...order, ...(expr.type === 'Collate' ? { collation: expr.name.name } : {}) };
}

function tableKeys(statement: SqliteCreateTable): SchemaKeyDescription[] {
	const keys: SchemaKeyDescription[] = [];
	for (const column of statement.columns ?? []) {
		for (const constraint of column.constraints) {
			if (constraint.type !== 'ColumnPrimaryKey' && constraint.type !== 'ColumnUnique') continue;
			const direction = constraint.type === 'ColumnPrimaryKey' ? constraint.direction : undefined;
			keys.push({
				type: constraint.type === 'ColumnPrimaryKey' ? 'primary-key' : 'unique',
				...(constraint.name === undefined ? {} : { name: constraint.name.name }),
				columns: [column.name.name],
				...(direction === undefined ? {} : { terms: [{ column: column.name.name, direction }] }),
			});
		}
	}
	for (const constraint of statement.constraints ?? []) {
		if (constraint.type !== 'TablePrimaryKey' && constraint.type !== 'TableUnique') continue;
		keys.push({
			type: constraint.type === 'TablePrimaryKey' ? 'primary-key' : 'unique',
			...(constraint.name === undefined ? {} : { name: constraint.name.name }),
			columns: constraint.columns.map(({ name }) => name.name),
			...(constraint.columns.some(({ collation, direction }) => collation !== undefined || direction !== undefined)
				? {
						terms: constraint.columns.map(({ name, collation, direction }) => ({
							column: name.name,
							...(collation === undefined ? {} : { collation: collation.name }),
							...(direction === undefined ? {} : { direction }),
						})),
					}
				: {}),
		});
	}
	return keys;
}

function addressKey(database: string, name: string): string {
	return JSON.stringify([database, name]);
}

/** Project SQLite declarations, without treating the catalog's implicit main bucket as a source qualifier. */
export function describeSqliteSchema(
	schema: Readonly<SqliteSchema>,
	{ resolution = resolveSqliteSchema(schema) }: DescribeSqliteSchemaOptions = {},
): SqliteSchemaDescription {
	const objects: SchemaObjectDescription[] = [];
	const tableByAddress = new Map<string, SchemaRelationDescription<'table'>>();
	const columnKey = (name: string) => identifierKey({ name });
	for (const [database, db] of Object.entries(schema.databases)) {
		for (const [name, { definitions }] of Object.entries(db.tables)) {
			const first = definitions[0];
			if (!first) continue;
			const definition = definitions.length === 1 ? first : undefined;
			const columns = describeColumns(
				definition?.columnOrder ?? [],
				(name) => {
					const type = own(definition?.columns, columnKey(name))?.dataType;
					return type === undefined ? {} : { dataType: formatSqliteTypeName(type) };
				},
				columnKey,
			);
			const children = definition ? tableKeys(definition.statement) : [];
			const display: SchemaRelationDescription<'table'> = {
				type: 'table',
				name: objectName(first.statement.name),
				...statedNamespace(definitions, ({ statement }) => sourceQualifier(statement)),
				...definitionCount(definitions.length),
				columns,
				columnsComplete: !!definition?.columnsComplete && columns.length === definition.columnOrder.length,
				...(children.length ? { children } : {}),
			};
			objects.push(display);
			if (definition) tableByAddress.set(addressKey(database, name), display);
		}
		for (const { definitions } of Object.values(db.views)) {
			const first = definitions[0];
			if (!first) continue;
			const names = definitions.length === 1 ? first.columns?.map(({ name }) => name) : undefined;
			objects.push({
				type: 'view',
				name: objectName(first.name),
				...statedNamespace(definitions, sourceQualifier),
				...definitionCount(definitions.length),
				columns: describeColumns(names ?? [], undefined, columnKey),
				columnsComplete: false,
			});
		}
	}

	const linkedOwners = new Map(
		resolution.links.filter(({ kind }) => kind === 'index').map((link) => [link.statementIndex, link.target]),
	);
	type Index = { statement: SqliteCreateIndex; target?: SqliteSchemaLink['target']; schema?: string; count: number };
	const indexes: Index[] = [];
	const scopedIndexes = new Map<string, Index>();
	let earlierDatabases: ReturnType<typeof scanRelationEvidence>['earlierDatabases'] | undefined;
	// The statement stream also includes indexes the builder could not place. Use occurrences, not AST identity.
	for (const [position, statement] of schema.statements.entries()) {
		if (statement.type !== 'CreateIndex') continue;
		const target = linkedOwners.get(position);
		const qualifier = sourceQualifier(statement);
		let database = explicitDatabase(statement.name) ?? target?.database;
		if (database === undefined && statement.name.length === 1) {
			// The catalog may know the index's database without being able to select a unique table declaration.
			const previous = (earlierDatabases ??= scanRelationEvidence(schema.statements).earlierDatabases).get(position);
			if (previous !== 'blocked') database = previous;
		}
		const key = database === undefined ? undefined : addressKey(database, columnKey(objectName(statement.name)));
		const existing = key === undefined ? undefined : scopedIndexes.get(key);
		if (existing) {
			existing.count++;
			if (existing.schema !== qualifier) delete existing.schema;
		} else {
			const index: Index = { statement, target, schema: qualifier, count: 1 };
			indexes.push(index);
			if (key !== undefined) scopedIndexes.set(key, index);
		}
	}
	for (const { statement, target, schema: qualifier, count } of indexes) {
		const name = objectName(statement.name);
		const display: SchemaIndexDescription = {
			type: 'index',
			name,
			...(qualifier === undefined ? {} : { schema: qualifier }),
			...definitionCount(count),
		};
		if (count !== 1) {
			objects.push(display);
			continue;
		}
		display.terms = statement.columns.map(indexTerm);
		if (statement.unique) display.unique = true;
		if (statement.where) display.partial = true;
		const owner = target && tableByAddress.get(addressKey(target.database, target.name));
		if (owner) (owner.children ??= []).push(display);
		else objects.push({ ...display, relation: statement.table.name });
	}
	return {
		objects,
		diagnostics: resolution.diagnostics.map(({ target, ...diagnostic }) => ({
			...diagnostic,
			...(target === undefined ? {} : { target: target.map((identifier) => ({ ...identifier })) }),
		})),
	};
}
