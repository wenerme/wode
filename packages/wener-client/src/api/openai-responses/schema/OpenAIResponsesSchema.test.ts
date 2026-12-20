import { describe, expect, test } from 'vitest';
import { OpenAIResponsesCompactRequestSchema } from '../../openai-response-compact/schema';
import {
	OpenAIResponseConfigurationUpdateInputItemSchema,
	OpenAIResponseConfigurationUpdateItemSchema,
	OpenAIResponseCustomToolCallOutputItemSchema,
	OpenAIResponseFunctionCallOutputItemSchema,
	OpenAIResponseInputAudioContentPartSchema,
	OpenAIResponseInputVideoReferenceSchema,
	OpenAIResponseKnownStreamEventSchema,
	OpenAIResponseReasoningDeadlineItemSchema,
	OpenAIResponsesInputTokensRequestSchema,
	OpenAIResponsesInputTokensResponseSchema,
	OpenAIResponsesRequestSchema,
	OpenAIResponsesResponseSchema,
	OpenAIResponsesStreamEventSchema,
	OpenAIResponseToolAudioContentPartSchema,
	OpenAIResponseToolUpdateSchema,
	OpenAIResponseUsageSchema,
	OpenAIResponseVideoMetadataCallOutputInputItemSchema,
	OpenAIResponseVideoReadCallInputItemSchema,
	OpenAIResponseVideoReadCallOutputInputItemSchema,
	OpenAIResponseVideoReadCallOutputItemSchema,
	OpenAIResponseWebSearchCallItemSchema,
	OpenAIResponseWebSearchPreviewToolSchema,
	OpenAIResponseWebSearchResultSchema,
	OpenAIResponseWebSearchToolSchema,
} from './index';

describe('OpenAI Responses schemas', () => {
	test('distinguishes incremental tool updates from replacement in request and returned history', () => {
		const entry = { definition: { type: 'function', name: 'lookup', parameters: { type: 'object' } } };
		const reference = { type: 'mcp', server_label: 'registry' };
		const changes = { add: [entry, { reference }], remove: [{ type: 'clock' }], providerField: null };
		for (const tools of [changes, { replace: [] }, { replace: [{ reference, extension: true }] }, {}]) {
			const input = { type: 'configuration_update', tools };
			expect(OpenAIResponseToolUpdateSchema.parse(tools)).toStrictEqual(tools);
			for (const idFields of [{ id: null }, {}]) {
				const item = { ...input, ...idFields };
				expect(OpenAIResponseConfigurationUpdateInputItemSchema.parse(item)).toStrictEqual(item);
				const request = { input: [item] };
				expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
				expect(OpenAIResponsesInputTokensRequestSchema.parse(request)).toStrictEqual(request);
				expect(OpenAIResponsesCompactRequestSchema.parse(request)).toStrictEqual(request);
			}
			const item = { ...input, id: 'update-1' };
			const frame = { type: 'response.output_item.done', sequence_number: 1, output_index: 0, item };
			expect(OpenAIResponseConfigurationUpdateItemSchema.parse(item)).toStrictEqual(item);
			expect(OpenAIResponseKnownStreamEventSchema.parse(frame)).toStrictEqual(frame);
			expect(OpenAIResponseConfigurationUpdateItemSchema.safeParse(input).success).toBe(false);
		}
		for (const tools of [{ replace: [], add: [] }, { add: [{ ...entry, reference }] }, { remove: [{ reference }] }]) {
			expect(OpenAIResponseToolUpdateSchema.safeParse(tools).success).toBe(false);
		}
		const partial = { type: 'configuration_update', reasoning: { experimental: {} } };
		expect(OpenAIResponseConfigurationUpdateInputItemSchema.parse(partial)).toStrictEqual(partial);
		expect(OpenAIResponseConfigurationUpdateItemSchema.safeParse({ ...partial, id: 'update-1' }).success).toBe(false);
		const future = { type: 'configuration_update', id: 'update-2', tools: { remove: [{ type: 'provider_tool' }] } };
		const response = { id: 'r', model: 'm', object: 'response', created_at: 1, output: [future] };
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
	});

	test('preserves audio files or data URLs in function and custom tool outputs', () => {
		const file = {
			type: 'input_audio',
			file_id: 'audio-1',
			format: { type: 'audio/pcm', providerField: true },
			prompt_cache_breakpoint: null,
		};
		const url = { type: 'input_audio', audio_url: 'data:audio/wav;base64,AA==' };
		for (const part of [file, url]) expect(OpenAIResponseToolAudioContentPartSchema.parse(part)).toStrictEqual(part);
		for (const part of [{ ...file, ...url }, { type: 'input_audio' }, { ...file, format: null }]) {
			expect(OpenAIResponseToolAudioContentPartSchema.safeParse(part).success).toBe(false);
		}
		const output = [{ type: 'input_text', text: 'recording' }, file, url];
		const functionResult = { type: 'function_call_output', call_id: 'call-1', output };
		const customResult = { ...functionResult, type: 'custom_tool_call_output', caller: null };
		expect(OpenAIResponseFunctionCallOutputItemSchema.parse(functionResult)).toStrictEqual(functionResult);
		expect(OpenAIResponseCustomToolCallOutputItemSchema.parse(customResult)).toStrictEqual(customResult);
		const request = { input: [functionResult, customResult] };
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		expect(OpenAIResponsesInputTokensRequestSchema.parse(request)).toStrictEqual(request);
		expect(OpenAIResponsesCompactRequestSchema.parse(request)).toStrictEqual(request);
		const item = { ...customResult, id: 'custom-1' };
		const frame = { type: 'response.output_item.done', sequence_number: 1, output_index: 0, item };
		expect(OpenAIResponseKnownStreamEventSchema.parse(frame)).toStrictEqual(frame);
	});

	test('preserves media references in the native HTTP request and returned history', () => {
		const audioFile = {
			type: 'input_audio',
			file_id: 'audio-1',
			format: { type: 'audio/pcm', sample_rate: 24000, extra: true },
			prompt_cache_breakpoint: null,
		};
		const audioUrl = { type: 'input_audio', audio_url: 'https://example.test/audio.wav' };
		const localVideo = {
			type: 'input_video_reference',
			execution: 'client',
			video_id: 'video-1',
			prompt_cache_breakpoint: null,
		};
		const hostedVideo = {
			type: 'input_video_reference',
			execution: 'server',
			file_id: 'file-1',
			prompt_cache_breakpoint: { mode: 'explicit', ttl: '30m', providerField: true },
			extra: [null],
		};
		const request = {
			input: [{ role: 'user', content: [audioFile, audioUrl, localVideo, hostedVideo] }],
			tools: [{ type: 'video_read', execution: 'client' }],
		};
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		expect(OpenAIResponseInputAudioContentPartSchema.parse(audioFile)).toStrictEqual(audioFile);
		expect(OpenAIResponseInputAudioContentPartSchema.parse(audioUrl)).toStrictEqual(audioUrl);
		expect(
			OpenAIResponseInputAudioContentPartSchema.safeParse({ ...audioFile, audio_url: audioUrl.audio_url }).success,
		).toBe(false);
		expect(OpenAIResponseInputVideoReferenceSchema.parse(hostedVideo)).toStrictEqual(hostedVideo);
		expect(OpenAIResponseInputVideoReferenceSchema.parse(localVideo)).toStrictEqual(localVideo);
		expect(OpenAIResponseInputVideoReferenceSchema.safeParse({ ...localVideo, execution: 'server' }).success).toBe(
			false,
		);
		const output = [{ type: 'message', role: 'user', content: [{ type: 'input_audio' }, hostedVideo] }];
		const response = { id: 'r', model: 'm', object: 'response', created_at: 1, output };
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
	});

	test('distinguishes completed video inputs from partial or URL-free returned items', () => {
		const call = {
			id: 'item-1',
			call_id: 'call-1',
			type: 'video_read_call',
			status: 'completed',
			execution: 'client',
			modalities: ['frames'],
			start_seconds: 0,
			end_seconds: 1.5,
			frames: { fps: 1, crop: null },
		};
		const metadata = {
			type: 'video_metadata_call_output',
			call_id: 'meta-1',
			id: null,
			output: { duration_seconds: 1.5, has_audio: false, height: 320, width: 240, source_fps: 24 },
		};
		const result = {
			call_id: call.call_id,
			type: 'video_read_call_output',
			status: 'completed',
			execution: 'client',
			id: null,
			output: {
				audio: null,
				frames: [{ timestamp_seconds: 0, image_url: 'https://example.test/frame.png' }],
				prompt_cache_breakpoint: null,
			},
		};
		const request = { input: [metadata, call, result] };
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		expect(OpenAIResponseVideoMetadataCallOutputInputItemSchema.parse(metadata)).toStrictEqual(metadata);
		expect(OpenAIResponseVideoReadCallInputItemSchema.parse(call)).toStrictEqual(call);
		expect(OpenAIResponseVideoReadCallOutputInputItemSchema.parse(result)).toStrictEqual(result);
		const output = {
			...result,
			id: 'item-2',
			output: {
				frames: [{ timestamp_seconds: 0, providerField: null }],
				prompt_cache_breakpoint: { mode: 'explicit', ttl: '12h' },
			},
		};
		expect(OpenAIResponseVideoReadCallOutputItemSchema.parse(output)).toStrictEqual(output);
		expect(OpenAIResponseVideoReadCallOutputInputItemSchema.safeParse(output).success).toBe(false);
		expect(
			OpenAIResponseVideoReadCallOutputItemSchema.safeParse({
				...output,
				output: { ...output.output, prompt_cache_breakpoint: null },
			}).success,
		).toBe(false);
		const event = { type: 'response.output_item.done', sequence_number: 2, output_index: 0, item: output };
		expect(OpenAIResponseKnownStreamEventSchema.parse(event)).toStrictEqual(event);
	});

	test('preserves web-search image options and text or image results in requests and SSE', () => {
		const webSearch = {
			type: 'web_search',
			search_content_types: ['text', 'image'],
			external_web_access: false,
			image_settings: { caption: null, max_results: 0, providerOption: true },
			user_location: { country: 'US' },
		};
		const preview = {
			type: 'web_search_preview',
			search_content_types: ['image'],
			user_location: { type: 'approximate', country: null },
		};
		expect(OpenAIResponseWebSearchToolSchema.parse(webSearch)).toStrictEqual(webSearch);
		expect(OpenAIResponseWebSearchPreviewToolSchema.parse(preview)).toStrictEqual(preview);
		expect(
			OpenAIResponseWebSearchPreviewToolSchema.safeParse({ ...preview, user_location: webSearch.user_location })
				.success,
		).toBe(false);
		const imageResult = {
			type: 'image_result',
			image_url: 'https://example.test/image.png',
			source_website_url: 'https://example.test',
			caption: null,
			thumbnail_url: null,
			image_width: 640,
			providerField: [null],
		};
		expect(OpenAIResponseWebSearchResultSchema.parse(imageResult)).toStrictEqual(imageResult);
		expect(OpenAIResponseWebSearchResultSchema.safeParse({ ...imageResult, thumbnail_url: undefined }).success).toBe(
			false,
		);
		const item = { type: 'web_search_call', id: 'web-1', action: { type: 'search' }, status: 'completed' };
		const results = [{ type: 'text_result', title: 'Example' }, imageResult];
		for (const fields of [{ results }, { results: null }, {}]) {
			const enriched = { ...item, ...fields };
			const request = { tools: [webSearch, preview], input: [enriched] };
			const frame = { type: 'response.output_item.done', sequence_number: 1, output_index: 0, item: enriched };
			expect(OpenAIResponseWebSearchCallItemSchema.parse(enriched)).toStrictEqual(enriched);
			expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
			expect(OpenAIResponseKnownStreamEventSchema.parse(frame)).toStrictEqual(frame);
		}
		const future = { ...item, results: [{ type: 'provider_result', value: null }] };
		const response = { id: 'r', object: 'response', created_at: 1, model: 'm', output: [future] };
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
	});

	test('preserves explicit persistent reasoning settings and clock history items', () => {
		const reasoning = { effort: null, experimental: { persistent: { deadline: '24h', providerOption: false } } };
		const request = { reasoning, tools: [{ type: 'clock' }] };
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		const deadline = {
			type: 'reasoning_deadline',
			id: 'deadline-1',
			reason: 'activated',
			deadline: '2026-12-15T08:00:00Z',
		};
		const output = [
			deadline,
			{ type: 'current_time_reminder', id: 'time-1', current_time: '2026-12-14T08:00:00Z' },
			{ type: 'clock_call', id: 'clock-1', call_id: 'call-1' },
			{ type: 'clock_call_output', id: 'clock-2', call_id: 'call-1', output: '2026-12-14T08:00:00Z' },
		];
		const response = { id: 'r', model: 'm', object: 'response', created_at: 1, reasoning, output };
		expect(OpenAIResponseReasoningDeadlineItemSchema.parse(deadline)).toStrictEqual(deadline);
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
		const futureOptions = { ...response, reasoning: { experimental: { persistent: { deadline: '48h' } } } };
		expect(OpenAIResponsesResponseSchema.parse(futureOptions)).toStrictEqual(futureOptions);
		expect(OpenAIResponsesRequestSchema.parse({ input: output })).toStrictEqual({ input: output });
		expect(OpenAIResponsesRequestSchema.parse({})).toStrictEqual({});
	});

	test('separates requested cache and image options from the effective options in JSON and SSE', () => {
		const bare = { prompt_cache_options: {}, image: {} };
		expect(OpenAIResponsesRequestSchema.parse(bare)).toStrictEqual(bare);
		const request = {
			input: 'Continue',
			prompt_cache_key: 'key',
			prompt_cache_options: { comparison_response_id: null, prewarm: false, ttl: '12h', providerField: 0 },
			image: { context_compression: 'auto', providerField: [null] },
		};
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		const response = {
			id: 'r',
			model: 'm',
			object: 'response',
			created_at: 1,
			output: [],
			prompt_cache_key: null,
			prompt_cache_options: { mode: 'explicit', ttl: '12h', comparison_response_id: null, providerField: null },
			image: { context_compression: 'enabled', providerField: false },
		};
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
		const event = { type: 'response.completed', sequence_number: 1, response };
		expect(OpenAIResponseKnownStreamEventSchema.parse(event)).toStrictEqual(event);
		expect(OpenAIResponsesResponseSchema.safeParse({ ...response, prompt_cache_options: {} }).success).toBe(false);
		expect(
			OpenAIResponsesResponseSchema.safeParse({ ...response, image: { context_compression: 'auto' } }).success,
		).toBe(false);
	});

	test('官方 number 时间戳保留小数，不额外要求整数', () => {
		const response = { id: 'resp-1', object: 'response', created_at: 1.5, model: 'm', output: [] };
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);
	});

	test('已知内置工具不完整时由 fallback 原样保留，tool_choice 保留 provider 值', () => {
		for (const tool of [{ type: 'file_search' }, { type: 'code_interpreter' }]) {
			const request = { model: 'local/assistant', input: 'hi', tools: [tool] };
			expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
		}
		expect(
			OpenAIResponsesRequestSchema.parse({
				model: 'local/assistant',
				input: 'hi',
				tool_choice: { type: 'file_search' },
				tools: [
					{ type: 'file_search', vector_store_ids: ['vs-1'] },
					{ type: 'code_interpreter', container: { type: 'auto', memory_limit: '4g' } },
				],
			}).tools,
		).toHaveLength(2);
		expect(
			OpenAIResponsesRequestSchema.parse({
				model: 'local/assistant',
				input: 'hi',
				tools: [{ type: 'code_interpreter', container: 'cntr-1' }],
			}).tools,
		).toHaveLength(1);
		expect(
			OpenAIResponsesRequestSchema.parse({
				model: 'local/assistant',
				input: 'hi',
				tool_choice: 'provider-mode',
				max_output_tokens: 0,
			}),
		).toMatchObject({ tool_choice: 'provider-mode', max_output_tokens: 0 });
	});

	test('Responses 已知内容、条目和事件不完整时保留扩展字段', () => {
		const request = {
			input: [{ type: 'message', role: 'provider-role', content: [{ type: 'input_text', extension: true }] }],
		};
		expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);

		const response = {
			id: 'resp-1',
			object: 'provider.response',
			created_at: 1,
			model: 'm',
			output: [{ type: 'function_call', extension: { keep: true } }],
			status: 'provider-status',
		};
		expect(OpenAIResponsesResponseSchema.parse(response)).toStrictEqual(response);

		const event = { type: 'response.completed', extension: { keep: true } };
		expect(OpenAIResponsesStreamEventSchema.parse(event)).toStrictEqual(event);
	});

	test('usage要求官方input/output details', () => {
		expect(
			OpenAIResponseUsageSchema.parse({
				input_tokens: 8,
				input_tokens_details: { cached_tokens: 2 },
				output_tokens: 5,
				output_tokens_details: { reasoning_tokens: 1 },
				total_tokens: 13,
			}),
		).toMatchObject({ input_tokens_details: { cached_tokens: 2 } });
	});

	test('解析带sequence_number的done事件', () => {
		expect(
			OpenAIResponsesStreamEventSchema.parse({
				type: 'response.output_text.done',
				sequence_number: 4,
				item_id: 'item-1',
				output_index: 0,
				content_index: 0,
				text: 'done',
			}),
		).toMatchObject({ type: 'response.output_text.done', sequence_number: 4 });
	});
});

describe('OpenAI Responses input schemas', () => {
	test('解析字符串与结构化输入请求', () => {
		expect(OpenAIResponsesInputTokensRequestSchema.parse({ model: 'gpt-5.6-terra', input: 'hi' })).toMatchObject({
			model: 'gpt-5.6-terra',
		});
		expect(
			OpenAIResponsesInputTokensRequestSchema.parse({
				model: 'gpt-5.6-terra',
				input: [{ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
			}).input,
		).toHaveLength(1);
	});

	test('兼容省略message type的Responses输入', () => {
		expect(
			OpenAIResponsesRequestSchema.parse({
				model: 'gpt-5.6-luna',
				input: [
					{ role: 'developer', content: 'You are helpful.' },
					{ role: 'user', content: [{ type: 'input_text', text: 'Hello' }] },
				],
				stream: true,
				store: false,
				prompt_cache_key: 'session-1',
			}),
		).toMatchObject({ model: 'gpt-5.6-luna', stream: true });
	});

	test('允许Responses输入中的function call和tool result', () => {
		const input = [
			{ type: 'function_call', call_id: 'call-1', name: 'bash', arguments: '{"command":"pwd"}' },
			{ type: 'function_call_output', call_id: 'call-1', output: '/tmp' },
		] as const;
		expect(OpenAIResponsesRequestSchema.parse({ model: 'gpt-5.6-luna', input }).input).toHaveLength(2);
		expect(OpenAIResponsesInputTokensRequestSchema.parse({ model: 'gpt-5.6-luna', input }).input).toHaveLength(2);
	});

	test('Responses 输入条目引用可省略 type，并保留原始字段', () => {
		for (const item of [{ id: 'item-1' }, { type: 'item_reference', id: 'item-1', extension: { keep: null } }]) {
			const request = { input: [item] };
			expect(OpenAIResponsesRequestSchema.parse(request)).toStrictEqual(request);
			expect(OpenAIResponsesInputTokensRequestSchema.parse(request)).toStrictEqual(request);
		}
		expect(OpenAIResponsesRequestSchema.parse({ input: [{ type: 'item_reference' }] })).toStrictEqual({
			input: [{ type: 'item_reference' }],
		});
	});

	test('Responses output 保留响应条目结构并保留官方工具结果资源', () => {
		const base = {
			id: 'resp-1',
			object: 'response' as const,
			created_at: 1,
			model: 'gpt-5.6-luna',
			status: 'completed' as const,
		};
		expect(
			OpenAIResponsesResponseSchema.safeParse({ ...base, output: [{ role: 'assistant', content: 'Hello' }] }).success,
		).toBe(false);
		const result = { ...base, output: [{ type: 'function_call_output', call_id: 'call-1', output: 'result' }] };
		expect(OpenAIResponsesResponseSchema.parse(result)).toStrictEqual(result);
		const resource = { ...base, output: [{ type: 'function_call_output', id: 'item-1', output: 'result' }] };
		expect(OpenAIResponsesResponseSchema.parse(resource)).toStrictEqual(resource);
	});

	test('解析响应', () => {
		expect(
			OpenAIResponsesInputTokensResponseSchema.parse({ object: 'response.input_tokens', input_tokens: 42 }),
		).toEqual({ object: 'response.input_tokens', input_tokens: 42 });
	});
});
