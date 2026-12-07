import type { PostgresStatement } from './ast/index';
import type { ParsePostgresOptions } from './parseOptions';
import { parse } from './parser';

export * from './ast/index';
export { formatPostgresExpr, formatPostgresQuery } from './formatDataStatement';
export { formatPostgres } from './formatPostgres';
export { quotePostgresIdent } from './formatQuery';
export type { ParsePostgresOptions } from './parseOptions';

/** Parse a PostgreSQL script, ignoring comments and empty statements. */
export function parsePostgres(sql: string, options: ParsePostgresOptions = {}): PostgresStatement[] {
	return parse(sql, { locations: options.locations });
}
