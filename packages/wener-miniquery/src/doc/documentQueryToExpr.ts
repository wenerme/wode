import { formatQuery } from '../ast/formatQuery';
import type { Expr } from '../ast/types';
import { type DocumentQueryOptions, lowerDocumentQuery, lowerDocumentQueryConditions } from './lowerDocumentQuery';
import type { AnyDocumentQuery, DocumentQueryInput } from './types';

export { CommentKey, DisableKey, type DocumentQueryOptions, IgnoreKeyPrefix } from './lowerDocumentQuery';

/**
 * Convert a Mongo-like document query to a MiniQuery expression, or undefined when it has no condition.
 * Values follow SQL semantics: `null` is `IS NULL`, `$in` with `null` also matches `NULL`.
 * Throws for operators, values or field names MiniQuery can not express.
 */
export function documentQueryToExpr(
	query: AnyDocumentQuery | null | undefined,
	options?: DocumentQueryOptions,
): Expr | undefined {
	return lowerDocumentQuery(query, options, formatQuery);
}

/** The top-level conditions of a query (combined with AND), in key order. */
export function documentQueryConditions(
	query: DocumentQueryInput | null | undefined,
	options?: DocumentQueryOptions,
): Expr[] {
	return lowerDocumentQueryConditions(query, options, formatQuery);
}
