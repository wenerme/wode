import type {
	PromqlAggregationOperator,
	PromqlBinaryOperator,
	PromqlExprType,
	PromqlMatcherOperator,
	PromqlRangeExtension,
} from './const';

/** UTF-16 offsets into the input expression. */
export type PromqlLocation = { start: number; end: number };
type Located = { loc?: PromqlLocation };

export type PromqlExpr =
	| PromqlNumberLiteral
	| PromqlStringLiteral
	| PromqlVectorSelector
	| PromqlMatrixSelector
	| PromqlSubquery
	| PromqlCall
	| PromqlAggregate
	| PromqlUnary
	| PromqlBinary;

/** Kept as a numeric token to avoid losing precision or units. */
export type PromqlNumberLiteral = Located & { type: typeof PromqlExprType.NumberLiteral; value: string };
export type PromqlStringLiteral = Located & { type: typeof PromqlExprType.StringLiteral; value: string };

export type PromqlLabelMatcher = Located & {
	type: 'LabelMatcher';
	name: string;
	operator: PromqlMatcherOperator;
	value: string;
};

/** An `@` timestamp in seconds (kept as a numeric token) or a query boundary. */
export type PromqlAtModifier = { kind: 'timestamp'; value: string } | { kind: 'start' | 'end' };

export type PromqlTimeModifiers = {
	/** A duration or seconds token, optionally preceded by a sign. */
	offset?: string;
	at?: PromqlAtModifier;
};

type Selector = Located &
	PromqlTimeModifiers & {
		/** Bare metric name. A quoted metric name is represented by an `__name__` matcher. */
		metric?: string;
		matchers: PromqlLabelMatcher[];
		extension?: PromqlRangeExtension;
	};

export type PromqlVectorSelector = Selector & { type: typeof PromqlExprType.VectorSelector };
export type PromqlMatrixSelector = Selector & { type: typeof PromqlExprType.MatrixSelector; range: string };
export type PromqlSubquery = Located &
	PromqlTimeModifiers & { type: typeof PromqlExprType.Subquery; expr: PromqlExpr; range: string; step?: string };

export type PromqlCall = Located & { type: typeof PromqlExprType.Call; name: string; args: PromqlExpr[] };
export type PromqlGrouping = { kind: 'by' | 'without'; labels: string[] };
export type PromqlAggregate = Located & {
	type: typeof PromqlExprType.Aggregate;
	operator: PromqlAggregationOperator;
	args: PromqlExpr[];
	grouping?: PromqlGrouping;
};

export type PromqlUnary = Located & { type: typeof PromqlExprType.Unary; operator: '+' | '-'; expr: PromqlExpr };
export type PromqlMatching = {
	kind: 'on' | 'ignoring';
	labels: string[];
	group?: { kind: 'group_left' | 'group_right'; labels: string[] };
};
export type PromqlBinary = Located & {
	type: typeof PromqlExprType.Binary;
	operator: PromqlBinaryOperator;
	left: PromqlExpr;
	right: PromqlExpr;
	bool?: true;
	matching?: PromqlMatching;
};

export type PromqlNode = PromqlExpr | PromqlLabelMatcher;

type Assert<T extends true> = T;
type _ExprTypesMatch = Assert<
	[PromqlExprType, PromqlExpr['type']] extends [PromqlExpr['type'], PromqlExprType] ? true : false
>;
