import { vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { FeishuServiceProvider } from '../index';
import { createFeishuServiceToolClient } from './client';
import { FeishuCliDefinition } from './commands';

/**
 * A runtime over a fake fetch whose answers come from per-route handlers, for HTTP tests that need
 * sequences (pages, task polling). Requests are recorded with their bearer.
 */
export const TENANT = 'Bearer t-fixture-tenant';
export const USER = 'Bearer u-fixture-user';
const env: Record<string, string> = { APP: 'cli_fixture', SECRET: 'fixture-app-secret-value' };
const grant = {
	accessToken: 'u-fixture-user',
	refreshToken: 'r',
	expiresAt: Date.now() + 3_600_000,
	scopes: [],
	openId: 'ou_me',
};

export type Seen = {
	method: string;
	path: string;
	query: Record<string, string>;
	body: unknown;
	auth: string;
	/** Multipart fields, with each file part as `<N bytes>`. */
	form?: Record<string, unknown>;
};
/** A route's answer; it may wait on the request (for example until its signal aborts). */
export type Answer = (seen: Seen, init?: RequestInit) => unknown;

export const command = (group: string | undefined, name: string) =>
	FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;

export function routeHarness(routes: Record<string, Answer>, options: { readOnly?: boolean } = {}) {
	const seen: Seen[] = [];
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/tenant_access_token/internal'))
			return Response.json({ code: 0, tenant_access_token: 't-fixture-tenant', expire: 7200 });
		const path = url.pathname.replace('/open-apis/', '');
		if (path === 'authen/v1/user_info') return Response.json({ code: 0, data: { open_id: 'ou_me' } });
		const entry: Seen = {
			method: init.method ?? 'GET',
			path,
			query: Object.fromEntries(url.searchParams),
			body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
			auth: new Headers(init.headers).get('authorization') ?? '',
			...(init.body instanceof FormData
				? {
						form: Object.fromEntries(
							[...(init.body.entries() as Iterable<[string, unknown]>)].map(([key, value]) => [
								key,
								value instanceof Blob ? `<${value.size} bytes>` : value,
							]),
						),
					}
				: {}),
		};
		seen.push(entry);
		const answer = routes[`${entry.method} ${path}`];
		if (!answer) throw new Error(`Unexpected request ${entry.method} ${path}`);
		const data = await answer(entry, init);
		return data instanceof Response ? data : Response.json({ code: 0, msg: 'success', data });
	});
	const store = { load: vi.fn(async () => grant), save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() };
	const getEnv = vi.fn((name: string) => env[name]);
	const services = normalizeCliServices([
		{
			name: 'im',
			type: 'feishu',
			readOnly: options.readOnly ?? false,
			options: { appId: '${env.APP}', appSecret: '${env.SECRET}' },
		},
	]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
		providerPorts: { feishu: { auth: { store } } },
	});
	return { runtime, fetch, seen, store, getEnv };
}

export function cliContext(
	args: string[],
	options: ServiceCliInputContext['options'],
	extra: Partial<ServiceCliInputContext> = {},
) {
	return { args, options, readText: vi.fn(async (value: string) => value), ...extra } satisfies ServiceCliInputContext;
}

/** Prepare a command and run it against a fresh harness; the runtime is closed afterwards. */
export async function runCommand(
	group: string | undefined,
	name: string,
	args: string[],
	options: ServiceCliInputContext['options'],
	routes: Record<string, Answer>,
	setup: {
		readOnly?: boolean;
		identity?: 'user' | 'tenant';
		signal?: AbortSignal;
		serviceConfig?: Readonly<Record<string, unknown>>;
		context?: Partial<ServiceCliInputContext>;
	} = {},
) {
	const test = routeHarness(routes, setup);
	const ctx = cliContext(args, options, {
		readOnly: setup.readOnly,
		...(setup.identity ? { identity: setup.identity } : {}),
		...(setup.serviceConfig ? { serviceConfig: setup.serviceConfig } : {}),
		...setup.context,
	});
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', {
			readOnly: setup.readOnly ?? false,
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		const result = await (await command(group, name).prepare(ctx))(client, { signal: setup.signal });
		return { ...test, ctx, result };
	} finally {
		await test.runtime.close();
	}
}

/**
 * A file behind the ranged input port, as mutable state: `file.size` and `file.version` are what the next open, read
 * or `stat` sees, so a test can append (a larger size), truncate (reads come back short) or rewrite in place (a new
 * version) at any point. Slices are filled with `fill`.
 */
export function byteSource(size: number, options: { fill?: number } = {}) {
	const file = { size, version: 'v1' };
	const read = vi.fn(async (offset: number, length: number) =>
		new Uint8Array(Math.max(0, Math.min(length, file.size - offset))).fill(options.fill ?? 7),
	);
	const stat = vi.fn(async () => ({ size: file.size, version: file.version }));
	const close = vi.fn(async () => undefined);
	const openBytes = vi.fn(async (_value: string, _options?: { label?: string }) => ({
		size: file.size,
		version: file.version,
		read,
		stat,
		close,
	}));
	return { file, openBytes, read, stat, close };
}
