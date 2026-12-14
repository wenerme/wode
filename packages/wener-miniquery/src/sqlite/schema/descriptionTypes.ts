import type { DescribeSchemaOptions, SchemaDescription } from '../../schema/types';
import type { SqliteSchemaResolution, SqliteSchemaResolutionDiagnostic } from './resolve';

export type DescribeSqliteSchemaOptions = DescribeSchemaOptions<SqliteSchemaResolution>;
export type SqliteSchemaDescription = SchemaDescription<SqliteSchemaResolutionDiagnostic>;
