import { describe, expect, it } from 'vitest';
import { command, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `sheets create`, `sheets sheet|dimension|cells …` over a fake fetch. */
const TOKEN = 'shtcnAbCdEf123456';
const SID = '0b1a2c';
const SID2 = 'G1yN2';
const FOLDER = 'fldcnAbCdEf123';
const LINK = `https://acme.feishu.cn/sheets/${TOKEN}`;
const FOLDER_LINK = `https://acme.feishu.cn/drive/folder/${FOLDER}`;
const V2 = `sheets/v2/spreadsheets/${TOKEN}`;
const V3 = `sheets/v3/spreadsheets/${TOKEN}`;
const feishu = { serviceConfig: { domain: 'feishu' } } as const;
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const req = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const routes = {
	'POST sheets/v3/spreadsheets': () => ({
		spreadsheet: { spreadsheet_token: TOKEN, title: 'Q4 Plan', folder_token: FOLDER, url: LINK },
	}),
	[`POST ${V2}/sheets_batch_update`]: (seen: Seen) => {
		const first = ((seen.body as { requests?: Record<string, unknown>[] })?.requests ?? [])[0] ?? {};
		if ('copySheet' in first) {
			return { replies: [{ copySheet: { properties: { sheetId: SID2, title: 'Copied', index: 1 } } }] };
		}
		if ('updateSheet' in first) {
			return {
				replies: [
					{
						updateSheet: {
							properties: {
								sheetId: SID2,
								title: 'Updated',
								index: 0,
								hidden: false,
								frozenRowCount: 1,
								frozenColCount: 1,
							},
						},
					},
				],
			};
		}
		return { replies: [{ deleteSheet: { result: true, sheetId: SID2 } }] };
	},
	[`POST ${V2}/insert_dimension_range`]: () => ({}),
	[`PUT ${V2}/dimension_range`]: () => ({}),
	[`DELETE ${V2}/dimension_range`]: () => ({ delCount: 2, majorDimension: 'ROWS' }),
	[`POST ${V3}/sheets/${SID}/move_dimension`]: () => ({}),
	[`POST ${V3}/sheets/${SID}/replace`]: () => ({
		replace_result: { matched_cells: ['A1', 'B1'], matched_formula_cells: [], rows_count: 1 },
	}),
	[`POST ${V2}/merge_cells`]: () => ({ spreadsheetToken: TOKEN }),
	[`POST ${V2}/unmerge_cells`]: () => ({ spreadsheetToken: TOKEN }),
	[`PUT ${V2}/values`]: () => ({
		revision: 5,
		spreadsheetToken: TOKEN,
		updatedRange: `${SID}!A1:B2`,
		updatedRows: 2,
		updatedColumns: 2,
		updatedCells: 4,
	}),
};

describe('Feishu Sheets structure, dimension and cell range commands', () => {
	it.each([
		['tenant', TENANT],
		['user', USER],
	] as const)('creates a spreadsheet and copies, updates and deletes sheets as %s', async (identity, auth) => {
		const created = await runCommand(
			'sheets',
			'create',
			[],
			{ ...yes, title: 'Q4 Plan', folder: FOLDER_LINK, 'without-mount': true },
			routes,
			{ identity, ...feishu },
		);
		expect(created.seen.map((s) => [s.auth, req(s)])).toEqual([
			[
				auth,
				{
					method: 'POST',
					path: 'sheets/v3/spreadsheets',
					query: {},
					body: { title: 'Q4 Plan', folder_token: FOLDER, without_mount: true },
				},
			],
		]);
		expect(command('sheets', 'create').table!(created.result).rows).toEqual([[TOKEN, 'Q4 Plan', FOLDER, LINK]]);

		const copied = await runCommand('sheets sheet', 'copy', [LINK, SID], { ...yes, title: 'Copied' }, routes, {
			identity,
			...feishu,
		});
		expect(copied.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/sheets_batch_update`,
				query: {},
				body: { requests: [{ copySheet: { source: { sheetId: SID }, destination: { title: 'Copied' } } }] },
			},
		]);

		const updated = await runCommand(
			'sheets sheet',
			'update',
			[LINK, SID2],
			{ ...yes, title: 'Updated', index: '0', hidden: 'false', 'frozen-rows': '1', 'frozen-cols': '1' },
			routes,
			{ identity, ...feishu },
		);
		expect(updated.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/sheets_batch_update`,
				query: {},
				body: {
					requests: [
						{
							updateSheet: {
								properties: {
									sheetId: SID2,
									title: 'Updated',
									index: 0,
									hidden: false,
									frozenRowCount: 1,
									frozenColCount: 1,
								},
							},
						},
					],
				},
			},
		]);

		const deleted = await runCommand('sheets sheet', 'delete', [LINK, SID2], highRisk, routes, { identity, ...feishu });
		expect(deleted.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/sheets_batch_update`,
				query: {},
				body: { requests: [{ deleteSheet: { sheetId: SID2 } }] },
			},
		]);
	});

	it('inserts, updates, moves and deletes row/column dimensions with the documented v2/v3 indexing', async () => {
		const inserted = await runCommand(
			'sheets dimension',
			'insert',
			[TOKEN, SID],
			{ ...yes, dimension: 'ROWS', start: '1', end: '3', 'inherit-style': 'BEFORE' },
			routes,
		);
		expect(inserted.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/insert_dimension_range`,
				query: {},
				body: {
					dimension: { sheetId: SID, majorDimension: 'ROWS', startIndex: 1, endIndex: 3 },
					inheritStyle: 'BEFORE',
				},
			},
		]);

		const updated = await runCommand(
			'sheets dimension',
			'update',
			[TOKEN, SID],
			{ ...yes, dimension: 'COLUMNS', start: '2', end: '4', hidden: 'true', size: '60' },
			routes,
		);
		expect(updated.seen.map(req)).toEqual([
			{
				method: 'PUT',
				path: `${V2}/dimension_range`,
				query: {},
				body: {
					dimension: { sheetId: SID, majorDimension: 'COLUMNS', startIndex: 2, endIndex: 4 },
					dimensionProperties: { visible: false, fixedSize: 60 },
				},
			},
		]);

		const moved = await runCommand(
			'sheets dimension',
			'move',
			[TOKEN, SID],
			{ ...yes, dimension: 'ROWS', start: '0', end: '1', destination: '4' },
			routes,
		);
		expect(moved.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V3}/sheets/${SID}/move_dimension`,
				query: {},
				body: {
					source: { major_dimension: 'ROWS', start_index: 0, end_index: 1 },
					destination_index: 4,
				},
			},
		]);

		const deleted = await runCommand(
			'sheets dimension',
			'delete',
			[TOKEN, SID],
			{ ...highRisk, dimension: 'ROWS', start: '2', end: '3' },
			routes,
		);
		expect(deleted.seen.map(req)).toEqual([
			{
				method: 'DELETE',
				path: `${V2}/dimension_range`,
				query: {},
				body: { dimension: { sheetId: SID, majorDimension: 'ROWS', startIndex: 2, endIndex: 3 } },
			},
		]);
		expect(deleted.result).toEqual({ delCount: 2, majorDimension: 'ROWS' });
	});

	it('replaces, merges, unmerges and clears cell ranges (including empty replacement and null clear matrix)', async () => {
		const replaced = await runCommand(
			'sheets cells',
			'replace',
			[TOKEN, SID],
			{
				...highRisk,
				range: `${SID}!A1:C5`,
				find: ' old ',
				replacement: '',
				'match-case': true,
				'match-entire-cell': true,
				regex: true,
				'include-formulas': true,
			},
			routes,
		);
		expect(replaced.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V3}/sheets/${SID}/replace`,
				query: {},
				body: {
					find_condition: {
						range: `${SID}!A1:C5`,
						match_case: true,
						match_entire_cell: true,
						search_by_regex: true,
						include_formulas: true,
					},
					find: ' old ',
					replacement: '',
				},
			},
		]);

		const merged = await runCommand(
			'sheets cells',
			'merge',
			[TOKEN, `${SID}!A1:B2`],
			{ ...yes, type: 'MERGE_ALL' },
			routes,
		);
		expect(merged.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/merge_cells`,
				query: {},
				body: { range: `${SID}!A1:B2`, mergeType: 'MERGE_ALL' },
			},
		]);

		const unmerged = await runCommand('sheets cells', 'unmerge', [TOKEN, `${SID}!A1:B2`], yes, routes);
		expect(unmerged.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${V2}/unmerge_cells`,
				query: {},
				body: { range: `${SID}!A1:B2` },
			},
		]);

		const cleared = await runCommand('sheets cells', 'clear', [TOKEN, `${SID}!A1:B2`], highRisk, routes);
		expect(cleared.seen.map(req)).toEqual([
			{
				method: 'PUT',
				path: `${V2}/values`,
				query: {},
				body: {
					valueRange: {
						range: `${SID}!A1:B2`,
						values: [
							[null, null],
							[null, null],
						],
					},
				},
			},
		]);
		expect(cleared.result).toMatchObject({ updatedCells: 4 });
	});

	it('previews writes offline without leaking values, blocks read-only and enforces high-risk gates', async () => {
		const dry = await runCommand(
			'sheets cells',
			'replace',
			[TOKEN, SID],
			{ 'dry-run': true, range: `${SID}!A1:B2`, find: 'secret-find', replacement: 'secret-rep' },
			routes,
			{ readOnly: true },
		);
		expect(dry.seen).toEqual([]);
		expect(dry.fetch).not.toHaveBeenCalled();
		expect(JSON.stringify(dry.result)).not.toContain('secret-find');
		expect(JSON.stringify(dry.result)).not.toContain('secret-rep');
		expect(JSON.stringify(dry.result)).not.toContain(TOKEN);
		expect(dry.result).toMatchObject({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/replace',
					body: { find_condition: '<redacted>', find: '<redacted>', replacement: '<redacted>' },
				},
			],
		});

		await expect(runCommand('sheets sheet', 'copy', [TOKEN, SID], yes, routes, { readOnly: true })).rejects.toThrow();

		const highRiskCases: Array<[string, string, string[], Record<string, string | boolean>]> = [
			['sheets sheet', 'delete', [TOKEN, SID], yes],
			['sheets dimension', 'delete', [TOKEN, SID], { ...yes, dimension: 'ROWS', start: '1', end: '2' }],
			['sheets cells', 'replace', [TOKEN, SID], { ...yes, range: `${SID}!A1:B2`, find: 'a', replacement: 'b' }],
			['sheets cells', 'clear', [TOKEN, `${SID}!A1:B2`], yes],
		];
		for (const [group, name, args, opts] of highRiskCases) {
			await expect(runCommand(group, name, args, opts, routes)).rejects.toThrow('--confirm-high-risk');
		}
	});

	it('refuses invalid dimension spans, empty updates, oversized clear ranges and wiki links locally', async () => {
		await expect(
			runCommand(
				'sheets dimension',
				'insert',
				[TOKEN, SID],
				{ ...yes, dimension: 'ROWS', start: '3', end: '3' },
				routes,
			),
		).rejects.toThrow('endIndex');

		await expect(
			runCommand(
				'sheets dimension',
				'insert',
				[TOKEN, SID],
				{ ...yes, dimension: 'ROWS', start: '0', end: '5001' },
				routes,
			),
		).rejects.toThrow('5000');

		await expect(
			runCommand(
				'sheets dimension',
				'delete',
				[TOKEN, SID],
				{ ...highRisk, dimension: 'ROWS', start: '5', end: '4' },
				routes,
			),
		).rejects.toThrow('endIndex');

		await expect(runCommand('sheets sheet', 'update', [TOKEN, SID], yes, routes)).rejects.toThrow(
			'Provide at least one property',
		);

		await expect(
			runCommand(
				'sheets dimension',
				'update',
				[TOKEN, SID],
				{ ...yes, dimension: 'ROWS', start: '1', end: '2' },
				routes,
			),
		).rejects.toThrow('Provide --hidden or --size');

		await expect(
			runCommand(
				'sheets dimension',
				'move',
				[TOKEN, SID],
				{ ...yes, dimension: 'ROWS', start: '1', end: '4', destination: '2' },
				routes,
			),
		).rejects.toThrow('destinationIndex');

		await expect(
			runCommand(
				'sheets dimension',
				'move',
				[TOKEN, SID],
				{ ...yes, dimension: 'ROWS', start: '1', end: '4', destination: '4' },
				routes,
			),
		).rejects.toThrow('destinationIndex');

		await expect(
			runCommand(
				'sheets cells',
				'replace',
				[TOKEN, SID],
				{ ...highRisk, range: 'otherSheet!A1:B2', find: 'a', replacement: 'b' },
				routes,
			),
		).rejects.toThrow('sheetId');

		await expect(
			runCommand(
				'sheets cells',
				'replace',
				[TOKEN, SID],
				{ ...highRisk, range: 'bad-range', find: 'a', replacement: 'b' },
				routes,
			),
		).rejects.toThrow('Range');

		await expect(runCommand('sheets cells', 'clear', [TOKEN, `${SID}!A1:A5001`], highRisk, routes)).rejects.toThrow(
			'5000',
		);

		await expect(
			runCommand('sheets cells', 'merge', [TOKEN, `${SID}!C3:A1`], { ...yes, type: 'MERGE_ALL' }, routes),
		).rejects.toThrow('Range');

		await expect(
			runCommand('sheets sheet', 'copy', ['https://acme.feishu.cn/wiki/wikcnXXXX', SID], yes, routes, feishu),
		).rejects.toThrow('resolve');
	});
});
