import type { SqliteIdentifier, SqliteName } from '../ast/types';
import type { SqliteColumnDefinition, SqliteForeignKeyClause } from '../ddl/types';
import { declarationDatabase, explicitDatabase, identifierKey, scanRelationEvidence } from './relation-evidence';
import type { SqliteSchema, SqliteSchemaTableDefinition } from './types';

type Address = { database: string; name: string };
type Reference = { kind: 'foreign-key' | 'index'; statementIndex: number; referenceIndex: number };

/** A reference to a unique table declaration, with any requested columns in order. */
export interface SqliteSchemaLink extends Reference {
	sourceTable?: Address;
	name?: string;
	target: Address;
	sourceColumns?: string[];
	columns?: { requested: string; column?: string }[];
}

/** A declaration reference or column that could not be matched. */
export interface SqliteSchemaResolutionDiagnostic extends Reference {
	code:
		| 'missing-table'
		| 'ambiguous-table'
		| 'unresolved-namespace'
		| 'missing-column'
		| 'ambiguous-column'
		| 'incomplete-columns'
		| 'implicit-primary-key';
	message: string;
	target?: readonly SqliteIdentifier[];
	column?: string;
}

/** Links and diagnostics ordered by statement, reference and column occurrence. */
export interface SqliteSchemaResolution {
	links: SqliteSchemaLink[];
	diagnostics: SqliteSchemaResolutionDiagnostic[];
}

function own<T>(record: Record<string, T> | undefined, key: string): T | undefined {
	return record && Object.hasOwn(record, key) ? record[key] : undefined;
}

function columnMetadata(definition: SqliteSchemaTableDefinition) {
	const seen = new Set<string>();
	const duplicates = new Set<string>();
	for (const name of definition.columnOrder) {
		const key = identifierKey({ name });
		if (seen.has(key)) duplicates.add(key);
		seen.add(key);
	}
	const primaryKeys: SqliteIdentifier[][] = [];
	for (const column of definition.statement.columns ?? []) {
		for (const constraint of column.constraints) {
			if (constraint.type === 'ColumnPrimaryKey') primaryKeys.push([column.name]);
		}
	}
	for (const constraint of definition.statement.constraints ?? []) {
		if (constraint.type === 'TablePrimaryKey') primaryKeys.push(constraint.columns.map(({ name }) => name));
	}
	return { duplicates, primaryKey: primaryKeys.length === 1 ? primaryKeys[0] : undefined };
}

/** Match SQLite index and foreign-key references against the declared schema, without replaying DDL. */
export function resolveSqliteSchema(schema: Readonly<SqliteSchema>): SqliteSchemaResolution {
	const { databases, statements } = schema;
	const links: SqliteSchemaLink[] = [];
	const diagnostics: SqliteSchemaResolutionDiagnostic[] = [];
	const { evidence, earlierDatabases } = scanRelationEvidence(statements, true);
	const metadata = new Map<string, Map<string, ReturnType<typeof columnMetadata>>>();

	function referenceDatabase(name: SqliteName, table: SqliteIdentifier, statementIndex: number): string | undefined {
		if (name.length !== 1) return explicitDatabase(name);
		const observed = earlierDatabases.get(statementIndex);
		if (observed === 'blocked') return undefined;
		return observed ?? evidence.forwardDatabaseFor(table, statementIndex);
	}

	function match(
		reference: Reference,
		database: string | undefined,
		table: SqliteIdentifier,
		requested: readonly SqliteIdentifier[] | undefined,
		details: Pick<SqliteSchemaLink, 'sourceTable' | 'sourceColumns' | 'name'>,
	): void {
		function diagnose(code: SqliteSchemaResolutionDiagnostic['code'], message: string, column?: string): void {
			diagnostics.push({
				...reference,
				code,
				message,
				target: [{ ...table }],
				...(column !== undefined && { column }),
			});
		}
		if (database === undefined) {
			diagnose(
				'unresolved-namespace',
				`Cannot determine a database for the ${reference.kind} reference to ${table.name}.`,
			);
			return;
		}
		const key = identifierKey(table);
		const definitions = own(own(databases, database)?.tables, key)?.definitions;
		if (!definitions?.length) {
			diagnose('missing-table', `No table declaration for ${table.name} in database ${database}.`);
			return;
		}
		if (definitions.length !== 1) {
			diagnose('ambiguous-table', `Multiple table declarations for ${table.name} in database ${database}.`);
			return;
		}
		if (evidence.hasScopedConflict(database, table, reference.statementIndex)) {
			diagnose('ambiguous-table', `A schema change makes the declaration of ${table.name} in ${database} uncertain.`);
			return;
		}
		const definition = definitions[0];
		const link: SqliteSchemaLink = { ...reference, ...details, target: { database, name: key } };
		links.push(link);
		if (!definition.columnsComplete) {
			if (!requested || requested.length) {
				diagnose('incomplete-columns', `The declared columns of ${table.name} are unknown.`);
			}
			if (requested) link.columns = requested.map(({ name }) => ({ requested: name }));
			return;
		}
		if (requested?.length === 0) {
			link.columns = [];
			return;
		}
		let entries = metadata.get(database);
		if (!entries) metadata.set(database, (entries = new Map()));
		let info = entries.get(key);
		if (!info) entries.set(key, (info = columnMetadata(definition)));
		const columns = requested ?? info.primaryKey;
		if (!columns) {
			diagnose('implicit-primary-key', `The declaration of ${table.name} does not have a unique explicit primary key.`);
			return;
		}
		link.columns = columns.map((identifier) => {
			const requested = identifier.name;
			const column = identifierKey(identifier);
			if (info.duplicates.has(column)) {
				diagnose('ambiguous-column', `Multiple declarations of ${requested} in ${table.name}.`, requested);
			} else if (own(definition.columns, column)) {
				return { requested, column };
			} else {
				diagnose('missing-column', `No declaration of ${requested} in ${table.name}.`, requested);
			}
			return { requested };
		});
	}

	for (const [statementIndex, statement] of statements.entries()) {
		let referenceIndex = 0;
		function foreignKey(
			database: string | undefined,
			table: SqliteIdentifier,
			sourceColumns: string[],
			clause: SqliteForeignKeyClause,
			name?: string,
		): void {
			match(
				{ kind: 'foreign-key', statementIndex, referenceIndex: referenceIndex++ },
				database,
				clause.table,
				clause.columns,
				{
					...(database !== undefined && { sourceTable: { database, name: identifierKey(table) } }),
					sourceColumns,
					...(name !== undefined && { name }),
				},
			);
		}
		function columnReferences(database: string | undefined, table: SqliteIdentifier, column: SqliteColumnDefinition) {
			for (const constraint of column.constraints) {
				if (constraint.type === 'ColumnReferences') {
					foreignKey(database, table, [column.name.name], constraint.references, constraint.name?.name);
				}
			}
		}
		switch (statement.type) {
			case 'CreateTable': {
				const database = declarationDatabase(statement.name, statement.temporary);
				const table = statement.name[statement.name.length - 1];
				for (const column of statement.columns ?? []) columnReferences(database, table, column);
				for (const constraint of statement.constraints ?? []) {
					if (constraint.type === 'TableForeignKey') {
						foreignKey(
							database,
							table,
							constraint.columns.map(({ name }) => name),
							constraint.references,
							constraint.name?.name,
						);
					}
				}
				break;
			}
			case 'AlterTable': {
				if (statement.action.type !== 'AddColumn') break;
				const table = statement.table[statement.table.length - 1];
				columnReferences(referenceDatabase(statement.table, table, statementIndex), table, statement.action.column);
				break;
			}
			case 'CreateIndex': {
				const requested: SqliteIdentifier[] = [];
				for (const term of statement.columns) {
					let expr = term.expr;
					while (expr.type === 'Collate') expr = expr.expr;
					if (expr.type === 'Column' && expr.name.length === 1) requested.push(expr.name[0]);
					// SQLite accepts a single-quoted name at the top level of an index term, but not inside expressions.
					else if (expr.type === 'Literal' && expr.kind === 'string') requested.push({ name: expr.value, quote: "'" });
				}
				match(
					{ kind: 'index', statementIndex, referenceIndex: 0 },
					referenceDatabase(statement.name, statement.table, statementIndex),
					statement.table,
					requested,
					{ name: statement.name[statement.name.length - 1].name },
				);
				break;
			}
		}
	}
	return { links, diagnostics };
}
