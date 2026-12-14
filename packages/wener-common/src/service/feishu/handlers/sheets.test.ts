import { describe, expect, it } from 'vitest';
import { local, ok } from '../provider.fixture';

describe('Feishu Sheets write handlers (local service)', () => {
	it('writes, appends and adds a sheet with the contract shapes', async () => {
		const { feishu } = local({
			'PUT sheets/v2/spreadsheets/sht_1/values': () => ok({ revision: 2, updatedRange: 'S1!A1:A1', extra: 1 }),
			'POST sheets/v2/spreadsheets/sht_1/values_append': () => ok({ updates: { updatedRange: 'S1!A2:A2' } }),
			'POST sheets/v2/spreadsheets/sht_1/sheets_batch_update': () =>
				ok({ replies: [{ addSheet: { properties: { sheetId: 'S2', title: 'Q3' } } }] }),
		});
		const target = { spreadsheetToken: 'sht_1', range: 'S1!A1', values: [['x']] };
		await expect(feishu.writeSpreadsheetValues(target)).resolves.toEqual({
			revision: 2,
			updatedRange: 'S1!A1:A1',
			extra: 1,
		});
		await expect(feishu.appendSpreadsheetValues({ ...target, insertDataOption: 'OVERWRITE' })).resolves.toEqual({
			updates: { updatedRange: 'S1!A2:A2' },
		});
		await expect(feishu.addSheet({ spreadsheetToken: 'sht_1', title: 'Q3' })).resolves.toMatchObject({
			replies: [{ addSheet: { properties: { sheetId: 'S2' } } }],
		});
	});

	it('refuses inputs outside the contract before any request', async () => {
		const { feishu, fetch } = local({});
		const base = { spreadsheetToken: 'sht_1', values: [['x']] };
		for (const attempt of [
			() => feishu.writeSpreadsheetValues({ ...base, range: 'A1:B2' }),
			() => feishu.writeSpreadsheetValues({ ...base, range: 'S1!A1:B2:C3' }),
			() => feishu.writeSpreadsheetValues({ ...base, range: 'S1!A1', values: [] }),
			() => feishu.writeSpreadsheetValues({ ...base, range: 'S1!A1', values: [Array(101).fill('x')] }),
			() => feishu.writeSpreadsheetValues({ ...base, range: 'S1!A1', values: Array(5001).fill(['x']) }),
			() => feishu.writeSpreadsheetValues({ ...base, range: 'S1!A1', values: [['x'.repeat(50_001)]] }),
			() => feishu.appendSpreadsheetValues({ ...base, range: 'S1!A1', insertDataOption: 'APPEND' as never }),
			() => feishu.addSheet({ spreadsheetToken: 'sht_1', title: ' ' }),
		])
			await expect(attempt()).rejects.toThrow('Invalid Feishu service input');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('previews writes without cell values, showing only the insert option', async () => {
		const { feishu, fetch, tokens } = local({}, true);
		await expect(
			feishu.appendSpreadsheetValues({
				spreadsheetToken: 'sht_private',
				range: 'S1!A1',
				values: [['private']],
				insertDataOption: 'INSERT_ROWS',
				dryRun: true,
			}),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/sheets/v2/spreadsheets/{spreadsheet_token}/values_append',
					query: { insertDataOption: 'INSERT_ROWS' },
					body: { valueRange: '<redacted>' },
				},
			],
		});
		await expect(
			feishu.addSheet({
				spreadsheetToken: 'sht_private',
				title: 'private',
				dryRun: true,
			}),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update',
					query: {},
					body: { requests: '<redacted>' },
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(tokens()).toBe(0);
	});
});
