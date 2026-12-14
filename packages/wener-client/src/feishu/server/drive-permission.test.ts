import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

describe('FeishuDrivePermissionApi', () => {
	it('lists, adds and removes collaborators with the documented paths, queries and bodies', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname,
				Object.fromEntries(url.searchParams),
				init.body ? JSON.parse(String(init.body)) : undefined,
			]);
			return ok(data);
		};
		const { client } = fixture({
			'GET drive/v1/permissions/doc_1/members': record({ items: [{ member_id: 'ou_1', perm: 'view' }] }),
			'POST drive/v1/permissions/doc_1/members': record({ member: { member_id: 'ou_1', perm: 'edit' } }),
			'DELETE drive/v1/permissions/doc_1/members/ou_1': record({}),
			'DELETE drive/v1/permissions/doc_1/members/cli_app': record({}),
		});
		await expect(client.drivePermission.listMembers({ token: 'doc_1', type: 'docx', fields: '*' })).resolves.toEqual({
			items: [{ member_id: 'ou_1', perm: 'view' }],
		});
		await expect(
			client.drivePermission.addMember({
				token: 'doc_1',
				type: 'docx',
				memberType: 'openid',
				memberId: 'ou_1',
				perm: 'edit',
			}),
		).resolves.toMatchObject({ member: { perm: 'edit' } });
		await client.drivePermission.addMember({
			token: 'doc_1',
			type: 'docx',
			memberType: 'openchat',
			memberId: 'oc_1',
			perm: 'view',
			needNotification: true,
		});
		await client.drivePermission.removeMember({ token: 'doc_1', type: 'docx', memberType: 'openid', memberId: 'ou_1' });
		await client.drivePermission.removeMember({
			token: 'doc_1',
			type: 'docx',
			memberType: 'appid',
			memberId: 'cli_app',
		});
		expect(seen).toEqual([
			['GET', '/open-apis/drive/v1/permissions/doc_1/members', { type: 'docx', fields: '*' }, undefined],
			[
				'POST',
				'/open-apis/drive/v1/permissions/doc_1/members',
				{ type: 'docx' },
				{ member_type: 'openid', member_id: 'ou_1', perm: 'edit', type: 'user' },
			],
			[
				'POST',
				'/open-apis/drive/v1/permissions/doc_1/members',
				{ type: 'docx', need_notification: 'true' },
				{ member_type: 'openchat', member_id: 'oc_1', perm: 'view', type: 'chat' },
			],
			[
				'DELETE',
				'/open-apis/drive/v1/permissions/doc_1/members/ou_1',
				{ type: 'docx', member_type: 'openid' },
				{ type: 'user' },
			],
			[
				'DELETE',
				'/open-apis/drive/v1/permissions/doc_1/members/cli_app',
				{ type: 'docx', member_type: 'appid' },
				undefined,
			],
		]);
	});

	it('refuses member IDs and tokens that would leave the route, and a create without the member', async () => {
		const { client, fetch } = fixture({ 'POST drive/v1/permissions/doc_1/members': () => ok({}) });
		await expect(
			client.drivePermission.removeMember({ token: 'doc_1', type: 'docx', memberType: 'openid', memberId: '../x' }),
		).rejects.toThrow('member_id is invalid');
		await expect(client.drivePermission.listMembers({ token: 'a%2Fb', type: 'docx' })).rejects.toThrow(
			'token is invalid',
		);
		await expect(
			client.drivePermission.addMember({
				token: 'doc_1',
				type: 'docx',
				memberType: 'openid',
				memberId: 'ou_1',
				perm: 'view',
			}),
		).rejects.toThrow('response is invalid');
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('/members/'))).toHaveLength(0);
	});
});
