import { parseSqlite } from '../parseSqlite';
import { buildSqliteSchema } from './buildSqliteSchema';
import type { ParseSqliteSchemaOptions, SqliteSchema } from './types';

/** Parse supported SQLite SQL and catalog its schema declarations. */
export function parseSqliteSchema(sql: string, options?: ParseSqliteSchemaOptions): SqliteSchema {
	return buildSqliteSchema(parseSqlite(sql, options));
}
