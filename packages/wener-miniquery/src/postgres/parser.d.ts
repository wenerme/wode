import type { PostgresStatement } from './ast/index';
import type { ParsePostgresOptions } from './parseOptions';

export function parse(input: string, options?: ParsePostgresOptions): PostgresStatement[];
