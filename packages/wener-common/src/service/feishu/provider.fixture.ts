import { afterEach, vi } from 'vitest';
import { normalizeCliServices } from '../config';
import { createServiceProviderAdapter } from '../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../runtime/ServiceProviderRegistry';
import type { ServiceProviderContext } from '../runtime/types';
import { FeishuServiceProvider } from './index';

export const TOKEN = 't-fixture-tenant-token-value';
export const env: Record<string, string> = { APP: 'cli_fixture', SECRET: 'fixture-app-secret-value' };

export type Route = (url: URL, init: RequestInit) => Response | Promise<Response>;
export const ok = (data: unknown) => Response.json({ code: 0, msg: 'success', data });

export function router(routes: Record<string, Route>) {
	return vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/auth/v3/tenant_access_token/internal'))
			return routes.token
				? routes.token(url, init)
				: Response.json({ code: 0, tenant_access_token: TOKEN, expire: 7200 });
		const key = `${init.method ?? 'GET'} ${url.pathname.replace('/open-apis/', '')}`;
		const route = routes[key];
		if (!route) throw new Error(`Unexpected request ${key}`);
		return route(url, init);
	});
}

export function local(
	routes: Record<string, Route>,
	readOnly = false,
	options: Record<string, string> = { appId: '${env.APP}', appSecret: '${env.SECRET}' },
) {
	const fetch = router(routes);
	const config = { provider: 'feishu', readOnly, options };
	const context: ServiceProviderContext = {
		name: 'fixture',
		config,
		context: { services: { fixture: config } },
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (name) => env[name],
	};
	const { feishu } = FeishuServiceProvider.create(context);
	const tokens = () => fetch.mock.calls.filter(([url]) => String(url).includes('tenant_access_token')).length;
	return { feishu, fetch, tokens };
}

export function remote(routes: Record<string, Route>, readOnly = true) {
	const fetch = router(routes);
	const services = normalizeCliServices([
		{ name: 'im', type: 'feishu', readOnly, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } },
	]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (name) => env[name],
	});
	const call = (toolName: string, input: unknown, signal?: AbortSignal) =>
		runtime.call({ params: { service: 'im' }, body: { toolName, input } }, signal ? { signal } : undefined);
	return { runtime, fetch, call };
}

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});
