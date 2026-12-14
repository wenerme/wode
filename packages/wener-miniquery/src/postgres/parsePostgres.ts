import type { ParsePostgresOptions } from './parseOptions';
import { parse } from './parser';
import type { PostgresStatement } from './types';

/** Parse a PostgreSQL script, ignoring comments and empty statements. */
export function parsePostgres(sql: string, options: ParsePostgresOptions = {}): PostgresStatement[] {
	return parse(sql, { locations: options.locations });
}
