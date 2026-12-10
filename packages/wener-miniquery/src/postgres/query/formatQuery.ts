import type { PostgresExpr, PostgresQuery } from '../ast/index';
import { compactPostgresLayout, createPostgresLayout, type PostgresFormatOptions } from '../formatLayout';
import { createPostgresQueryFormatter } from '../formatQuery';

const compactFormatter = /* @__PURE__ */ createPostgresQueryFormatter();

function formatterFor(options?: PostgresFormatOptions) {
	const layout = createPostgresLayout(options);
	return layout === compactPostgresLayout ? compactFormatter : createPostgresQueryFormatter(undefined, layout);
}

export function formatPostgresExpr(
	expr: PostgresExpr,
	options?: Omit<PostgresFormatOptions, 'trailingSemicolon'>,
): string {
	return formatterFor(options).formatPostgresExpr(expr);
}

export function formatPostgresQuery(query: PostgresQuery, options?: PostgresFormatOptions): string {
	return formatterFor(options).formatPostgresQuery(query) + (options?.trailingSemicolon ? ';' : '');
}
