import { describe, expect, it } from 'vitest';
import { fixture, ok, type Route } from './client.fixture';

describe('FeishuSheetsApi writes', () => {
	it('sends write, append and add-sheet with the documented paths and bodies', async () => {
		const seen: unknown[] = [];
		const record =
			(data: unknown): Route =>
			(url, init) => {
				seen.push([init.method, url.pathname, Object.fromEntries(url.searchParams), JSON.parse(String(init.body))]);
				return ok(data);
			};
		const { client } = fixture({
			'PUT sheets/v2/spreadsheets/sht_1/values': record({ revision: 2, updatedRange: 'S1!A1:B1', updatedCells: 2 }),
			'POST sheets/v2/spreadsheets/sht_1/values_append': record({
				tableRange: 'S1!A1:B2',
				updates: { updatedRange: 'S1!A3:B3', updatedRows: 1 },
			}),
			'POST sheets/v2/spreadsheets/sht_1/sheets_batch_update': record({
				replies: [{ addSheet: { properties: { sheetId: 'S2', title: 'Q3', index: 1 } } }],
			}),
		});
		const values = [['a', 1, true, null, { type: 'formula', text: '=A1' }]];
		await expect(
			client.sheets.writeValues({ spreadsheetToken: 'sht_1', range: 'S1!A1:E1', values }),
		).resolves.toMatchObject({
			updatedRange: 'S1!A1:B1',
		});
		await expect(
			client.sheets.appendValues({
				spreadsheetToken: 'sht_1',
				range: 'S1!A1:E1',
				values,
				insertDataOption: 'INSERT_ROWS',
			}),
		).resolves.toMatchObject({ updates: { updatedRange: 'S1!A3:B3' } });
		await expect(client.sheets.addSheet({ spreadsheetToken: 'sht_1', title: 'Q3', index: 1 })).resolves.toMatchObject({
			replies: [{ addSheet: { properties: { sheetId: 'S2' } } }],
		});
		expect(seen).toEqual([
			['PUT', '/open-apis/sheets/v2/spreadsheets/sht_1/values', {}, { valueRange: { range: 'S1!A1:E1', values } }],
			[
				'POST',
				'/open-apis/sheets/v2/spreadsheets/sht_1/values_append',
				{ insertDataOption: 'INSERT_ROWS' },
				{ valueRange: { range: 'S1!A1:E1', values } },
			],
			[
				'POST',
				'/open-apis/sheets/v2/spreadsheets/sht_1/sheets_batch_update',
				{},
				{ requests: [{ addSheet: { properties: { title: 'Q3', index: 1 } } }] },
			],
		]);
	});

	it.each([
		['PUT sheets/v2/spreadsheets/sht_1/values', { revision: 2 }, 'write'],
		['POST sheets/v2/spreadsheets/sht_1/values_append', { updates: {} }, 'append'],
		['POST sheets/v2/spreadsheets/sht_1/sheets_batch_update', { replies: [{ addSheet: {} }] }, 'add'],
	] as const)('refuses a response without the confirming fields (%s)', async (route, data, kind) => {
		const { client } = fixture({ [route]: () => ok(data) });
		const target = { spreadsheetToken: 'sht_1', range: 'S1!A1', values: [['x']] };
		const call = {
			write: () => client.sheets.writeValues(target),
			append: () => client.sheets.appendValues(target),
			add: () => client.sheets.addSheet({ spreadsheetToken: 'sht_1', title: 'T' }),
		}[kind];
		await expect(call()).rejects.toThrow('response is invalid');
	});

	it('refuses an unsafe spreadsheet token before any request', async () => {
		const { client, fetch } = fixture({});
		await expect(client.sheets.writeValues({ spreadsheetToken: '../x', range: 'S1!A1', values: [] })).rejects.toThrow();
		await expect(client.sheets.querySheets({ spreadsheetToken: 'a/b' })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('FeishuSheetsApi.querySheets', () => {
	it('lists the sheets with the v3 query route and keeps the raw fields', async () => {
		const sheets = [
			{ sheet_id: 'S1', title: 'Data', index: 0, grid_properties: { row_count: 200, column_count: 20 }, extra: 1 },
		];
		const { client, fetch } = fixture({ 'GET sheets/v3/spreadsheets/sht_1/sheets/query': () => ok({ sheets }) });
		await expect(client.sheets.querySheets({ spreadsheetToken: 'sht_1' })).resolves.toEqual({ sheets });
		const business = fetch.mock.calls.filter(([url]) => !String(url).includes('tenant_access_token'));
		expect(business.map(([url, init]) => [init?.method, new URL(String(url)).pathname])).toEqual([
			['GET', '/open-apis/sheets/v3/spreadsheets/sht_1/sheets/query'],
		]);
	});

	it.each([{}, { sheets: {} }, { sheets: ['S1'] }])(
		'refuses a response without a list of sheets (%#)',
		async (data) => {
			const { client } = fixture({ 'GET sheets/v3/spreadsheets/sht_1/sheets/query': () => ok(data) });
			await expect(client.sheets.querySheets({ spreadsheetToken: 'sht_1' })).rejects.toThrow('response is invalid');
		},
	);
});
