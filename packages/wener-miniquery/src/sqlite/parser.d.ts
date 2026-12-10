import type { SqliteStatement } from './ast/types';
import type { ParseSqliteOptions } from './parseOptions';

export function parse(input: string, options?: ParseSqliteOptions): SqliteStatement[];
