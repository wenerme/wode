import { describe, expect, it } from 'vitest';
import { local } from '../provider.fixture';
import { createFeishuServiceToolClient } from './client';
import { cliContext, command, routeHarness, runCommand, TENANT, USER } from './routes.fixture';

/** `drive members|share|unshare` over a fake fetch. */
const DOC = 'AbCdEfGhIjKlMnOpQrStUvWxYz1';
const MEMBERS = `drive/v1/permissions/${DOC}/members`;
const routes = {
	[`GET ${MEMBERS}`]: () => ({ items: [{ member_type: 'openid', member_id: 'ou_1', perm: 'view', type: 'user' }] }),
	[`POST ${MEMBERS}`]: () => ({ member: { member_type: 'openid', member_id: 'ou_1', perm: 'edit' } }),
	[`DELETE ${MEMBERS}/ou_1`]: () => ({}),
	// The member ID is one encoded path segment.
	[`DELETE ${MEMBERS}/a%40example.com`]: () => ({}),
};
const confirm = { yes: true, 'confirm-high-risk': true };
const feishu = { domain: 'feishu' } as const;

describe('Feishu drive collaborators', () => {
	it('lists the members of a resource given by link, its type taken from the link', async () => {
		const { seen, result } = await runCommand(
			'drive',
			'members',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ fields: 'name,type' },
			routes,
			{ serviceConfig: feishu },
		);
		expect(seen.map((entry) => [entry.method, entry.path, entry.query])).toEqual([
			['GET', MEMBERS, { type: 'docx', fields: 'name,type' }],
		]);
		expect(result).toEqual({ items: [{ member_type: 'openid', member_id: 'ou_1', perm: 'view', type: 'user' }] });
		const table = command('drive', 'members').table!(result);
		expect(table.rows).toEqual([['openid', 'ou_1', 'view', 'user', undefined]]);
	});

	it('shares with view by default and edit on request, as bot or user, notifying only when asked', async () => {
		const share = (options: Record<string, unknown>, identity?: 'user' | 'tenant') =>
			runCommand(
				'drive',
				'share',
				[DOC],
				{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1', ...confirm, ...options },
				routes,
				identity ? { identity } : {},
			);
		const plain = await share({});
		expect(plain.seen.map((entry) => [entry.query, entry.body, entry.auth])).toEqual([
			[{ type: 'docx' }, { member_type: 'openid', member_id: 'ou_1', perm: 'view', type: 'user' }, TENANT],
		]);
		const notified = await share({ perm: 'edit', notify: true }, 'user');
		expect(notified.seen.map((entry) => [entry.query, entry.body, entry.auth])).toEqual([
			[
				{ type: 'docx', need_notification: 'true' },
				{ member_type: 'openid', member_id: 'ou_1', perm: 'edit', type: 'user' },
				USER,
			],
		]);
		expect(notified.result).toMatchObject({ member: { perm: 'edit' } });
	});

	it('accepts the IM ID-type words and sends the permission API values', async () => {
		const { seen } = await runCommand(
			'drive',
			'unshare',
			[DOC],
			{ type: 'docx', 'member-type': 'open_id', 'member-id': 'ou_1', ...confirm },
			routes,
		);
		expect(seen.map((entry) => entry.query)).toEqual([{ type: 'docx', member_type: 'openid' }]);
		const shared = await runCommand(
			'drive',
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'chat_id', 'member-id': 'oc_1', ...confirm },
			{ [`POST ${MEMBERS}`]: () => ({ member: {} }) },
		);
		expect(shared.seen.map((entry) => entry.body)).toEqual([
			{ member_type: 'openchat', member_id: 'oc_1', perm: 'view', type: 'chat' },
		]);
		// user_id names a user ID, which only removal takes.
		await expect(
			Promise.resolve().then(() =>
				command('drive', 'share').prepare(
					cliContext([DOC], { type: 'docx', 'member-type': 'user_id', 'member-id': 'u1', ...confirm }),
				),
			),
		).rejects.toThrow('--member-type must be one of');
	});

	it('unshares one member, with the member type in the query', async () => {
		const { seen } = await runCommand(
			'drive',
			'unshare',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ 'member-type': 'email', 'member-id': 'a@example.com', ...confirm },
			routes,
		);
		expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.body])).toEqual([
			['DELETE', `${MEMBERS}/a%40example.com`, { type: 'docx', member_type: 'email' }, { type: 'user' }],
		]);
	});

	it.each([
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1', yes: true },
			'requires --confirm-high-risk',
		],
		['unshare', [DOC], { type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1' }, 'requires --yes'],
		[
			'share',
			[DOC],
			{ 'member-type': 'openid', 'member-id': 'ou_1', ...confirm },
			'--type is required for a bare token',
		],
		[
			'share',
			[`https://acme.feishu.cn/sheets/${DOC}`],
			{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1', ...confirm },
			'--type docx does not match the sheet link',
		],
		[
			'share',
			[`https://acme.feishu.cn/wiki/${DOC}`],
			{ 'member-type': 'openid', 'member-id': 'ou_1', ...confirm },
			'Token is a wiki link',
		],
		[
			'share',
			[`https://acme.feishu.cn/docx/${DOC}/x`],
			{ 'member-type': 'openid', 'member-id': 'ou_1', ...confirm },
			'Token must be a docx or doc',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'userid', 'member-id': 'u1', ...confirm },
			'--member-type must be one of',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'email', 'member-id': 'ou_1', ...confirm },
			'has the shape of openid, not email',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1,ou_2', ...confirm },
			'one collaborator per call',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1', perm: 'owner', ...confirm },
			'--perm must be one of',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'opendepartmentid', 'member-id': 'od-1', ...confirm },
			'A department collaborator needs the user identity; pass --as user',
		],
		[
			'share',
			[DOC],
			{ type: 'docx', 'member-type': 'openid', 'member-id': 'ou_1', notify: true, ...confirm },
			'Notifying a collaborator needs the user identity; pass --as user',
		],
	] as const)('drive %s refuses %j before any request', async (name, args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], options as never, { serviceConfig: feishu });
		await expect(Promise.resolve().then(() => command('drive', name).prepare(ctx))).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('previews a share locally, showing only the declared enums (the member kind is derived from its type)', async () => {
		const test = routeHarness(routes, { readOnly: true });
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
		const run = await command('drive', 'share').prepare(
			cliContext(
				[DOC],
				{
					type: 'docx',
					'member-type': 'email',
					'member-id': 'secret@example.com',
					perm: 'full_access',
					'dry-run': true,
				},
				{ readOnly: true },
			),
		);
		const preview = await run(client, {});
		expect(preview).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/permissions/{token}/members',
					query: { type: 'docx' },
					body: { member_type: 'email', member_id: '<redacted>', perm: 'full_access', type: 'user' },
				},
			],
		});
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('refuses a department or a notification for a bot in the service itself, before any request', async () => {
		const { feishu: service, fetch } = local({});
		const input = { token: DOC, type: 'docx' as const, perm: 'view' as const };
		await expect(
			service.addDriveMember({ ...input, memberType: 'opendepartmentid', memberId: 'od-1' }),
		).rejects.toThrow('A department collaborator needs the user identity');
		await expect(
			service.addDriveMember({ ...input, memberType: 'openid', memberId: 'ou_1', needNotification: false }),
		).rejects.toThrow('Notifying a collaborator needs the user identity');
		await expect(
			service.removeDriveMember({ token: DOC, type: 'docx', memberType: 'unionid', memberId: 'ou_1' }),
		).rejects.toThrow('The member ID has the shape of openid, not unionid');
		expect(fetch).not.toHaveBeenCalled();
	});
});
