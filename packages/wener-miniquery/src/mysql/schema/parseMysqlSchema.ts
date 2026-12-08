import { parseMysql } from '../ast/parseMysql';
import { buildMysqlSchema } from './buildMysqlSchema';
import type { MysqlSchema, ParseMysqlSchemaOptions } from './types';

/** Parse a MySQL script and collect its schema declarations. No SQL is executed. */
export function parseMysqlSchema(sql: string, options: ParseMysqlSchemaOptions = {}): MysqlSchema {
	return buildMysqlSchema(parseMysql(sql, options), options);
}
