import type { PostgresExpr, PostgresQuery } from '../ast/index';
import { createPostgresQueryFormatter } from '../formatQuery';

const formatter = /* @__PURE__ */ createPostgresQueryFormatter();

export function formatPostgresExpr(expr: PostgresExpr): string {
	return formatter.formatPostgresExpr(expr);
}

export function formatPostgresQuery(query: PostgresQuery): string {
	return formatter.formatPostgresQuery(query);
}
