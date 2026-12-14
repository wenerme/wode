import { compilePredicate, type EvalOptions, type Predicate } from '../../eval';
import { type DocumentQueryOptions, lowerDocumentQuery } from '../lowerDocumentQuery';
import type { DocumentQuery } from '../types';

export type DocumentEvalOptions = DocumentQueryOptions & EvalOptions;

/** Compile a Doc Query without formatting or parsing SQL. An empty filter matches every row. */
export function compileDocumentPredicate<T extends object>(
	query: DocumentQuery<T> | null | undefined,
	options: DocumentEvalOptions = {},
): Predicate {
	const expr = lowerDocumentQuery(query, options);
	return expr === undefined ? () => true : compilePredicate(expr, options);
}
