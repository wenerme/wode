import type { DescribeSchemaOptions, SchemaDescription } from '../../schema/types';
import type { PostgresSchemaResolution, PostgresSchemaResolutionDiagnostic } from './types';

export type DescribePostgresSchemaOptions = DescribeSchemaOptions<PostgresSchemaResolution>;
export type {
	SchemaColumnDescription as PostgresSchemaColumnDescription,
	SchemaObjectDescription as PostgresSchemaObjectDescription,
} from '../../schema/types';

/** A PostgreSQL declaration view with its original resolution diagnostics. */
export interface PostgresSchemaDescription extends SchemaDescription<PostgresSchemaResolutionDiagnostic> {
	/** Explicit database context, also shown as `catalog` on objects placed in that database. */
	database?: string;
}
