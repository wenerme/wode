import type { FeishuOAuthGrant } from '@wener/client/feishu/server';
import { type FeishuAuthStore, FeishuServiceProvider } from '@wener/common/service/feishu';
import { createServiceProviderAdapter, createServiceRuntime, ServiceProviderRegistry } from '@wener/common/service/runtime';
import { createHttpServiceRuntimeClient } from '@wener/common/service/runtime/client';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createFeishuHostExtension } from '../commands/feishu-host';

const options = { domain: 'lark', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const valid = (): FeishuOAuthGrant => ({
	accessToken: 'fixture-user-access', refreshToken: 'fixture-user-refresh', expiresAt: Date.now() + 60_000, scopes: ['im:chat:read'],
	openId: 'ou_fixture_private',
});
function setup(initial?: FeishuOAuthGrant, denied = false, readOnly = true) {
	let grant = initial;
	const requests = vi.fn<typeof globalThis.fetch>(async (input, init) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		if (url.pathname.endsWith('/oauth/token')) return Response.json({ code: 0, access_token: 'fixture-next-user', refresh_token: 'fixture-next-refresh', expires_in: 7200, scope: 'im:chat:read' });
		if (url.pathname.endsWith('/user_info')) return Response.json({ code: 0, data: { open_id: 'ou_fixture_private', secret: 'fixture-echo' } });
		if (denied) return Response.json({ code: 99991672, msg: 'fixture-private-permission-error' }, { status: 403 });
		const authorization = new Headers(init?.headers).get('authorization');
		return Response.json({ code: 0, data: { name: authorization === 'Bearer fixture-tenant' ? 'tenant' : 'user' } });
	});
	const lock = vi.fn();
	const store = {
		load: vi.fn(async () => grant),
		save: vi.fn(async (_connection: unknown, value: FeishuOAuthGrant) => { grant = value; }),
		remove: vi.fn(async () => { grant = undefined; }),
		async withRefreshLock(connection, signal, run) { lock(connection, signal); return run(); },
	} satisfies FeishuAuthStore;
	const config = createMemoryCliConfigStore({ services: [{ name: 'chat', type: 'feishu', readOnly, options }] });
	const getEnv = vi.fn((name: string) => name === 'APP_ID' ? 'cli_fixture' : 'fixture-app-secret');
	const cli = createCli({ config, fetch: requests, getEnv, hostExtensions: [createFeishuHostExtension({ authStore: store })] });
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (value: string) => stdout.push(value) };
	const parseResult = () => JSON.parse(stdout.at(-1)!);
	return { cli, store, lock, requests, getEnv, config, io, parseResult };
}

it('keeps help, catalog and dry-run credential-free; resolves user-only and tenant identity', async () => {
	const f = setup(valid());
	await f.cli.executeLine('feishu auth --help', f.io);
	await f.cli.executeLine('feishu --as tenant api describe approval.tasks.query --json', f.io);
	expect(f.parseResult()).toMatchObject({ requestedIdentity: 'tenant', available: false });
	await f.cli.executeLine('feishu --as me api describe approval.tasks.query --json', f.io);
	// `me` is a CLI alias; only the canonical value reaches the service.
	expect(f.parseResult()).toMatchObject({
		requestedIdentity: 'user', resolvedIdentity: 'user', scopeHint: ['approval:task:read'], scopeStatus: 'unverified',
		unavailableReason: expect.stringContaining('unverified'),
	});
	await f.cli.executeLine('feishu --as user api call approval.tasks.query --query topic=1 --dry-run --json', f.io);
	expect(f.parseResult()).toMatchObject({ dryRun: true, resolvedIdentity: 'user', request: { query: { topic: '<redacted>' } } });
	expect(f.store.load).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.requests).not.toHaveBeenCalled();
	await f.cli.executeLine('feishu api call approval.tasks.query --query topic=1 --json', f.io);
	expect(f.parseResult()).toMatchObject({ requestedIdentity: 'auto', resolvedIdentity: 'user', data: { name: 'user' } });
	await f.cli.executeLine('feishu --as bot chat get oc_1 --json', f.io);
	expect(f.parseResult()).toMatchObject({ name: 'tenant' });
	expect(f.requests.mock.calls.map(([url]) => new URL(String(url)).hostname)).toEqual(Array(3).fill('open.larksuite.com'));
});

it.each([undefined, { ...valid(), expiresAt: 1, refreshExpiresAt: 1 }])('does not fall back without a usable user grant', async (grant) => {
	const f = setup(grant);
	await expect(f.cli.executeLine('feishu --as user chat get oc_1 --json', f.io)).rejects.toThrow('user grant is missing or expired');
	expect(f.requests).not.toHaveBeenCalled();
});

it('does not try tenant or refresh after a user scope denial', async () => {
	const f = setup(valid(), true);
	const call = f.cli.executeLine('feishu --as user chat get oc_1 --json', f.io);
	await expect(call).rejects.toThrow('code=99991672');
	await expect(call).rejects.not.toThrow('fixture-private-permission-error');
	expect(f.requests).toHaveBeenCalledTimes(1);
});

it('reports only local OAuth metadata, verifies on request, and rotates a host-owned grant', async () => {
	const f = setup(valid());
	await f.cli.executeLine('feishu auth status --json', f.io);
	expect(f.parseResult()).toEqual({ identity: 'user', scopes: ['im:chat:read'], expiresAt: expect.any(Number), saved: true, verified: false });
	expect(f.requests).not.toHaveBeenCalled();
	await f.cli.executeLine('feishu auth status --verify --json', f.io);
	expect(f.parseResult()).toEqual({ identity: 'user', scopes: ['im:chat:read'], expiresAt: expect.any(Number), saved: true, verified: true });
	await f.cli.executeLine('feishu auth refresh --json', f.io);
	expect(f.parseResult()).toEqual({ identity: 'user', scopes: ['im:chat:read'], expiresAt: expect.any(Number), saved: true, verified: false });
	// The refreshed grant keeps the open_id recorded at login, so bound calls still match after a refresh.
	expect(f.store.save).toHaveBeenCalledWith(
		expect.objectContaining({ domain: 'lark', service: 'chat' }),
		expect.objectContaining({ refreshToken: 'fixture-next-refresh', openId: 'ou_fixture_private' }),
		expect.any(AbortSignal),
	);
	await f.cli.executeLine('feishu auth logout --json', f.io);
	expect(f.parseResult()).toEqual({ identity: 'user', saved: false, verified: false });
	expect(f.lock).toHaveBeenCalledTimes(2);
	expect(f.requests).toHaveBeenCalledTimes(2);
});

it('reads --as for local Feishu commands from the shared declaration; auto means not specified', async () => {
	const f = setup(valid());
	for (const as of ['auto', 'user', 'me']) {
		await f.cli.executeLine(`feishu --as ${as} auth status --json`, f.io);
		expect(f.parseResult()).toMatchObject({ identity: 'user', verified: false });
	}
	for (const as of ['bot', 'tenant']) {
		await expect(f.cli.executeLine(`feishu --as ${as} auth status --json`, f.io)).rejects.toThrow('manage only the user identity');
	}
	await expect(f.cli.executeLine('feishu --as nobody auth status --json', f.io)).rejects.toThrow('--as must be one of');
	await expect(f.cli.executeLine('feishu --as me event listen', f.io)).rejects.toThrow('not a user identity');
	expect(f.requests).not.toHaveBeenCalled();
});

it('uses a rotated user grant after expiry and keeps raw authentication paths blocked with --as', async () => {
	const f = setup({ ...valid(), expiresAt: 1, refreshExpiresAt: Date.now() + 60_000 }, false, false);
	await f.cli.executeLine('feishu --as user chat get oc_1 --json', f.io);
	expect(f.parseResult()).toEqual({ chat_id: 'oc_1', name: 'user' });
	const [[refreshUrl, refresh], [, businessRequest]] = f.requests.mock.calls;
	expect(String(refreshUrl)).toBe('https://open.larksuite.com/open-apis/authen/v2/oauth/token');
	expect(JSON.parse(String(refresh?.body))).toMatchObject({ grant_type: 'refresh_token', refresh_token: 'fixture-user-refresh' });
	expect(new Headers(businessRequest?.headers).get('authorization')).toBe('Bearer fixture-next-user');
	expect(f.lock).toHaveBeenCalledOnce();
	f.requests.mockClear();
	f.store.load.mockClear();
	const credentialRoute = 'feishu --as user api request POST authen/v2/oauth/token --yes --confirm-high-risk --json';
	await expect(f.cli.executeLine(credentialRoute, f.io)).rejects.toThrow('Feishu credential endpoints');
	await expect(f.cli.executeLine(`service call chat request --as me --yes --input '{"path":"authen/v2/oauth/token"}'`, f.io))
		.rejects.toThrow('Feishu credential endpoints');
	expect(f.requests).not.toHaveBeenCalled();
	expect(f.store.load).not.toHaveBeenCalled();
});

it('keeps omitted refresh metadata and uses the current token on subsequent refreshes', async () => {
	const refreshExpiresAt = Date.now() + 60_000;
	const f = setup({ ...valid(), refreshExpiresAt });
	f.requests
		.mockResolvedValueOnce(Response.json({ code: 0, access_token: 'fixture-first', expires_in: 120 }))
		.mockResolvedValueOnce(Response.json({ code: 0, access_token: 'fixture-second', refresh_token: 'fixture-rotated', expires_in: 120, scope: '' }))
		.mockResolvedValueOnce(Response.json({ code: 0, access_token: 'fixture-third', expires_in: 120 }));
	for (let i = 0; i < 3; i++) await f.cli.executeLine('feishu auth refresh --json', f.io);
	const saved = f.store.save.mock.calls.map(([, grant]) => grant);
	expect(saved).toMatchObject([
		{ accessToken: 'fixture-first', refreshToken: 'fixture-user-refresh', refreshExpiresAt, scopes: ['im:chat:read'] },
		{ accessToken: 'fixture-second', refreshToken: 'fixture-rotated', scopes: [] },
		{ accessToken: 'fixture-third', refreshToken: 'fixture-rotated', scopes: [] },
	]);
	expect(saved.slice(1).map((grant) => grant.refreshExpiresAt)).toEqual([undefined, undefined]);
	expect(f.requests.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).refresh_token)).toEqual([
		'fixture-user-refresh', 'fixture-user-refresh', 'fixture-rotated',
	]);
	expect(f.lock).toHaveBeenCalledTimes(3);
	expect(f.parseResult()).toEqual({ identity: 'user', scopes: [], expiresAt: expect.any(Number), saved: true, verified: false });
});

it('passes explicit identity over HTTP to the host and rejects legacy runtimes rather than falling back', async () => {
	const f = setup(valid());
	const server = createServiceRuntime({
		context: { services: { chat: { provider: 'feishu', readOnly: true, options } } },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		providerPorts: { feishu: { auth: { store: f.store } } }, getEnv: f.getEnv, fetch: f.requests,
	});
	const transport = vi.fn<typeof globalThis.fetch>(async (input, init) => {
		const params = { service: 'chat' };
		return Response.json(String(input).endsWith('/schema') ? await server.getSchema({ params })
			: await server.call({ params, body: JSON.parse(String(init?.body)) }));
	});
	try {
		const runtime = createHttpServiceRuntimeClient({ baseUrl: 'https://fixture.test/', fetch: transport });
		const cli = createCli({ config: f.config, runtime });
		await cli.executeLine('feishu chat get oc_1 --as me --json', f.io);
		expect(f.parseResult()).toMatchObject({ name: 'user' });
		expect(JSON.parse(String(transport.mock.calls.find(([url]) => String(url).endsWith('/call'))?.[1]?.body))).toEqual({
			toolName: 'getChat', input: { chatId: 'oc_1' }, identity: 'user',
		});
		const schema = await server.getSchema({ params: { service: 'chat' } });
		expect(Object.keys(schema.tools)).not.toContain('auth');
		const call = vi.fn();
		const old = createCli({ config: f.config, runtime: { getSchema: async () => ({ tools: schema.tools }), call } });
		await expect(old.executeLine('feishu --as user chat get oc_1', f.io)).rejects.toThrow('does not support identity selection');
		await expect(cli.executeLine('feishu auth status', f.io)).rejects.toThrow('require a local auth host');
		expect(call).not.toHaveBeenCalled();
	} finally { await server.close(); }
});
