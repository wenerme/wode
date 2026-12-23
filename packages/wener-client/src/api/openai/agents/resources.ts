import { z } from 'zod';
import {
	OpenAIAgentSessionInputMessageSchema,
	OpenAIAgentSessionInputSchema,
	OpenAIAgentSessionOutcomeParamSchema,
	OpenAIAgentTypedPayloadSchema,
} from './inputs';

export { OpenAIAgentSessionInputMessageSchema, OpenAIAgentTypedPayloadSchema };

// Wire resources from openai@7.80.0, src/resources/beta/agents.
export const OpenAIAgentsBetaHeaders = Object.freeze({ 'OpenAI-Beta': 'agents=v1' } as const);
// Validate the map without copying keys through a plain object's prototype setter.
const stringMap = z
	.unknown()
	.refine((value): value is Record<string, string> => {
		if (typeof value !== 'object' || value === null) return false;
		const prototype = Object.getPrototypeOf(value);
		return (
			(prototype === Object.prototype || prototype === null) &&
			Object.values(value).every((item) => typeof item === 'string')
		);
	}, 'Expected a metadata object with string values')
	.meta({ type: 'object', additionalProperties: { type: 'string' } });
const typed = OpenAIAgentTypedPayloadSchema;
const tier = z.enum(['auto', 'default', 'flex', 'priority', 'fast', 'ultrafast']);
const reasoning = z.looseObject({
	effort: z.enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'persistent']).nullable(),
	summary: z.enum(['concise', 'detailed', 'auto']).nullable(),
});
const text = z.looseObject({ verbosity: z.enum(['low', 'medium', 'high']), format: typed });
const multiAgent = z.looseObject({ enabled: z.boolean(), max_concurrent_subagents: z.number().nullable() });
const compaction = z.looseObject({ async: z.boolean() });
const experimental = z.looseObject({ time_awareness: z.boolean() });
const noDefaultSandbox = z.looseObject({ type: z.literal('none') });

export const OpenAIAgentDefaultEnvironmentParamSchema = z.discriminatedUnion('type', [
	noDefaultSandbox,
	z.looseObject({
		type: z.literal('openai_hosted'),
		capability_directories: z.array(z.string()).nullish(),
		container_size: z.string().nullish(),
		desktop: z.looseObject({}).nullish(),
		env: stringMap.nullish(),
		files: z.array(z.looseObject({})).nullish(),
		network: z.looseObject({}).nullish(),
		packages: z.looseObject({}).nullish(),
		plugins: z.array(z.looseObject({})).nullish(),
		setup_commands: z.array(z.looseObject({})).nullish(),
		skills: z.array(z.looseObject({})).nullish(),
	}),
]);

export const OpenAIAgentDefaultEnvironmentSchema = z.discriminatedUnion('type', [
	noDefaultSandbox,
	z.looseObject({
		type: z.literal('openai_hosted'),
		container_size: z.string().nullable(),
		desktop: z.looseObject({}).nullable(),
		network: z.looseObject({}).nullable(),
		packages: z.looseObject({}),
		setup_commands: z.array(z.looseObject({})).nullable(),
		skills: z.array(z.looseObject({})).nullish(),
	}),
]);

const agentSnapshot = z.looseObject({
	id: z.string(),
	model: z.string(),
	instructions: z.string().nullable(),
	name: z.string().nullable(),
	reasoning,
	text,
	multi_agent: multiAgent,
	service_tier: tier,
	tools: typed.array(),
	compaction: compaction.optional(),
	experimental: experimental.optional(),
});
export const OpenAIAgentSchema = agentSnapshot.extend({
	object: z.literal('agent'),
	metadata: stringMap,
	created_at: z.number(),
	updated_at: z.number(),
	default_environment: z.union([OpenAIAgentDefaultEnvironmentSchema, typed]).nullish(),
});
const agentParams = z.looseObject({
	model: z.string().optional(),
	instructions: z.string().nullish(),
	reasoning: reasoning.partial().nullish(),
	text: z.looseObject({ verbosity: text.shape.verbosity.nullish(), format: typed.nullish() }).nullish(),
	multi_agent: multiAgent.extend({ max_concurrent_subagents: z.number().optional() }).nullish(),
	tools: typed.array().nullish(),
	service_tier: tier.nullish(),
	compaction: z.looseObject({ async: z.boolean().nullish() }).nullish(),
	experimental: experimental.partial().optional(),
	default_environment: z.union([OpenAIAgentDefaultEnvironmentParamSchema, typed]).nullish(),
});
export const OpenAIAgentUpdateRequestSchema = agentParams.extend({
	metadata: stringMap.nullish(),
	name: z.string().nullish(),
});
export const OpenAIAgentCreateRequestSchema = OpenAIAgentUpdateRequestSchema.extend({ model: z.string() });
export const OpenAIAgentListRequestSchema = z.looseObject({
	after: z.string().optional(),
	limit: z.number().multipleOf(1).positive().optional(),
	order: z.enum(['asc', 'desc']).optional(),
});
export const OpenAIAgentListSchema = z.looseObject({ data: OpenAIAgentSchema.array(), has_more: z.boolean() });
export const OpenAIAgentDeletedSchema = z.looseObject({
	object: z.literal('agent.deleted'),
	id: z.string(),
	deleted: z.boolean(),
});

export const OpenAIAgentUsageSchema = z.looseObject({
	input_tokens: z.number(),
	input_tokens_details: z.looseObject({ cached_tokens: z.number() }),
	output_tokens: z.number(),
	output_tokens_details: z.looseObject({ reasoning_tokens: z.number() }),
	total_tokens: z.number(),
});
const cache = z.looseObject({ ttl: z.enum(['30m', '12h']) });
const spend = z.looseObject({ limit: z.number().nullable() });
const review = z.enum(['none', 'auto_review']);
export const OpenAIAgentSessionExpirationSchema = z.looseObject({
	anchor: z.string().describe('Session timestamp used to measure inactivity, such as last_active_at'),
	minutes: z.number().describe('Minutes of inactivity before expiration'),
});
export const OpenAIAgentSessionOutcomeSchema = OpenAIAgentSessionOutcomeParamSchema.extend({
	id: z.string(),
	remaining_iterations: z.number().describe('Evaluations remaining for the outcome'),
});
export const OpenAIAgentOutcomeEvaluationSchema = z.looseObject({
	id: z.string(),
	outcome_id: z.string(),
	session_id: z.string(),
	turn_id: z.string(),
	iteration: z.number().describe('Evaluation iteration'),
	status: z.string().describe('Evaluation status, such as queued or completed'),
	error: z.looseObject({ code: z.string(), message: z.string() }).nullable(),
	feedback: z.string().nullable(),
	usage: OpenAIAgentUsageSchema.nullable().describe('Tokens used by this evaluation'),
	verdict: z.string().nullable().describe('Evaluation verdict, such as pass or needs_revision'),
});
export const OpenAIAgentOutcomeEvaluationListRequestSchema = OpenAIAgentListRequestSchema;
export const OpenAIAgentOutcomeEvaluationListSchema = z.looseObject({
	data: OpenAIAgentOutcomeEvaluationSchema.array(),
	has_more: z.boolean(),
});
const expiresAfter = OpenAIAgentSessionExpirationSchema.nullish().describe('Inactivity timeout, or null to disable it');
const environment = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('none') }),
	z.looseObject({ type: z.literal('self_hosted'), workspace_directory: z.string() }),
	z.looseObject({ type: z.literal('openai_hosted') }),
]);
export const OpenAIAgentSessionSchema = z.looseObject({
	object: z.literal('agent.session'),
	id: z.string(),
	created_at: z.number(),
	last_active_at: z.number(),
	agent: agentSnapshot,
	environment,
	metadata: stringMap,
	error: z.string().nullable(),
	status: z.enum(['idle', 'in_progress', 'requires_action', 'failed', 'budget_reached']),
	required_actions: typed.array(),
	spend_control: spend.extend({ consumed: z.number().nullable() }),
	usage: OpenAIAgentUsageSchema.nullable(),
	vault_ids: z.string().array(),
	expires_after: expiresAfter,
	outcome: OpenAIAgentSessionOutcomeSchema.nullish(),
	prompt_cache_options: cache.nullish(),
	review: review.optional(),
});
export const OpenAIAgentSessionUpdateRequestSchema = z.looseObject({
	agent: agentParams
		.pick({ model: true, tools: true, service_tier: true })
		.extend({ reasoning: reasoning.pick({ effort: true }).partial().optional() })
		.optional(),
	metadata: stringMap.nullish(),
	expires_after: expiresAfter,
	prompt_cache_options: cache.partial().nullish(),
	review: review.optional(),
	spend_control: spend.nullish(),
	vault_ids: z.string().array().nullish(),
});
export const OpenAIAgentSessionCreateRequestSchema = OpenAIAgentSessionUpdateRequestSchema.extend({
	agent: agentParams.optional(),
	agent_id: z.string().optional(),
	environment: environment.optional().describe('Session execution environment, or omit to use a saved default'),
	events: OpenAIAgentSessionInputSchema.array().nullish().describe('Initial session input events in submission order'),
	input: z.union([z.string(), OpenAIAgentSessionInputMessageSchema.array()]).nullish(),
	stream: z.boolean().optional(),
	stream_options: z.looseObject({ include_obfuscation: z.boolean().optional() }).optional(),
});
export const OpenAIAgentSessionListRequestSchema = OpenAIAgentListRequestSchema.extend({
	agent_id: z.string().optional(),
	fleet_id: z.string().optional().describe('Filter sessions by fleet membership'),
	metadata: stringMap.optional(),
});
export const OpenAIAgentSessionListSchema = z.looseObject({
	data: OpenAIAgentSessionSchema.array(),
	has_more: z.boolean(),
});
export const OpenAIAgentSessionDeletedSchema = OpenAIAgentDeletedSchema.extend({
	object: z.literal('agent.session.deleted'),
});

export type OpenAIAgentTypedPayload = z.infer<typeof OpenAIAgentTypedPayloadSchema>;
export type OpenAIAgentDefaultEnvironmentParam = z.infer<typeof OpenAIAgentDefaultEnvironmentParamSchema>;
export type OpenAIAgentDefaultEnvironment = z.infer<typeof OpenAIAgentDefaultEnvironmentSchema>;
export type OpenAIAgent = z.infer<typeof OpenAIAgentSchema>;
export type OpenAIAgentUpdateRequest = z.infer<typeof OpenAIAgentUpdateRequestSchema>;
export type OpenAIAgentCreateRequest = z.infer<typeof OpenAIAgentCreateRequestSchema>;
export type OpenAIAgentListRequest = z.infer<typeof OpenAIAgentListRequestSchema>;
export type OpenAIAgentList = z.infer<typeof OpenAIAgentListSchema>;
export type OpenAIAgentDeleted = z.infer<typeof OpenAIAgentDeletedSchema>;
export type OpenAIAgentUsage = z.infer<typeof OpenAIAgentUsageSchema>;
export type OpenAIAgentSessionExpiration = z.infer<typeof OpenAIAgentSessionExpirationSchema>;
export type OpenAIAgentSessionOutcome = z.infer<typeof OpenAIAgentSessionOutcomeSchema>;
export type OpenAIAgentOutcomeEvaluation = z.infer<typeof OpenAIAgentOutcomeEvaluationSchema>;
export type OpenAIAgentOutcomeEvaluationListRequest = z.infer<typeof OpenAIAgentOutcomeEvaluationListRequestSchema>;
export type OpenAIAgentOutcomeEvaluationList = z.infer<typeof OpenAIAgentOutcomeEvaluationListSchema>;
export type OpenAIAgentSession = z.infer<typeof OpenAIAgentSessionSchema>;
export type OpenAIAgentSessionInputMessage = z.infer<typeof OpenAIAgentSessionInputMessageSchema>;
export type OpenAIAgentSessionUpdateRequest = z.infer<typeof OpenAIAgentSessionUpdateRequestSchema>;
export type OpenAIAgentSessionCreateRequest = z.infer<typeof OpenAIAgentSessionCreateRequestSchema>;
export type OpenAIAgentSessionListRequest = z.infer<typeof OpenAIAgentSessionListRequestSchema>;
export type OpenAIAgentSessionList = z.infer<typeof OpenAIAgentSessionListSchema>;
export type OpenAIAgentSessionDeleted = z.infer<typeof OpenAIAgentSessionDeletedSchema>;
