import type {
	SqliteExpr,
	SqliteFrom,
	SqliteIdentifier,
	SqliteLocated,
	SqliteName,
	SqliteOrdering,
	SqliteQuery,
	SqliteTarget,
	SqliteWith,
} from '../ast/types';

export type SqliteConflictResolution = 'ROLLBACK' | 'ABORT' | 'FAIL' | 'IGNORE' | 'REPLACE';

/** An INSERT source that uses the table's defaults for one row. */
export type SqliteDefaultValues = SqliteLocated & { type: 'DefaultValues' };

export type SqliteAssignment = SqliteLocated & {
	type: 'Assignment';
	/** An array represents the parenthesized column-list form, even for one column. */
	columns: SqliteIdentifier | SqliteIdentifier[];
	value: SqliteExpr;
};

export type SqliteConflictTarget = SqliteLocated & {
	type: 'ConflictTarget';
	terms: Omit<SqliteOrdering, 'nulls'>[];
	where?: SqliteExpr;
};

export type SqliteUpsert = SqliteLocated & {
	type: 'Upsert';
	/** Only the final clause may omit the target. */
	target?: SqliteConflictTarget;
	action: { kind: 'nothing' } | { kind: 'update'; set: SqliteAssignment[]; where?: SqliteExpr };
};

type WriteBase = SqliteLocated & { with?: SqliteWith; returning?: SqliteTarget[] };
type WriteTable = { table: SqliteName; alias?: SqliteIdentifier };
type IndexedWriteTable = WriteTable & { indexedBy?: SqliteIdentifier | false };

/** A write statement with a query source (including VALUES) or DEFAULT VALUES. */
export type SqliteInsert = WriteBase &
	WriteTable & {
		type: 'Insert';
		/** REPLACE is the short form of INSERT OR REPLACE. */
		resolution?: SqliteConflictResolution;
		columns?: SqliteIdentifier[];
	} & ({ source: SqliteQuery; upsert?: SqliteUpsert[] } | { source: SqliteDefaultValues; upsert?: never });

export type SqliteUpdate = WriteBase &
	IndexedWriteTable & {
		type: 'Update';
		resolution?: SqliteConflictResolution;
		set: SqliteAssignment[];
		from?: SqliteFrom;
		where?: SqliteExpr;
	};

export type SqliteDelete = WriteBase & IndexedWriteTable & { type: 'Delete'; where?: SqliteExpr };

/** The top-level data modification statements. */
export type SqliteWriteStatement = SqliteInsert | SqliteUpdate | SqliteDelete;

export type SqlitePragmaValue = SqliteLocated &
	({ type: 'PragmaNumber'; value: string } | { type: 'PragmaName'; name: SqliteIdentifier });

/** PRAGMA with optional schema qualification and a single argument. */
export type SqlitePragma = SqliteLocated & { type: 'Pragma'; name: SqliteName } & (
		| { style?: never; value?: never }
		| { style: '=' | '()'; value: SqlitePragmaValue }
	);

type TransactionSuffix = {
	/** True represents bare TRANSACTION. SQLite accepts and ignores the optional name. */
	transaction?: true | SqliteIdentifier;
};
export type SqliteBegin = SqliteLocated &
	TransactionSuffix & { type: 'Begin'; mode?: 'DEFERRED' | 'IMMEDIATE' | 'EXCLUSIVE' };
export type SqliteCommit = SqliteLocated & TransactionSuffix & { type: 'Commit' };
export type SqliteRollback = SqliteLocated & TransactionSuffix & { type: 'Rollback'; savepoint?: SqliteIdentifier };
export type SqliteSavepoint = SqliteLocated & { type: 'Savepoint'; name: SqliteIdentifier };
export type SqliteRelease = SqliteLocated & { type: 'Release'; name: SqliteIdentifier };

/** PRAGMA and transaction or savepoint control. */
export type SqliteControlStatement =
	| SqlitePragma
	| SqliteBegin
	| SqliteCommit
	| SqliteRollback
	| SqliteSavepoint
	| SqliteRelease;

/** All discriminated write and control nodes added to the shared AST. */
export type SqliteWriteNode =
	| SqliteWriteStatement
	| SqliteControlStatement
	| SqliteAssignment
	| SqliteConflictTarget
	| SqliteUpsert
	| SqliteDefaultValues
	| SqlitePragmaValue;
