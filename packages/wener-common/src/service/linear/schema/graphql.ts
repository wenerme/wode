import { LinearDryRunField } from '@wener/client/linear';
import { z } from 'zod/v4';
import { linearInputSchema, previewable } from '../contract/meta';

export const LinearExecuteReadGraphqlInputSchema = z.object({
	query: z.string().trim().min(1).max(100_000),
	variables: z.record(z.string(), z.json()).optional(),
	operationName: z.string().trim().min(1).max(256).optional(),
	dryRun: LinearDryRunField,
});

export const LinearExecuteWriteGraphqlInputSchema = z.object({
	query: z.string().trim().min(1).max(100_000),
	variables: z.record(z.string(), z.json()).optional(),
	operationName: z.string().trim().min(1).max(256).optional(),
	dryRun: LinearDryRunField,
});

export const LinearIntrospectSchemaInputSchema = z.object({
	typeName: z.string().trim().min(1).max(256).optional(),
});

export const LinearGraphqlOutputSchema = z.looseObject({
	data: z.record(z.string(), z.unknown()),
});

export const LinearIntrospectSchemaOutputSchema = z.looseObject({
	schema: z.record(z.string(), z.unknown()).optional(),
	type: z.record(z.string(), z.unknown()).optional(),
});

export type LinearExecuteReadGraphqlInput = z.input<typeof LinearExecuteReadGraphqlInputSchema>;
export type LinearExecuteWriteGraphqlInput = z.input<typeof LinearExecuteWriteGraphqlInputSchema>;
export type LinearIntrospectSchemaInput = z.input<typeof LinearIntrospectSchemaInputSchema>;
export type LinearGraphqlOutput = z.output<typeof LinearGraphqlOutputSchema>;
export type LinearIntrospectSchemaOutput = z.output<typeof LinearIntrospectSchemaOutputSchema>;

export const LinearGraphqlMethodInputs = {
	executeReadGraphql: linearInputSchema(LinearExecuteReadGraphqlInputSchema),
	executeWriteGraphql: linearInputSchema(LinearExecuteWriteGraphqlInputSchema),
	introspectSchema: linearInputSchema(LinearIntrospectSchemaInputSchema.default({})),
};

export const LinearGraphqlMethodOutputs = {
	executeReadGraphql: previewable(LinearGraphqlOutputSchema),
	executeWriteGraphql: previewable(LinearGraphqlOutputSchema),
	introspectSchema: LinearIntrospectSchemaOutputSchema,
};
