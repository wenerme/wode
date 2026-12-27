import { z } from 'zod';
import {
	AnthropicContentBlockDeltaEventSchema,
	AnthropicContentBlockStartEventSchema,
} from '../anthropic/AnthropicMessagesSchema';
import { AnthropicServerToolUseContentBlockSchema } from '../anthropic/AnthropicToolContentSchema';
import { webCount, webCounts, webToolKind, webToolType } from './web-tools';

export const DeepSeekMessagesWebToolSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.enum(['web_search_20250305', 'web_search_20260209']),
		name: z.literal('web_search'),
		max_uses: z.number().multipleOf(1).nonnegative().nullish(),
	}),
	z.looseObject({ type: z.literal('deepseek_web_search'), name: z.literal('deepseek_web_search').optional() }),
	z.looseObject({ type: z.literal('deepseek_read_url'), name: z.literal('deepseek_read_url').optional() }),
]);

/** Known input views; the server_tool_use wire reference allows arbitrary JSON input. */
export const DeepSeekMessagesWebInputSchema = z.discriminatedUnion('action', [
	z.looseObject({ action: z.literal('search'), queries: z.array(z.string()) }),
	z.looseObject({ action: z.enum(['open_page', 'read_link']), url: z.string() }),
	z.looseObject({ action: z.literal('find_in_page'), url: z.string(), pattern: z.string() }),
]);

export const DeepSeekMessagesServerToolUseBlockSchema = AnthropicServerToolUseContentBlockSchema.extend({
	name: z.enum([...webToolType.options, 'web_search', 'web_fetch']),
	input: z.json(),
	caller: z.looseObject({ type: z.literal('direct') }),
	kind: webToolKind.optional(),
});

const searchResult = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('web_search_result'),
		title: z.string(),
		url: z.string(),
		encrypted_content: z.string(),
		page_age: z.string().nullish(),
		snippet: z.string().nullish(),
		site_name: z.string().nullish(),
		site_icon: z.string().nullish(),
		image_url: z.string().optional(),
	}),
	z.looseObject({
		type: z.literal('web_search_tool_result_error'),
		error_code: z.enum([
			'invalid_tool_input',
			'unavailable',
			'max_uses_exceeded',
			'too_many_requests',
			'query_too_long',
			'request_too_large',
		]),
	}),
]);

export const DeepSeekMessagesWebSearchResultBlockSchema = z.looseObject({
	type: z.literal('web_search_tool_result'),
	tool_use_id: z.string(),
	content: z.array(searchResult),
	kind: webToolKind.optional(),
});

const fetchResult = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('web_fetch_result'),
		url: z.string(),
		content: z.looseObject({
			type: z.literal('document').optional(),
			source: z
				.looseObject({
					type: z.literal('text').optional(),
					media_type: z.literal('text/plain').optional(),
					data: z.string().optional(),
				})
				.optional(),
			title: z.string().nullish(),
		}),
		published_at: z.string().nullish(),
	}),
	z.looseObject({
		type: z.literal('web_fetch_tool_result_error'),
		error_code: z.enum(['url_not_accessible', 'url_not_allowed', 'unavailable']),
	}),
]);

export const DeepSeekMessagesWebFetchResultBlockSchema = z.looseObject({
	type: z.literal('web_fetch_tool_result'),
	tool_use_id: z.string(),
	content: fetchResult,
	kind: webToolKind.optional(),
	signature: z.string().optional().describe('Opaque page replay value; forward unchanged'),
});

export const DeepSeekMessagesWebBlockSchema = z.discriminatedUnion('type', [
	DeepSeekMessagesServerToolUseBlockSchema,
	DeepSeekMessagesWebSearchResultBlockSchema,
	DeepSeekMessagesWebFetchResultBlockSchema,
]);

/** History accepts an omitted caller. The output and content_block_start contracts still require it. */
export const DeepSeekMessagesWebHistoryBlockSchema = z.discriminatedUnion('type', [
	DeepSeekMessagesServerToolUseBlockSchema.partial({ caller: true }),
	DeepSeekMessagesWebSearchResultBlockSchema,
	DeepSeekMessagesWebFetchResultBlockSchema,
]);

export const DeepSeekMessagesWebCitationSchema = z.looseObject({
	type: z.literal('web_search_result_location'),
	url: z.string(),
	title: z.string().nullish(),
	encrypted_index: z.string().optional(),
	cited_text: z.string().optional(),
});

export const DeepSeekMessagesWebStreamEventSchema = z.discriminatedUnion('type', [
	AnthropicContentBlockStartEventSchema.extend({ content_block: DeepSeekMessagesWebBlockSchema }),
	AnthropicContentBlockDeltaEventSchema.extend({
		delta: z.looseObject({ type: z.literal('citations_delta'), citation: DeepSeekMessagesWebCitationSchema }),
	}),
]);

export const DeepSeekMessagesWebUsageFieldsSchema = z.looseObject({
	server_tool_use: webCounts
		.partial({ tool_fetch: true })
		.extend({
			web_search_requests: webCount,
			web_fetch_requests: webCount.optional(),
		})
		.optional(),
});

export type DeepSeekMessagesWebTool = z.infer<typeof DeepSeekMessagesWebToolSchema>;
export type DeepSeekMessagesWebInput = z.infer<typeof DeepSeekMessagesWebInputSchema>;
export type DeepSeekMessagesServerToolUseBlock = z.infer<typeof DeepSeekMessagesServerToolUseBlockSchema>;
export type DeepSeekMessagesWebSearchResultBlock = z.infer<typeof DeepSeekMessagesWebSearchResultBlockSchema>;
export type DeepSeekMessagesWebFetchResultBlock = z.infer<typeof DeepSeekMessagesWebFetchResultBlockSchema>;
export type DeepSeekMessagesWebBlock = z.infer<typeof DeepSeekMessagesWebBlockSchema>;
export type DeepSeekMessagesWebHistoryBlock = z.infer<typeof DeepSeekMessagesWebHistoryBlockSchema>;
export type DeepSeekMessagesWebCitation = z.infer<typeof DeepSeekMessagesWebCitationSchema>;
export type DeepSeekMessagesWebStreamEvent = z.infer<typeof DeepSeekMessagesWebStreamEventSchema>;
export type DeepSeekMessagesWebUsageFields = z.infer<typeof DeepSeekMessagesWebUsageFieldsSchema>;
