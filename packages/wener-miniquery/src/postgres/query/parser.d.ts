import type { PostgresQuery } from '../ast/index';
import type { ParsePostgresOptions } from '../parseOptions';

export function parse(input: string, options?: ParsePostgresOptions): PostgresQuery;
