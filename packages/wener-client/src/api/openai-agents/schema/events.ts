import { z } from 'zod';
import { OpenAIAgentSessionInputSchema, OpenAIAgentTypedPayloadSchema as typed } from './inputs';
import { OpenAIAgentOutcomeEvaluationSchema, OpenAIAgentSessionSchema, OpenAIAgentUsageSchema } from './resources';

export { OpenAIAgentSessionInputSchema };

// POST accepts client inputs, while GET and streaming session creation emit server events.
export const OpenAIAgentSessionEventsCreateRequestSchema = z.looseObject({
	events: OpenAIAgentSessionInputSchema.array(),
});
export const OpenAIAgentSessionEventsCreateResponseSchema = z.void();
export const OpenAIAgentSessionEventsStreamRequestSchema = z.looseObject({
	include_obfuscation: z.boolean().optional(),
});
const event = z.looseObject({ event_id: z.string(), obfuscation: z.string().optional() });
const scoped = event.extend({ session_id: z.string(), turn_id: z.string().nullable() });
const output = scoped.extend({ item_id: z.string(), output_index: z.number() });
const text = output.extend({ content_index: z.number() });
const summary = output.extend({ summary_index: z.number() });
const turn = scoped.extend({
	turn_id: z.string(),
	turn: z.looseObject({
		object: z.literal('agent.session.turn'),
		id: z.string(),
		agent_id: z.string(),
		session_id: z.string(),
		subagent_id: z.string().nullable(),
		created_at: z.number(),
		started_at: z.number().nullable(),
		completed_at: z.number().nullable(),
		usage: OpenAIAgentUsageSchema.nullable(),
		error: z.looseObject({ code: z.string(), message: z.string() }).nullable(),
		status: z.enum(['queued', 'in_progress', 'waiting', 'completed', 'failed', 'cancelled']),
	}),
});
export const OpenAIAgentSessionKnownEventSchema = z.discriminatedUnion('type', [
	event.extend({
		type: z.enum([
			'agent.session.created',
			'agent.session.budget_reached',
			'agent.session.expired',
			'agent.session.failed',
			'agent.session.idle',
			'agent.session.in_progress',
			'agent.session.requires_action',
		]),
		session: OpenAIAgentSessionSchema,
	}),
	event.extend({
		type: z.literal('agent.session.budget_consumed_percentage'),
		session_id: z.string(),
		threshold_percentage: z.number(),
		spend_control: z.looseObject({ currency: z.string(), limit: z.number() }),
	}),
	event.extend({
		type: z.enum(['agent.session.outcome.set', 'agent.session.outcome.cleared']),
		session_id: z.string(),
		outcome_id: z.string(),
	}),
	scoped.extend({
		type: z.enum([
			'agent.session.outcome.evaluation.started',
			'agent.session.outcome.evaluation.heartbeat',
			'agent.session.outcome.evaluation.completed',
			'agent.session.outcome.evaluation.failed',
			'agent.session.outcome.evaluation.interrupted',
		]),
		turn_id: z.string(),
		evaluation: OpenAIAgentOutcomeEvaluationSchema,
	}),
	turn.extend({ type: z.enum(['agent.session.turn.created', 'agent.session.turn.in_progress']) }),
	turn.extend({
		type: z.enum(['agent.session.turn.completed', 'agent.session.turn.failed', 'agent.session.turn.cancelled']),
		usage: OpenAIAgentUsageSchema.nullable(),
	}),
	text.extend({ type: z.literal('agent.session.turn.output_text.delta'), delta: z.string() }),
	text.extend({ type: z.literal('agent.session.turn.output_text.done'), text: z.string() }),
	text.extend({
		type: z.enum(['agent.session.turn.content_part.added', 'agent.session.turn.content_part.done']),
		part: typed,
	}),
	scoped.extend({ type: z.literal('agent.session.turn.item.added'), output_index: z.number().nullable(), item: typed }),
	scoped.extend({ type: z.literal('agent.session.turn.item.done'), output_index: z.number(), item: typed }),
	summary.extend({ type: z.literal('agent.session.turn.reasoning_summary_part.added'), part: typed }),
	summary.extend({
		type: z.literal('agent.session.turn.reasoning_summary_part.done'),
		part: typed,
		status: z.literal('incomplete').nullable(),
	}),
	summary.extend({ type: z.literal('agent.session.turn.reasoning_summary_text.delta'), delta: z.string() }),
	summary.extend({ type: z.literal('agent.session.turn.reasoning_summary_text.done'), text: z.string() }),
	output.extend({ type: z.literal('agent.output.command_execution_output.delta'), delta: z.string() }),
	scoped.extend({
		type: z.enum([
			'agent.session.environment.connected',
			'agent.session.environment.disconnected',
			'agent.session.environment.expired',
			'agent.session.environment.failed',
			'agent.session.environment.pending',
			'agent.session.environment.ready',
			'agent.session.environment.suspended',
		]),
		environment: typed.extend({ id: z.string(), status: z.string() }),
	}),
	scoped.extend({
		type: z.literal('agent.session.environment.reset'),
		environment_id: z.string(),
		reset_count: z.number(),
	}),
	event.extend({
		type: z.enum(['agent.session.subagent.active', 'agent.session.subagent.closed', 'agent.session.subagent.created']),
		subagent: z.looseObject({
			object: z.literal('agent.session.subagent'),
			id: z.string(),
			session_id: z.string(),
			status: z.enum(['active', 'closed']),
			usage: OpenAIAgentUsageSchema.nullish().describe('Token usage across this subagent’s own turns'),
		}),
	}),
	event.extend({
		type: z.literal('error'),
		session_id: z.string(),
		error: typed.extend({ code: z.string().nullable(), message: z.string(), param: z.string().nullable() }),
	}),
]);
// Future server event kinds keep their payload without bypassing known event validation.
const knownTypes = new Set<string>(
	OpenAIAgentSessionKnownEventSchema.options.flatMap(({ shape: { type } }) =>
		type instanceof z.ZodEnum ? [...type.options] : [...type.values],
	),
);
export const OpenAIAgentSessionEventSchema = z.union([
	OpenAIAgentSessionKnownEventSchema,
	event.extend({
		type: z.string().refine((type) => !knownTypes.has(type) && !type.startsWith('agent.session.input.')),
	}),
]);
export type OpenAIAgentSessionInput = z.infer<typeof OpenAIAgentSessionInputSchema>;
export type OpenAIAgentSessionEventsCreateRequest = z.infer<typeof OpenAIAgentSessionEventsCreateRequestSchema>;
export type OpenAIAgentSessionEventsCreateResponse = z.infer<typeof OpenAIAgentSessionEventsCreateResponseSchema>;
export type OpenAIAgentSessionEventsStreamRequest = z.infer<typeof OpenAIAgentSessionEventsStreamRequestSchema>;
export type OpenAIAgentSessionKnownEvent = z.infer<typeof OpenAIAgentSessionKnownEventSchema>;
export type OpenAIAgentSessionEvent = z.infer<typeof OpenAIAgentSessionEventSchema>;
