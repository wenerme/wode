import { z } from 'zod';
import {
	AnthropicBetaIncompleteContentBlockSchema,
	AnthropicBetaResumptionParamSchema,
	AnthropicBetaStopDetailsSchema,
} from './AnthropicBetaResumptionSchema';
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
	AnthropicCacheControlSchema,
	AnthropicServerToolUsageSchema,
	AnthropicToolChoiceSchema,
	AnthropicToolSchema,
} from './AnthropicToolsSchema';

export const AnthropicTextContentBlockSchema = z.looseObject({
	type: z.literal('text'),
	text: z.string(),
});

export const AnthropicImageContentBlockSchema = z.looseObject({
	type: z.literal('image'),
	source: z.union([
		z.looseObject({ type: z.literal('base64'), media_type: z.string(), data: z.string() }),
		z.looseObject({ type: z.literal('url'), url: z.string() }),
		z.looseObject({ type: z.literal('file'), file_id: z.string() }),
	]),
});

export const AnthropicThinkingContentBlockSchema = z.looseObject({
	type: z.literal('thinking'),
	thinking: z.string(),
	signature: z.string().optional(),
});

export const AnthropicRedactedThinkingContentBlockSchema = z.looseObject({
	type: z.literal('redacted_thinking'),
	data: z.string(),
});

export const AnthropicContainerUploadContentBlockSchema = z.looseObject({
	type: z.literal('container_upload'),
	file_id: z.string().describe('File identifier for the container'),
});

export const AnthropicContainerUploadParamSchema = AnthropicContainerUploadContentBlockSchema.extend({
	cache_control: AnthropicCacheControlSchema.nullish(),
});

// Exact branches run first; this fallback preserves unknown and incomplete known content blocks.
const AnthropicUnknownContentBlockSchema = z.looseObject({ type: z.string() });

export const AnthropicInputContentBlockSchema = z.union([
	AnthropicTextContentBlockSchema,
	AnthropicImageContentBlockSchema,
	AnthropicToolUseContentBlockSchema,
	AnthropicToolResultContentBlockSchema,
	AnthropicServerToolUseParamSchema,
	AnthropicServerToolResultParamSchema,
	AnthropicBetaMcpToolResultParamSchema,
	AnthropicThinkingContentBlockSchema,
	AnthropicRedactedThinkingContentBlockSchema,
	AnthropicContainerUploadParamSchema,
	AnthropicUnknownContentBlockSchema,
]);

export const AnthropicOutputContentBlockSchema = z.union([
	AnthropicTextContentBlockSchema,
	AnthropicOutputToolUseContentBlockSchema,
	AnthropicServerToolUseContentBlockSchema,
	AnthropicServerToolResultContentBlockSchema,
	AnthropicBetaMcpToolResultBlockSchema,
	AnthropicThinkingContentBlockSchema,
	AnthropicRedactedThinkingContentBlockSchema,
	AnthropicContainerUploadContentBlockSchema,
	AnthropicUnknownContentBlockSchema,
]);

export const AnthropicContentBlockSchema = AnthropicInputContentBlockSchema;

export const AnthropicMessageParamSchema = z.looseObject({
	role: z.string(),
	content: z.union([z.string(), z.array(AnthropicInputContentBlockSchema)]),
});

const AnthropicMessageRequestOptions = {
	cache_control: AnthropicCacheControlSchema.nullish().describe('Request-level cache control'),
	// Keep the generic wire envelope compatible with future and incomplete known variants;
	// use AnthropicBetaResumptionParamSchema to validate the exact official shape.
	resumption: z
		.union([AnthropicBetaResumptionParamSchema, z.looseObject({ type: z.string() })])
		.nullish()
		.describe('Beta continuation options'),
	speed: z.string().nullish().describe('Inference speed'),
	user_profile_id: z.string().optional(),
	workspace_id: z.string().optional(),
};

export const AnthropicMessagesRequestSchema = z.looseObject({
	...AnthropicMessageRequestOptions,
	model: z.string().describe('Model identifier'),
	max_tokens: z.number().multipleOf(1).describe('Maximum output tokens'),
	server_timeout_minutes: z.number().multipleOf(1).min(15).max(60).nullish().describe('Beta server timeout in minutes'),
	messages: z.array(AnthropicMessageParamSchema).describe('Conversation messages'),
	system: z
		.union([z.string(), z.array(z.unknown())])
		.optional()
		.describe('System instructions'),
	stream: z.boolean().optional().describe('Stream response'),
	tools: z.array(AnthropicToolSchema).optional().describe('Available tools'),
	tool_choice: AnthropicToolChoiceSchema.optional().describe('Tool choice strategy'),
	temperature: z.number().finite().optional().describe('Sampling temperature'),
	top_p: z.number().finite().optional().describe('Nucleus sampling threshold'),
	top_k: z.number().multipleOf(1).optional().describe('Top-k sampling count'),
	stop_sequences: z.array(z.string()).optional().describe('Stop sequences'),
	metadata: z
		.looseObject({ user_id: z.string().nullish().describe('End-user identifier') })
		.optional()
		.describe('Additional request metadata'),
	service_tier: z.string().optional().describe('Service tier'),
	inference_geo: z.string().nullish().describe('Inference region'),
	container: z
		.union([z.string(), z.looseObject({ id: z.string().nullish(), skills: z.array(z.unknown()).nullish() })])
		.nullish(),
	diagnostics: z.looseObject({ previous_message_id: z.string().nullish() }).nullish(),
	thinking: z.unknown().optional().describe('Reasoning settings'),
	output_config: z.unknown().optional().describe('Output settings'),
});

// Count Tokens 请求是 Messages 请求的子集：不要求 max_tokens，不支持 stream
export const AnthropicMessagesCountTokensRequestSchema = z.looseObject({
	...AnthropicMessageRequestOptions,
	model: z.string().describe('Model identifier'),
	messages: z.array(AnthropicMessageParamSchema).describe('Messages to count'),
	system: z.union([z.string(), z.array(z.unknown())]).optional(),
	tools: z.array(AnthropicToolSchema).optional(),
	tool_choice: AnthropicToolChoiceSchema.optional(),
	thinking: z.unknown().optional(),
	output_config: z.unknown().optional(),
});
export type AnthropicMessagesCountTokensRequest = z.infer<typeof AnthropicMessagesCountTokensRequestSchema>;

export const AnthropicMessagesCountTokensResponseSchema = z.looseObject({
	input_tokens: z.number().multipleOf(1).describe('Input token count'),
});
export type AnthropicMessagesCountTokensResponse = z.infer<typeof AnthropicMessagesCountTokensResponseSchema>;

export const AnthropicMessageUsageSchema = z.looseObject({
	input_tokens: z.number().multipleOf(1).describe('Input token count'),
	output_tokens: z.number().multipleOf(1).describe('Output token count'),
	cache_creation_input_tokens: z.number().multipleOf(1).nullish().describe('Cache creation input token count'),
	cache_read_input_tokens: z.number().multipleOf(1).nullish().describe('Cache read input token count'),
	cache_creation: z
		.looseObject({
			ephemeral_1h_input_tokens: z.number().multipleOf(1).optional(),
			ephemeral_5m_input_tokens: z.number().multipleOf(1).optional(),
		})
		.nullish(),
	inference_geo: z.string().nullish().describe('Inference region'),
	output_tokens_details: z
		.looseObject({ thinking_tokens: z.number().multipleOf(1).describe('Reasoning token count') })
		.nullish()
		.describe('Output token details'),
	server_tool_use: AnthropicServerToolUsageSchema.partial().nullish().describe('Server tool usage'),
	service_tier: z.string().nullish().describe('Service tier'),
	speed: z.string().nullish().describe('Inference speed'),
});

export const AnthropicMessageStreamUsageSchema = AnthropicMessageUsageSchema.partial().extend({
	input_tokens: z.number().multipleOf(1).nullish().describe('Input token count'),
	output_tokens: z.number().multipleOf(1).optional().describe('Output token count'),
});

const AnthropicWireStopDetailsSchema = z
	.union([AnthropicBetaStopDetailsSchema, z.looseObject({ type: z.string() })])
	.nullish();

export const AnthropicMessagesResponseSchema = z.looseObject({
	id: z.string().describe('Message identifier'),
	container: z.looseObject({}).nullish(),
	type: z.string().min(1),
	role: z.string().min(1),
	content: z.array(AnthropicOutputContentBlockSchema).describe('Output content parts'),
	incomplete_content: z
		.array(z.union([AnthropicBetaIncompleteContentBlockSchema, AnthropicUnknownContentBlockSchema]))
		.optional()
		.describe('Beta content omitted before completion; not request history or executable tool calls'),
	model: z.string().describe('Model identifier'),
	stop_reason: z.string().nullable().describe('Stop reason'),
	stop_details: AnthropicWireStopDetailsSchema,
	stop_sequence: z.string().nullable().describe('Stop sequence'),
	usage: AnthropicMessageUsageSchema.describe('Token usage'),
});

export const AnthropicMessageStartEventSchema = z.looseObject({
	type: z.literal('message_start'),
	message: AnthropicMessagesResponseSchema,
});

export const AnthropicContentBlockStartEventSchema = z.looseObject({
	type: z.literal('content_block_start'),
	index: z.number().multipleOf(1),
	content_block: AnthropicOutputContentBlockSchema,
});

export const AnthropicInputJsonDeltaSchema = z.looseObject({
	type: z.literal('input_json_delta'),
	partial_json: z.string().describe('Fragment of tool input JSON'),
});

export const AnthropicKnownContentBlockDeltaSchema = z.discriminatedUnion('type', [
	AnthropicInputJsonDeltaSchema,
	z.looseObject({ type: z.literal('text_delta'), text: z.string() }),
	z.looseObject({ type: z.literal('citations_delta'), citation: z.looseObject({ type: z.string() }) }),
	z.looseObject({ type: z.literal('thinking_delta'), thinking: z.string() }),
	z.looseObject({ type: z.literal('signature_delta'), signature: z.string() }),
]);

export const AnthropicContentBlockDeltaEventSchema = z.looseObject({
	type: z.literal('content_block_delta'),
	index: z.number().multipleOf(1),
	delta: z.union([AnthropicKnownContentBlockDeltaSchema, z.looseObject({ type: z.string() })]),
	replayed: z.boolean().optional().describe('Beta output already shown by the response that issued the token'),
});

export const AnthropicContentBlockStopEventSchema = z.looseObject({
	type: z.literal('content_block_stop'),
	index: z.number().multipleOf(1),
	incomplete: z.boolean().optional().describe('Beta block omitted because it did not finish'),
});

export const AnthropicMessageDeltaEventSchema = z.looseObject({
	type: z.literal('message_delta'),
	delta: z.looseObject({
		container: z.looseObject({}).nullish(),
		stop_details: AnthropicWireStopDetailsSchema,
		stop_reason: z.string().nullable(),
		stop_sequence: z.string().nullable(),
	}),
	usage: AnthropicMessageStreamUsageSchema,
});

export const AnthropicMessageStopEventSchema = z.looseObject({
	type: z.literal('message_stop'),
});

export const AnthropicPingEventSchema = z.looseObject({ type: z.literal('ping') });

export const AnthropicErrorEventSchema = z.looseObject({
	type: z.literal('error'),
	error: z.looseObject({ type: z.string(), message: z.string() }),
});

// Exact event branches run first; this fallback preserves unknown and incomplete known events.
const AnthropicUnknownStreamEventSchema = z.looseObject({ type: z.string() });

export const AnthropicMessagesStreamEventSchema = z.union([
	AnthropicMessageStartEventSchema,
	AnthropicContentBlockStartEventSchema,
	AnthropicContentBlockDeltaEventSchema,
	AnthropicContentBlockStopEventSchema,
	AnthropicMessageDeltaEventSchema,
	AnthropicMessageStopEventSchema,
	AnthropicPingEventSchema,
	AnthropicErrorEventSchema,
	AnthropicUnknownStreamEventSchema,
]);

export type AnthropicMessagesRequest = z.infer<typeof AnthropicMessagesRequestSchema>;
export type AnthropicMessageUsage = z.infer<typeof AnthropicMessageUsageSchema>;
export type AnthropicMessageStreamUsage = z.infer<typeof AnthropicMessageStreamUsageSchema>;
export type AnthropicMessagesResponse = z.infer<typeof AnthropicMessagesResponseSchema>;
export type AnthropicMessagesStreamEvent = z.infer<typeof AnthropicMessagesStreamEventSchema>;
