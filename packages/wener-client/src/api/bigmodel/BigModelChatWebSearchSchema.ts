import { z } from 'zod';
import { BigModelWebSearchResultSchema, searchOptions } from './BigModelWebSearchSchema';

/** Web search tool declaration for Chat Completions tools[]. */
export const BigModelChatWebSearchToolSchema = z.looseObject({
	type: z.literal('web_search'),
	web_search: searchOptions.safeExtend({
		enable: z.boolean().optional(),
		search_query: z.string().optional(),
		search_intent: z.string().optional(),
		result_sequence: z.enum(['before', 'after']).optional(),
		search_result: z.boolean().optional(),
		require_search: z.boolean().optional(),
		search_prompt: z.string().optional(),
	}),
});

/**
 * Top-level source field next to choices, not a chat response or chunk envelope.
 * ChatCompletionChunk does not specify this field or when it appears in a stream.
 */
export const BigModelChatWebSearchFieldsSchema = z.looseObject({
	web_search: z.array(BigModelWebSearchResultSchema).optional(),
});

export type BigModelChatWebSearchTool = z.infer<typeof BigModelChatWebSearchToolSchema>;
export type BigModelChatWebSearchFields = z.infer<typeof BigModelChatWebSearchFieldsSchema>;
