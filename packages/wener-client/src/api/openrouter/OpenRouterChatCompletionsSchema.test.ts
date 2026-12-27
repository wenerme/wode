import { describe, expect, expectTypeOf, test } from 'vitest';
import {
	OpenAIChatCompletionsChunkSchema,
	OpenAIChatCompletionsRequestSchema,
	OpenAIChatCompletionsResponseSchema,
	OpenAIChatCompletionUsageSchema,
} from '../openai/OpenAIChatCompletionsSchema';
import {
	type OpenRouterChatCompletionsChunk,
	OpenRouterChatCompletionsChunkSchema,
	type OpenRouterChatCompletionsRequest,
	OpenRouterChatCompletionsRequestSchema,
	type OpenRouterChatCompletionsResponse,
	OpenRouterChatCompletionsResponseSchema,
	type OpenRouterChatCompletionUsage,
	OpenRouterChatCompletionUsageSchema,
} from './index';

const messages = [{ role: 'user', content: 'Hello' }];
const envelope = { id: 'gen-test', created: 1700000000, model: 'openai/example' };
const tokens = { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 };

describe('OpenRouter Chat Completions request', () => {
	test('preserves omitted model selection and the order of explicit fallback models', () => {
		const models = ['vendor/second', 'vendor/first', 'vendor/second'];
		for (const request of [
			{ messages },
			{ messages, models: [] },
			{ messages, models },
			{ messages, models, model: 'vendor/primary' },
		]) {
			expect(OpenRouterChatCompletionsRequestSchema.parse(request)).toStrictEqual(request);
		}
		expect(OpenAIChatCompletionsRequestSchema.safeParse({ messages }).success).toBe(false);
		for (const request of [
			{},
			{ messages: [] },
			{ messages, model: null },
			{ messages, models: null },
			{ messages, models: ['vendor/model', 0] },
		]) {
			expect(OpenRouterChatCompletionsRequestSchema.safeParse(request).success).toBe(false);
		}
	});

	test('preserves provider preferences, both price types, and unknown extensions without defaults', () => {
		const request = {
			messages,
			provider: {
				allow_fallbacks: false,
				require_parameters: true,
				data_collection: 'deny',
				zdr: true,
				tee: false,
				enforce_distillable_text: null,
				order: ['provider-b/endpoint', 'provider-a'],
				only: ['provider-b', 'provider-a'],
				ignore: [],
				quantizations: ['fp8', 'future-quantization'],
				sort: { by: 'latency', partition: 'none', extension: null },
				preferred_min_throughput: 80,
				preferred_max_latency: { p50: 0, p75: null, p90: 1.25, p99: 5, future: true },
				max_price: { prompt: '1.00', completion: 2, audio: '0.01', image: '0.10', request: 0, future: null },
				options: { 'provider-b/endpoint': { format: 'native' } },
				future: { preserved: true },
			},
			plugins: [{ id: 'provider-extension' }],
		};
		expect(OpenRouterChatCompletionsRequestSchema.parse(request)).toStrictEqual(request);
		for (const provider of [
			null,
			{},
			{ allow_fallbacks: null, require_parameters: null, order: null, only: null, ignore: null, quantizations: null },
			{ data_collection: null, sort: null, preferred_min_throughput: null, preferred_max_latency: null },
			{ sort: 'exacto', preferred_min_throughput: { p99: 0 }, preferred_max_latency: 0, max_price: {} },
			{ sort: { by: null, partition: null } },
		]) {
			const value = { messages, provider };
			expect(OpenRouterChatCompletionsRequestSchema.parse(value)).toStrictEqual(value);
		}
	});

	test('rejects incorrect routing value types', () => {
		for (const provider of [
			'provider-name',
			{ allow_fallbacks: 'false' },
			{ require_parameters: 1 },
			{ data_collection: true },
			{ order: 'provider-name' },
			{ only: [null] },
			{ ignore: [false] },
			{ quantizations: [8] },
			{ sort: false },
			{ sort: { by: 1 } },
			{ sort: { partition: [] } },
			{ preferred_min_throughput: '80' },
			{ preferred_max_latency: { p90: '2.5' } },
			{ max_price: null },
			{ max_price: { prompt: false } },
		]) {
			expect(OpenRouterChatCompletionsRequestSchema.safeParse({ messages, provider }).success).toBe(false);
		}
	});
});

describe('OpenRouter Chat Completions response and stream chunks', () => {
	test('keeps the upstream provider name and optional usage independent of the model', () => {
		const response = {
			...envelope,
			object: 'chat.completion',
			choices: [{ index: 0, message: { role: 'assistant', content: 'Hi' }, finish_reason: 'stop' }],
		};
		expect(OpenRouterChatCompletionsResponseSchema.parse(response)).toStrictEqual(response);
		const billed = { ...response, provider: 'Example Upstream', usage: { ...tokens, cost: 0 }, future: null };
		expect(OpenRouterChatCompletionsResponseSchema.parse(billed)).toStrictEqual(billed);
		expect(OpenRouterChatCompletionsResponseSchema.safeParse({ ...response, provider: {} }).success).toBe(false);
		expect(OpenRouterChatCompletionsResponseSchema.safeParse({ ...response, usage: null }).success).toBe(false);
	});

	test('accepts early frames without usage and both terminal choice shapes', () => {
		const chunk = { ...envelope, object: 'chat.completion.chunk' };
		const delta = { index: 0, delta: { content: 'Hi', future: null }, finish_reason: null };
		const usage = { ...tokens, cost: 0, is_byok: false, cost_details: { upstream_inference_cost: 0 } };
		for (const frame of [
			{ ...chunk, choices: [delta] },
			{ ...chunk, choices: [delta], provider: 'Example Upstream', usage: null },
			{
				...chunk,
				choices: [{ index: 0, delta: {}, finish_reason: 'stop', native_finish_reason: 'completed' }],
				provider: 'Example Upstream',
				usage,
			},
			{ ...chunk, choices: [], usage, future: null },
		]) {
			expect(OpenRouterChatCompletionsChunkSchema.parse(frame)).toStrictEqual(frame);
		}
		for (const invalid of [{ provider: true }, { usage: { cost: 0 } }]) {
			expect(OpenRouterChatCompletionsChunkSchema.safeParse({ ...chunk, choices: [], ...invalid }).success).toBe(false);
		}
	});

	test('preserves absent, null and partial cost details without inventing monetary fields', () => {
		for (const billing of [
			{},
			{ cost: null, cost_details: null },
			{ cost: 0, is_byok: false, cost_details: {} },
			{ cost_details: { upstream_inference_cost: 0.75 } },
			{
				cost: 0,
				is_byok: true,
				cost_details: {
					upstream_inference_cost: null,
					upstream_inference_prompt_cost: 0,
					upstream_inference_completions_cost: 0.125,
					upstream_inference_request_cost: 0,
					server_tool_cost: null,
					future: { units: null },
				},
				prompt_tokens_details: { cached_tokens: 0, extension: null },
				future_usage: ['preserved'],
			},
		]) {
			const usage = { ...tokens, ...billing };
			expect(OpenRouterChatCompletionUsageSchema.parse(usage)).toStrictEqual(usage);
		}
		for (const billing of [
			{ cost: '0' },
			{ is_byok: null },
			{ cost_details: 0 },
			{ cost_details: { upstream_inference_cost: '0' } },
			{ cost_details: { upstream_inference_prompt_cost: null } },
			{ cost_details: { upstream_inference_completions_cost: false } },
			{ total_tokens: 0.5 },
			{ completion_tokens: undefined },
		]) {
			expect(OpenRouterChatCompletionUsageSchema.safeParse({ ...tokens, ...billing }).success).toBe(false);
		}
	});

	test('uses base OpenAI component schemas without adding any vendor fields to them', () => {
		expect(OpenRouterChatCompletionsRequestSchema.shape.messages).toBe(
			OpenAIChatCompletionsRequestSchema.shape.messages,
		);
		expect(OpenRouterChatCompletionsResponseSchema.shape.choices).toBe(
			OpenAIChatCompletionsResponseSchema.shape.choices,
		);
		expect(OpenRouterChatCompletionsChunkSchema.shape.choices).toBe(OpenAIChatCompletionsChunkSchema.shape.choices);
		expect(OpenRouterChatCompletionUsageSchema.shape.total_tokens).toBe(
			OpenAIChatCompletionUsageSchema.shape.total_tokens,
		);
		expect(OpenAIChatCompletionsRequestSchema.shape).not.toHaveProperty('provider');
		expect(OpenAIChatCompletionUsageSchema.shape).not.toHaveProperty('cost');
	});

	test('exposes the OpenRouter wire types without erasing null or omission', () => {
		type Provider = NonNullable<OpenRouterChatCompletionsRequest['provider']>;
		type Threshold = Exclude<Provider['preferred_max_latency'], number | null | undefined>;
		type Usage = OpenRouterChatCompletionUsage;
		type CostDetails = NonNullable<Usage['cost_details']>;
		expectTypeOf<OpenRouterChatCompletionsRequest['model']>().toEqualTypeOf<string | undefined>();
		expectTypeOf<Provider['allow_fallbacks']>().toEqualTypeOf<boolean | null | undefined>();
		expectTypeOf<NonNullable<Provider['max_price']>['prompt']>().toEqualTypeOf<string | number | undefined>();
		expectTypeOf<Threshold['p99']>().toEqualTypeOf<number | null | undefined>();
		expectTypeOf<OpenRouterChatCompletionsResponse['provider']>().toEqualTypeOf<string | undefined>();
		expectTypeOf<OpenRouterChatCompletionsResponse['usage']>().toEqualTypeOf<Usage | undefined>();
		expectTypeOf<OpenRouterChatCompletionsChunk['usage']>().toEqualTypeOf<Usage | null | undefined>();
		expectTypeOf<Usage['cost']>().toEqualTypeOf<number | null | undefined>();
		expectTypeOf<Usage['is_byok']>().toEqualTypeOf<boolean | undefined>();
		expectTypeOf<CostDetails['upstream_inference_cost']>().toEqualTypeOf<number | null | undefined>();
		expectTypeOf<CostDetails['upstream_inference_prompt_cost']>().toEqualTypeOf<number | undefined>();
	});
});
