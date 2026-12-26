import { z } from 'zod';

const wireString = z.string().min(1);

export const OpenAIModelSchema = z.looseObject({
	id: wireString,
	title: wireString.optional(),
	description: z.string().optional(),
	object: z.literal('model'),
	created: z.number().multipleOf(1),
	owned_by: z.string(),
	shutdown_date: z.string().nullish().describe('Announced shutdown date (YYYY-MM-DD), or null if not announced'),
	apis: z.array(z.string()).optional(),
	inputs: z.union([z.array(z.string()), z.looseObject({})]).optional(),
	outputs: z.union([z.array(z.string()), z.looseObject({})]).optional(),
	reasoning: z
		.union([
			z.boolean(),
			z.looseObject({
				effort: z.array(z.string().min(1)).min(1).max(32).optional(),
			}),
		])
		.optional(),
	max_tokens: z.number().multipleOf(1).positive().optional(),
	max_input_tokens: z.number().multipleOf(1).positive().optional(),
	max_output_tokens: z.number().multipleOf(1).positive().optional(),
	thinking_level_map: z.record(z.string(), z.unknown()).optional(),
});

export const OpenAIModelsRequestSchema = z.looseObject({
	limit: z.number().multipleOf(1).min(1).max(10000).optional().describe('Maximum models to return'),
	order: z.enum(['asc', 'desc']).optional().describe('Sort by creation time'),
	after: z.string().min(1).optional().describe('Last model ID from the previous page'),
});

export const OpenAIModelsResponseSchema = z.looseObject({
	object: z.literal('list'),
	data: z.array(OpenAIModelSchema),
	// The current OpenAPI requires all three paging fields; the stable SDK and
	// compatible providers can still return the original object/data-only list.
	first_id: z.string().nullish().describe('First model ID in the page'),
	last_id: z.string().nullish().describe('Last model ID in the page'),
	has_more: z.boolean().optional().describe('Whether another page is available'),
});

export type OpenAIModel = z.infer<typeof OpenAIModelSchema>;
export type OpenAIModelsRequest = z.infer<typeof OpenAIModelsRequestSchema>;
export type OpenAIModelsResponse = z.infer<typeof OpenAIModelsResponseSchema>;
