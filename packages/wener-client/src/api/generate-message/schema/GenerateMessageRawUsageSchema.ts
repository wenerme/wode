import { z } from 'zod';
import { GeminiUsageMetadataSchema } from '../../gemini/GeminiGenerateContentSchema';

const tokenCount = z.number().int().nonnegative();

/** 生成消息协议的原生 usage 字段，不归一化 token 计数。 */
export const GenerateMessageRawUsageSchema = z.looseObject({
	// OpenAI /v1/chat/completions
	prompt_tokens: z.number().optional().describe('Input token count'),
	completion_tokens: z.number().optional().describe('Output token count'),
	total_tokens: z.number().optional().describe('Total token count'),

	completion_tokens_details: z
		.looseObject({
			accepted_prediction_tokens: z.number().optional().describe('Accepted prediction token count'),
			audio_tokens: z.number().optional().describe('Audio output token count'),
			reasoning_tokens: z.number().optional().describe('Reasoning output token count'),
			rejected_prediction_tokens: z.number().optional().describe('Rejected prediction token count'),
			safety_tokens: tokenCount.optional().describe('DeepSeek safety review token count'),
		})
		.nullish(),

	// DeepSeek 的原生 Chat usage 将缓存命中与未命中分别计数。
	prompt_cache_hit_tokens: tokenCount.optional(),
	prompt_cache_miss_tokens: tokenCount.optional(),

	prompt_tokens_details: z
		.looseObject({
			audio_tokens: z.number().optional().describe('Audio input token count'),
			cached_tokens: z.number().optional().describe('Cached input token count'),
			text_tokens: z.number().optional().describe('Text input token count'),
			image_tokens: z.number().optional().describe('Image input token count'),
		})
		.nullish(),

	// OpenAI response
	input_tokens: z.number().nullish().describe('Input token count'),
	input_tokens_details: z
		.looseObject({
			cached_tokens: z.number().optional().describe('Cached input token count'),
			text_tokens: z.number().optional().describe('Text input token count'),
			image_tokens: z.number().optional().describe('Image input token count'),
		})
		.nullish(),
	output_tokens: z.number().optional().describe('Output token count'),
	output_tokens_details: z
		.looseObject({
			reasoning_tokens: z.number().optional().describe('Reasoning output token count'),
		})
		.nullish(),

	// Anthropic input_tokens, output_tokens
	cache_creation: z
		.looseObject({
			ephemeral_1h_input_tokens: z.number().optional().describe('1-hour cache creation input token count'),
			ephemeral_5m_input_tokens: z.number().optional().describe('5-minute cache creation input token count'),
		})
		.nullish(),

	cache_creation_input_tokens: z.number().nullish().describe('Cache creation input token count'),
	cache_read_input_tokens: z.number().nullish().describe('Cache read input token count'),
	// DeepSeek 与 Anthropic 使用相同的对象名、不同的计数名；旧响应或流式增量可能只包含部分字段。
	server_tool_use: z
		.looseObject({
			tool_search: tokenCount.optional(),
			tool_fetch: tokenCount.optional(),
			tool_image_search: tokenCount.optional(),
			web_search_requests: tokenCount.optional(),
			web_fetch_requests: tokenCount.optional(),
		})
		.nullish(),

	// Gemini usageMetadata 保留原生 camelCase；工具提示 token 不是工具调用次数。
	toolUsePromptTokenCount: GeminiUsageMetadataSchema.shape.toolUsePromptTokenCount,
	toolUsePromptTokensDetails: GeminiUsageMetadataSchema.shape.toolUsePromptTokensDetails,

	service_tier: z.string().nullish().describe('Service tier'),

	num_search_queries: z.number().nullish().describe('Search query count'),

	cost: z.number().nullish().describe('Request cost'),
});

export type GenerateMessageRawUsage = z.input<typeof GenerateMessageRawUsageSchema>;
