import type { PostgresQuery } from '../ast/index';
import type { ParsePostgresOptions } from '../parseOptions';
import { parse } from './parser';

export type {
	PostgresCallArgument,
	PostgresExpr,
	PostgresFrom,
	PostgresLocation,
	PostgresName,
	PostgresNamedArgument,
	PostgresQuery,
	PostgresQueryGroup,
	PostgresSelect,
	PostgresSetOperation,
	PostgresTarget,
	PostgresValues,
} from '../ast/index';
export { visitPostgres } from '../ast/index';
export { quotePostgresIdent } from '../formatQuery';
export type { ParsePostgresOptions } from '../parseOptions';
export { formatPostgresExpr, formatPostgresQuery } from './formatQuery';

/** Parse exactly one query, with at most one terminating semicolon. CTEs may only contain queries. */
export function parsePostgresQuery(sql: string, options: ParsePostgresOptions = {}): PostgresQuery {
	return parse(sql, { locations: options.locations });
}
