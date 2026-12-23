import { vi } from 'vitest';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import { FeishuServiceProvider } from '../FeishuServiceProvider';
import type { IFeishuService } from '../IFeishuService';

/** One call a fixture service saw: the tool, its input and the principal it was bound to. */
export interface FixtureCall {
	tool: string;
	input: Record<string, unknown>;
	principal?: string;
	identity?: string;
}

type Handler = (input: Record<string, unknown>, call: FixtureCall) => unknown;

/**
 * A fixture `IFeishuService` that answers from `handlers` by tool name, with no CLI and no HTTP. `whoami` answers the
 * caller `principal` (each call may switch it, to test binding); a call bound to another principal is refused as the
 * provider refuses it; a `dryRun: true` input answers a one-request preview naming the tool.
 */
export function fixtureService(handlers: Record<string, Handler>, principal = () => 'cli_app:ou_owner') {
	const calls: FixtureCall[] = [];
	const service = new Proxy({} as Record<string, unknown>, {
		get(_target, name) {
			if (typeof name !== 'string' || name === 'then') return undefined;
			if (name === 'calls') return calls;
			return vi.fn(async (input: Record<string, unknown> = {}, options: { context?: Record<string, string> } = {}) => {
				const call: FixtureCall = {
					tool: name,
					input,
					...(options.context?.principal ? { principal: options.context.principal } : {}),
					...(options.context?.identity ? { identity: options.context.identity } : {}),
				};
				calls.push(call);
				if (name === 'whoami') return { principal: principal() };
				if (call.principal && call.principal !== principal())
					throw new FeishuServiceError(FeishuServiceErrorCodes.PrincipalMismatch, 'The Feishu caller changed');
				if (input.dryRun === true) return { dryRun: true, requests: [{ tool: name }] };
				const handler = handlers[name];
				if (!handler) throw new Error(`Unexpected tool ${name}`);
				return handler(input, call);
			});
		},
	});
	return { service: service as unknown as IFeishuService, calls };
}

/** A failure Feishu answered (not applied). */
export const rejected = () =>
	new FeishuServiceError(
		FeishuServiceErrorCodes.OperationFailed,
		'Feishu OpenAPI request failed (HTTP 400, code=1770001)',
		{
			status: 400,
			platformCode: 1770001,
		},
	);
/** A failure whose outcome is unknown (it may have been applied). */
export const lost = () => new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu request timed out');

/** One request an in-process provider sent: the route, the query and JSON body, and its bearer. */
export interface ProviderRequest {
	route: string;
	query: Record<string, string>;
	body: unknown;
	auth: string;
}
export const PROVIDER_USER = 'Bearer u-flow-user';
export const PROVIDER_TENANT = 'Bearer t-flow-tenant';

/**
 * An in-process `FeishuServiceProvider` (no runtime, no CLI) over a fake fetch answering `routes` by `METHOD path`, with a
 * stored user grant: a flow run with `identity: 'user'` must ask for it on every call, or the provider's default
 * identity (tenant) answers and the bound principal no longer matches.
 */
export function providerService(routes: Record<string, (request: ProviderRequest) => unknown>) {
	const requests: ProviderRequest[] = [];
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/tenant_access_token/internal'))
			return Response.json({ code: 0, tenant_access_token: 't-flow-tenant', expire: 7200 });
		const path = url.pathname.replace('/open-apis/', '');
		if (path === 'authen/v1/user_info') return Response.json({ code: 0, data: { open_id: 'ou_flow' } });
		const request: ProviderRequest = {
			route: `${init.method ?? 'GET'} ${path}`,
			query: Object.fromEntries(url.searchParams),
			body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
			auth: new Headers(init.headers).get('authorization') ?? '',
		};
		requests.push(request);
		const answer = routes[request.route];
		if (!answer) throw new Error(`Unexpected request ${request.route}`);
		const data = await answer(request);
		return data instanceof Response ? data : Response.json({ code: 0, msg: 'success', data });
	});
	const grant = {
		accessToken: 'u-flow-user',
		refreshToken: 'r',
		expiresAt: Date.now() + 3_600_000,
		scopes: [],
		openId: 'ou_flow',
	};
	const config = { provider: 'feishu', readOnly: false, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } };
	const env: Record<string, string> = { APP: 'cli_flow', SECRET: 'flow-app-secret-value' };
	const { feishu } = FeishuServiceProvider.create({
		name: 'flow',
		config,
		context: { services: { flow: config } },
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (name) => env[name],
		hostPorts: {
			auth: { store: { load: async () => grant, save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() } },
		},
	});
	return { service: feishu, requests };
}
