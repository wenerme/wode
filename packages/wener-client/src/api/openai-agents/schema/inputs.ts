import { z } from 'zod';

// Retain nested tool and content variants by discriminator for forward compatibility.
export const OpenAIAgentTypedPayloadSchema = z.looseObject({ type: z.string() });
const typed = OpenAIAgentTypedPayloadSchema;

export const OpenAIAgentSessionInputMessageSchema = z.looseObject({
	type: z.literal('message').optional(),
	role: z.literal('user'),
	content: typed.array(),
});

export const OpenAIAgentSessionOutcomeParamSchema = z.looseObject({
	input: z.union([z.string(), typed.array()]).describe('Evaluation criteria and optional reference media'),
	max_iterations: z.number().describe('Maximum number of evaluations'),
	model: z.string().describe('Evaluation model identifier'),
});

// Initial session events and subsequent event submissions accept the same client inputs.
export const OpenAIAgentSessionInputSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('agent.session.input.message'),
		input: OpenAIAgentSessionInputMessageSchema.array(),
	}),
	z.looseObject({ type: z.literal('agent.session.input.cancel') }),
	z.looseObject({
		type: z.literal('agent.session.input.tool_result'),
		call_id: z.string(),
		turn_id: z.string(),
		success: z.boolean(),
		error: z.string().nullish(),
		output: z.union([z.string(), typed.array()]).nullish(),
	}),
	z.looseObject({
		type: z.literal('agent.session.input.mcp_approval_request_result'),
		request_id: z.string(),
		response: z.looseObject({ type: z.literal('mcp_tool_call'), decision: z.enum(['approve', 'deny', 'cancel']) }),
	}),
	z.looseObject({
		type: z.literal('agent.session.input.computer_use_approval_request_result'),
		request_id: z.string(),
		response: typed,
	}),
	z.looseObject({
		type: z.literal('agent.session.input.set_outcome'),
		outcome: OpenAIAgentSessionOutcomeParamSchema,
	}),
	z.looseObject({ type: z.literal('agent.session.input.clear_outcome') }),
]);
