import type { SqliteIdentifier } from '../ast/types';
import type {
	SqliteAlterTable,
	SqliteColumnDefinition,
	SqliteCreateIndex,
	SqliteCreateTable,
	SqliteCreateView,
	SqliteDdlStatement,
} from '../ddl/types';
import type { ParseSqliteOptions } from '../parseOptions';
import type { SqliteControlStatement } from '../write/types';

/** Uses the same parser options as `parseSqlite`. */
export type ParseSqliteSchemaOptions = ParseSqliteOptions;

/** Statements retained in source order by the schema catalog. */
export type SqliteSchemaStatement = SqliteDdlStatement | SqliteControlStatement;

/** One table declaration, with its original SQLite AST and a column lookup. */
export interface SqliteSchemaTableDefinition {
	statement: SqliteCreateTable;
	/** Declared columns in source order. Empty for CREATE TABLE AS SELECT. */
	columnOrder: string[];
	/** The first declaration at each ASCII-folded column name. */
	columns: Record<string, SqliteColumnDefinition>;
	/** CTAS columns depend on the query and database schema. */
	columnsComplete: boolean;
}

/** Table declarations and ALTER statements associated with this address. */
export interface SqliteSchemaTable {
	name: SqliteIdentifier;
	definitions: SqliteSchemaTableDefinition[];
	indexes: SqliteCreateIndex[];
	alterations: SqliteAlterTable[];
}

/** View declarations, including the query and any explicit view columns. */
export interface SqliteSchemaView {
	name: SqliteIdentifier;
	definitions: SqliteCreateView[];
}

/** Index declarations, including the indexed table name, terms and partial predicate. */
export interface SqliteSchemaIndex {
	name: SqliteIdentifier;
	definitions: SqliteCreateIndex[];
}

/** Object declarations for a SQLite database name. */
export interface SqliteSchemaDatabase {
	name: SqliteIdentifier;
	tables: Record<string, SqliteSchemaTable>;
	views: Record<string, SqliteSchemaView>;
	indexes: Record<string, SqliteSchemaIndex>;
}

/** A declaration catalog and ordered schema-related AST, with no migration evaluation. */
export interface SqliteSchema {
	databases: Record<string, SqliteSchemaDatabase> & { main: SqliteSchemaDatabase; temp: SqliteSchemaDatabase };
	statements: SqliteSchemaStatement[];
	unresolved: { statement: SqliteSchemaStatement; reason: string }[];
}
