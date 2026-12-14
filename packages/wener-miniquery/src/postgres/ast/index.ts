export type {
	PostgresCreateFunction,
	PostgresFunctionColumnType,
	PostgresFunctionParameter,
	PostgresObjectDdl,
	PostgresObjectDdlNode,
} from '../ddl/object';
export type { PostgresTableDdl, PostgresTableDdlNode } from '../ddl/table';
export type * from '../types';
export { visitPostgres } from '../visitPostgres';
