import type {
	SqliteExpr,
	SqliteIdentifier,
	SqliteLiteral,
	SqliteLocated,
	SqliteName,
	SqliteOrdering,
	SqliteQuery,
	SqliteTypeName,
} from '../ast/types';

type NonEmpty<T> = [T, ...T[]];

export type SqliteDdlConflict = 'ROLLBACK' | 'ABORT' | 'FAIL' | 'IGNORE' | 'REPLACE';
export type SqliteForeignKeyAction = 'SET NULL' | 'SET DEFAULT' | 'CASCADE' | 'RESTRICT' | 'NO ACTION';
export type SqliteTableOption = 'WITHOUT ROWID' | 'STRICT';

/** SQLite also treats an unparenthesized identifier as text in a DEFAULT clause. */
export type SqliteDdlDefault =
	| { kind: 'expression'; expr: SqliteExpr }
	| { kind: 'literal'; expr: SqliteLiteral & { kind: 'string' | 'blob' } }
	| { kind: 'number'; value: string }
	| { kind: 'name'; name: SqliteIdentifier }
	| { kind: 'keyword'; value: 'NULL' | 'TRUE' | 'FALSE' | 'CURRENT_TIME' | 'CURRENT_DATE' | 'CURRENT_TIMESTAMP' };

export type SqliteForeignKeyClause = SqliteLocated & {
	type: 'ForeignKeyClause';
	table: SqliteIdentifier;
	columns?: NonEmpty<SqliteIdentifier>;
	/** Keep source order because SQLite permits repeated ON clauses. */
	clauses: SqliteForeignKeyOption[];
	deferral?: { deferrable: boolean; initially?: 'DEFERRED' | 'IMMEDIATE' };
};

export type SqliteForeignKeyOption = SqliteLocated &
	(
		| { type: 'ForeignKeyMatch'; name: SqliteIdentifier }
		| { type: 'ForeignKeyOn'; event: 'DELETE' | 'UPDATE'; action: SqliteForeignKeyAction }
	);

type NamedConstraint = SqliteLocated & { name?: SqliteIdentifier };

export type SqliteColumnConstraint = NamedConstraint &
	(
		| { type: 'ColumnPrimaryKey'; direction?: 'ASC' | 'DESC'; conflict?: SqliteDdlConflict; autoIncrement?: true }
		| { type: 'ColumnNullability'; notNull: boolean; conflict?: SqliteDdlConflict }
		| { type: 'ColumnUnique'; conflict?: SqliteDdlConflict }
		| { type: 'ColumnCheck'; expr: SqliteExpr }
		| { type: 'ColumnDefault'; value: SqliteDdlDefault }
		| { type: 'ColumnCollate'; collation: SqliteIdentifier }
		| { type: 'ColumnReferences'; references: SqliteForeignKeyClause }
		| { type: 'ColumnGenerated'; expr: SqliteExpr; storage?: 'VIRTUAL' | 'STORED' }
	);

export type SqliteColumnDefinition = SqliteLocated & {
	type: 'ColumnDefinition';
	name: SqliteIdentifier;
	dataType?: SqliteTypeName;
	constraints: SqliteColumnConstraint[];
};

export type SqliteTableKeyColumn = SqliteLocated & {
	type: 'TableKeyColumn';
	name: SqliteIdentifier;
	collation?: SqliteIdentifier;
	direction?: 'ASC' | 'DESC';
};

export type SqliteTableCheck = NamedConstraint & { type: 'TableCheck'; expr: SqliteExpr; conflict?: SqliteDdlConflict };

export type SqliteTableConstraint =
	| SqliteTableCheck
	| (NamedConstraint &
			(
				| {
						type: 'TablePrimaryKey';
						columns: NonEmpty<SqliteTableKeyColumn>;
						autoIncrement?: true;
						conflict?: SqliteDdlConflict;
				  }
				| { type: 'TableUnique'; columns: NonEmpty<SqliteTableKeyColumn>; conflict?: SqliteDdlConflict }
				| { type: 'TableForeignKey'; columns: NonEmpty<SqliteIdentifier>; references: SqliteForeignKeyClause }
			));

type Create = SqliteLocated & { name: SqliteName; ifNotExists?: true };

export type SqliteCreateTable = Create & { type: 'CreateTable'; temporary?: true } & (
		| { query: SqliteQuery; columns?: never; constraints?: never; options?: never }
		| {
				query?: never;
				columns: NonEmpty<SqliteColumnDefinition>;
				constraints: SqliteTableConstraint[];
				options?: NonEmpty<SqliteTableOption>;
		  }
	);

export type SqliteCreateIndex = Create & {
	type: 'CreateIndex';
	unique?: true;
	table: SqliteIdentifier;
	columns: NonEmpty<SqliteOrdering & { nulls?: never }>;
	where?: SqliteExpr;
};

export type SqliteCreateView = Create & {
	type: 'CreateView';
	temporary?: true;
	columns?: NonEmpty<SqliteIdentifier>;
	query: SqliteQuery;
};

export type SqliteAlterTableAction = SqliteLocated &
	(
		| { type: 'RenameTable'; name: SqliteIdentifier }
		| { type: 'RenameColumn'; column: SqliteIdentifier; name: SqliteIdentifier }
		| { type: 'AddColumn'; column: SqliteColumnDefinition }
		| { type: 'DropColumn'; column: SqliteIdentifier }
		| { type: 'SetNotNull'; column: SqliteIdentifier; conflict?: SqliteDdlConflict }
		| { type: 'DropNotNull'; column: SqliteIdentifier }
		| { type: 'AddCheck'; constraint: SqliteTableCheck }
		| { type: 'DropConstraint'; name: SqliteIdentifier }
	);

export type SqliteAlterTable = SqliteLocated & {
	type: 'AlterTable';
	table: SqliteName;
	action: SqliteAlterTableAction;
};

export type SqliteDrop = SqliteLocated & {
	type: 'Drop';
	object: 'TABLE' | 'INDEX' | 'VIEW' | 'TRIGGER';
	ifExists?: true;
	name: SqliteName;
};

/** SQLite schema statements with structured definitions and actions. */
export type SqliteDdlStatement =
	| SqliteCreateTable
	| SqliteCreateIndex
	| SqliteCreateView
	| SqliteAlterTable
	| SqliteDrop;

/** DDL statement and structure nodes used by the SQLite AST walker. */
export type SqliteDdlNode =
	| SqliteDdlStatement
	| SqliteColumnDefinition
	| SqliteColumnConstraint
	| SqliteTableConstraint
	| SqliteTableKeyColumn
	| SqliteForeignKeyClause
	| SqliteForeignKeyOption
	| SqliteAlterTableAction;
