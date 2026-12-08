import { describe, expect, it } from 'vitest';
import * as wire from './index';

describe('OpenAI Managed Agents Beta wire', () => {
	it('preserves sparse create/update requests and nullable resets', () => {
		expect(wire.OpenAIAgentsBetaHeaders).toEqual({ 'OpenAI-Beta': 'agents=v1' });
		expect(wire.OpenAIAgentCreateRequestSchema.parse({ model: 'model' })).toEqual({ model: 'model' });
		const create = { environment: { type: 'none' }, stream: true, prompt_cache_options: {}, spend_control: null };
		expect(wire.OpenAIAgentSessionCreateRequestSchema.parse(create)).toEqual(create);
		const update = { prompt_cache_options: null, spend_control: { limit: null } };
		expect(wire.OpenAIAgentSessionUpdateRequestSchema.parse(update)).toEqual(update);
	});
	it('validates metadata values without dropping literal JSON map keys', () => {
		const request = JSON.parse('{"model":"m","metadata":{"__proto__":"label","constructor":"value"}}');
		const parsed = wire.OpenAIAgentCreateRequestSchema.parse(request);
		expect(JSON.stringify(parsed.metadata)).toBe(JSON.stringify(request.metadata));
		expect(Object.getPrototypeOf(parsed.metadata)).toBe(Object.prototype);
		expect(wire.OpenAIAgentCreateRequestSchema.safeParse({ model: 'm', metadata: { count: 1 } }).success).toBe(false);
	});
	it('preserves session snapshots inside SSE frames and enforces resource fields', () => {
		const agent = {
			id: 'a',
			model: 'model',
			name: null,
			instructions: null,
			tools: [],
			service_tier: 'auto',
			reasoning: { effort: null, summary: null },
			text: { format: { type: 'text' }, verbosity: 'low' },
			multi_agent: { enabled: false, max_concurrent_subagents: null },
		};
		const resource = { ...agent, object: 'agent', created_at: 1, updated_at: 2, metadata: {} };
		expect(wire.OpenAIAgentSchema.parse(resource)).toEqual(resource);
		const session = {
			id: 's',
			object: 'agent.session',
			agent,
			environment: { type: 'none' },
			created_at: 1,
			last_active_at: 2,
			metadata: {},
			error: null,
			status: 'idle',
			required_actions: [],
			vault_ids: [],
			usage: null,
			prompt_cache_options: { ttl: '12h' },
			spend_control: { consumed: null, limit: null },
			extra: 'keep',
		};
		const frame = { type: 'agent.session.created', event_id: 'e', session };
		expect(wire.OpenAIAgentSessionEventSchema.parse(frame)).toEqual(frame);
		expect(wire.OpenAIAgentSessionSchema.safeParse({ ...session, spend_control: undefined }).success).toBe(false);
		expect(wire.OpenAIAgentSessionSchema.safeParse({ ...session, prompt_cache_options: {} }).success).toBe(false);
	});
	it('keeps POST inputs and GET stream frames distinct', () => {
		const request = { events: [{ type: 'agent.session.input.cancel' }] };
		expect(wire.OpenAIAgentSessionEventsCreateRequestSchema.parse(request)).toEqual(request);
		expect(wire.OpenAIAgentSessionEventsCreateResponseSchema.parse(undefined)).toBeUndefined();
		const future = { type: 'agent.session.future', event_id: 'e', extra: [1] };
		expect(wire.OpenAIAgentSessionEventSchema.parse(future)).toEqual(future);
		expect(wire.OpenAIAgentSessionInputSchema.safeParse(future).success).toBe(false);
		expect(
			wire.OpenAIAgentSessionEventSchema.safeParse({ ...future, type: 'agent.session.turn.output_text.delta' }).success,
		).toBe(false);
	});
});
