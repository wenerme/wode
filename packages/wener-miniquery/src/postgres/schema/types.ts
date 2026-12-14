import type { ParsePostgresOptions } from '../parseOptions';
import type { PostgresDdlStatement } from '../types';

type Statement<K extends PostgresDdlStatement['type']> = Extract<PostgresDdlStatement, { type: K }>;
type TableElement = Extract<Statement<'CreateTable'>, { kind: 'Definition' }>['elements'][number];
type FunctionDrop = Extract<Statement<'Drop'>, { kind: 'FUNCTION' }>;

/** Caller-supplied context for qualifying names in a DDL script. */
export interface BuildPostgresSchemaOptions {
	/** Schema used for one-component object names. Otherwise these names go in `unqualified`. */
	defaultSchema?: string;
	/** Current database name. Explicit catalog qualifications must match it exactly. */
	database?: string;
}

/** Options for SQL parsing and for grouping the resulting DDL. */
export interface ParsePostgresSchemaOptions extends ParsePostgresOptions, BuildPostgresSchemaOptions {}

type Declarations<T> = {
	definitions: T[];
	comments: Statement<'Comment'>[];
	drops: Statement<'Drop'>[];
};

/** One CREATE TABLE declaration and its explicitly declared columns and table constraints. */
export interface PostgresSchemaTableDefinition {
	statement: Statement<'CreateTable'>;
	/** First explicit declaration of each column name. Column constraints remain on these AST nodes. */
	columns: Record<string, Extract<TableElement, { kind: 'Column' }>>;
	columnOrder: string[];
	constraints: Exclude<TableElement, { kind: 'Column' | 'Like' }>[];
	/** False if column declarations depend on LIKE, INHERITS or AS SELECT. */
	columnsComplete: boolean;
}

type Relation<T> = Declarations<T> & {
	triggers: Statement<'CreateTrigger'>[];
	grants: Statement<'GrantTable'>[];
};

/** A table's declarations and the statements attached to its name. */
export interface PostgresSchemaTable extends Relation<PostgresSchemaTableDefinition> {
	alterations: Statement<'AlterTable'>[];
	indexes: Statement<'CreateIndex'>[];
}

/** Function declarations and references grouped by name, with their original signatures. */
export interface PostgresSchemaFunction extends Omit<Declarations<Statement<'CreateFunction'>>, 'drops'> {
	drops: { target: FunctionDrop['targets'][number]; statement: FunctionDrop }[];
}

/** Declarations and comments for a trigger on a particular relation. */
export type PostgresSchemaTrigger = Omit<Declarations<Statement<'CreateTrigger'>>, 'drops'>;

export type PostgresSchemaView = Relation<Statement<'CreateView'>>;
export type PostgresSchemaIndex = Declarations<Statement<'CreateIndex'>>;
export type PostgresSchemaEnum = Declarations<Statement<'CreateEnum'>>;
export type PostgresSchemaSequence = Declarations<Statement<'CreateSequence'>>;
export type PostgresSchemaExtension = Declarations<Statement<'CreateExtension'>>;

/** The named objects in a schema, or the bucket for names without a known schema. */
export interface PostgresSchemaNamespace {
	tables: Record<string, PostgresSchemaTable>;
	views: Record<string, PostgresSchemaView>;
	indexes: Record<string, PostgresSchemaIndex>;
	types: Record<string, PostgresSchemaEnum>;
	sequences: Record<string, PostgresSchemaSequence>;
	functions: Record<string, PostgresSchemaFunction>;
	/** Keyed first by relation name, then by trigger name within that relation. */
	triggers: Record<string, Record<string, PostgresSchemaTrigger>>;
}

/** A namespace and the statements that declare or address the schema itself. */
export type PostgresNamedSchema = PostgresSchemaNamespace & Declarations<Statement<'CreateSchema'>>;

/** A DDL statement (or one of its targets) whose placement or identity needs more context. */
export interface PostgresSchemaUnresolved {
	statement: PostgresDdlStatement;
	reason: string;
}

/** A JSON-serializable catalog of the PostgreSQL DDL statements supplied to the builder. */
export interface PostgresSchema {
	database?: string;
	/** Schema supplied when grouping unqualified declarations and references. */
	defaultSchema?: string;
	schemas: Record<string, PostgresNamedSchema>;
	unqualified: PostgresSchemaNamespace;
	extensions: Record<string, PostgresSchemaExtension>;
	/** All supported DDL and related script statements, in input order. */
	statements: PostgresDdlStatement[];
	unresolved: PostgresSchemaUnresolved[];
}

/** Kind of DDL reference processed by the PostgreSQL schema resolver. */
export type PostgresSchemaLinkKind = 'foreign-key' | 'index' | 'like' | 'inherits';
export type PostgresSchemaKeyKind = 'primary-key' | 'unique';
export type PostgresSchemaReferenceKind = PostgresSchemaLinkKind | PostgresSchemaKeyKind | 'comment';

type ReferenceLocation<K extends PostgresSchemaReferenceKind = PostgresSchemaReferenceKind> = {
	kind: K;
	/** Zero-based position in `PostgresSchema.statements`. */
	statementIndex: number;
	/**
	 * Zero-based position within a statement, including unresolved references. `links` count across link kinds,
	 * `keys` count separately per key kind, and `comments` always use 0.
	 */
	referenceIndex: number;
};

type RelationName = { schema?: string; name: string };

/** A reference whose target declaration could be selected from the catalog. */
export interface PostgresSchemaLink extends ReferenceLocation<PostgresSchemaLinkKind> {
	sourceTable?: RelationName;
	name?: string;
	target: RelationName & { kind: 'table' | 'view' };
	/** Declared local columns of a foreign key, in declaration order. */
	sourceColumns?: string[];
	/** Each requested target column, in reference order. */
	columns?: {
		requested: string;
		/** Resolved catalog column key or explicit CREATE TABLE AS alias. */
		column?: string;
		/** Zero-based index into the target table's `definitions[0].statement.columns` for an explicit CREATE TABLE AS alias. */
		aliasIndex?: number;
	}[];
}

type AlterLocation = { statementIndex: number; actionIndex: number };
type MemberLocation = {
	/** Zero-based position in the explicit CREATE TABLE AS or CREATE VIEW column alias list. */
	aliasIndex?: number;
	/** Explicit ALTER TABLE ADD declaration of the member, when present. */
	alter?: AlterLocation;
};

/** A resolved COMMENT ON occurrence, including removal comments (IS NULL). */
export interface PostgresSchemaComment extends Omit<ReferenceLocation<'comment'>, 'kind'> {
	value: string | null;
	target: RelationName & {
		kind: 'table' | 'view' | 'index' | 'schema' | 'type' | 'sequence' | 'extension';
		member?: { kind: 'column' | 'constraint' | 'trigger'; name: string } & MemberLocation;
	};
}

/** A column named by a key term or INCLUDE clause. An unresolved request still occupies its original slot. */
export interface PostgresSchemaKeyColumn extends MemberLocation {
	requested: string;
	column?: string;
}

export type PostgresSchemaKeyOrigin =
	| { kind: 'create-table-column'; elementIndex: number; constraintIndex: number }
	| { kind: 'create-table-constraint'; elementIndex: number }
	| { kind: 'alter-table-column'; actionIndex: number; constraintIndex: number }
	| { kind: 'alter-table-constraint'; actionIndex: number }
	| { kind: 'unique-index' };

/** A declared primary or unique key whose owning table can be selected. */
export interface PostgresSchemaKey extends ReferenceLocation<PostgresSchemaKeyKind> {
	target: RelationName & {
		kind: 'table';
		/** Identifies the owning CREATE TABLE occurrence when there are multiple definitions at the address. */
		definitionIndex?: number;
	};
	/** Explicit name of the constraint or index. */
	name?: string;
	origin: PostgresSchemaKeyOrigin;
	terms: (({ kind: 'column' } & PostgresSchemaKeyColumn) | { kind: 'expression'; index: number })[];
	include?: PostgresSchemaKeyColumn[];
	nulls?: 'DISTINCT' | 'NOT DISTINCT';
	partial?: true;
}

/** Resolution issue reported for a single DDL reference or requested column. */
export interface PostgresSchemaResolutionDiagnostic extends ReferenceLocation {
	code:
		| 'missing-table'
		| 'ambiguous-table'
		| 'unresolved-namespace'
		| 'missing-column'
		| 'ambiguous-column'
		| 'incomplete-columns'
		| 'implicit-primary-key'
		| 'missing-object'
		| 'ambiguous-object'
		| 'missing-constraint'
		| 'ambiguous-constraint'
		| 'incomplete-constraints'
		| 'unsupported-comment-target';
	message: string;
	/** Original target name, with its original qualification. */
	target?: readonly string[];
	/** Original source table name when its namespace could not be resolved. */
	source?: readonly string[];
	column?: string;
}

/** Links, resolved metadata and diagnostics in statement order. */
export interface PostgresSchemaResolution {
	links: PostgresSchemaLink[];
	comments: PostgresSchemaComment[];
	keys: PostgresSchemaKey[];
	diagnostics: PostgresSchemaResolutionDiagnostic[];
}
