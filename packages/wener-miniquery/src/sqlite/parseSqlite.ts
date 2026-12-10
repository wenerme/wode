import type { SqliteStatement } from './ast/types';
import type { ParseSqliteOptions } from './parseOptions';
import { parse } from './parser';

/** Parse a script of supported SQLite statements. Comments and empty statements are skipped. */
export function parseSqlite(sql: string, options: ParseSqliteOptions = {}): SqliteStatement[] {
	return parse(sql, { locations: options.locations });
}
