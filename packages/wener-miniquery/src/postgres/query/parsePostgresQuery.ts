import type { ParsePostgresOptions } from '../parseOptions';
import type { PostgresQuery } from '../types';
import { parse } from './parser';

/** Parse exactly one query, with at most one terminating semicolon. CTEs may only contain queries. */
export function parsePostgresQuery(sql: string, options: ParsePostgresOptions = {}): PostgresQuery {
	return parse(sql, { locations: options.locations });
}
