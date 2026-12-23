import { describe, expect, test } from 'vitest';
import {
	AnthropicBetaIncompleteContentBlockSchema,
	AnthropicBetaResumptionParamSchema,
	AnthropicBetaStopDetailsSchema,
} from './AnthropicBetaResumptionSchema';
import {
	AnthropicContainerUploadContentBlockSchema,
	AnthropicContainerUploadParamSchema,
	AnthropicContentBlockDeltaEventSchema,
	AnthropicContentBlockStopEventSchema,
	AnthropicImageContentBlockSchema,
	AnthropicMessagesCountTokensRequestSchema,
	AnthropicMessagesCountTokensResponseSchema,
	AnthropicMessagesRequestSchema,
	AnthropicMessagesResponseSchema,
	AnthropicMessagesStreamEventSchema,
} from './AnthropicMessagesSchema';
import {
	AnthropicBetaMcpToolResultBlockSchema,
	AnthropicBetaMcpToolResultParamSchema,
	AnthropicOutputToolUseContentBlockSchema,
	AnthropicServerToolResultContentBlockSchema,
	AnthropicServerToolResultParamSchema,
	AnthropicServerToolUseContentBlockSchema,
	AnthropicServerToolUseParamSchema,
	AnthropicToolResultContentBlockSchema,
	AnthropicToolUseContentBlockSchema,
} from './AnthropicToolContentSchema';
import {
	AnthropicClientToolSchema,
	AnthropicCustomToolSchema,
	AnthropicKnownToolSchema,
	AnthropicServerToolSchema,
	AnthropicWaitToolSchema,
} from './AnthropicToolsSchema';

describe('Anthropic Messages schemas', () => {
	test('preserves the file reference in container upload blocks and SSE', () => {
		const block = { type: 'container_upload', file_id: 'file-1', extension: { keep: null } };
		const input = { ...block, cache_control: null };
		const request = { model: 'claude', max_tokens: 8, messages: [{ role: 'user', content: [input] }] };
		expect(AnthropicMessagesRequestSchema.parse(request)).toStrictEqual(request);
		expect(AnthropicContainerUploadParamSchema.parse(input)).toStrictEqual(input);
		expect(AnthropicContainerUploadContentBlockSchema.parse(block)).toStrictEqual(block);
		const frame = { type: 'content_block_start', index: 1, content_block: block };
		expect(AnthropicMessagesStreamEventSchema.parse(frame)).toStrictEqual(frame);
		expect(AnthropicContainerUploadContentBlockSchema.safeParse({ type: 'container_upload' }).success).toBe(false);
	});

	test('preserves beta MCP image results in history, responses and SSE', () => {
		const image = {
			type: 'image',
			source: { type: 'base64', media_type: 'image/png', data: 'AA==', providerField: null },
		};
		const base = { type: 'mcp_tool_result', tool_use_id: 'tool-1' };
		const block = { ...base, is_error: false, content: [{ type: 'text', text: 'result', citations: null }, image] };
		const history = {
			...base,
			cache_control: null,
			content: [{ ...image, transformations: { oversized_image: 'error' } }],
		};
		expect(AnthropicBetaMcpToolResultBlockSchema.parse(block)).toStrictEqual(block);
		expect(AnthropicBetaMcpToolResultParamSchema.parse(history)).toStrictEqual(history);
		expect(AnthropicBetaMcpToolResultParamSchema.parse(base)).toStrictEqual(base);
		expect(AnthropicBetaMcpToolResultBlockSchema.safeParse(history).success).toBe(false);
		const urlImage = { type: 'image', source: { type: 'url', url: 'https://example.test/image.png' } };
		expect(AnthropicBetaMcpToolResultBlockSchema.safeParse({ ...block, content: [urlImage] }).success).toBe(false);
		const request = { model: 'claude', messages: [{ role: 'assistant', content: [history] }] };
		expect(AnthropicMessagesCountTokensRequestSchema.parse(request)).toStrictEqual(request);
		expect(AnthropicMessagesRequestSchema.parse({ ...request, max_tokens: 16 })).toStrictEqual({
			...request,
			max_tokens: 16,
		});
		const response = {
			id: 'msg',
			type: 'message',
			role: 'assistant',
			model: 'claude',
			content: [block],
			stop_reason: 'end_turn',
			stop_sequence: null,
			usage: { input_tokens: 1, output_tokens: 2 },
		};
		expect(AnthropicMessagesResponseSchema.parse(response)).toStrictEqual(response);
		const future = { ...block, content: [{ type: 'provider_result', value: null }] };
		for (const content_block of [block, future]) {
			const frame = { type: 'content_block_start', index: 0, content_block };
			expect(AnthropicMessagesStreamEventSchema.parse(frame)).toStrictEqual(frame);
		}
	});

	test('数值保留整数语义但不承担 provider 下界校验', () => {
		const request = { model: 'm', messages: [], max_tokens: -1 };
		expect(AnthropicMessagesRequestSchema.parse(request)).toStrictEqual(request);
		for (const max_tokens of [1.5, Number.POSITIVE_INFINITY]) {
			expect(AnthropicMessagesRequestSchema.safeParse({ ...request, max_tokens }).success).toBe(false);
		}
	});

	test('已知内容块不完整时保留扩展字段，并接受未知角色和服务等级', () => {
		const request = {
			model: 'm',
			max_tokens: 0,
			messages: [{ role: 'provider-role', content: [{ type: 'text', extension: { keep: true } }] }],
			service_tier: 'provider-tier',
		};
		expect(AnthropicMessagesRequestSchema.parse(request)).toStrictEqual(request);

		const event = { type: 'message_delta', extension: { keep: true } };
		expect(AnthropicMessagesStreamEventSchema.parse(event)).toStrictEqual(event);
	});

	test('解析多模态、tool和扩展请求字段', () => {
		const request = AnthropicMessagesRequestSchema.parse({
			model: 'claude-public',
			max_tokens: 1024,
			messages: [
				{
					role: 'user',
					content: [
						{ type: 'text', text: 'describe' },
						{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AA==' } },
					],
				},
			],
			tools: [{ name: 'lookup', input_schema: { type: 'object' } }],
			thinking: { type: 'enabled', budget_tokens: 256 },
		});

		expect(request).toMatchObject({ model: 'claude-public', max_tokens: 1024 });
	});

	test('accepts file-backed images as typed message blocks', () => {
		const image = { type: 'image', source: { type: 'file', file_id: 'file_1', provider_option: true } };
		expect(AnthropicImageContentBlockSchema.parse(image)).toStrictEqual(image);
		expect(AnthropicImageContentBlockSchema.safeParse({ ...image, source: { type: 'file' } }).success).toBe(false);
	});

	test('解析非流响应和usage分段stream events', () => {
		expect(
			AnthropicMessagesResponseSchema.parse({
				id: 'msg-1',
				container: null,
				type: 'message',
				role: 'assistant',
				content: [{ type: 'text', text: 'done' }],
				model: 'claude-private',
				stop_reason: 'end_turn',
				stop_details: null,
				stop_sequence: null,
				usage: {
					input_tokens: -8,
					output_tokens: -5,
					cache_creation_input_tokens: null,
					cache_read_input_tokens: 2,
					cache_creation: null,
					inference_geo: null,
					output_tokens_details: null,
					server_tool_use: null,
					service_tier: 'provider-tier',
				},
			}),
		).toMatchObject({ usage: { input_tokens: -8, output_tokens: -5, service_tier: 'provider-tier' } });

		expect(
			AnthropicMessagesStreamEventSchema.parse({
				type: 'message_delta',
				delta: { container: null, stop_details: null, stop_reason: 'end_turn', stop_sequence: null },
				usage: { output_tokens: 5 },
			}),
		).toMatchObject({ type: 'message_delta', usage: { output_tokens: 5 } });
	});
});

describe('Anthropic beta resumption wire schemas', () => {
	const request = { model: 'claude', messages: [{ role: 'user', content: 'Continue' }] };
	const response = {
		id: 'msg-1',
		type: 'message',
		role: 'assistant',
		model: 'claude',
		content: [],
		stop_reason: 'server_timeout',
		stop_sequence: null,
		usage: { input_tokens: 2, output_tokens: 1 },
	};

	test('keeps resumption opt-in, token omission and null distinct in create and count tokens', () => {
		expect(AnthropicMessagesRequestSchema.parse({ ...request, max_tokens: 32 })).toStrictEqual({
			...request,
			max_tokens: 32,
		});
		for (const resumption of [
			{ type: 'disabled' },
			{ type: 'enabled' },
			{ type: 'enabled', token: null },
			{ type: 'enabled', token: 'opaque-resumption-token', providerField: null },
			null,
		]) {
			const input = { ...request, max_tokens: 32, resumption, server_timeout_minutes: 15 };
			expect(AnthropicMessagesRequestSchema.parse(input)).toStrictEqual(input);
			expect(AnthropicMessagesCountTokensRequestSchema.parse({ ...request, resumption })).toStrictEqual({
				...request,
				resumption,
			});
			if (resumption) expect(AnthropicBetaResumptionParamSchema.parse(resumption)).toStrictEqual(resumption);
		}
		for (const server_timeout_minutes of [60, null]) {
			const input = { ...request, max_tokens: 32, server_timeout_minutes };
			expect(AnthropicMessagesRequestSchema.parse(input)).toStrictEqual(input);
		}
		for (const server_timeout_minutes of [14, 61, 15.5, '15']) {
			expect(
				AnthropicMessagesRequestSchema.safeParse({ ...request, max_tokens: 32, server_timeout_minutes }).success,
			).toBe(false);
		}
		expect(Object.hasOwn(AnthropicMessagesCountTokensRequestSchema.shape, 'server_timeout_minutes')).toBe(false);
		expect(AnthropicBetaResumptionParamSchema.safeParse({ type: 'enabled', token: 1 }).success).toBe(false);
		// The public wire boundary preserves an invalid known variant rather than rewriting or dropping it.
		const compatible = { ...request, resumption: { type: 'enabled', token: 1, providerField: null } };
		expect(AnthropicMessagesCountTokensRequestSchema.parse(compatible)).toStrictEqual(compatible);
		expect(AnthropicMessagesRequestSchema.parse({ ...compatible, max_tokens: 32 })).toStrictEqual({
			...compatible,
			max_tokens: 32,
		});
		const future = { ...request, max_tokens: 32, resumption: { type: 'provider_mode', data: [null] } };
		expect(AnthropicMessagesRequestSchema.parse(future)).toStrictEqual(future);
		const thinking = { ...request, max_tokens: 32, thinking: { type: 'adaptive', display: 'titles' } };
		expect(AnthropicMessagesRequestSchema.parse(thinking)).toStrictEqual(thinking);
	});

	test('distinguishes resumable limit stops, refusals and schema failures without synthesizing tokens', () => {
		const available = { type: 'available', token: 'opaque-token', providerField: null };
		const unavailable = { type: 'unavailable' };
		const refusal = {
			type: 'refusal',
			category: 'provider-category',
			explanation: null,
			fallback_credit_token: null,
			fallback_has_prefill_claim: null,
			recommended_model: null,
		};
		const details = [
			{ type: 'server_timeout', resumption: available },
			{ type: 'max_tokens', resumption: unavailable },
			{ type: 'pause_turn', resumption: available },
			{ ...refusal, resumption: null },
			{ ...refusal, resumption: unavailable },
			{ ...refusal, resumption: { type: 'available_on_other_model', token: 'opaque-fallback-token' } },
			{ type: 'schema_enforcement_failed' },
			{ type: 'end_turn' },
			{ type: 'tool_use' },
			{ type: 'stop_sequence' },
			{ type: 'compaction' },
			{ type: 'model_context_window_exceeded' },
		];
		for (const stop_details of details) {
			expect(AnthropicBetaStopDetailsSchema.parse(stop_details)).toStrictEqual(stop_details);
			const message = { ...response, stop_reason: stop_details.type, stop_details };
			expect(AnthropicMessagesResponseSchema.parse(message)).toStrictEqual(message);
			const event = {
				type: 'message_delta',
				delta: { stop_reason: stop_details.type, stop_sequence: null, stop_details },
				usage: { output_tokens: 1 },
			};
			expect(AnthropicMessagesStreamEventSchema.parse(event)).toStrictEqual(event);
		}
		expect(AnthropicBetaStopDetailsSchema.safeParse({ type: 'server_timeout' }).success).toBe(false);
		expect(
			AnthropicBetaStopDetailsSchema.safeParse({ type: 'max_tokens', resumption: { type: 'available' } }).success,
		).toBe(false);
		expect(AnthropicBetaStopDetailsSchema.safeParse(refusal).success).toBe(false);
		expect(AnthropicBetaStopDetailsSchema.safeParse({ ...refusal, resumption: available }).success).toBe(false);
		// Stable/compatible envelopes can still emit the older refusal shape or future stop-detail types.
		for (const stop_details of [{ type: 'refusal', explanation: null }, { type: 'provider_stop', value: 3 }, null]) {
			const message = { ...response, stop_details };
			expect(AnthropicMessagesResponseSchema.parse(message)).toStrictEqual(message);
		}
	});

	test('preserves incomplete blocks separately from completed content and never parses partial JSON', () => {
		const partial = { name: 'lookup', partial_json: '{"q":', tool_use_id: 'toolu-1' };
		const incomplete_content = [
			{ type: 'incomplete_text', text: 'draft', citations: null },
			{ type: 'incomplete_text', text: 'draft with citation', citations: [{ type: 'provider_citation', page: 1 }] },
			{ type: 'incomplete_thinking', thinking: 'partial', providerField: null },
			{ type: 'incomplete_tool_use', ...partial, toolset_name: null, caller: { type: 'direct' } },
			{ type: 'incomplete_server_tool_use', ...partial, name: 'web_search', partial_json: '' },
			{ type: 'incomplete_mcp_tool_use', ...partial, server_name: 'server-1' },
		];
		for (const block of incomplete_content)
			expect(AnthropicBetaIncompleteContentBlockSchema.parse(block)).toStrictEqual(block);
		const message = { ...response, incomplete_content };
		expect(AnthropicMessagesResponseSchema.parse(message)).toStrictEqual(message);
		const start = { type: 'message_start', message: { ...response, stop_reason: null, incomplete_content: [] } };
		expect(AnthropicMessagesStreamEventSchema.parse(start)).toStrictEqual(start);
		const future = { ...response, incomplete_content: [{ type: 'provider_partial', value: null }] };
		expect(AnthropicMessagesResponseSchema.parse(future)).toStrictEqual(future);
		for (const block of [
			{ type: 'incomplete_text', text: 'missing citations' },
			{ type: 'incomplete_tool_use', ...partial },
			{ type: 'incomplete_mcp_tool_use', ...partial },
			{ type: 'incomplete_server_tool_use', ...partial, partial_json: {} },
		]) {
			expect(AnthropicBetaIncompleteContentBlockSchema.safeParse(block).success).toBe(false);
		}
	});

	test('preserves replayed and incomplete SSE flags, including explicit false and omission', () => {
		const delta = { type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json: '{' } };
		const stop = { type: 'content_block_stop', index: 0 };
		for (const event of [delta, { ...delta, replayed: true }, { ...delta, replayed: false }]) {
			expect(AnthropicContentBlockDeltaEventSchema.parse(event)).toStrictEqual(event);
			expect(AnthropicMessagesStreamEventSchema.parse(event)).toStrictEqual(event);
		}
		for (const event of [stop, { ...stop, incomplete: true }, { ...stop, incomplete: false }]) {
			expect(AnthropicContentBlockStopEventSchema.parse(event)).toStrictEqual(event);
			expect(AnthropicMessagesStreamEventSchema.parse(event)).toStrictEqual(event);
		}
		expect(AnthropicContentBlockDeltaEventSchema.safeParse({ ...delta, replayed: 'true' }).success).toBe(false);
		expect(AnthropicContentBlockStopEventSchema.safeParse({ ...stop, incomplete: null }).success).toBe(false);
	});
});

describe('Anthropic Messages Count Tokens schemas', () => {
	test('解析不含 max_tokens 的请求', () => {
		expect(
			AnthropicMessagesCountTokensRequestSchema.parse({
				model: 'claude-fable-5',
				messages: [{ role: 'user', content: 'hi' }],
			}),
		).toMatchObject({ model: 'claude-fable-5' });
	});

	test('解析响应并保留扩展字段', () => {
		expect(
			AnthropicMessagesCountTokensResponseSchema.parse({ input_tokens: 128, context_management: {} }),
		).toMatchObject({ input_tokens: 128 });
	});
});

describe('Anthropic Messages tools', () => {
	test('preserves the wait declaration and tool result lifecycle states', () => {
		const wait = { type: 'wait_20261101', name: 'wait', max_wait_seconds: 20, cache_control: null, extension: true };
		const result = { type: 'tool_result', tool_use_id: 'toolu_1', content: 'pending' };
		const messages = [{ role: 'user', content: [{ ...result, status: 'running', extension: [null] }] }];
		const request = { model: 'claude', tools: [wait], messages };
		expect(AnthropicWaitToolSchema.parse({ type: wait.type, name: wait.name })).toStrictEqual({
			type: wait.type,
			name: wait.name,
		});
		expect(AnthropicKnownToolSchema.parse(wait)).toStrictEqual(wait);
		expect(AnthropicMessagesCountTokensRequestSchema.parse(request)).toStrictEqual(request);
		expect(AnthropicMessagesRequestSchema.parse({ ...request, max_tokens: 32 })).toStrictEqual({
			...request,
			max_tokens: 32,
		});
		for (const status of ['running', 'completed', 'failed']) {
			expect(AnthropicToolResultContentBlockSchema.parse({ ...result, status })).toStrictEqual({ ...result, status });
		}
		expect(AnthropicToolResultContentBlockSchema.parse({ ...result, is_error: false })).toStrictEqual({
			...result,
			is_error: false,
		});
		expect(AnthropicWaitToolSchema.safeParse({ ...wait, max_wait_seconds: null }).success).toBe(false);
		expect(AnthropicToolResultContentBlockSchema.safeParse({ ...result, status: null }).success).toBe(false);
		expect(
			AnthropicToolResultContentBlockSchema.safeParse({ ...result, status: 'running', is_error: false }).success,
		).toBe(false);
	});

	test('keeps absent, null and explicit custom tool type distinct', () => {
		const tool = {
			name: 'lookup',
			input_schema: { type: 'object', properties: null, required: null, provider_schema_option: true },
			allowed_callers: ['direct', 'code_execution_20260521'],
			cache_control: { type: 'ephemeral', provider_cache_option: true },
			eager_input_streaming: null,
		};
		for (const custom of [tool, { ...tool, type: null }, { ...tool, type: 'custom' }]) {
			expect(AnthropicCustomToolSchema.parse(custom)).toStrictEqual(custom);
		}
		const example = JSON.parse('{"__proto__":"label","constructor":"value"}');
		const parsed = AnthropicCustomToolSchema.parse({ ...tool, input_examples: [example] });
		expect(JSON.stringify(parsed.input_examples)).toBe(JSON.stringify([example]));
		expect(AnthropicCustomToolSchema.safeParse({ type: null, name: 'lookup' }).success).toBe(false);
	});

	test('parses typed client and server tool declarations and forwards unknown kinds', () => {
		const client = [
			{ type: 'bash_20250124', name: 'bash', defer_loading: true },
			{ type: 'text_editor_20250728', name: 'str_replace_based_edit_tool', max_characters: null },
			{ type: 'browser_toolset_20260801', configs: { navigate: { enabled: false } } },
		];
		const server = [
			{ type: 'web_search_20260318', name: 'web_search', user_location: null, response_inclusion: 'excluded' },
			{
				type: 'web_fetch_20260318',
				name: 'web_fetch',
				use_cache: false,
				url_sources: { client_tool_results: { type: 'only', tools: [{ type: 'tool_reference', name: 'lookup' }] } },
			},
			{ type: 'code_execution_20260521', name: 'code_execution' },
			{ type: 'tool_search_tool_bm25', name: 'tool_search_tool_bm25' },
		];
		for (const tool of client) expect(AnthropicClientToolSchema.parse(tool)).toStrictEqual(tool);
		for (const tool of server) expect(AnthropicServerToolSchema.parse(tool)).toStrictEqual(tool);
		const futureServerTool = { type: 'web_search_20991231', name: 'web_search', future_option: true };
		expect(AnthropicServerToolSchema.parse(futureServerTool)).toStrictEqual(futureServerTool);
		expect(AnthropicKnownToolSchema.safeParse(futureServerTool).success).toBe(false);
		const request = {
			model: 'm',
			messages: [],
			tools: [...client, ...server, { type: 'provider_tool', opaque: { keep: null } }],
			cache_control: null,
		};
		expect(AnthropicMessagesCountTokensRequestSchema.parse(request)).toStrictEqual(request);
		expect(AnthropicMessagesRequestSchema.parse({ ...request, max_tokens: 32 })).toStrictEqual({
			...request,
			max_tokens: 32,
		});
	});

	test.each([
		'web_search_20250305',
		'web_search_20260209',
		'web_search_20260318',
		'web_fetch_20250910',
		'web_fetch_20260209',
		'web_fetch_20260309',
		'web_fetch_20260318',
		'code_execution_20250522',
		'code_execution_20250825',
		'code_execution_20260120',
		'code_execution_20260521',
		'tool_search_tool_bm25_20251119',
		'tool_search_tool_regex_20251119',
	])('rejects a wrong name for known server tool %s', (type) => {
		expect(AnthropicServerToolSchema.safeParse({ type, name: 'WRONG' }).success).toBe(false);
	});

	test('rejects malformed options for an otherwise valid known server tool', () => {
		expect(
			AnthropicServerToolSchema.safeParse({ type: 'web_search_20260318', name: 'web_search', max_uses: 'bad' }).success,
		).toBe(false);
	});

	test('distinguishes client invocations in history from output and keeps rich results', () => {
		const use = { type: 'tool_use', id: 'toolu_1', name: 'lookup', input: null, toolset_name: null };
		expect(AnthropicToolUseContentBlockSchema.parse(use)).toStrictEqual(use);
		expect(
			AnthropicToolUseContentBlockSchema.safeParse({ type: 'tool_use', id: 'toolu_1', name: 'lookup' }).success,
		).toBe(false);
		expect(AnthropicOutputToolUseContentBlockSchema.safeParse(use).success).toBe(false);
		const output = { ...use, caller: { type: 'code_execution_20260120', tool_id: 'srvtoolu_1' } };
		expect(AnthropicOutputToolUseContentBlockSchema.parse(output)).toStrictEqual(output);
		const futureCaller = { ...output, caller: { type: 'code_execution_20260521', tool_id: 'srvtoolu_1', extra: true } };
		expect(AnthropicOutputToolUseContentBlockSchema.parse(futureCaller)).toStrictEqual(futureCaller);
		const result = {
			type: 'tool_result',
			tool_use_id: 'toolu_1',
			content: [{ type: 'image', source: { type: 'file', file_id: 'file_1' }, extension: { keep: true } }],
			is_error: false,
		};
		expect(AnthropicToolResultContentBlockSchema.parse(result)).toStrictEqual(result);
	});

	test('preserves future tool result items and image sources in history', () => {
		const result = {
			type: 'tool_result',
			tool_use_id: 'toolu_1',
			content: [
				{ type: 'text', text: 'visible' },
				{ type: 'future_result_item', payload: { keep: null } },
				{ type: 'image', source: { type: 'future_image_source', payload: { keep: null } } },
			],
		};
		expect(AnthropicToolResultContentBlockSchema.parse(result)).toStrictEqual(result);
		const request = { model: 'm', max_tokens: 8, messages: [{ role: 'user', content: [result] }] };
		expect(AnthropicMessagesRequestSchema.parse(request)).toStrictEqual(request);
	});

	test.each([
		{ type: 'text', text: 1 },
		{ type: 'image', source: { type: 'base64', media_type: 'image/png' } },
		{ type: 'image', source: { type: 'url', url: null } },
		{ type: 'image', source: { type: 'file', file_id: 1 } },
		{ type: 'document', source: null },
		{ type: 'search_result', title: 'no source' },
		{ type: 'tool_reference' },
		{ type: 'browser_state', tabs: 'not tabs' },
	])('does not fall back for a malformed known result item %j', (item) => {
		expect(
			AnthropicToolResultContentBlockSchema.safeParse({ type: 'tool_result', tool_use_id: 'toolu_1', content: [item] })
				.success,
		).toBe(false);
	});

	test('parses server invocation, result and partial input SSE without running tools', () => {
		const use = { type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: { query: 'docs' } };
		expect(AnthropicServerToolUseParamSchema.parse(use)).toStrictEqual(use);
		expect(AnthropicServerToolUseContentBlockSchema.safeParse(use).success).toBe(false);
		const caller = { type: 'direct' };
		const output = { ...use, caller };
		expect(AnthropicServerToolUseContentBlockSchema.parse(output)).toStrictEqual(output);
		const result = {
			type: 'web_search_result',
			url: 'https://example.test',
			title: 'Docs',
			encrypted_content: 'opaque',
		};
		const history = { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [result] };
		expect(AnthropicServerToolResultParamSchema.parse(history)).toStrictEqual(history);
		const response = { ...history, caller, content: [{ ...result, page_age: null, extra: 'keep' }] };
		expect(AnthropicServerToolResultContentBlockSchema.parse(response)).toStrictEqual(response);
		const frames = [
			{ type: 'content_block_start', index: 0, content_block: { ...output, input: {} } },
			{
				type: 'content_block_delta',
				index: 0,
				delta: { type: 'input_json_delta', partial_json: '{"que', extra: 'keep' },
			},
			{ type: 'content_block_start', index: 1, content_block: response },
		];
		for (const frame of frames) expect(AnthropicMessagesStreamEventSchema.parse(frame)).toStrictEqual(frame);
	});

	test('preserves encrypted execution output and accepts optional fields in historical errors', () => {
		const result = {
			type: 'code_execution_tool_result',
			tool_use_id: 'srvtoolu_1',
			content: {
				type: 'encrypted_code_execution_result',
				encrypted_stdout: 'opaque',
				stderr: '',
				return_code: 0,
				content: [],
			},
		};
		expect(AnthropicServerToolResultContentBlockSchema.parse(result)).toStrictEqual(result);
		const error = {
			type: 'text_editor_code_execution_tool_result',
			tool_use_id: 'srvtoolu_2',
			content: { type: 'text_editor_code_execution_tool_result_error', error_code: 'file_not_found' },
		};
		expect(AnthropicServerToolResultParamSchema.parse(error)).toStrictEqual(error);
		expect(AnthropicServerToolResultContentBlockSchema.safeParse(error).success).toBe(false);
	});
});
