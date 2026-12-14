/** A reusable filter for plain data records. Only a true expression matches. */
export type Predicate = (row: object) => boolean;

/** A synchronous, caller-provided function. Missing field values are passed as null. */
export type EvalFunction = (...args: unknown[]) => unknown;

export type EvalOptions = {
	/** Additional functions, matched by case-insensitive name. LENGTH is built in. */
	functions?: Readonly<Record<string, EvalFunction>>;
	/** Opt in to `~` with a matcher for each literal pattern. No regex engine is used by default. */
	compileRegex?: (pattern: string) => (value: string) => boolean;
};
