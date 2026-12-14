import type { PromqlExpr } from './ast/types';
import { parse } from './parser';

export type ParsePromqlOptions = {
	/** Capture per-node UTF-16 source ranges. Disabled by default. */
	locations?: boolean;
};

/** Parse exactly one PromQL expression. Does not resolve functions or check operand types. */
export function parsePromql(source: string, options: ParsePromqlOptions = {}): PromqlExpr {
	return parse(source, { locations: options.locations });
}
