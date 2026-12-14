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
	it('requires a positive integer limit for both agent lists', () => {
		for (const schema of [wire.OpenAIAgentListRequestSchema, wire.OpenAIAgentSessionListRequestSchema]) {
			expect(schema.parse({})).toStrictEqual({});
			expect(schema.parse({ limit: 1 })).toStrictEqual({ limit: 1 });
			for (const limit of [-1, 0, 1.5]) expect(schema.safeParse({ limit }).success).toBe(false);
		}
	});
	it('preserves session expiration policies, explicit null, and omission', () => {
		const create = { environment: { type: 'none' } };
		const expiration = { anchor: 'last_active_at', minutes: 30, providerField: { keep: null } };
		for (const fields of [{ expires_after: expiration }, { expires_after: null }, {}]) {
			expect(wire.OpenAIAgentSessionCreateRequestSchema.parse({ ...create, ...fields })).toStrictEqual({
				...create,
				...fields,
			});
			expect(wire.OpenAIAgentSessionUpdateRequestSchema.parse(fields)).toStrictEqual(fields);
		}
		expect(wire.OpenAIAgentSessionUpdateRequestSchema.safeParse({ expires_after: { minutes: 30 } }).success).toBe(
			false,
		);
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
		const expired = {
			...frame,
			type: 'agent.session.expired',
			session: { ...session, expires_after: { anchor: 'last_active_at', minutes: 30 }, providerField: true },
		};
		expect(wire.OpenAIAgentSessionKnownEventSchema.parse(expired)).toStrictEqual(expired);
		const futureAnchor = {
			...expired,
			session: { ...expired.session, expires_after: { anchor: 'provider_timestamp', minutes: 30 } },
		};
		expect(wire.OpenAIAgentSessionEventSchema.parse(futureAnchor)).toStrictEqual(futureAnchor);
		expect(wire.OpenAIAgentSessionSchema.parse({ ...session, expires_after: null })).toStrictEqual({
			...session,
			expires_after: null,
		});
		expect(wire.OpenAIAgentSessionSchema.safeParse({ ...session, spend_control: undefined }).success).toBe(false);
		expect(wire.OpenAIAgentSessionSchema.safeParse({ ...session, prompt_cache_options: {} }).success).toBe(false);
	});
	it('keeps POST inputs and GET stream frames distinct', () => {
		const request: wire.OpenAIAgentSessionEventsCreateRequest = {
			events: [
				{
					type: 'agent.session.input.message',
					input: [{ role: 'user', content: [{ type: 'input_text', text: 'hi' }] }],
				},
				{ type: 'agent.session.input.cancel' },
				{ type: 'agent.session.input.tool_result', call_id: 'c', turn_id: 't', success: true, output: 'ok' },
				{
					type: 'agent.session.input.mcp_approval_request_result',
					request_id: 'r',
					response: { type: 'mcp_tool_call', decision: 'approve' },
				},
				{
					type: 'agent.session.input.computer_use_approval_request_result',
					request_id: 'r',
					response: { type: 'computer_use' },
				},
			],
		};
		expect(wire.OpenAIAgentSessionEventsCreateRequestSchema.parse(request)).toEqual(request);
		expect(wire.OpenAIAgentSessionEventsCreateResponseSchema.parse(undefined)).toBeUndefined();
		for (const input of request.events) {
			expect(wire.OpenAIAgentSessionEventSchema.safeParse({ ...input, event_id: 'e' }).success).toBe(false);
		}
		const future = { type: 'agent.session.future', event_id: 'e', extra: [1] };
		expect(wire.OpenAIAgentSessionEventSchema.parse(future)).toEqual(future);
		expect(wire.OpenAIAgentSessionInputSchema.safeParse(future).success).toBe(false);
		expect(
			wire.OpenAIAgentSessionEventSchema.safeParse({ ...future, type: 'agent.session.turn.output_text.delta' }).success,
		).toBe(false);
	});
	it('preserves a subagent usage snapshot, an explicit null, and omission', () => {
		const usage = {
			input_tokens: 9,
			input_tokens_details: { cached_tokens: 2, future_count: 1 },
			output_tokens: 3,
			output_tokens_details: { reasoning_tokens: 0 },
			total_tokens: 12,
		};
		const subagent = { id: 'sub', object: 'agent.session.subagent', session_id: 's', status: 'closed' };
		const frame = { type: 'agent.session.subagent.closed', event_id: 'e', subagent };
		for (const fields of [{ usage }, { usage: null }, {}]) {
			const expected = { ...frame, subagent: { ...subagent, ...fields } };
			expect(wire.OpenAIAgentSessionEventSchema.parse(expected)).toStrictEqual(expected);
		}
		expect(
			wire.OpenAIAgentSessionEventSchema.safeParse({ ...frame, subagent: { ...subagent, usage: {} } }).success,
		).toBe(false);
	});
	it.each([
		{ type: 'agent.session.input.message', input: [{ role: 'assistant', content: [] }] },
		{ type: 'agent.session.input.tool_result', call_id: 'c', turn_id: 't', success: 'yes' },
		{
			type: 'agent.session.input.mcp_approval_request_result',
			request_id: 'r',
			response: { type: 'mcp_tool_call', decision: 'unknown' },
		},
		{ type: 'agent.session.input.computer_use_approval_request_result', request_id: 'r', response: {} },
		{ type: 'agent.session.input.future' },
	])('rejects unsupported or malformed client input $type', (input) => {
		expect(wire.OpenAIAgentSessionEventsCreateRequestSchema.safeParse({ events: [input] }).success).toBe(false);
		expect(wire.OpenAIAgentSessionEventSchema.safeParse({ ...input, event_id: 'e' }).success).toBe(false);
	});
	it.each([
		'agent.session.expired',
		'agent.session.requires_action',
		'agent.session.turn.in_progress',
		'agent.session.turn.cancelled',
		'agent.session.turn.content_part.done',
		'agent.session.environment.ready',
		'agent.session.subagent.closed',
	])('does not fall back when enum-discriminated event %s lacks its payload', (type) => {
		expect(wire.OpenAIAgentSessionEventSchema.safeParse({ type, event_id: 'e' }).success).toBe(false);
	});
});
