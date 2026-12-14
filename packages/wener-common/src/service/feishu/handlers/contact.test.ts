import { describe, expect, it, vi } from 'vitest';
import { redact } from '../../../redact';
import { ok, local } from '../provider.fixture';

describe('Feishu contact handlers (local service)', () => {
	it('lists department users and children and gets department detail on a read-only service', async () => {
		const ids = { department_id_type: 'open_department_id', user_id_type: 'union_id' };
		const page = { page_size: '12', page_token: 'next+/=' };
		const result = {
			items: [{ name: 'test', app_secret: 'business value' }],
			page_token: 'cursor',
			has_more: true,
			future: 1,
		};
		const { feishu } = local(
			{
				'GET contact/v3/users/find_by_department': (url, init) => {
					expect(init.body).toBeUndefined();
					expect(Object.fromEntries(url.searchParams)).toEqual({ ...ids, ...page, department_id: 'od_test' });
					return ok(result);
				},
				'GET contact/v3/departments/od_test/children': (url) => {
					expect(Object.fromEntries(url.searchParams)).toEqual({ ...ids, ...page, fetch_child: 'true' });
					return ok(result);
				},
				'GET contact/v3/departments/od_test': (url) => {
					expect(Object.fromEntries(url.searchParams)).toEqual(ids);
					return ok({ department: { name: 'test', future: true } });
				},
			},
			true,
		);
		const input = { departmentId: 'od_test', departmentIdType: 'open_department_id', userIdType: 'union_id' } as const;
		const paging = { pageSize: 12, pageToken: 'next+/=' };
		const users = await feishu.listDepartmentUsers({ ...input, ...paging });
		expect(redact(users)).not.toEqual(result);
		expect(users).toEqual(result);
		expect(await feishu.listDepartments({ ...input, ...paging, fetchChild: true })).toEqual(result);
		expect(await feishu.getDepartment(input)).toEqual({ department: { name: 'test', future: true } });
	});

	it('resolves a user by email with one token exchange and injected fetch only', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('global fetch must not be used');
			}),
		);
		const { feishu, fetch, tokens } = local({
			'POST contact/v3/users/batch_get_id': (url) => {
				expect(url.searchParams.get('user_id_type')).toBe('union_id');
				return ok({ user_list: [{ email: 'a@example.test', user_id: 'on_fixture' }] });
			},
			'GET contact/v3/users/on_fixture': (url) => {
				expect(url.searchParams.get('user_id_type')).toBe('union_id');
				return ok({ user: { union_id: 'on_fixture', name: 'Fixture', future: 1 } });
			},
		});
		await expect(feishu.getUser({ email: 'a@example.test', userIdType: 'union_id' })).resolves.toEqual({
			union_id: 'on_fixture',
			name: 'Fixture',
			future: 1,
		});
		expect(tokens()).toBe(1);
		expect(fetch).toHaveBeenCalledTimes(3);
		await feishu.close();
	});

	it('reports an unknown email without a second request', async () => {
		const { feishu, fetch } = local({
			'POST contact/v3/users/batch_get_id': () => ok({ user_list: [{ email: 'a@example.test' }] }),
		});
		await expect(feishu.getUser({ email: 'a@example.test' })).rejects.toMatchObject({
			code: 'OPERATION_FAILED',
			message: 'Feishu user not found',
		});
		expect(fetch).toHaveBeenCalledTimes(2);
	});
});
