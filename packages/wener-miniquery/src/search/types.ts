/** Parsed search: a list of expressions, combined by juxtaposition (usually treated as AND). */
export type SearchExpr = Expr[];

export type Expr =
	| CommentExpr
	| ParenthesesExpr
	| KeywordCondition
	| LogicalCondition
	| NotCondition
	| CompareCondition;

/** Block comment, value trimmed. */
export type CommentExpr = { type: 'comment'; value: string };

/** `( ... )`: a group of expressions. */
export type ParenthesesExpr = { type: 'parentheses'; value: Expr[] };

/**
 * `word`, `-word`, `"exact phrase"`. Flags are omitted when false.
 * Input that is not valid syntax (such as `(a` or a stray `)`) also becomes a keyword.
 */
export type KeywordCondition = { type: 'keyword'; value: string; negative?: boolean; exact?: boolean };

/** `a AND b AND c`, `a OR b`: at least two operands of the same operator. */
export type LogicalCondition = { type: 'logical'; operator: 'and' | 'or'; value: Expr[] };

export type NotCondition = { type: 'not'; value: Expr };

export type CompareOperator = 'eq' | 'ne' | 'gt' | 'lt' | 'gte' | 'lte' | 'range' | 'match';

type CompareBase = {
	type: 'compare';
	/** dotted name, e.g. `owner.name` */
	field: string;
	/**
	 * `:` match, `:=` eq, `:!=` ne, `:>` gt, `:>=` gte, `:<` lt, `:<=` lte.
	 * A mention value only uses eq / ne; a range value uses range.
	 */
	/** `-field:value` */
	negative?: boolean;
} & (
	| {
			/** `@field:"value"` */
			mention: true;
			operator: 'match';
			value: { type: 'literal'; value: string; format?: never };
	  }
	| { mention?: false; operator: 'range'; value: RangeValue }
	| { mention?: false; operator: 'eq' | 'ne'; value: LiteralValue | MentionValue }
	| { mention?: false; operator: Exclude<CompareOperator, 'range' | 'eq' | 'ne'>; value: LiteralValue }
);

export type CompareCondition = CompareBase;

export type Value = LiteralValue | RangeValue | MentionValue;

/** Numbers are parsed as numbers; dates keep their text and set `format`; everything else is a string. */
export type LiteralValue = { type: 'literal'; format?: 'date' | 'date-time'; value: string | number };

/** `@me` */
export type MentionValue = { type: 'literal'; format: 'mention'; value: string };

/**
 * `min..max` (inclusive, `*` for an open end) or an interval `[min,max)` where `(` / `)` are exclusive.
 * A missing end is open.
 */
export type RangeValue = {
	type: 'range';
	minimum?: LiteralValue;
	maximum?: LiteralValue;
	/** only set by the interval form */
	minimumExclusive?: boolean;
	/** only set by the interval form */
	maximumExclusive?: boolean;
};
