import type { SqliteDdlNode, SqliteDdlStatement } from '../ddl/types';
import type { SqliteControlStatement, SqliteWriteNode, SqliteWriteStatement } from '../write/types';

/** UTF-16 offsets in the original SQLite script. */
export type SqliteLocation = { start: number; end: number };
export type SqliteLocated = { loc?: SqliteLocation };

/** Keep both spelling and token kind; changing quotes can change SQLite name resolution. */
export type SqliteIdentifier = { name: string; quote?: '"' | '`' | '[' | "'" };
export type SqliteName = [SqliteIdentifier, ...SqliteIdentifier[]];
export type SqliteTypeName = {
	names: SqliteIdentifier[];
	size?: string[];
	/** Non-canonical spelling, including trivia, which SQLite may inspect for type affinity. */
	source?: string;
};

export type SqlitePlainStatement = SqliteQuery | SqliteWriteStatement | SqliteControlStatement | SqliteDdlStatement;
export type SqliteStatement = SqlitePlainStatement | SqliteExplain;
export type SqliteExplain = SqliteLocated & {
	type: 'Explain';
	queryPlan?: true;
	statement: SqlitePlainStatement;
};

export type SqliteQuery = SqliteQueryBody & {
	with?: SqliteWith;
	orderBy?: SqliteOrdering[];
	limit?: SqliteExpr;
	offset?: SqliteExpr;
	/** Comma form keeps its textual parameter order: `LIMIT offset, limit`. */
	limitComma?: true;
};
export type SqliteQueryBody = SqliteSelect | SqliteValues | SqliteSetOperation;
export type SqliteSelect = SqliteLocated & {
	type: 'Select';
	quantifier?: 'DISTINCT' | 'ALL';
	targets: SqliteTarget[];
	from?: SqliteFrom;
	where?: SqliteExpr;
	groupBy?: SqliteExpr[];
	having?: SqliteExpr;
	windows?: SqliteWindowDefinition[];
};
export type SqliteValues = SqliteLocated & { type: 'Values'; rows: SqliteExpr[][] };
export type SqliteSetOperation = SqliteLocated & {
	type: 'SetOperation';
	operator: 'UNION' | 'UNION ALL' | 'INTERSECT' | 'EXCEPT';
	left: SqliteQueryBody;
	right: SqliteSelect | SqliteValues;
};

export type SqliteWith = SqliteLocated & { type: 'With'; recursive?: true; items: SqliteCte[] };
export type SqliteCte = SqliteLocated & {
	type: 'Cte';
	name: SqliteIdentifier;
	columns?: SqliteIdentifier[];
	materialized?: boolean;
	query: SqliteQuery;
};
export type SqliteStar = SqliteLocated & { type: 'Star'; qualifier?: SqliteIdentifier };
export type SqliteTarget = { expr: SqliteExpr | SqliteStar; alias?: SqliteIdentifier };
export type SqliteOrdering = { expr: SqliteExpr; direction?: 'ASC' | 'DESC'; nulls?: 'FIRST' | 'LAST' };

export type SqliteFrom = SqliteRelation | SqliteTableFunction | SqliteDerived | SqliteJoinGroup | SqliteJoin;
export type SqliteRelation = SqliteLocated & {
	type: 'Relation';
	name: SqliteName;
	alias?: SqliteIdentifier;
	indexedBy?: SqliteIdentifier | false;
};
export type SqliteTableFunction = SqliteLocated & {
	type: 'TableFunction';
	name: SqliteName;
	args: SqliteExpr[];
	alias?: SqliteIdentifier;
};
export type SqliteDerived = SqliteLocated & { type: 'Derived'; query: SqliteQuery; alias?: SqliteIdentifier };
export type SqliteJoinGroup = SqliteLocated & { type: 'JoinGroup'; from: SqliteFrom; alias?: SqliteIdentifier };
export type SqliteJoin = SqliteLocated & {
	type: 'Join';
	kind: ',' | 'JOIN' | 'INNER' | 'CROSS' | 'LEFT' | 'RIGHT' | 'FULL';
	natural?: true;
	left: SqliteFrom;
	right: Exclude<SqliteFrom, { type: 'Join' }>;
	constraint?: { on: SqliteExpr } | { using: SqliteIdentifier[] };
};

export type SqliteWindow = {
	base?: SqliteIdentifier;
	partitionBy?: SqliteExpr[];
	orderBy?: SqliteOrdering[];
	frame?: SqliteWindowFrame;
};
export type SqliteWindowDefinition = { name: SqliteIdentifier; window: SqliteWindow };
export type SqliteWindowFrame = {
	unit: 'ROWS' | 'RANGE' | 'GROUPS';
	start: SqliteWindowBound;
	end?: SqliteWindowBound;
	exclude?: 'NO OTHERS' | 'CURRENT ROW' | 'GROUP' | 'TIES';
};
export type SqliteWindowBound =
	| 'UNBOUNDED PRECEDING'
	| 'UNBOUNDED FOLLOWING'
	| 'CURRENT ROW'
	| { direction: 'PRECEDING' | 'FOLLOWING'; expr: SqliteExpr };

export type SqliteBinaryOperator =
	| 'OR'
	| 'AND'
	| '='
	| '=='
	| '<>'
	| '!='
	| 'IS'
	| 'IS NOT'
	| 'IS DISTINCT FROM'
	| 'IS NOT DISTINCT FROM'
	| '<'
	| '>'
	| '<='
	| '>='
	| '&'
	| '|'
	| '<<'
	| '>>'
	| '+'
	| '-'
	| '*'
	| '/'
	| '%'
	| '||'
	| '->'
	| '->>';

export type SqliteLiteral = SqliteLocated &
	(
		| { type: 'Literal'; kind: 'number' | 'string' | 'blob'; value: string }
		| { type: 'Literal'; kind: 'null'; value: null }
	);
export type SqliteCall = SqliteLocated & {
	type: 'Call';
	name: SqliteIdentifier;
	args: SqliteExpr[] | '*';
	quantifier?: 'DISTINCT' | 'ALL';
	orderBy?: SqliteOrdering[];
	filter?: SqliteExpr;
	over?: { name: SqliteIdentifier } | { window: SqliteWindow };
};
export type SqliteInSource =
	| { kind: 'list'; items: SqliteExpr[] }
	| { kind: 'query'; query: SqliteQuery }
	| { kind: 'table'; name: SqliteName; args?: SqliteExpr[] };

export type SqliteExpr = SqliteLocated &
	(
		| SqliteLiteral
		| SqliteCall
		| { type: 'Column'; name: SqliteName }
		| { type: 'Parameter'; token: string }
		| { type: 'Keyword'; name: 'CURRENT_TIME' | 'CURRENT_DATE' | 'CURRENT_TIMESTAMP' }
		| { type: 'Unary'; operator: '-' | '+' | '~' | 'NOT'; expr: SqliteExpr }
		| { type: 'Binary'; operator: SqliteBinaryOperator; left: SqliteExpr; right: SqliteExpr }
		| { type: 'Collate'; expr: SqliteExpr; name: SqliteIdentifier }
		| { type: 'IsNull'; expr: SqliteExpr; operator: 'ISNULL' | 'NOTNULL' | 'NOT NULL' }
		| { type: 'Between'; expr: SqliteExpr; not?: true; lower: SqliteExpr; upper: SqliteExpr }
		| {
				type: 'Pattern';
				expr: SqliteExpr;
				not?: true;
				operator: 'LIKE' | 'GLOB' | 'REGEXP' | 'MATCH';
				pattern: SqliteExpr;
				escape?: SqliteExpr;
		  }
		| { type: 'In'; expr: SqliteExpr; not?: true; source: SqliteInSource }
		| { type: 'Cast'; expr: SqliteExpr; typeName?: SqliteTypeName }
		| { type: 'Case'; expr?: SqliteExpr; branches: { when: SqliteExpr; then: SqliteExpr }[]; else?: SqliteExpr }
		| { type: 'Row'; items: SqliteExpr[] }
		| { type: 'Subquery' | 'Exists'; query: SqliteQuery }
	);

export type SqliteNode =
	| SqliteStatement
	| SqliteExpr
	| SqliteFrom
	| SqliteStar
	| SqliteWith
	| SqliteCte
	| SqliteDdlNode
	| SqliteWriteNode;
