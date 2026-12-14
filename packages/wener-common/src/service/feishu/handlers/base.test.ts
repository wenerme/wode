import { describe, expect, it } from 'vitest';
import { local, ok } from '../provider.fixture';

const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';

describe('Feishu Base handlers (local service)', () => {
	it('reads the app, tables, fields and records on a read-only service, keeping the raw fields', async () => {
		const seen: unknown[] = [];
		const record =
			(data: unknown) =>
			(url: URL, init: RequestInit = {}) => {
				seen.push([
					init.method ?? 'GET',
					url.pathname.replace('/open-apis/', ''),
					Object.fromEntries(url.searchParams),
					init.body === undefined ? undefined : JSON.parse(String(init.body)),
				]);
				return ok(data);
			};
		const { feishu } = local(
			{
				[`GET bitable/v1/apps/${APP}`]: record({ app: { app_token: APP, name: 'Tracker', future: 1 } }),
				[`GET bitable/v1/apps/${APP}/tables`]: record({ items: [{ table_id: TABLE, name: 'Tasks' }], has_more: false }),
				[`GET bitable/v1/apps/${APP}/tables/${TABLE}/fields`]: record({
					items: [{ field_id: 'fld1', field_name: 'Name', type: 1, ui_type: 'Text' }],
					has_more: false,
				}),
				[`POST bitable/v1/apps/${APP}/tables/${TABLE}/records/search`]: record({
					items: [{ record_id: 'rec1', fields: { Name: [{ type: 'text', text: 'A' }] } }],
					has_more: true,
					page_token: 'r2',
					total: 3,
				}),
			},
			true,
		);
		await expect(feishu.getBaseApp({ appToken: APP })).resolves.toEqual({
			app: { app_token: APP, name: 'Tracker', future: 1 },
		});
		await expect(feishu.listBaseTables({ appToken: APP, pageSize: 100 })).resolves.toMatchObject({
			items: [{ table_id: TABLE, name: 'Tasks' }],
			hasMore: false,
		});
		await expect(feishu.listBaseFields({ appToken: APP, tableId: TABLE, viewId: 'vewAbc' })).resolves.toMatchObject({
			items: [{ field_id: 'fld1', field_name: 'Name', type: 1, ui_type: 'Text' }],
		});
		const filter = {
			conjunction: 'or' as const,
			conditions: [{ field_name: 'Name', operator: 'isNotEmpty' as const, value: [] }],
		};
		await expect(
			feishu.searchBaseRecords({ appToken: APP, tableId: TABLE, filter, fieldNames: ['Name'], pageSize: 500 }),
		).resolves.toEqual({
			items: [{ record_id: 'rec1', fields: { Name: [{ type: 'text', text: 'A' }] } }],
			has_more: true,
			page_token: 'r2',
			total: 3,
			hasMore: true,
			pageToken: 'r2',
		});
		expect(seen).toEqual([
			['GET', `bitable/v1/apps/${APP}`, {}, undefined],
			['GET', `bitable/v1/apps/${APP}/tables`, { page_size: '100' }, undefined],
			['GET', `bitable/v1/apps/${APP}/tables/${TABLE}/fields`, { view_id: 'vewAbc' }, undefined],
			[
				'POST',
				`bitable/v1/apps/${APP}/tables/${TABLE}/records/search`,
				{ page_size: '500' },
				{ field_names: ['Name'], filter },
			],
		]);
	});

	it('refuses a view with a filter or sort, an unknown filter key, a bad page size and a path token, before any request', async () => {
		const { feishu, fetch } = local({});
		const base = { appToken: APP, tableId: TABLE };
		const filter = { conjunction: 'and' as const, conditions: [] };
		await expect(feishu.searchBaseRecords({ ...base, viewId: 'vewAbc', filter })).rejects.toThrow(
			'Invalid Feishu service input: check viewId',
		);
		await expect(
			feishu.searchBaseRecords({ ...base, viewId: 'vewAbc', sort: [{ field_name: 'Name' }] }),
		).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		const unknown = feishu.searchBaseRecords({ ...base, filter: { ...filter, secretKey: 'x' } as never });
		await expect(unknown).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(unknown).rejects.not.toThrow('secretKey');
		await expect(feishu.searchBaseRecords({ ...base, pageSize: 501 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(feishu.listBaseTables({ appToken: APP, pageSize: 101 })).rejects.toMatchObject({
			code: 'INVALID_INPUT',
		});
		await expect(feishu.getBaseApp({ appToken: '../x' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(feishu.listBaseFields({ appToken: APP, tableId: 'a/b' })).rejects.toMatchObject({
			code: 'INVALID_INPUT',
		});
		expect(fetch).not.toHaveBeenCalled();
	});
});
