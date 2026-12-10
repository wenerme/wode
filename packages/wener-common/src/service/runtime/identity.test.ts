import { SERVICE_DRY_RUN_UNSUPPORTED } from './dryRun';
import { describe, expect, it, vi } from 'vitest';
import { normalizeCliServices } from '../config';
import { createHttpServiceRuntimeClient } from './createHttpServiceRuntimeClient';
import { createServiceRuntime } from './createServiceRuntime';
import { createRemoteServiceToolClient } from './createServiceToolClient';
import { ServiceProviderRegistry } from './ServiceProviderRegistry';
import {
	SERVICE_IDENTITY_UNSUPPORTED,
	SERVICE_PRINCIPAL_UNSUPPORTED,
	type ServiceCallOptions,
	type ServiceProviderContext,
	type ServiceRuntimeClient,
} from './types';

function setup() {
	const contexts: ServiceProviderContext[] = [];
	const calls: unknown[] = [];
	const provider = (name: string, identities?: readonly string[]) => ({
		name,
		...(identities ? { identities, principalBinding: true } : {}),
		create(context: ServiceProviderContext) {
			contexts.push(context);
			return {
				getSchema: async () => ({ tools: { read: { inputSchema: {}, annotations: { readOnlyHint: true } } } }),
				call: async (_tool: string, _input: unknown, options?: ServiceCallOptions) => {
					calls.push(options?.principal === undefined ? options?.identity : [options.identity, options.principal]);
					return { ok: true };
				},
			};
		},
	});
	const portA = { auth: { marker: 'alpha-only' } };
	const runtime = createServiceRuntime({
		context: { services: normalizeCliServices({ a: { provider: 'alpha' }, b: { provider: 'beta' } }) },
		providers: new ServiceProviderRegistry([provider('alpha', ['tenant', 'user']), provider('beta')]),
		providerPorts: { alpha: portA, gamma: { other: true } },
	});
	return { runtime, contexts, calls, portA };
}

describe('provider-neutral identity and host ports', () => {
	it('declares identities in the schema, forwards an accepted value and rejects undeclared ones', async () => {
		const { runtime, calls } = setup();
		await expect(runtime.getSchema({ params: { service: 'a' } })).resolves.toMatchObject({ identities: ['tenant', 'user'], principalBinding: true });
		await expect(runtime.getSchema({ params: { service: 'b' } })).resolves.not.toHaveProperty('identities');
		await expect(runtime.getSchema({ params: { service: 'b' } })).resolves.not.toHaveProperty('principalBinding');
		const body = (identity: string) => ({ toolName: 'read', input: {}, identity });
		await expect(runtime.call({ params: { service: 'a' }, body: body('user') })).resolves.toEqual({ ok: true });
		await expect(runtime.call({ params: { service: 'a' }, body: body('auto') })).rejects.toThrow(SERVICE_IDENTITY_UNSUPPORTED);
		await expect(runtime.call({ params: { service: 'b' }, body: body('user') })).rejects.toThrow(SERVICE_IDENTITY_UNSUPPORTED);
		await expect(runtime.call({ params: { service: 'a' }, body: body('user') }, { identity: 'tenant' }))
			.rejects.toThrow('Conflicting service call context');
		const bound = { toolName: 'read', input: {}, identity: 'user', principal: 'app:subject' };
		await expect(runtime.call({ params: { service: 'a' }, body: bound })).resolves.toEqual({ ok: true });
		await expect(runtime.call({ params: { service: 'b' }, body: { toolName: 'read', input: {}, principal: 'app:subject' } }))
			.rejects.toThrow(SERVICE_PRINCIPAL_UNSUPPORTED);
		await expect(runtime.call({ params: { service: 'a' }, body: bound }, { principal: 'app:other' }))
			.rejects.toThrow('Conflicting service call context');
		expect(calls).toEqual(['user', ['user', 'app:subject']]);
		await runtime.close();
	});

	it('hands each provider only its own host ports', async () => {
		const { runtime, contexts, portA } = setup();
		await runtime.getSchema({ params: { service: 'a' } });
		await runtime.getSchema({ params: { service: 'b' } });
		expect(contexts.map((context) => context.hostPorts)).toEqual([portA, undefined]);
		await runtime.close();
	});

	it('fails closed over HTTP when the remote schema does not declare identity or principal binding', async () => {
		const remote = (schema: object) => {
			const fetch = vi.fn<typeof globalThis.fetch>(async (input) => String(input).endsWith('/schema')
				? Response.json({ ...schema, tools: { read: { inputSchema: {} } } })
				: Response.json({ ok: true }));
			return { fetch, client: createHttpServiceRuntimeClient({ baseUrl: 'https://example.test/api', fetch }) };
		};
		const params = { service: 'demo' };
		const old = remote({});
		await expect(old.client.call({ params, body: { toolName: 'read', input: {}, identity: 'user' } })).rejects.toThrow(SERVICE_IDENTITY_UNSUPPORTED);
		await expect(old.client.call({ params, body: { toolName: 'read', input: {}, principal: 'app:subject' } }))
			.rejects.toThrow(SERVICE_PRINCIPAL_UNSUPPORTED);
		// Each gated call reads the declaration, and no call request was sent.
		expect(old.fetch.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual(['/api/service/demo/schema', '/api/service/demo/schema']);
		const current = remote({ identities: ['tenant', 'user'], principalBinding: true });
		const body = { toolName: 'read', input: {}, identity: 'user', principal: 'app:subject' };
		await expect(current.client.call({ params, body })).resolves.toEqual({ ok: true });
		await expect(current.client.call({ params, body })).resolves.toEqual({ ok: true });
		const paths = current.fetch.mock.calls.map(([url]) => new URL(String(url)).pathname);
		expect(paths).toEqual(Array(2).fill(['/api/service/demo/schema', '/api/service/demo/call-bound']).flat());
		expect(JSON.parse(String(current.fetch.mock.calls.at(-1)![1]?.body))).toEqual(body);
	});

	it.each([404, 307, 200])('dispatches bound calls only to an explicit bound route (HTTP %i)', async (status) => {
		const { runtime, calls } = setup();
		const params = { service: 'a' };
		const ordinary = vi.fn(() => Response.json({ ok: true }));
		const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
			switch (new URL(String(url)).pathname) {
				case '/service/a/schema': return Response.json(await runtime.getSchema({ params }));
				case '/service/a/call': return ordinary();
				case '/service/a/call-bound': {
					expect(init).toMatchObject({ method: 'POST', redirect: 'error' });
					if (status === 404) return new Response(null, { status });
					if (status === 307) return Response.redirect('https://fixture.test/service/a/call', status);
					return Response.json(await runtime.call({ params, body: JSON.parse(String(init?.body)) }));
				}
				default: throw new Error('Unexpected route');
			}
		});
		try {
			const client = createHttpServiceRuntimeClient({ baseUrl: 'https://fixture.test', fetch });
			const result = client.call({ params, body: { toolName: 'read', input: {}, identity: 'user' } }, { principal: 'app:subject' });
			if (status === 200) await expect(result).resolves.toEqual({ ok: true });
			else await expect(result).rejects.toThrow(`HTTP ${status}`);
			expect(calls).toEqual(status === 200 ? [['user', 'app:subject']] : []);
			expect(ordinary).not.toHaveBeenCalled();
		} finally { await runtime.close(); }
	});

	it('fails closed after a remote is downgraded without sending the bound call', async () => {
		let declared = true;
		const fetch = vi.fn<typeof globalThis.fetch>(async (input) => String(input).endsWith('/schema')
			? Response.json({ ...(declared ? { identities: ['tenant', 'user'], principalBinding: true } : {}), tools: { read: { inputSchema: {} } } })
			: Response.json({ ok: true }));
		const client = createHttpServiceRuntimeClient({ baseUrl: 'https://example.test/api', fetch });
		const params = { service: 'demo' };
		await expect(client.call({ params, body: { toolName: 'read', input: {}, identity: 'user' } })).resolves.toEqual({ ok: true });
		declared = false;
		await expect(client.call({ params, body: { toolName: 'read', input: {}, identity: 'user' } })).rejects.toThrow(SERVICE_IDENTITY_UNSUPPORTED);
		await expect(client.call({ params, body: { toolName: 'read', input: {}, principal: 'app:subject' } }))
			.rejects.toThrow(SERVICE_PRINCIPAL_UNSUPPORTED);
		const calls = fetch.mock.calls.filter(([url]) => String(url).endsWith('/call'));
		expect(calls).toHaveLength(1);
	});

	it('re-reads the remote declaration for every preview and refuses it after a downgrade', async () => {
		let declared = true;
		const fetch = vi.fn<typeof globalThis.fetch>(async (input) =>
			String(input).endsWith('/schema')
				? Response.json({ tools: { write: { inputSchema: {}, annotations: declared ? { supportsDryRun: true } : {} } } })
				: Response.json({ ok: true }),
		);
		const client = createHttpServiceRuntimeClient({ baseUrl: 'https://example.test/api', fetch });
		const params = { service: 'demo' };
		await expect(client.call({ params, body: { toolName: 'write', input: { dryRun: true } } })).resolves.toEqual({ ok: true });
		declared = false;
		await expect(client.call({ params, body: { toolName: 'write', input: { dryRun: true } } })).rejects.toThrow(
			SERVICE_DRY_RUN_UNSUPPORTED,
		);
		await expect(client.call({ params, body: { toolName: 'missing', input: { dryRun: true } } })).rejects.toThrow(
			SERVICE_DRY_RUN_UNSUPPORTED,
		);
		expect(fetch.mock.calls.filter(([url]) => String(url).endsWith('/call'))).toHaveLength(1);
	});

	it('merges client-wide and per-call identity and principal in the generic tool client', async () => {
		const call = vi.fn<ServiceRuntimeClient['call']>(async () => ({ ok: true }));
		const runtime: ServiceRuntimeClient = { getSchema: async () => ({ tools: { read: { inputSchema: {} } } }), call };
		const client = await createRemoteServiceToolClient<{ read(input?: unknown, options?: ServiceCallOptions): Promise<unknown> }>(
			runtime, 'demo', { identity: 'user' },
		);
		await client.read({}, { principal: 'app:subject' });
		await client.read({}, { identity: 'user' });
		await expect(client.read({}, { identity: 'tenant' })).rejects.toThrow('Conflicting service call context');
		const scoped = await createRemoteServiceToolClient<{ read(input?: unknown, options?: ServiceCallOptions): Promise<unknown> }>(runtime, 'demo');
		await scoped.read({}, { identity: 'tenant' });
		expect(call.mock.calls.map(([request]) => request.body)).toEqual([
			{ toolName: 'read', input: {}, identity: 'user', principal: 'app:subject' },
			{ toolName: 'read', input: {}, identity: 'user' },
			{ toolName: 'read', input: {}, identity: 'tenant' },
		]);
	});
});
