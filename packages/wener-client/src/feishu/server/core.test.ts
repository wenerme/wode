import { describe, expect, it, vi } from 'vitest';
import { FeishuOpenApiClient } from './FeishuOpenApiClient';
import { FeishuOpenApiError } from './errors';
import { APP_SECRET, TOKEN, fixture, ok } from './client.fixture';

describe('FeishuOpenApiClient', () => {
	it('exchanges the tenant token once and reuses it within and across operations', async () => {
		const { client, fetch, tokenCalls } = fixture({
			'POST contact/v3/users/batch_get_id': () =>
				ok({ user_list: [{ email: 'a@example.test', user_id: 'ou_fixture' }] }),
			'GET contact/v3/users/ou_fixture': () => ok({ user: { open_id: 'ou_fixture', name: 'Fixture' } }),
		});
		const [match] = await client.contact.batchGetUserId({ emails: ['a@example.test'], userIdType: 'open_id' });
		const user = await client.contact.getUser({ userId: String(match.user_id), userIdType: 'open_id' });
		expect(user).toEqual({ open_id: 'ou_fixture', name: 'Fixture' });
		expect(tokenCalls()).toBe(1);
		const tokenInit = fetch.mock.calls[0][1]!;
		expect(JSON.parse(String(tokenInit.body))).toEqual({ app_id: 'cli_fixture', app_secret: APP_SECRET });
		const lookup = fetch.mock.calls[1];
		expect(new URL(String(lookup[0])).searchParams.get('user_id_type')).toBe('open_id');
		expect(JSON.parse(String(lookup[1]!.body))).toEqual({ emails: ['a@example.test'] });
		expect(new Headers(lookup[1]!.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
	});

	it('refreshes the token five minutes before expiry', async () => {
		let now = 0;
		const { client, tokenCalls } = fixture({ 'GET im/v1/chats': () => ok({ items: [] }) }, () => now);
		await client.im.chat.list();
		now = (7200 - 6 * 60) * 1000;
		await client.im.chat.list();
		expect(tokenCalls()).toBe(1);
		now = (7200 - 4 * 60) * 1000;
		await client.im.chat.list();
		expect(tokenCalls()).toBe(2);
	});

	it('reports the tenant app and the user open_id with the bearer used for the probe', async () => {
		const tenant = fixture({});
		await expect(tenant.client.whoami()).resolves.toEqual({
			identity: 'tenant',
			appId: 'cli_fixture',
			principalId: 'cli_fixture',
			principal: 'cli_fixture:cli_fixture',
		});
		expect(tenant.tokenCalls()).toBe(1);
		const seen: string[] = [];
		let openId: unknown = 'ou_fixture';
		const user = new FeishuOpenApiClient({
			authKind: 'user',
			appId: 'cli_fixture',
			getUserAccessToken: async () => 'fixture-user',
			fetch: async (input, init) => {
				seen.push(`${new URL(String(input)).pathname} ${new Headers(init?.headers).get('authorization')}`);
				return ok({ open_id: openId, name: 'not returned' });
			},
		});
		await expect(user.whoami()).resolves.toEqual({
			identity: 'user',
			appId: 'cli_fixture',
			principalId: 'ou_fixture',
			principal: 'cli_fixture:ou_fixture',
		});
		expect(seen).toEqual(['/open-apis/authen/v1/user_info Bearer fixture-user']);
		for (openId of [undefined, 'on_union', 'ou_', 'ou_bad/id'])
			await expect(user.whoami()).rejects.toThrow('identity response is invalid');
		const anonymous = new FeishuOpenApiClient({
			authKind: 'user',
			getUserAccessToken: async () => 'fixture-user',
			fetch: async () => ok({}),
		});
		await expect(anonymous.whoami()).rejects.toThrow('app ID is required');
	});

	it('refuses a bound call for another caller before any request', async () => {
		const tenant = fixture({ 'GET im/v1/chats/oc_1': () => ok({ name: 'n' }) });
		await expect(
			tenant.client.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_fixture:cli_fixture' }),
		).resolves.toMatchObject({ name: 'n' });
		const calls = tenant.fetch.mock.calls.length;
		await expect(tenant.client.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_other:cli_other' })).rejects.toThrow(
			'bound principal',
		);
		expect(tenant.fetch).toHaveBeenCalledTimes(calls);
		const fetch = vi.fn(async () => ok({ name: 'n' }));
		const seen: unknown[] = [];
		let openId: string | undefined = 'ou_a';
		const user = new FeishuOpenApiClient({
			authKind: 'user',
			appId: 'cli_fixture',
			fetch,
			getUserAccessToken: async ({ principal }) => {
				seen.push(principal);
				return { accessToken: 'fixture-user', openId };
			},
		});
		await expect(user.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_fixture:ou_a' })).resolves.toMatchObject({
			name: 'n',
		});
		openId = 'ou_b';
		await expect(user.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_fixture:ou_a' })).rejects.toThrow(
			'bound principal',
		);
		openId = undefined;
		await expect(user.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_fixture:ou_a' })).rejects.toThrow(
			'bound principal',
		);
		const legacy = new FeishuOpenApiClient({
			authKind: 'user',
			appId: 'cli_fixture',
			fetch,
			getUserAccessToken: async () => 'fixture-user',
		});
		await expect(legacy.im.chat.get({ chatId: 'oc_1' }, { principal: 'cli_fixture:ou_a' })).rejects.toThrow(
			'bound principal',
		);
		expect(fetch).toHaveBeenCalledOnce();
		expect(seen).toEqual(['cli_fixture:ou_a', 'cli_fixture:ou_a', 'cli_fixture:ou_a']);
	});

	it('never echoes tokens, secrets or URLs in errors', async () => {
		const { client } = fixture({
			'GET im/v1/chats': () =>
				Response.json(
					{
						code: 99991663,
						msg: `invalid access_token=${TOKEN} Bearer ${TOKEN} app_secret: ${APP_SECRET}; visit https://open.feishu.cn/secret`,
						error: { log_id: 'log_fixture_1' },
					},
					{ status: 401 },
				),
		});
		const error = await client.im.chat.list().catch((e: unknown) => e);
		expect(error).toBeInstanceOf(FeishuOpenApiError);
		const text = `${(error as Error).message} ${JSON.stringify(error)}`;
		expect(text).not.toContain(TOKEN);
		expect(text).not.toContain(APP_SECRET);
		expect(text).not.toContain('open.feishu.cn');
		expect(error).toMatchObject({ status: 401, code: 99991663, logId: 'log_fixture_1' });
		expect((error as Error).message).toBe(
			'Feishu OpenAPI request failed (HTTP 401, code=99991663, log_id=log_fixture_1)',
		);
	});

	it('reports a failed token exchange without leaking the secret', async () => {
		const fetch = vi.fn(async () =>
			Response.json({
				code: 10014,
				msg: `app secret invalid ${APP_SECRET}`,
				error: { log_id: `https://example.test/${TOKEN}` },
			}),
		);
		const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch });
		const error = (await client.im.chat.list().catch((e: unknown) => e)) as Error;
		expect(error.message).toBe('Feishu tenant token request failed (HTTP 200, code=10014)');
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it.each([true, false])(
		'discards transport errors and disables redirects (token exchange failure: %s)',
		async (duringExchange) => {
			const fetch = vi.fn(async (input: unknown, init?: RequestInit) => {
				expect(init?.redirect).toBe('error');
				if (!duringExchange && String(input).includes('tenant_access_token')) {
					return Response.json({ code: 0, tenant_access_token: TOKEN, expire: 7200 });
				}
				throw new Error(`Failed fetching ${String(input)} with ${APP_SECRET}`, { cause: TOKEN });
			});
			const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch });
			const error = await client.im.chat.list().catch((e: unknown) => e);
			expect(error).toBeInstanceOf(FeishuOpenApiError);
			expect((error as Error).message).toBe(
				duringExchange ? 'Feishu tenant token request failed' : 'Feishu OpenAPI request failed',
			);
			expect(error).not.toHaveProperty('cause');
			expect(fetch).toHaveBeenCalledTimes(duringExchange ? 1 : 2);
			for (const [, init] of fetch.mock.calls) expect(init?.redirect).toBe('error');
		},
	);

	it('links the caller signal to the token exchange and passes it to the API request', async () => {
		const controller = new AbortController();
		const { client, fetch } = fixture({ 'GET im/v1/chats': () => ok({ items: [] }) });
		await client.im.chat.list({}, { signal: controller.signal });
		expect(fetch.mock.calls[1]![1]?.signal).toBe(controller.signal);
		controller.abort(new Error('cancelled'));
		const fresh = fixture({});
		await expect(fresh.client.im.chat.list({}, { signal: controller.signal })).rejects.toThrow('cancelled');
		expect(fresh.fetch).not.toHaveBeenCalled();
	});

	it('aborts the token exchange once its only waiter is cancelled', async () => {
		let exchangeSignal: AbortSignal | undefined;
		const fetch = vi.fn(
			(_url: unknown, init: RequestInit = {}) =>
				new Promise<Response>((_resolve, reject) => {
					exchangeSignal = init.signal ?? undefined;
					exchangeSignal?.addEventListener('abort', () => reject(exchangeSignal!.reason), { once: true });
				}),
		);
		const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch });
		const controller = new AbortController();
		const pending = client.im.chat.list({}, { signal: controller.signal });
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
		controller.abort(new Error('cancelled'));
		await expect(pending).rejects.toThrow('cancelled');
		expect(exchangeSignal?.aborted).toBe(true);
	});

	it('coalesces concurrent token exchanges; one caller aborting does not fail the others', async () => {
		let resolveToken!: () => void;
		const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
			if (String(input).includes('tenant_access_token')) {
				await new Promise<void>((resolve) => {
					resolveToken = resolve;
				});
				init.signal?.throwIfAborted();
				return Response.json({ code: 0, tenant_access_token: TOKEN, expire: 7200 });
			}
			return ok({ items: [] });
		});
		const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch });
		const aborted = new AbortController();
		const first = client.im.chat.list({}, { signal: aborted.signal });
		const second = client.im.chat.list();
		const third = client.im.chat.list();
		await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
		aborted.abort(new Error('cancelled'));
		await expect(first).rejects.toThrow('cancelled');
		resolveToken();
		await expect(second).resolves.toMatchObject({ items: [] });
		await expect(third).resolves.toMatchObject({ items: [] });
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('tenant_access_token'))).toHaveLength(1);
	});

	it.each([99991661, 99991663, 99991668])(
		'drops the cached token on code %i and retries exactly once',
		async (code) => {
			let tokenIndex = 0;
			let apiCalls = 0;
			const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
				if (String(input).includes('tenant_access_token')) {
					tokenIndex++;
					return Response.json({ code: 0, tenant_access_token: `t-fixture-token-${tokenIndex}`, expire: 7200 });
				}
				apiCalls++;
				const auth = new Headers(init.headers).get('authorization');
				return auth === 'Bearer t-fixture-token-1'
					? Response.json({ code, msg: 'token invalid' }, { status: 400 })
					: ok({ items: [] });
			});
			const client = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch });
			await expect(client.im.chat.list()).resolves.toMatchObject({ items: [] });
			expect(tokenIndex).toBe(2);
			expect(apiCalls).toBe(2);
			// Persistently invalid: a single retry, then the error surfaces.
			const always = vi.fn(async (input: unknown) =>
				String(input).includes('tenant_access_token')
					? Response.json({ code: 0, tenant_access_token: TOKEN, expire: 7200 })
					: Response.json({ code, msg: 'token invalid' }, { status: 400 }),
			);
			const stuck = new FeishuOpenApiClient({ appId: 'cli_fixture', appSecret: APP_SECRET, fetch: always });
			await expect(stuck.im.chat.list()).rejects.toMatchObject({ code });
			expect(always).toHaveBeenCalledTimes(4);
		},
	);

	it('carries a validated log_id in the error message', async () => {
		const { client } = fixture({
			'GET im/v1/chats': () =>
				Response.json({ code: 1, msg: 'bad', error: { log_id: 'log_fixture_2' } }, { status: 400 }),
		});
		await expect(client.im.chat.list()).rejects.toThrow('log_id=log_fixture_2');
	});

	it('passes generic requests through and keeps the token on the API origin', async () => {
		const { client, fetch } = fixture({
			'PATCH im/v1/messages': (_url, init) => Response.json({ code: 0, data: { echo: JSON.parse(String(init.body)) } }),
			'GET im/v1/text': () => new Response('plain', { headers: { 'content-type': 'text/plain' } }),
			'GET im/v1/fail': () => Response.json({ code: 230001, msg: 'bad' }),
		});
		await expect(
			client.request({ path: 'im/v1/messages', method: 'patch', body: { a: 1 }, query: { page_size: 10 } }),
		).resolves.toEqual({ code: 0, data: { echo: { a: 1 } } });
		expect(new URL(String(fetch.mock.calls[1]![0])).searchParams.get('page_size')).toBe('10');
		await expect(client.request({ path: 'im/v1/text' })).resolves.toBe('plain');
		await client.request({ path: '/open-apis/im/v1/text', query: { ids: ['a', 'b'] } });
		expect(new URL(String(fetch.mock.calls.at(-1)![0])).searchParams.getAll('ids')).toEqual(['a', 'b']);
		await expect(client.request({ path: 'im/v1/fail' })).rejects.toMatchObject({ code: 230001 });
		const calls = fetch.mock.calls.length;
		for (const path of ['https://evil.example/x', '//evil.example/x', '../../other']) {
			await expect(client.request({ path })).rejects.toThrow('relative to the API base URL');
		}
		expect(fetch).toHaveBeenCalledTimes(calls);
	});

	it('distinguishes an empty JSON body from an unparsable one on generic requests', async () => {
		const json = (text: string) => () =>
			new Response(text, { status: 200, headers: { 'content-type': 'application/json' } });
		const { client } = fixture({ 'GET im/v1/empty': json(''), 'GET im/v1/broken': json('{"code":0,') });
		await expect(client.request({ path: 'im/v1/empty' })).resolves.toBeUndefined();
		await expect(client.request({ path: 'im/v1/broken' })).rejects.toThrow(
			'Feishu OpenAPI returned invalid JSON (HTTP 200)',
		);
	});

	it('groups operations into domain namespaces without flat aliases', () => {
		const { client } = fixture({});
		for (const name of ['im', 'contact', 'drive', 'docx', 'sheets'] as const) expect(client[name]).toBeTypeOf('object');
		for (const name of ['sendMessage', 'listChats', 'getUser', 'listDriveFiles', 'getDocxDocument', 'getSpreadsheet'])
			expect(name in client).toBe(false);
		expect(client.whoami).toBeTypeOf('function');
		expect(client.request).toBeTypeOf('function');
	});
});
