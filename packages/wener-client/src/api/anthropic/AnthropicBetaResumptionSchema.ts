import { z } from 'zod';
import { AnthropicToolCallerSchema } from './AnthropicToolContentSchema';

// Beta Messages wire types (resumption-2026-10-08). Tokens and partial input are opaque.
export const AnthropicBetaResumptionParamSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('disabled') }),
	z.looseObject({ type: z.literal('enabled'), token: z.string().nullish() }),
]);
export type AnthropicBetaResumptionParam = z.infer<typeof AnthropicBetaResumptionParamSchema>;

const resumptionUnavailable = z.looseObject({ type: z.literal('unavailable') });

export const AnthropicBetaStopDetailsResumptionSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('available'), token: z.string().describe('Opaque continuation token') }),
	resumptionUnavailable,
]);
export type AnthropicBetaStopDetailsResumption = z.infer<typeof AnthropicBetaStopDetailsResumptionSchema>;

export const AnthropicBetaRefusalStopDetailsResumptionSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('available_on_other_model'), token: z.string().describe('Opaque fallback token') }),
	resumptionUnavailable,
]);
export type AnthropicBetaRefusalStopDetailsResumption = z.infer<typeof AnthropicBetaRefusalStopDetailsResumptionSchema>;

export const AnthropicBetaStopDetailsSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.enum(['pause_turn', 'max_tokens', 'server_timeout']),
		resumption: AnthropicBetaStopDetailsResumptionSchema,
	}),
	z.looseObject({
		type: z.literal('refusal'),
		category: z.string().nullable(),
		explanation: z.string().nullable(),
		fallback_credit_token: z.string().nullable(),
		fallback_has_prefill_claim: z.boolean().nullable(),
		recommended_model: z.string().nullable(),
		resumption: AnthropicBetaRefusalStopDetailsResumptionSchema.nullable(),
	}),
	z.looseObject({
		type: z.enum([
			'end_turn',
			'tool_use',
			'stop_sequence',
			'compaction',
			'model_context_window_exceeded',
			'schema_enforcement_failed',
		]),
	}),
]);
export type AnthropicBetaStopDetails = z.infer<typeof AnthropicBetaStopDetailsSchema>;

const incompleteTool = {
	name: z.string(),
	partial_json: z.string().describe('Incomplete tool input, possibly empty or invalid JSON; do not execute'),
	tool_use_id: z.string(),
};

export const AnthropicBetaIncompleteContentBlockSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('incomplete_text'),
		text: z.string(),
		citations: z.array(z.looseObject({ type: z.string() })).nullable(),
	}),
	z.looseObject({ type: z.literal('incomplete_thinking'), thinking: z.string() }),
	z.looseObject({
		type: z.literal('incomplete_tool_use'),
		...incompleteTool,
		toolset_name: z.string().nullable(),
		caller: AnthropicToolCallerSchema.optional(),
	}),
	z.looseObject({
		type: z.literal('incomplete_server_tool_use'),
		...incompleteTool,
		caller: AnthropicToolCallerSchema.optional(),
	}),
	z.looseObject({ type: z.literal('incomplete_mcp_tool_use'), ...incompleteTool, server_name: z.string() }),
]);
export type AnthropicBetaIncompleteContentBlock = z.infer<typeof AnthropicBetaIncompleteContentBlockSchema>;
