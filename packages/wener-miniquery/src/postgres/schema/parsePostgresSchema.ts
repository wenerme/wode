import { parsePostgres } from '../parsePostgres';
import { buildPostgresSchema } from './buildPostgresSchema';
import type { ParsePostgresSchemaOptions, PostgresSchema } from './types';

/** Parse a PostgreSQL script and build its DDL catalog. Parser errors are propagated. */
export function parsePostgresSchema(sql: string, options: ParsePostgresSchemaOptions = {}): PostgresSchema {
	return buildPostgresSchema(parsePostgres(sql, options), options);
}
