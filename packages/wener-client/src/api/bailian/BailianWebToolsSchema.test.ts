import { expect, test } from 'vitest';
import { AnthropicWebFetchToolSchema, AnthropicWebSearchToolSchema } from '../anthropic/AnthropicToolsSchema';
import {
	BailianChatWebSearchBodySchema,
	BailianChatWebSearchResultSchema,
	BailianDashScopeWebSearchParametersSchema,
	BailianDashScopeWebSearchResultSchema,
	BailianResponsesWebExtractorCallItemSchema,
	BailianResponsesWebToolCallItemSchema,
	BailianResponsesWebToolOutputItemEventSchema,
	BailianResponsesWebToolSchema,
	BailianResponsesWebToolUsageSchema,
	BailianResponsesWebUsageFieldsSchema,
} from './index';

test('保留百炼请求选项，不填默认值或转换字段类型', () => {
	const parameters = {
		enable_search: true,
		enable_text_image_mixed: false,
		search_options: {
			search_strategy: 'max',
			forced_search: false,
			enable_source: true,
			enable_citation: true,
			citation_format: '[ref_<number>]',
			enable_search_extension: true,
			freshness: 30,
			assigned_site_list: ['example.test'],
			intention_options: { prompt_intervene: null, future_option: 'unchanged' },
			prepend_search_result: true,
		},
	};
	expect(BailianDashScopeWebSearchParametersSchema.parse(parameters)).toStrictEqual(parameters);
	const body = {
		enable_search: true,
		include_tool_usage: false,
		search_options: { search_strategy: 'max', freshness: 7, enable_search_extension: false, future_option: true },
	};
	expect(BailianChatWebSearchBodySchema.parse(body)).toStrictEqual(body);
	expect(BailianChatWebSearchBodySchema.parse({})).toStrictEqual({});
	expect(BailianChatWebSearchBodySchema.parse({ search_options: null })).toStrictEqual({ search_options: null });
	expect(BailianChatWebSearchBodySchema.safeParse({ include_tool_usage: 'true' }).success).toBe(false);
	expect(
		BailianChatWebSearchBodySchema.safeParse({ search_options: { enable_search_extension: 'true' } }).success,
	).toBe(false);
	expect(BailianDashScopeWebSearchParametersSchema.safeParse({ search_options: { freshness: '30' } }).success).toBe(
		false,
	);
});

test('DashScope 来源和计数与 Chat 用量各自留在 wire 上的原位置', () => {
	const source = { index: 1, title: 'Example', url: 'https://example.test', icon: '', site_name: null };
	const dashScope = {
		output: { search_info: { search_results: [source], extra_tool_info: [{ result: 'Example', tool: 'weather' }] } },
		usage: { plugins: { search: { count: 1, strategy: 'max' } } },
	};
	const chat = { usage: { x_tools: { search: { count: 1, strategy: 'max' } }, completion_tokens: 9 } };
	expect(BailianDashScopeWebSearchResultSchema.parse(dashScope)).toStrictEqual(dashScope);
	expect(BailianChatWebSearchResultSchema.parse(chat)).toStrictEqual(chat);
	expect(BailianChatWebSearchResultSchema.parse({ usage: null })).toStrictEqual({ usage: null });
	expect(BailianChatWebSearchResultSchema.safeParse({ usage: { x_tools: { search: { count: '1' } } } }).success).toBe(
		false,
	);
	const empty = { output: { search_info: { search_results: [] } } };
	expect(BailianDashScopeWebSearchResultSchema.parse(empty)).toStrictEqual(empty);
});

test('Responses 声明不自动添加配套工具，Anthropic 声明复用现有 wire schema', () => {
	for (const tool of [{ type: 'web_search' }, { type: 'web_extractor', future_option: null }]) {
		expect(BailianResponsesWebToolSchema.parse(tool)).toStrictEqual(tool);
	}
	expect(BailianResponsesWebToolSchema.safeParse({ type: 'web_search_preview' }).success).toBe(false);
	const webSearch = { type: 'web_search_20250305', name: 'web_search', max_uses: 3 };
	const webFetch = { type: 'web_fetch_20250910', name: 'web_fetch', max_uses: 5 };
	expect(AnthropicWebSearchToolSchema.parse(webSearch)).toStrictEqual(webSearch);
	expect(AnthropicWebFetchToolSchema.parse(webFetch)).toStrictEqual(webFetch);
});

test('Responses 独立搜索项、抽取项和工具计数不归一化', () => {
	const search = {
		type: 'web_search_call',
		id: 'ws_1',
		status: 'completed',
		action: { type: 'search', query: 'Example', sources: [{ type: 'url', url: 'https://example.test' }] },
	};
	const extraction = {
		type: 'web_extractor_call',
		id: 'we_1',
		status: 'completed',
		urls: ['https://example.test'],
		goal: 'Find the title',
		output: 'Example',
	};
	expect(BailianResponsesWebToolCallItemSchema.parse(search)).toStrictEqual(search);
	expect(BailianResponsesWebToolCallItemSchema.parse(extraction)).toStrictEqual(extraction);
	expect(BailianResponsesWebExtractorCallItemSchema.safeParse({ ...extraction, output: {} }).success).toBe(false);
	const openPage = { ...search, action: { type: 'open_page', url: 'https://example.test' } };
	expect(BailianResponsesWebToolCallItemSchema.safeParse(openPage).success).toBe(false);
	const usage = { web_search: { num_requests: 2 }, web_extractor: { num_requests: 1 }, future_tool: null };
	expect(BailianResponsesWebToolUsageSchema.parse(usage)).toStrictEqual(usage);
	expect(BailianResponsesWebToolUsageSchema.parse({})).toStrictEqual({});
});

test('Responses 保留新版 tool_usage 和旧版 usage 的独立计数位置', () => {
	const counts = { web_search: { count: 0 } };
	const legacy = { usage: { x_tools: counts, x_details: [{ plugins: counts, model: 'fixture' }] } };
	const current = { tool_usage: { web_extractor: { num_requests: 1 } }, usage: { total_tokens: 17 } };
	for (const wire of [legacy, current]) expect(BailianResponsesWebUsageFieldsSchema.parse(wire)).toStrictEqual(wire);
	const invalid = { web_search: { count: '1' } };
	for (const usage of [{ x_tools: invalid }, { x_details: [{ plugins: invalid }] }]) {
		expect(BailianResponsesWebUsageFieldsSchema.safeParse({ usage }).success).toBe(false);
	}
});

test('Responses added/done 保留事件索引，added 不填充未出现的 output', () => {
	const item = {
		type: 'web_extractor_call',
		id: 'we_1',
		urls: ['https://example.test'],
		goal: 'Find the title',
		status: 'in_progress',
	};
	const added = { type: 'response.output_item.added', sequence_number: 32, output_index: 3, item };
	const done = {
		type: 'response.output_item.done',
		sequence_number: 33,
		output_index: 3,
		item: { ...item, status: 'completed', output: 'Example' },
		future_event_field: null,
	};
	expect(BailianResponsesWebToolOutputItemEventSchema.parse(added)).toStrictEqual(added);
	expect(BailianResponsesWebToolOutputItemEventSchema.parse(done)).toStrictEqual(done);
	expect(BailianResponsesWebToolOutputItemEventSchema.safeParse({ ...done, output_index: '3' }).success).toBe(false);
	expect(
		BailianResponsesWebToolOutputItemEventSchema.safeParse({ ...done, item: { type: 'message', id: 'msg_1' } }).success,
	).toBe(false);
});
