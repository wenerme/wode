import { vi } from 'vitest';
import { FeishuOpenApiClient } from './FeishuOpenApiClient';

export const APP_SECRET = 'fixture-app-secret-value';
export const TOKEN = 't-fixture-tenant-token-value';

export type Route = (url: URL, init: RequestInit) => Response | Promise<Response>;

export function fixture(routes: Record<string, Route>, now = () => 1_000_000) {
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/auth/v3/tenant_access_token/internal')) {
			return Response.json({ code: 0, msg: 'ok', tenant_access_token: TOKEN, expire: 7200 });
		}
		const key = `${init.method ?? 'GET'} ${url.pathname.replace('/open-apis/', '')}`;
		const route = routes[key];
		if (!route) throw new Error(`Unexpected request ${key}`);
		return route(url, init);
	});
	const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch, now });
	const tokenCalls = () => fetch.mock.calls.filter(([url]) => String(url).includes('tenant_access_token')).length;
	return { client, fetch, tokenCalls };
}

export const ok = (data: unknown) => Response.json({ code: 0, msg: 'success', data });
