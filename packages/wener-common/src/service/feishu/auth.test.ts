import type { FeishuOAuthGrant } from '@wener/client/feishu/server';
import { describe, expect, it, vi } from 'vitest';
import { type FeishuAuthStore, type FeishuConnection, resolveFeishuUserGrant } from './auth';

const connection: FeishuConnection = {
	context: 'local',
	service: 'chat',
	appId: 'cli_fixture',
	domain: 'feishu',
	endpoint: 'https://open.feishu.cn/open-apis/',
};

function store(grant: FeishuOAuthGrant): FeishuAuthStore & { save: ReturnType<typeof vi.fn> } {
	let current = grant;
	return {
		load: vi.fn(async () => current),
		save: vi.fn(async (_connection, next: FeishuOAuthGrant) => {
			current = next;
		}),
		remove: vi.fn(),
		withRefreshLock: (_connection, _signal, run) => run(),
	};
}

describe('Feishu user grant principal', () => {
	const expired = {
		accessToken: 'fixture-old',
		refreshToken: 'fixture-refresh',
		expiresAt: 1,
		scopes: [],
		openId: 'ou_a',
	};
	const signal = new AbortController().signal;
	const appSecret = () => 'fixture-secret';

	it('refuses a grant of another caller, or one without a recorded user, before a refresh request', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>();
		const bound = (grant: FeishuOAuthGrant) =>
			resolveFeishuUserGrant({
				store: store(grant),
				connection,
				fetch,
				signal,
				appSecret,
				principal: 'cli_fixture:ou_b',
			});
		await expect(bound(expired)).rejects.toMatchObject({ code: 'PRINCIPAL_MISMATCH' });
		const unbound = bound({ ...expired, openId: undefined });
		await expect(unbound).rejects.toMatchObject({
			code: 'UNBOUND_USER_GRANT',
			message: expect.stringContaining('auth login'),
		});
		await expect(unbound).rejects.not.toThrow('ou_');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('keeps the recorded open_id across a refresh', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async () =>
			Response.json({
				code: 0,
				access_token: 'fixture-next',
				refresh_token: 'fixture-next-refresh',
				expires_in: 7200,
				token_type: 'Bearer',
			}),
		);
		const host = store(expired);
		const grant = await resolveFeishuUserGrant({
			store: host,
			connection,
			fetch,
			signal,
			appSecret,
			principal: 'cli_fixture:ou_a',
		});
		expect(grant).toMatchObject({ accessToken: 'fixture-next', openId: 'ou_a' });
		expect(host.save).toHaveBeenCalledWith(
			connection,
			expect.objectContaining({ openId: 'ou_a' }),
			expect.any(AbortSignal),
		);
	});
});
