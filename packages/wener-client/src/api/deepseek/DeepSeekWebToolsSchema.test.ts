import { describe, expect, it } from 'vitest';
import {
	DeepSeekChatServerToolEventSchema,
	DeepSeekChatWebMessageFieldsSchema,
	DeepSeekChatWebToolSchema,
	DeepSeekChatWebUsageFieldsSchema,
	DeepSeekMessagesServerToolUseBlockSchema,
	DeepSeekMessagesWebFetchResultBlockSchema,
	DeepSeekMessagesWebHistoryBlockSchema,
	DeepSeekMessagesWebInputSchema,
	DeepSeekMessagesWebSearchResultBlockSchema,
	DeepSeekMessagesWebStreamEventSchema,
	DeepSeekMessagesWebToolSchema,
	DeepSeekMessagesWebUsageFieldsSchema,
	DeepSeekResponsesWebStreamEventSchema,
	DeepSeekResponsesWebToolSchema,
	DeepSeekResponsesWebUsageFieldsSchema,
	DeepSeekWebFetchRequestSchema,
	DeepSeekWebFetchResponseSchema,
	DeepSeekWebSearchRequestSchema,
	DeepSeekWebSearchResponseSchema,
} from './index';

describe('DeepSeek standalone web endpoints', () => {
	it('preserves the request, optional null, unknown fields and Unicode query without injecting defaults', () => {
		const minimal = { query: '  docs site:example.test  ' };
		expect(DeepSeekWebSearchRequestSchema.parse(minimal)).toStrictEqual(minimal);
		const request = { query: '🌐'.repeat(10_000), ori_question: null, need_content: false, vendor_data: { x: null } };
		expect(DeepSeekWebSearchRequestSchema.parse(request)).toStrictEqual(request);
		expect(DeepSeekWebSearchRequestSchema.safeParse({ query: `${request.query}🌐` }).success).toBe(false);
		for (const bad of [{ text_query: 'docs' }, { query: ' \n\t' }, { query: 'docs', count: 1.5 }]) {
			expect(DeepSeekWebSearchRequestSchema.safeParse(bad).success).toBe(false);
		}
	});

	it('keeps null, the empty string and the unknown-authority sentinel distinct', () => {
		const result = {
			rerank_score: 2.4,
			title: 'Example',
			url: 'https://example.test/',
			snippet: '',
			summary: '',
			content: '',
			site_name: null,
			site_icon: null,
			date: null,
			authority: -1,
			future: [1, null],
		};
		const wire = { results: [result] };
		expect(DeepSeekWebSearchResponseSchema.parse(wire)).toStrictEqual(wire);
		const dated = { results: [{ ...result, date: '2026-06-01T00:00:00+00:00' }] };
		expect(DeepSeekWebSearchResponseSchema.parse(dated)).toStrictEqual(dated);
		expect(DeepSeekWebSearchResponseSchema.safeParse({ results: [{ ...result, date: 'yesterday' }] }).success).toBe(
			false,
		);
		expect(DeepSeekWebSearchResponseSchema.parse({ results: [] })).toStrictEqual({ results: [] });
		expect(DeepSeekWebSearchResponseSchema.safeParse({ results: [{ ...result, site_name: undefined }] }).success).toBe(
			false,
		);
	});

	it('keeps the fetch URL verbatim and does not substitute Kimi’s markdown field for content', () => {
		const body = { url: 'HTTPS://Example.Test:443/a?b=%2f#top' };
		expect(DeepSeekWebFetchRequestSchema.parse(body)).toStrictEqual(body);
		for (const url of [
			'file:///tmp/test',
			'https://',
			'https:/test',
			'https:///test',
			' https://example.test/',
			'https://user@example.test/',
		]) {
			expect(DeepSeekWebFetchRequestSchema.safeParse({ url }).success).toBe(false);
		}
		const result = { title: '', content: '# Page\n', ext: null };
		expect(DeepSeekWebFetchResponseSchema.parse(result)).toStrictEqual(result);
		expect(DeepSeekWebFetchResponseSchema.safeParse({ title: '', markdown: '# Page\n' }).success).toBe(false);
	});
});

describe('DeepSeek model web tool fragments', () => {
	it('keeps the Chat progress payload separate from replayable tool calls', () => {
		const tool = { type: 'deepseek_read_url' };
		expect(DeepSeekChatWebToolSchema.parse(tool)).toStrictEqual(tool);
		const message = {
			server_tool_calls: [
				{
					index: 0,
					reasoning_content: '',
					calls: [
						{
							index: 0,
							id: 'read-0',
							type: 'deepseek_read_url',
							kind: 'read_link',
							action: { type: 'read_link', url: 'https://example.test/' },
							status: 'completed',
							page: { url: 'https://example.test/', title: null },
							signature: 'opaque-fixture',
						},
					],
				},
			],
		};
		expect(DeepSeekChatWebMessageFieldsSchema.parse(message)).toStrictEqual(message);
		const event = { type: 'call_started', step: 0, call: { action: { type: 'search', queries: ['x'] }, future: null } };
		expect(DeepSeekChatServerToolEventSchema.parse(event)).toStrictEqual(event);
		expect(DeepSeekChatServerToolEventSchema.safeParse({ type: 'call_started', step: 0 }).success).toBe(false);
	});

	it('keeps Messages native kinds, error arrays, published_at and the opaque read_link signature', () => {
		const tool = { type: 'deepseek_web_search' };
		expect(DeepSeekMessagesWebToolSchema.parse(tool)).toStrictEqual(tool);
		const compatible = { type: 'web_search_20250305', name: 'web_search', max_uses: null };
		expect(DeepSeekMessagesWebToolSchema.parse(compatible)).toStrictEqual(compatible);
		expect(DeepSeekMessagesWebToolSchema.safeParse({ ...compatible, max_uses: -1 }).success).toBe(false);
		expect(DeepSeekMessagesWebToolSchema.safeParse({ ...tool, name: 'deepseek_read_url' }).success).toBe(false);
		const input = { action: 'search', queries: [], future: { x: 1 } };
		expect(DeepSeekMessagesWebInputSchema.parse(input)).toStrictEqual(input);
		const call = {
			type: 'server_tool_use',
			id: 'search-0',
			name: 'deepseek_web_search',
			input,
			caller: { type: 'direct' },
			kind: 'image_search',
		};
		expect(DeepSeekMessagesServerToolUseBlockSchema.parse(call)).toStrictEqual(call);
		const error = {
			type: 'web_search_tool_result',
			tool_use_id: 'search-0',
			content: [{ type: 'web_search_tool_result_error', error_code: 'unavailable' }],
		};
		expect(DeepSeekMessagesWebSearchResultBlockSchema.parse(error)).toStrictEqual(error);
		expect(DeepSeekMessagesWebSearchResultBlockSchema.safeParse({ ...error, content: error.content[0] }).success).toBe(
			false,
		);
		const result = {
			type: 'web_fetch_tool_result',
			tool_use_id: 'read-0',
			kind: 'read_link',
			signature: 'opaque-fixture',
			content: { type: 'web_fetch_result', url: 'https://example.test/', content: { title: null }, published_at: null },
		};
		expect(DeepSeekMessagesWebFetchResultBlockSchema.parse(result)).toStrictEqual(result);
		const start = { type: 'content_block_start', index: 0, content_block: result };
		expect(DeepSeekMessagesWebStreamEventSchema.parse(start)).toStrictEqual(start);
	});

	it('allows an omitted caller only for replay, not for streamed or non-streamed output blocks', () => {
		const history = { type: 'server_tool_use', id: 's1', name: 'deepseek_read_url', input: { action: 'read_link' } };
		expect(DeepSeekMessagesWebHistoryBlockSchema.parse(history)).toStrictEqual(history);
		expect(DeepSeekMessagesServerToolUseBlockSchema.safeParse(history).success).toBe(false);
		const start = { type: 'content_block_start', index: 0, content_block: history };
		expect(DeepSeekMessagesWebStreamEventSchema.safeParse(start).success).toBe(false);
		expect(DeepSeekMessagesWebHistoryBlockSchema.safeParse({ ...history, caller: null }).success).toBe(false);
	});

	it('retains flat Responses citations, including an unknown title and native Unicode offsets', () => {
		const annotation = { type: 'url_citation', url: 'https://example.test/', title: '', start_index: 1, end_index: 2 };
		const event = { type: 'response.output_text.annotation.added', sequence_number: 3, annotation, extra: null };
		expect(DeepSeekResponsesWebStreamEventSchema.parse(event)).toStrictEqual(event);
		expect(
			DeepSeekResponsesWebStreamEventSchema.safeParse({ ...event, annotation: { ...annotation, url: 1 } }).success,
		).toBe(false);
	});

	it('preserves Responses sources inside action and associates progress with the output item', () => {
		const tool = { type: 'web_search' };
		expect(DeepSeekResponsesWebToolSchema.parse(tool)).toStrictEqual(tool);
		const event = {
			type: 'response.output_item.done',
			sequence_number: 1,
			output_index: 0,
			item: {
				type: 'web_search_call',
				id: 'search-0',
				status: 'completed',
				kind: 'deep_image_search',
				action: {
					type: 'search',
					queries: [],
					sources: [{ type: 'url', url: 'https://example.test/', title: null, future_source: true }],
				},
			},
		};
		expect(DeepSeekResponsesWebStreamEventSchema.parse(event)).toStrictEqual(event);
		expect(DeepSeekResponsesWebStreamEventSchema.safeParse({ ...event, item: { type: 'function_call' } }).success).toBe(
			false,
		);
		const progress = {
			type: 'response.web_search_call.searching',
			sequence_number: 2,
			output_index: 0,
			item_id: 'search-0',
		};
		expect(DeepSeekResponsesWebStreamEventSchema.parse(progress)).toStrictEqual(progress);
	});

	it('distinguishes partial Chat counters from Responses and Messages usage requirements', () => {
		const chat = { server_tool_use: { tool_search: 0, tool_image_search: 1 } };
		const responses = { server_tool_use: { tool_search: 0, tool_fetch: 1 } };
		const messages = { server_tool_use: { tool_search: 0, web_search_requests: 1 } };
		expect(DeepSeekChatWebUsageFieldsSchema.parse(chat)).toStrictEqual(chat);
		expect(DeepSeekResponsesWebUsageFieldsSchema.parse(responses)).toStrictEqual(responses);
		expect(DeepSeekMessagesWebUsageFieldsSchema.parse(messages)).toStrictEqual(messages);
		expect(DeepSeekMessagesWebUsageFieldsSchema.parse({})).toStrictEqual({});
		expect(DeepSeekResponsesWebUsageFieldsSchema.safeParse(messages).success).toBe(false);
		expect(DeepSeekMessagesWebUsageFieldsSchema.safeParse(responses).success).toBe(false);
		expect(DeepSeekChatWebUsageFieldsSchema.safeParse({ server_tool_use: { tool_fetch: -1 } }).success).toBe(false);
	});
});

it('standalone Search preserves query and explicit false without copying the Kimi wire', () => {
	for (const input of [
		{ query: '  cats  ' },
		{ query: '🌐'.repeat(10_000), ori_question: null, need_content: false, extra: null },
	]) {
		expect(DeepSeekWebSearchRequestSchema.parse(input)).toStrictEqual(input);
	}
	for (const invalid of [
		{ text_query: 'cats' },
		{ query: ' ' },
		{ query: '🌐'.repeat(10_001) },
		{ query: 'cats', count: 1.5 },
	]) {
		expect(DeepSeekWebSearchRequestSchema.safeParse(invalid).success).toBe(false);
	}
});

it('standalone Search result distinguishes null, empty strings, and authority sentinel', () => {
	const result = {
		rerank_score: 2.4,
		title: 'Cats',
		url: 'https://example.test/',
		snippet: '',
		summary: '',
		content: '',
		site_name: null,
		site_icon: null,
		date: null,
		authority: -1,
		future: null,
	};
	for (const date of [null, '2026-06-01T00:00:00+00:00']) {
		const wire = { results: [{ ...result, date }] };
		expect(DeepSeekWebSearchResponseSchema.parse(wire)).toStrictEqual(wire);
	}
	const invalid = { results: [{ ...result, date: 'yesterday' }] };
	expect(DeepSeekWebSearchResponseSchema.safeParse(invalid).success).toBe(false);
});

it('standalone Fetch retains the original URL and distinct Markdown content', () => {
	const wire = { url: 'HTTPS://Example.Test:443/a?b=%2f#top' };
	expect(DeepSeekWebFetchRequestSchema.parse(wire)).toStrictEqual(wire);
	for (const url of [
		'file:///tmp/test',
		'https:///example.test',
		' https://example.test',
		'https://user@example.test/',
	]) {
		expect(DeepSeekWebFetchRequestSchema.safeParse({ url }).success).toBe(false);
	}
	const result = { title: '', content: '# Page\n', extra: null };
	expect(DeepSeekWebFetchResponseSchema.parse(result)).toStrictEqual(result);
	expect(DeepSeekWebFetchResponseSchema.safeParse({ title: '', markdown: '# Page\n' }).success).toBe(false);
});
