import type { SqliteQuery } from '../ast/types';
import type { ParseSqliteOptions } from '../parseOptions';
import { parse } from './parser';

/** Parse exactly one SELECT or VALUES query, optionally followed by one semicolon. */
export function parseSqliteQuery(sql: string, options: ParseSqliteOptions = {}): SqliteQuery {
	return parse(sql, { locations: options.locations });
}
