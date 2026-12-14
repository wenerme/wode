import type { MysqlDialect } from '../ast/const';
import type { ParseMysqlOptions } from '../ast/parseMysql';
import type {
	AlterAction,
	AlterSchemaStatement,
	AlterTableStatement,
	CreateIndexStatement,
	CreateStatement,
	QualifiedName,
	Statement,
} from '../ast/types';
import type {
	MysqlSchemaColumn,
	MysqlSchemaColumnPosition,
	MysqlSchemaKeyPart,
	MysqlSchemaTableItem,
} from './definitions';

export type BuildMysqlSchemaOptions = {
	/** Provide 'doris' when collecting an already parsed Doris AST. Defaults to MySQL. */
	dialect?: MysqlDialect;
	/** Initial database for unqualified statements, before any USE statement. */
	defaultDatabase?: string;
	/** Initial catalog for Doris input. MySQL databases do not need a catalog. */
	defaultCatalog?: string;
};
export type ParseMysqlSchemaOptions = BuildMysqlSchemaOptions & ParseMysqlOptions;

export type MysqlSchemaStatement = Extract<
	Statement,
	{
		type:
			| 'Create'
			| 'CreateIndex'
			| 'Alter'
			| 'AlterTable'
			| 'Drop'
			| 'DropIndex'
			| 'Rename'
			| 'Use'
			| 'Set'
			| 'Unknown';
	}
>;

export type MysqlSchemaTableDefinition = {
	/** Complete native AST, including table options, LIKE and AS SELECT. */
	statement: CreateStatement;
	items: MysqlSchemaTableItem[];
	columns: Record<string, MysqlSchemaColumn>;
	columnOrder: string[];
	like?: QualifiedName;
	/** False when LIKE, a query or opaque table elements contribute unknown columns. */
	columnsComplete: boolean;
};

export type MysqlSchemaIndex = {
	statement: CreateIndexStatement;
	parts?: MysqlSchemaKeyPart[];
};

export type MysqlSchemaAlteration = {
	statement: AlterTableStatement;
	actions: {
		action: AlterAction;
		items?: MysqlSchemaTableItem[];
		position?: MysqlSchemaColumnPosition;
		previousColumn?: string;
	}[];
};

export type MysqlSchemaTable = {
	name: string;
	definitions: MysqlSchemaTableDefinition[];
	/** Standalone CREATE INDEX declarations. Inline keys remain ordered in each table definition. */
	indexes: Record<string, MysqlSchemaIndex[]>;
	alterations: MysqlSchemaAlteration[];
};

export type MysqlSchemaView = {
	name: string;
	definitions: { statement: CreateStatement; columns?: string[] }[];
	alterations: Extract<AlterSchemaStatement, { object: 'VIEW' }>[];
};

export type MysqlSchemaDatabase = {
	name?: string;
	definitions: CreateStatement[];
	alterations: Extract<AlterSchemaStatement, { object: 'DATABASE' }>[];
	tables: Record<string, MysqlSchemaTable>;
	views: Record<string, MysqlSchemaView>;
};

export type MysqlSchemaCatalog = {
	name: string;
	databases: Record<string, MysqlSchemaDatabase>;
	unqualified: MysqlSchemaDatabase;
};

/** MySQL/Doris DDL declarations and associated changes, not a replayed server catalog. */
export type MysqlSchema = {
	dialect?: MysqlDialect;
	/** Initial context, before any USE statements in this catalog. */
	defaultDatabase?: string;
	defaultCatalog?: string;
	databases: Record<string, MysqlSchemaDatabase>;
	catalogs: Record<string, MysqlSchemaCatalog>;
	unqualified: MysqlSchemaDatabase;
	/** Original schema and context statements in input order; not executed. */
	statements: MysqlSchemaStatement[];
	unresolved: { statement: MysqlSchemaStatement; reason: string }[];
};
