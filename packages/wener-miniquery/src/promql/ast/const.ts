type ValueOf<T> = T[keyof T];

export const PromqlExprType = {
	NumberLiteral: 'NumberLiteral',
	StringLiteral: 'StringLiteral',
	VectorSelector: 'VectorSelector',
	MatrixSelector: 'MatrixSelector',
	Subquery: 'Subquery',
	Call: 'Call',
	Aggregate: 'Aggregate',
	Unary: 'Unary',
	Binary: 'Binary',
} as const;
export type PromqlExprType = ValueOf<typeof PromqlExprType>;

export const PromqlBinaryOperator = {
	Or: 'or',
	And: 'and',
	Unless: 'unless',
	Eq: '==',
	Ne: '!=',
	Lt: '<',
	Lte: '<=',
	Gt: '>',
	Gte: '>=',
	TrimUpper: '</',
	TrimLower: '>/',
	Add: '+',
	Sub: '-',
	Mul: '*',
	Div: '/',
	Mod: '%',
	Pow: '^',
	Atan2: 'atan2',
} as const;
export type PromqlBinaryOperator = ValueOf<typeof PromqlBinaryOperator>;

export const PromqlMatcherOperator = {
	Eq: '=',
	Ne: '!=',
	Regex: '=~',
	NotRegex: '!~',
} as const;
export type PromqlMatcherOperator = ValueOf<typeof PromqlMatcherOperator>;

export const PromqlAggregationOperator = {
	Sum: 'sum',
	Avg: 'avg',
	Min: 'min',
	Max: 'max',
	Count: 'count',
	Group: 'group',
	Stddev: 'stddev',
	Stdvar: 'stdvar',
	Topk: 'topk',
	Bottomk: 'bottomk',
	CountValues: 'count_values',
	Quantile: 'quantile',
} as const;
export type PromqlAggregationOperator = ValueOf<typeof PromqlAggregationOperator>;

export const PromqlRangeExtension = { Anchored: 'anchored', Smoothed: 'smoothed' } as const;
export type PromqlRangeExtension = ValueOf<typeof PromqlRangeExtension>;
