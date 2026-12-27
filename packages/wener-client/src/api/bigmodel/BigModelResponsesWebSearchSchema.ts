import { z } from 'zod';

/** Responses tools[] declares only type; Chat options are not part of this shape. */
export const BigModelResponsesWebSearchToolSchema = z.looseObject({
	type: z.literal('web_search'),
});

/** Responses output[] web search item. The spec does not require output properties. */
export const BigModelResponsesWebSearchCallSchema = z.looseObject({
	type: z.literal('web_search_call').optional(),
	status: z.string().optional(),
	id: z.string().optional(),
	action: z
		.looseObject({
			type: z.literal('search').optional(),
			queries: z.array(z.string()).optional(),
			source: z.array(z.string()).optional(),
		})
		.optional(),
	result: z.array(z.looseObject({})).optional(),
});

const eventPosition = {
	sequence_number: z.number().int().optional(),
	output_index: z.number().int().optional(),
};

/** Responses SSE data for the documented search progress events. */
export const BigModelResponsesWebSearchEventSchema = z.looseObject({
	type: z
		.enum([
			'response.web_search_call.in_progress',
			'response.web_search_call.searching',
			'response.web_search_call.completed',
		])
		.optional(),
	...eventPosition,
	item_id: z.string().optional(),
});

/** Responses output item added/done SSE data, projected to web search items only. */
export const BigModelResponsesWebSearchItemEventSchema = z.looseObject({
	type: z.enum(['response.output_item.added', 'response.output_item.done']).optional(),
	...eventPosition,
	item: BigModelResponsesWebSearchCallSchema.optional(),
});

export type BigModelResponsesWebSearchTool = z.infer<typeof BigModelResponsesWebSearchToolSchema>;
export type BigModelResponsesWebSearchCall = z.infer<typeof BigModelResponsesWebSearchCallSchema>;
export type BigModelResponsesWebSearchEvent = z.infer<typeof BigModelResponsesWebSearchEventSchema>;
export type BigModelResponsesWebSearchItemEvent = z.infer<typeof BigModelResponsesWebSearchItemEventSchema>;
