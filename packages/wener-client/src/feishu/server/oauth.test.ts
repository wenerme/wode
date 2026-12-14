import { describe, expect, it, vi } from 'vitest';
import { exchangeFeishuOAuthGrant, FeishuOpenApiClient, getFeishuEndpoints } from './index';

describe('Feishu brand and OAuth transport', () => {
	it.each([
		['feishu', 'https://open.feishu.cn', 'https://accounts.feishu.cn'],
		['lark', 'https://open.larksuite.com', 'https://accounts.larksuite.com'],
	] as const)('keeps %s tenant, resources and OAuth on the selected brand', async (domain, api, accounts) => {
		const fetch = vi.fn(async (input: unknown) => {
			const url = String(input);
			if (url.endsWith('/tenant_access_token/internal'))
				return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
			if (url.endsWith('/oauth/token'))
				return Response.json({
					code: 0,
					access_token: 'fixture-user',
					refresh_token: 'fixture-rotated',
					expires_in: 120,
				});
			return new Response('fixture-resource');
		});
		const client = new FeishuOpenApiClient({ domain, appId: 'fixture', appSecret: 'fixture-secret', fetch });
		await client.im.getMessageResource({ messageId: 'om_fixture', fileKey: 'file_fixture', type: 'file' });
		await expect(
			exchangeFeishuOAuthGrant({
				domain,
				appId: 'fixture',
				appSecret: 'fixture-secret',
				fetch,
				grant: { refreshToken: 'fixture-refresh' },
				now: () => 0,
			}),
		).resolves.toMatchObject({ accessToken: 'fixture-user', refreshToken: 'fixture-rotated', expiresAt: 120_000 });
		expect(getFeishuEndpoints(domain).accountsOrigin).toBe(accounts);
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([
			`${api}/open-apis/auth/v3/tenant_access_token/internal`,
			`${api}/open-apis/im/v1/messages/om_fixture/resources/file_fixture?type=file`,
			`${api}/open-apis/authen/v2/oauth/token`,
		]);
	});

	it.each([
		['omitted fields', { refresh_token_expires_in: 999 }, 'fixture-refresh', 42_000, ['im:chat:read']],
		['empty scope', { scope: '' }, 'fixture-refresh', 42_000, []],
		['rotation without lifetime', { refresh_token: 'fixture-rotated' }, 'fixture-rotated', undefined, ['im:chat:read']],
		[
			'rotation with lifetime',
			{ refresh_token: 'fixture-rotated', refresh_token_expires_in: 60, scope: 'user_profile' },
			'fixture-rotated',
			61_000,
			['user_profile'],
		],
	] as const)('handles %s in a refresh response', async (_label, fields, refreshToken, refreshExpiresAt, scopes) => {
		const fetch = vi.fn(async () =>
			Response.json({ code: 0, access_token: 'fixture-next', expires_in: 120, ...fields }),
		);
		await expect(
			exchangeFeishuOAuthGrant({
				domain: 'feishu',
				appId: 'fixture',
				appSecret: 'fixture-secret',
				fetch,
				grant: { refreshToken: 'fixture-refresh', refreshExpiresAt: 42_000, scopes: ['im:chat:read'] },
				now: () => 1000,
			}),
		).resolves.toEqual({ accessToken: 'fixture-next', expiresAt: 121_000, refreshToken, refreshExpiresAt, scopes });
	});

	it('returns only fixed status/code metadata for OAuth errors and rejects untrusted bases', async () => {
		const fetch = vi.fn(async () =>
			Response.json({ code: 20037, msg: 'fixture-private', refresh_token: 'fixture-private' }, { status: 400 }),
		);
		const error = await exchangeFeishuOAuthGrant({
			domain: 'feishu',
			appId: 'fixture',
			appSecret: 'fixture-private',
			fetch,
			grant: { refreshToken: 'fixture-private' },
		}).catch((error: unknown) => error);
		expect(error).toMatchObject({
			message: 'Feishu OAuth refresh failed (HTTP 400, code=20037)',
			status: 400,
			code: 20037,
		});
		expect(error).not.toHaveProperty('cause');
		expect(JSON.stringify(error)).not.toContain('fixture-private');
		expect(
			() =>
				new FeishuOpenApiClient({ appId: 'fixture', appSecret: 'fixture', baseUrl: 'https://example.test/open-apis/' }),
		).toThrow('supported brand');
	});

	it('rotates only the user token for an invalid read, and never replays a write', async () => {
		const getUserAccessToken = vi.fn(async ({ rejectedToken }: { rejectedToken?: string }) =>
			rejectedToken ? 'fixture-user-new' : 'fixture-user-old',
		);
		const fetch = vi.fn(async (_url: unknown, init?: RequestInit) =>
			new Headers(init?.headers).get('authorization') === 'Bearer fixture-user-new'
				? Response.json({ code: 0, data: {} })
				: Response.json({ code: 99991663 }, { status: 401 }),
		);
		const client = new FeishuOpenApiClient({ authKind: 'user', getUserAccessToken, domain: 'lark', fetch });
		await client.im.chat.list();
		expect(getUserAccessToken).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({ rejectedToken: 'fixture-user-old' }),
		);
		await expect(client.request({ path: 'im/v1/pins', method: 'POST' })).rejects.toMatchObject({ code: 99991663 });
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(fetch.mock.calls.every(([url]) => String(url).startsWith('https://open.larksuite.com/open-apis/im/'))).toBe(
			true,
		);
	});
});
