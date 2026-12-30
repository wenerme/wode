import { describe, expect, it, vi } from 'vitest';
import { CliConfigError, type CliServiceConfig, normalizeCliServices } from '../config';
import { createHttpServiceRuntimeClient } from './createHttpServiceRuntimeClient';
import { createServiceProviderAdapter } from './createServiceProviderAdapter';
import { createServiceRuntime } from './createServiceRuntime';
import { createRemoteServiceToolClient } from './createServiceToolClient';
import { ServiceProviderRegistry } from './ServiceProviderRegistry';
import type { ServiceProviderContext, ServiceRuntimeClient } from './types';

describe('service runtime', () => {
	it('snapshots only the service context and isolates it from later host changes', async () => {
		const context = {
			services: normalizeCliServices({ example: { provider: 'test' } }),
			get prompts(): never {
				throw new Error('Host context must not be read');
			},
		};
		const create = vi.fn(({ context }: ServiceProviderContext) => {
			expect(Object.keys(context)).toEqual(['services']);
			return { getSchema: async () => ({ tools: {} }), call: async () => null };
		});
		const runtime = createServiceRuntime({
			context,
			providers: new ServiceProviderRegistry([{ name: 'test', create }]),
		});
		context.services.example.provider = 'changed';
		await expect(runtime.getSchema({ params: { service: 'example' } })).resolves.toEqual({ tools: {} });
		expect(create).toHaveBeenCalledTimes(1);
		await runtime.close();
	});
	it.each([
		{ entry: 'schema', deferConfigResolution: false },
		{ entry: 'call', deferConfigResolution: true },
	])('$entry rejects undeclared secrets before checking or creating a provider (deferred: $deferConfigResolution)', async ({ entry, deferConfigResolution }) => {
		const checkConfig = vi.fn();
		const create = vi.fn();
		const getEnv = vi.fn();
		const runtime = createServiceRuntime({
			context: { services: normalizeCliServices([{ name: 'example', type: 'test', options: { token: '${secrets.FIXTURE}', user: '${env.USER}' } }]) },
			providers: new ServiceProviderRegistry([{ name: 'test', create, checkConfig, deferConfigResolution }]),
			getEnv,
		});
		const params = { service: 'example' };
		const result = entry === 'call' ? runtime.call({ params, body: { toolName: 'read', input: {} } }) : runtime.getSchema({ params });
		await expect(result).rejects.toThrow('entire supported credential field');
		expect(checkConfig).not.toHaveBeenCalled();
		expect(create).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		await runtime.close();
	});
	it('awaits raw config validation before env expansion and redacts an unexpected rejection', async () => {
		const baseUrl = 'https://${env.HOST}/';
		const checkConfig = vi.fn(async (config: Readonly<CliServiceConfig>) => {
			expect(config.baseUrl).toBe(baseUrl);
			if (config.options?.blocked) throw new Error('fixture-secret');
		});
		const getEnv = vi.fn(() => 'example.test');
		const create = vi.fn((_context: ServiceProviderContext) => ({ getSchema: async () => ({ tools: {} }), call: async () => null }));
		const runtime = createServiceRuntime({
			context: { services: normalizeCliServices([
				{ name: 'blocked', type: 'test', baseUrl, options: { blocked: true } },
				{ name: 'allowed', type: 'test', baseUrl },
			]) },
			providers: new ServiceProviderRegistry([{ name: 'test', create, checkConfig }]),
			getEnv,
		});
		await expect(runtime.call({ params: { service: 'blocked' }, body: { toolName: 'read', input: {} } }))
			.rejects.toThrow(/^Failed to create service$/u);
		expect(checkConfig).toHaveBeenCalledTimes(1);
		expect(create).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		await expect(runtime.getSchema({ params: { service: 'allowed' } })).resolves.toEqual({ tools: {} });
		expect(create.mock.calls[0][0].config.baseUrl).toBe('https://example.test/');
		await runtime.close();
	});
	it('keeps declared local secret config raw and withholds the generic resolver', async () => {
		const services = normalizeCliServices([{
			name: 'example', type: 'test', baseUrl: 'https://example.test/', options: { token: '${secrets.FIXTURE}', user: '${env.USER}' },
		}]);
		const getEnv = vi.fn();
		const create = vi.fn((_context: ServiceProviderContext) => ({ getSchema: async () => ({ tools: {} }), call: async () => null }));
		const runtime = createServiceRuntime({
			context: { services },
			providers: new ServiceProviderRegistry([{ name: 'test', create, secretFields: [['options', 'token']] }]),
			getEnv,
		});
		await expect(runtime.getSchema({ params: { service: 'example' } })).resolves.toEqual({ tools: {} });
		expect(create.mock.calls[0][0].config).toEqual(services.example);
		expect(create.mock.calls[0][0].getEnv).toBeUndefined();
		expect(getEnv).not.toHaveBeenCalled();
		await runtime.close();
	});
	it('admits a typed adapter during schema discovery without connecting its service', async () => {
		const create = vi.fn();
		const checkConfig = vi.fn((config: Readonly<CliServiceConfig>) => {
			if (config.options?.blocked) throw new CliConfigError('Fixture configuration rejected');
		});
		const provider = createServiceProviderAdapter({ name: 'test', provides: ['test'], create, checkConfig, secretFields: [['options', 'token']] });
		const token = '${secrets.FIXTURE}';
		const services = normalizeCliServices([
			{ name: 'blocked', type: 'test', options: { token, blocked: true } },
			{ name: 'allowed', type: 'test', options: { token, user: '${env.USER}' } },
		]);
		const getEnv = vi.fn();
		const runtime = createServiceRuntime({ context: { services }, providers: new ServiceProviderRegistry([provider]), getEnv });
		await expect(runtime.getSchema({ params: { service: 'blocked' } })).rejects.toThrow(/^Fixture configuration rejected$/u);
		await expect(runtime.getSchema({ params: { service: 'allowed' } })).resolves.toEqual({ tools: {} });
		expect(checkConfig.mock.calls).toEqual([[services.blocked], [services.allowed]]);
		expect(create).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		await runtime.close();
	});
	it.each(['schema', 'call'])('redacts malformed successful %s responses', async (operation) => {
		const runtime = createHttpServiceRuntimeClient({
			baseUrl: 'https://example.com/api',
			fetch: vi.fn(async () => new Response('SECRET42')),
		});
		const result =
			operation === 'schema'
				? runtime.getSchema({ params: { service: 'demo' } })
				: runtime.call({ params: { service: 'demo' }, body: { toolName: 'echo', input: null } });
		await expect(result).rejects.toThrow(/^Invalid service JSON response$/);
	});
	it('preserves cancellation during response parsing', async () => {
		const controller = new AbortController();
		const reason = new Error('cancelled');
		const response = new Response();
		vi.spyOn(response, 'json').mockImplementation(async () => {
			controller.abort(reason);
			throw reason;
		});
		const runtime = createHttpServiceRuntimeClient({
			baseUrl: 'https://example.com/api',
			fetch: vi.fn(async () => response),
		});
		await expect(runtime.getSchema({ params: { service: 'demo' } }, { signal: controller.signal })).rejects.toBe(
			reason,
		);
	});
	it('creates clients lazily, gates writes, reuses clients and closes exactly once', async () => {
		const call = vi.fn(async () => ({ ok: true }));
		const close = vi.fn();
		const create = vi.fn(() => ({
			call,
			close,
			getSchema: async () => ({
				tools: {
					read: { inputSchema: {}, annotations: { readOnlyHint: true } },
					write: { inputSchema: {} },
				},
			}),
		}));
		const providers = new ServiceProviderRegistry([{ name: 'test', create }]);
		const runtime = createServiceRuntime({
			providers,
			context: { services: normalizeCliServices({ example: { provider: 'test' } }) },
		});
		expect(create).not.toHaveBeenCalled();
		await runtime.call({ params: { service: 'example' }, body: { toolName: 'read', input: {} } });
		await expect(
			runtime.call({ params: { service: 'example' }, body: { toolName: 'write', input: {} } }),
		).rejects.toThrow('read-only');
		await expect(
			runtime.call({ params: { service: 'example' }, body: { toolName: 'toString', input: {} } }),
		).rejects.toThrow('Unknown service operation');
		expect(create).toHaveBeenCalledTimes(1);
		expect(call).toHaveBeenCalledTimes(1);
		await runtime.close();
		await runtime.close();
		expect(close).toHaveBeenCalledTimes(1);
		await expect(runtime.getSchema({ params: { service: 'example' } })).rejects.toThrow('closed');
	});
	it('keeps explicit null inputs and propagates cancellation to typed clients', async () => {
		const call = vi.fn<ServiceRuntimeClient['call']>(async () => null);
		const runtime: ServiceRuntimeClient = { getSchema: async () => ({ tools: { read: { inputSchema: {} } } }), call };
		const controller = new AbortController();
		const client = await createRemoteServiceToolClient<{ read(input: unknown): Promise<unknown> }>(runtime, 's', {
			signal: controller.signal,
		});
		await client.read(null);
		expect(call.mock.calls[0]?.[0].body.input).toBeNull();
		controller.abort();
		await expect(client.read({})).rejects.toThrow();
		expect(call).toHaveBeenCalledTimes(1);
	});
	it('uses the same HTTP schema/call paths and never returns an HTTP error body as output', async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(
				Response.json({ tools: { echo: { inputSchema: {}, annotations: { readOnlyHint: true } } } }),
			)
			.mockResolvedValueOnce(Response.json({ text: 'ok' }))
			.mockResolvedValueOnce(new Response('private upstream error', { status: 403 }));
		const runtime = createHttpServiceRuntimeClient({
			baseUrl: 'https://example.com/api',
			fetch,
			headers: { authorization: 'Bearer test' },
		});
		await runtime.getSchema({ params: { service: 'demo/id' } });
		expect(String(fetch.mock.calls[0]?.[0])).toBe('https://example.com/api/service/demo%2Fid/schema');
		await expect(
			runtime.call({ params: { service: 'demo/id' }, body: { toolName: 'echo', input: null } }),
		).resolves.toEqual({ text: 'ok' });
		expect(JSON.parse(String(fetch.mock.calls[1]?.[1]?.body))).toEqual({ toolName: 'echo', input: null });
		await expect(runtime.getSchema({ params: { service: 'demo' } })).rejects.toThrow('HTTP 403');
		expect(() => createHttpServiceRuntimeClient({ baseUrl: 'file:///tmp/config' })).toThrow('HTTP');
		await expect(runtime.getSchema({ params: { service: '..' } })).rejects.toThrow('Invalid service');
	});
});
