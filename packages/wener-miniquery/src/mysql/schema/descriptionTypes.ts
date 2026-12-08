import type { DescribeSchemaOptions, SchemaDescription } from '../../schema/types';
import type { MysqlSchemaResolution, MysqlSchemaResolutionDiagnostic } from './resolve';

export type DescribeMysqlSchemaOptions = DescribeSchemaOptions<MysqlSchemaResolution>;
export type MysqlSchemaDescription = SchemaDescription<MysqlSchemaResolutionDiagnostic>;
