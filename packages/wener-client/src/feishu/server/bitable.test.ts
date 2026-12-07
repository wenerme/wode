import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';
const RECORDS = `POST bitable/v1/apps/${APP}/tables/${TABLE}/records/search`;

describe('FeishuBitableApi', () => {
	it('reads the app and pages through its tables and fields, keeping the raw page and adding the cursor', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			[`GET bitable/v1/apps/${APP}`]: () => ok({ app: { app_token: APP, name: 'Tracker', revision: 3 }, extra: 1 }),
			[`GET bitable/v1/apps/${APP}/tables`]: (url) => {
				seen.push(['tables', Object.fromEntries(url.searchParams)]);
				return ok({ items: [{ table_id: TABLE, name: 'Tasks' }], has_more: true, page_token: 'p2', total: 2 });
			},
			[`GET bitable/v1/apps/${APP}/tables/${TABLE}/fields`]: (url) => {
				seen.push(['fields', Object.fromEntries(url.searchParams)]);
				return ok({ items: [{ field_id: 'fld1', field_name: 'Name', type: 1 }], has_more: false });
			},
		});
		await expect(client.bitable.getApp({ appToken: APP })).resolves.toEqual({
			app: { app_token: APP, name: 'Tracker', revision: 3 },
			extra: 1,
		});
		await expect(client.bitable.listTables({ appToken: APP, pageSize: 100 })).resolves.toEqual({
			items: [{ table_id: TABLE, name: 'Tasks' }],
			has_more: true,
			page_token: 'p2',
			total: 2,
			hasMore: true,
			pageToken: 'p2',
		});
		await expect(
			client.bitable.listFields({ appToken: APP, tableId: TABLE, viewId: 'vewAbc', pageToken: 'f+1' }),
		).resolves.toEqual({
			items: [{ field_id: 'fld1', field_name: 'Name', type: 1 }],
			has_more: false,
			hasMore: false,
		});
		expect(seen).toEqual([
			['tables', { page_size: '100' }],
			['fields', { view_id: 'vewAbc', page_token: 'f+1' }],
		]);
	});

	it('searches records with a POST body in the upstream field names, leaving out what is not set', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			[RECORDS]: (url, init) => {
				seen.push([Object.fromEntries(url.searchParams), JSON.parse(String(init.body))]);
				return ok({ items: [{ record_id: 'rec1', fields: { Name: [{ type: 'text', text: 'A' }] } }], total: 1 });
			},
		});
		const filter = {
			conjunction: 'and' as const,
			conditions: [{ field_name: 'Status', operator: 'is' as const, value: ['Done'] }],
		};
		await expect(
			client.bitable.searchRecords({
				appToken: APP,
				tableId: TABLE,
				fieldNames: ['Name', 'Status'],
				filter,
				sort: [{ field_name: 'Name', desc: true }],
				automaticFields: true,
				userIdType: 'union_id',
				pageSize: 500,
				pageToken: 'r+1',
			}),
		).resolves.toEqual({
			items: [{ record_id: 'rec1', fields: { Name: [{ type: 'text', text: 'A' }] } }],
			total: 1,
			hasMore: false,
		});
		await client.bitable.searchRecords({ appToken: APP, tableId: TABLE, viewId: 'vewAbc' });
		expect(seen).toEqual([
			[
				{ page_size: '500', page_token: 'r+1', user_id_type: 'union_id' },
				{
					field_names: ['Name', 'Status'],
					filter,
					sort: [{ field_name: 'Name', desc: true }],
					automatic_fields: true,
				},
			],
			[{}, { view_id: 'vewAbc' }],
		]);
	});

	it('sends a search again once with a fresh token after a token-invalid answer, as a read', async () => {
		let calls = 0;
		const { client, tokenCalls } = fixture({
			[RECORDS]: () =>
				calls++ === 0
					? Response.json({ code: 99991663, msg: 'token invalid' }, { status: 400 })
					: ok({ items: [], has_more: false }),
		});
		await expect(client.bitable.searchRecords({ appToken: APP, tableId: TABLE })).resolves.toMatchObject({
			items: [],
			hasMore: false,
		});
		expect(calls).toBe(2);
		expect(tokenCalls()).toBe(2);
	});

	it.each([
		['an app without app', `GET bitable/v1/apps/${APP}`, { name: 'x' }],
		['a record without record_id', RECORDS, { items: [{ fields: {} }] }],
		['a record whose fields are not an object', RECORDS, { items: [{ record_id: 'rec1', fields: ['x'] }] }],
		['a list entry that is not a record', `GET bitable/v1/apps/${APP}/tables`, { items: ['tbl'] }],
	])('refuses %s as an invalid response', async (_name, route, data) => {
		const { client } = fixture({ [route]: () => ok(data) });
		const call = route.startsWith('POST')
			? client.bitable.searchRecords({ appToken: APP, tableId: TABLE })
			: route.endsWith('/tables')
				? client.bitable.listTables({ appToken: APP })
				: client.bitable.getApp({ appToken: APP });
		await expect(call).rejects.toThrow('response is invalid');
	});

	it('refuses app tokens and table IDs that would leave the route, before any request', async () => {
		const { client, fetch } = fixture({});
		for (const appToken of ['../x', 'a%2Fb', 'a/b', ''])
			await expect(client.bitable.getApp({ appToken })).rejects.toThrow(/app_token is (?:invalid|required)/u);
		for (const tableId of ['..', 'a/b', '%2e%2e'])
			await expect(client.bitable.searchRecords({ appToken: APP, tableId })).rejects.toThrow(
				/table_id is (?:invalid|required)/u,
			);
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('bitable'))).toHaveLength(0);
	});
});
