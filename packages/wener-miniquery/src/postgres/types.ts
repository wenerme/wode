import type { PostgresObjectDdl, PostgresObjectDdlNode } from './ddl/object';
import type { PostgresTableDdl, PostgresTableDdlNode } from './ddl/table';

/** PostgreSQL AST locations are UTF-16 offsets into the original SQL string. */
export type PostgresLocation = { start: number; end: number };
type Located = { loc?: PostgresLocation };

/** Unquoted names are folded to lower case; quoted components retain their spelling. */
export type PostgresName = [string, ...string[]];

export type PostgresDataStatement = PostgresQuery | PostgresInsert | PostgresUpdate | PostgresDelete;
export type PostgresDdlStatement = PostgresTableDdl | PostgresObjectDdl;
export type PostgresStatement = PostgresDataStatement | PostgresDdlStatement;

export type PostgresQuery = (PostgresSelect | PostgresValues | PostgresSetOperation | PostgresQueryGroup) &
	PostgresQueryTail;

type PostgresQueryTail = {
	with?: PostgresWith;
	orderBy?: PostgresOrderBy[];
	limit?: PostgresExpr | 'ALL';
	offset?: PostgresExpr;
};

export type PostgresSelect = Located & {
	type: 'Select';
	targets: PostgresTarget[];
	distinct?: true | PostgresExpr[];
	from?: PostgresFrom[];
	where?: PostgresExpr;
	groupBy?: PostgresExpr[];
	having?: PostgresExpr;
};

export type PostgresValues = Located & { type: 'Values'; rows: PostgresExpr[][] };
export type PostgresSetOperation = Located & {
	type: 'SetOperation';
	operator: 'UNION' | 'INTERSECT' | 'EXCEPT';
	all?: true;
	left: PostgresQuery;
	right: PostgresQuery;
};
export type PostgresQueryGroup = Located & { type: 'QueryGroup'; query: PostgresQuery };

export type PostgresWith = Located & { type: 'With'; recursive?: true; items: PostgresCte[] };
export type PostgresCte = Located & {
	type: 'Cte';
	name: string;
	columns?: string[];
	materialized?: boolean;
	statement: PostgresDataStatement;
};

export type PostgresStar = Located & { type: 'Star'; qualifier?: PostgresName };
export type PostgresTarget = { expr: PostgresExpr | PostgresStar; alias?: string };
export type PostgresOrderBy = { expr: PostgresExpr; direction?: 'ASC' | 'DESC'; nulls?: 'FIRST' | 'LAST' };
export type PostgresAlias = { name: string; columns?: string[] };

export type PostgresFrom = PostgresRelation | PostgresDerived | PostgresFromFunction | PostgresJoinGroup | PostgresJoin;
export type PostgresRelation = Located & { type: 'Relation'; name: PostgresName; alias?: PostgresAlias };
export type PostgresDerived = Located & {
	type: 'Derived';
	query: PostgresQuery;
	lateral?: true;
	alias?: PostgresAlias;
};
export type PostgresFromFunction = Located & {
	type: 'FromFunction';
	call: PostgresCall;
	lateral?: true;
	ordinality?: true;
	alias?: PostgresAlias;
};
export type PostgresJoinGroup = Located & { type: 'JoinGroup'; from: PostgresFrom; alias?: PostgresAlias };
type PostgresJoinTest = { on: PostgresExpr } | { using: string[] } | { natural: true };
export type PostgresJoin = Located & {
	type: 'Join';
	left: PostgresFrom;
	right: PostgresFrom;
} & ({ kind: 'CROSS' } | { kind: 'INNER' | 'LEFT' | 'RIGHT' | 'FULL'; test: PostgresJoinTest });

export type PostgresExpr = Located &
	(
		| { type: 'Literal'; kind: 'number'; value: string }
		| { type: 'Literal'; kind: 'string'; value: string }
		| { type: 'Literal'; kind: 'boolean'; value: boolean }
		| { type: 'Literal'; kind: 'null'; value: null }
		| { type: 'Parameter'; index: number }
		| { type: 'Column'; name: PostgresName }
		| PostgresCall
		| { type: 'SpecialCall'; name: 'COALESCE' | 'NULLIF' | 'GREATEST' | 'LEAST'; args: PostgresExpr[] }
		| { type: 'Keyword'; name: 'CURRENT_DATE' | 'CURRENT_SCHEMA' | 'CURRENT_USER' | 'SESSION_USER' }
		| {
				type: 'Keyword';
				name: 'CURRENT_TIME' | 'CURRENT_TIMESTAMP' | 'LOCALTIME' | 'LOCALTIMESTAMP';
				precision?: string;
		  }
		| { type: 'Unary'; operator: 'NOT' | '+' | '-'; expr: PostgresExpr }
		| { type: 'Binary'; operator: string; left: PostgresExpr; right: PostgresExpr }
		| { type: 'Is'; expr: PostgresExpr; test: 'NULL' | 'TRUE' | 'FALSE' | 'UNKNOWN'; not?: true }
		| { type: 'DistinctFrom'; left: PostgresExpr; right: PostgresExpr; not?: true }
		| { type: 'Between'; expr: PostgresExpr; lower: PostgresExpr; upper: PostgresExpr; not?: true; symmetric?: true }
		| { type: 'In'; expr: PostgresExpr; values: PostgresExpr[] | PostgresQuery; not?: true }
		| { type: 'Like'; expr: PostgresExpr; pattern: PostgresExpr; insensitive?: true; not?: true; escape?: PostgresExpr }
		| { type: 'Cast'; expr: PostgresExpr; target: PostgresTypeName }
		| { type: 'Collate'; expr: PostgresExpr; collation: PostgresName }
		| { type: 'Extract'; field: string; expr: PostgresExpr }
		| { type: 'Case'; expr?: PostgresExpr; branches: { when: PostgresExpr; then: PostgresExpr }[]; else?: PostgresExpr }
		| { type: 'Subquery' | 'Exists'; query: PostgresQuery }
		| { type: 'Array'; items: PostgresExpr[] }
		| { type: 'Row'; items: PostgresExpr[]; implicit?: true }
		| {
				type: 'Subscript';
				expr: PostgresExpr;
				index: PostgresExpr;
				/** Parenthesized an existing subscript result instead of adding another dimension to it. */
				groupedBase?: true;
		  }
	);

export type PostgresCall = Located & {
	type: 'Call';
	name: PostgresName;
	args: PostgresCallArgument[] | '*';
	distinct?: true;
	orderBy?: PostgresOrderBy[];
	filter?: PostgresExpr;
};

export type PostgresCallArgument = PostgresExpr | PostgresNamedArgument;
export type PostgresNamedArgument = Located & { type: 'NamedArgument'; name: string; value: PostgresExpr };

export type PostgresBuiltinType =
	| 'SMALLINT'
	| 'INT'
	| 'BIGINT'
	| 'NUMERIC'
	| 'REAL'
	| 'DOUBLE PRECISION'
	| 'FLOAT'
	| 'BOOLEAN'
	| 'CHARACTER'
	| 'CHARACTER VARYING'
	| 'BIT'
	| 'BIT VARYING'
	| 'INTERVAL'
	| 'JSON'
	| 'TIME'
	| 'TIMESTAMP';
export type PostgresTypeName = Located & {
	type: 'TypeName';
	name: PostgresName | PostgresBuiltinType;
	modifiers?: PostgresExpr[];
	timeZone?: 'WITH' | 'WITHOUT';
	arrayBounds?: (string | null)[];
};

export type PostgresInsert = Located & {
	type: 'Insert';
	with?: PostgresWith;
	table: PostgresRelation;
	columns?: string[];
	source: PostgresQuery | PostgresInsertValues | 'DEFAULT VALUES';
	onConflict?: PostgresOnConflict;
	returning?: PostgresTarget[];
};
/** INSERT's direct VALUES source when one or more cells use DEFAULT. */
export type PostgresInsertValues = Located & { type: 'InsertValues'; rows: (PostgresExpr | 'DEFAULT')[][] };
export type PostgresConflictTarget = { columns: string[]; where?: PostgresExpr } | { constraint: string };
export type PostgresConflictLock = 'UPDATE' | 'NO KEY UPDATE' | 'SHARE' | 'KEY SHARE';
export type PostgresOnConflict =
	| { action: 'NOTHING'; target?: PostgresConflictTarget }
	| { action: 'SELECT'; target?: PostgresConflictTarget; lock?: PostgresConflictLock; where?: PostgresExpr }
	| { action: 'UPDATE'; target: PostgresConflictTarget; assignments: PostgresAssignment[]; where?: PostgresExpr };

export type PostgresAssignment = { column: string; value: PostgresExpr | 'DEFAULT' };
export type PostgresUpdate = Located & {
	type: 'Update';
	with?: PostgresWith;
	table: PostgresRelation;
	assignments: PostgresAssignment[];
	from?: PostgresFrom[];
	where?: PostgresExpr;
	returning?: PostgresTarget[];
};
export type PostgresDelete = Located & {
	type: 'Delete';
	with?: PostgresWith;
	table: PostgresRelation;
	using?: PostgresFrom[];
	where?: PostgresExpr;
	returning?: PostgresTarget[];
};

export type PostgresNode =
	| PostgresDataStatement
	| PostgresTableDdlNode
	| PostgresObjectDdlNode
	| PostgresWith
	| PostgresCte
	| PostgresFrom
	| PostgresExpr
	| PostgresNamedArgument
	| PostgresInsertValues
	| PostgresStar
	| PostgresTypeName;
