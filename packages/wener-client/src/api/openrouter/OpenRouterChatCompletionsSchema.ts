import { z } from 'zod';
import {
	OpenAIChatCompletionsChunkSchema,
	OpenAIChatCompletionsRequestSchema,
	OpenAIChatCompletionsResponseSchema,
	OpenAIChatCompletionUsageSchema,
} from '../openai/OpenAIChatCompletionsSchema';

const providerSort = z.string().describe('Provider sort, such as price, throughput, latency or exacto');
const performanceThreshold = z.union([
	z.number(),
	z.looseObject({
		p50: z.number().nullish(),
		p75: z.number().nullish(),
		p90: z.number().nullish(),
		p99: z.number().nullish(),
	}),
]);

// The OpenAPI lists strings; the routing guide also specifies JSON numbers, including zero.
const price = z.union([z.string(), z.number()]).optional();
const providerPreferences = z.looseObject({
	allow_fallbacks: z.boolean().nullish(),
	require_parameters: z.boolean().nullish(),
	data_collection: z.string().nullish().describe('Data collection preference: allow or deny'),
	zdr: z.boolean().nullish(),
	tee: z.boolean().nullish(),
	enforce_distillable_text: z.boolean().nullish(),
	order: z.array(z.string()).nullish(),
	only: z.array(z.string()).nullish(),
	ignore: z.array(z.string()).nullish(),
	quantizations: z.array(z.string()).nullish(),
	sort: z
		.union([
			providerSort,
			z.looseObject({
				by: providerSort.nullish(),
				partition: z.string().nullish().describe('Endpoint grouping, such as model or none'),
			}),
		])
		.nullish(),
	preferred_min_throughput: performanceThreshold.nullish().describe('Preferred minimum output tokens per second'),
	preferred_max_latency: performanceThreshold.nullish().describe('Preferred maximum latency in seconds'),
	max_price: z.looseObject({ prompt: price, completion: price, image: price, audio: price, request: price }).optional(),
	options: z.looseObject({}).optional().describe('Provider-specific options'),
});

export const OpenRouterChatCompletionsRequestSchema = OpenAIChatCompletionsRequestSchema.extend({
	model: OpenAIChatCompletionsRequestSchema.shape.model.optional(),
	models: z.array(z.string()).optional().describe('Ordered model candidates'),
	provider: providerPreferences.nullish().describe('Provider routing preferences'),
});

export const OpenRouterChatCompletionUsageSchema = OpenAIChatCompletionUsageSchema.extend({
	cost: z.number().nullish(),
	is_byok: z.boolean().optional(),
	// Chat examples can contain only the aggregate upstream cost, without a split.
	cost_details: z
		.looseObject({
			upstream_inference_cost: z.number().nullish(),
			upstream_inference_prompt_cost: z.number().optional(),
			upstream_inference_completions_cost: z.number().optional(),
			upstream_inference_request_cost: z.number().optional(),
			server_tool_cost: z.number().nullish(),
		})
		.nullish(),
});

const providerName = z.string().optional().describe('Upstream provider name reported by OpenRouter');

export const OpenRouterChatCompletionsResponseSchema = OpenAIChatCompletionsResponseSchema.extend({
	provider: providerName,
	usage: OpenRouterChatCompletionUsageSchema.optional(),
});

export const OpenRouterChatCompletionsChunkSchema = OpenAIChatCompletionsChunkSchema.extend({
	provider: providerName,
	usage: OpenRouterChatCompletionUsageSchema.nullish(),
});

export type OpenRouterChatCompletionsRequest = z.infer<typeof OpenRouterChatCompletionsRequestSchema>;
export type OpenRouterChatCompletionUsage = z.infer<typeof OpenRouterChatCompletionUsageSchema>;
export type OpenRouterChatCompletionsResponse = z.infer<typeof OpenRouterChatCompletionsResponseSchema>;
export type OpenRouterChatCompletionsChunk = z.infer<typeof OpenRouterChatCompletionsChunkSchema>;
