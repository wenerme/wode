import { z } from 'zod';
import { OpenAIResponseWebSearchCallItemSchema } from '../openai/responses/OpenAIResponsesWebSearchSchema';

export const BailianResponsesWebSearchToolSchema = z.looseObject({ type: z.literal('web_search') });

/** The request must also enable `web_search`; this leaf does not enforce or add companion tools. */
export const BailianResponsesWebExtractorToolSchema = z.looseObject({ type: z.literal('web_extractor') });

export const BailianResponsesWebToolSchema = z.discriminatedUnion('type', [
	BailianResponsesWebSearchToolSchema,
	BailianResponsesWebExtractorToolSchema,
]);

const toolCounter = z.looseObject({ num_requests: z.number().multipleOf(1).optional() });

/** The top-level `tool_usage` value, separate from token `usage`. */
export const BailianResponsesWebToolUsageSchema = z.looseObject({
	web_search: toolCounter.optional(),
	web_extractor: toolCounter.optional(),
});

const webSearchCounts = z.looseObject({
	web_search: z.looseObject({ count: z.number().multipleOf(1).optional() }).optional(),
});

/** Responses billing fields. Keep the legacy per-model and aggregate counters at their original locations. */
export const BailianResponsesWebUsageFieldsSchema = z.looseObject({
	tool_usage: BailianResponsesWebToolUsageSchema.optional(),
	usage: z
		.looseObject({
			x_tools: webSearchCounts.optional(),
			x_details: z.array(z.looseObject({ plugins: webSearchCounts.optional() })).optional(),
		})
		.nullish(),
});

// Bailian documents only the `search` action, not OpenAI's open_page or find_in_page.
export const BailianResponsesWebSearchCallItemSchema = OpenAIResponseWebSearchCallItemSchema.extend({
	action: z.looseObject({
		type: z.literal('search'),
		query: z.string().optional(),
		sources: z.array(z.looseObject({ type: z.string(), url: z.string() })).optional(),
	}),
});

export const BailianResponsesWebExtractorCallItemSchema = z.looseObject({
	type: z.literal('web_extractor_call'),
	id: z.string(),
	status: z.string(),
	urls: z.array(z.string()).nullish(),
	goal: z.string().optional(),
	output: z.string().optional(),
});

export const BailianResponsesWebToolCallItemSchema = z.discriminatedUnion('type', [
	BailianResponsesWebSearchCallItemSchema,
	BailianResponsesWebExtractorCallItemSchema,
]);

/** Only the added/done events whose items are web tool calls. */
export const BailianResponsesWebToolOutputItemEventSchema = z.looseObject({
	type: z.enum(['response.output_item.added', 'response.output_item.done']),
	sequence_number: z.number().multipleOf(1),
	output_index: z.number().multipleOf(1),
	item: BailianResponsesWebToolCallItemSchema,
});

export type BailianResponsesWebSearchTool = z.infer<typeof BailianResponsesWebSearchToolSchema>;
export type BailianResponsesWebExtractorTool = z.infer<typeof BailianResponsesWebExtractorToolSchema>;
export type BailianResponsesWebTool = z.infer<typeof BailianResponsesWebToolSchema>;
export type BailianResponsesWebToolUsage = z.infer<typeof BailianResponsesWebToolUsageSchema>;
export type BailianResponsesWebUsageFields = z.infer<typeof BailianResponsesWebUsageFieldsSchema>;
export type BailianResponsesWebSearchCallItem = z.infer<typeof BailianResponsesWebSearchCallItemSchema>;
export type BailianResponsesWebExtractorCallItem = z.infer<typeof BailianResponsesWebExtractorCallItemSchema>;
export type BailianResponsesWebToolCallItem = z.infer<typeof BailianResponsesWebToolCallItemSchema>;
export type BailianResponsesWebToolOutputItemEvent = z.infer<typeof BailianResponsesWebToolOutputItemEventSchema>;
