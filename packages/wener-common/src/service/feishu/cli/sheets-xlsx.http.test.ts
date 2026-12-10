import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliInputContext, ServiceCliXlsxSheetInput } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuColumnNumber } from '../sheets-values';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, type Seen, TENANT, USER } from './routes.fixture';

/**
 * Sheets and local XLSX end to end (CLI → tool client → runtime → provider → fake fetch), with an in-memory workbook
 * codec standing in for the host's: a workbook is its sheets as JSON bytes, so tests see exactly the cells written.
 */
const QUERY = 'GET sheets/v3/spreadsheets/sht_1/sheets/query';
const VALUES = 'sheets/v2/spreadsheets/sht_1/values';
const APPEND = 'POST sheets/v2/spreadsheets/sht_1/values_append';
const WRITE = `PUT ${VALUES}`;
const ADD = 'POST sheets/v2/spreadsheets/sht_1/sheets_batch_update';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

type Book = { name: string; rows: unknown[][]; formulas?: number; merges?: number }[];
const book = (sheets: Book) => encoder.encode(JSON.stringify(sheets));
const unbook = (content: Uint8Array) => JSON.parse(decoder.decode(content)) as ServiceCliXlsxSheetInput[];

function ports(files: Record<string, Uint8Array> = {}) {
	const written: { path: string; content: Uint8Array; existing?: string }[] = [];
	const xlsx = {
		read: vi.fn(async (content: Uint8Array, options: { sheets?: readonly string[]; maxCells: number }) => {
			const sheets = JSON.parse(decoder.decode(content)) as Book;
			const selected = options.sheets ? sheets.filter((sheet) => options.sheets!.includes(sheet.name)) : sheets;
			return {
				names: sheets.map((sheet) => sheet.name),
				sheets: selected.map((sheet) => ({ formulas: 0, merges: 0, ...sheet })),
			};
		}),
		write: vi.fn(async (sheets: readonly ServiceCliXlsxSheetInput[]) => book(sheets as Book)),
	} as unknown as NonNullable<ServiceCliInputContext['xlsx']>;
	const readBytes = vi.fn(async (value: string) => {
		const content = files[value];
		if (!content) throw Object.assign(new Error('missing'), { code: 'ENOENT' });
		return content;
	});
	const writeBytes = vi.fn(async (path: string, content: Uint8Array, options?: { existing?: string }) => {
		written.push({ path, content, existing: options?.existing });
	});
	return { xlsx, readBytes, writeBytes, written };
}

type Sheet = {
	sheet_id: string;
	title: string;
	index?: number;
	resource_type?: string;
	grid_properties?: Record<string, number>;
};
const grid = (sheet_id: string, title: string, rows: number, columns: number, extra: Partial<Sheet> = {}): Sheet => ({
	sheet_id,
	title,
	index: 0,
	resource_type: 'sheet',
	grid_properties: { row_count: rows, column_count: columns, frozen_row_count: 0 },
	...extra,
});

/**
 * A routes table answering the sheet list and any values read from `cells` (by sheet ID, rows from A1); a read in the
 * formula view answers from `formulas` over `cells`, as Feishu shows a formula's text there instead of its result.
 */
function sheetRoutes(
	sheets: Sheet[],
	cells: Record<string, unknown[][]>,
	extra: Record<string, Answer> = {},
	formulas: Record<string, unknown[][]> = {},
) {
	const fixed: Record<string, Answer> = { [QUERY]: () => ({ sheets }), ...extra };
	return new Proxy(fixed, {
		get(target, key: string | symbol) {
			if (typeof key !== 'string') return undefined;
			if (key in target) return target[key];
			const prefix = `GET ${VALUES}/`;
			if (!key.startsWith(prefix)) return undefined;
			return (seen: Seen) => {
				const range = decodeURIComponent(key.slice(prefix.length));
				const [, id, c1, r1, c2, r2] = /^([^!]+)!([A-Z]+)(\d+):([A-Z]+)(\d+)$/u.exec(range)!;
				const view = seen.query.valueRenderOption === 'Formula';
				const source = cells[id!] ?? [];
				const shown = view ? source.map((row, r) => row.map((cell, c) => formulas[id!]?.[r]?.[c] ?? cell)) : source;
				const values = shown
					.slice(Number(r1) - 1, Number(r2))
					.map((row) => row.slice(feishuColumnNumber(c1!) - 1, feishuColumnNumber(c2!)));
				return { revision: 3, spreadsheetToken: 'sht_1', valueRange: { range, values } };
			};
		},
	});
}

async function run(
	name: string,
	args: string[],
	options: Record<string, unknown>,
	routes: Record<string, Answer>,
	setup: { identity?: 'user' | 'tenant'; readOnly?: boolean; context?: Partial<ServiceCliInputContext> } = {},
) {
	const test = routeHarness(routes, { readOnly: setup.readOnly });
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', {
			readOnly: setup.readOnly ?? false,
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		const ctx = cliContext(args, options as never, {
			...(setup.identity ? { identity: setup.identity } : {}),
			...(setup.readOnly ? { readOnly: true } : {}),
			...setup.context,
		});
		const outcome = await Promise.resolve()
			.then(async () => (await command('sheets', name).prepare(ctx))(client, {}))
			.then(
				(result) => ({ result, error: undefined }),
				(error: Error) => ({ result: undefined, error }),
			);
		return { ...test, ...outcome, ctx };
	} finally {
		await test.runtime.close();
	}
}

const reads = (seen: Seen[]) =>
	seen
		.filter((entry) => entry.path.startsWith(`${VALUES}/`))
		.map((entry) => decodeURIComponent(entry.path.slice(VALUES.length + 1)));

describe('sheets export', () => {
	const sheets = [
		grid('S1', 'Q1/Q2', 3, 3),
		grid('S2', 'Data', 2, 2),
		{ sheet_id: 'B1', title: 'Base', resource_type: 'bitable' },
	];
	const cells = {
		S1: [
			['id', 'name', null],
			[
				1,
				[
					{ type: 'text', text: 'Hi ' },
					{ type: 'mention', text: '@Ann' },
				],
				null,
			],
			[2, { type: 'url', text: 'site', link: 'https://example.com' }, null],
		],
		S2: [[true, '2024/01/01']],
	};

	it('writes every grid sheet to a new XLSX as one account, with values only and sanitized names', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const p = ports();
			const out = await run('export', ['sht_1'], { out: 'book.xlsx' }, sheetRoutes(sheets, cells), {
				identity,
				context: p,
			});
			expect(out.error).toBeUndefined();
			expect(p.written).toHaveLength(1);
			expect(p.written[0]).toMatchObject({ path: 'book.xlsx', existing: 'refuse' });
			expect(unbook(p.written[0]!.content)).toEqual([
				{
					name: 'Q1_Q2',
					rows: [
						['id', 'name'],
						[1, 'Hi @Ann'],
						[2, 'site'],
					],
				},
				{ name: 'Data', rows: [[true, '2024/01/01']] },
			]);
			expect(out.result).toEqual({
				path: 'book.xlsx',
				format: 'xlsx',
				sheets: [
					{ sheetId: 'S1', title: 'Q1/Q2', name: 'Q1_Q2', rows: 3, columns: 2 },
					{ sheetId: 'S2', title: 'Data', name: 'Data', rows: 1, columns: 2 },
				],
				skipped: 1,
				projectedCells: 2,
				reads: 2,
				bytes: p.written[0]!.content.byteLength,
				note: expect.stringContaining('Values only'),
			});
			expect(
				out.seen.map((entry) => [entry.method, entry.path.startsWith(`${VALUES}/`) ? VALUES : entry.path, entry.query]),
			).toEqual([
				['GET', 'sheets/v3/spreadsheets/sht_1/sheets/query', {}],
				['GET', VALUES, { valueRenderOption: 'UnformattedValue', dateTimeRenderOption: 'FormattedString' }],
				['GET', VALUES, { valueRenderOption: 'UnformattedValue', dateTimeRenderOption: 'FormattedString' }],
			]);
			expect(reads(out.seen)).toEqual(['S1!A1:C3', 'S2!A1:B2']);
			expect(new Set(out.seen.map((entry) => entry.auth))).toEqual(new Set([identity === 'user' ? USER : TENANT]));
		}
	});

	it('reads a large grid in blocks of whole rows and places each block at its rows', async () => {
		const tall = Array.from({ length: 12_000 }, (_, index) => [index + 1, null, null, index === 11_999 ? 'end' : null]);
		const p = ports();
		const out = await run(
			'export',
			['sht_1'],
			{ out: 'tall.csv', sheet: ['S1'] },
			sheetRoutes([grid('S1', 'T', 12_500, 4)], { S1: tall }),
			{
				context: p,
			},
		);
		expect(out.error).toBeUndefined();
		expect(reads(out.seen)).toEqual(['S1!A1:D5000', 'S1!A5001:D10000', 'S1!A10001:D12500']);
		const csv = decoder.decode(p.written[0]!.content).split('\r\n');
		expect(csv).toHaveLength(12_001);
		expect(csv[0]).toBe('1,,,');
		expect(csv[11_999]).toBe('12000,,,end');
		expect(out.result).toMatchObject({
			format: 'csv',
			sheets: [{ sheetId: 'S1', rows: 12_000, columns: 4 }],
			reads: 3,
		});
	});

	it('writes one sheet to CSV, chosen by title or sheet ID, and replaces a file only with --overwrite', async () => {
		const p = ports();
		const out = await run(
			'export',
			['sht_1'],
			{ out: 'q.CSV', sheet: 'Q1/Q2', overwrite: true },
			sheetRoutes(sheets, cells),
			{
				context: p,
			},
		);
		expect(out.error).toBeUndefined();
		expect(decoder.decode(p.written[0]!.content)).toBe('id,name\r\n1,Hi @Ann\r\n2,site\r\n');
		expect(p.written[0]!.existing).toBe('replace');
		expect(p.xlsx.write).not.toHaveBeenCalled();
		const byId = await run('export', ['sht_1'], { out: 'd.csv', sheet: 'S2' }, sheetRoutes(sheets, cells), {
			context: ports(),
		});
		expect(byId.result).toMatchObject({ sheets: [{ sheetId: 'S2', title: 'Data', rows: 1, columns: 2 }] });
	});

	it.each([
		[{ out: 'all.csv' }, sheets, 'A CSV file holds one sheet; choose it with --sheet'],
		[{ out: 'x.xlsx', sheet: ['Nope'] }, sheets, '--sheet 1 is not a sheet of the spreadsheet'],
		[{ out: 'x.xlsx', sheet: ['Base'] }, sheets, '--sheet 1 is not a grid sheet'],
		[{ out: 'x.xlsx', sheet: ['S2', 'Data'] }, sheets, '--sheet names the same sheet twice'],
		[
			{ out: 'x.xlsx', sheet: ['Dup'] },
			[grid('D1', 'Dup', 1, 1), grid('D2', 'Dup', 1, 1)],
			'names more than one sheet',
		],
		[{ out: 'x.xlsx' }, [grid('S1', 'Big', 1_000_001, 2)], 'more than 2,000,000 grid cells; export fewer sheets'],
		[{ out: 'x.xlsx' }, [{ sheet_id: 'S1', title: 'No size' }], 'Feishu did not give the size of a sheet'],
	])('refuses after the sheet list and before reading values or writing (%#)', async (options, listed, message) => {
		const p = ports();
		const out = await run('export', ['sht_1'], options, sheetRoutes(listed as Sheet[], {}), { context: p });
		expect(out.error?.message).toContain(message);
		expect(reads(out.seen)).toEqual([]);
		expect(p.written).toEqual([]);
	});

	it('refuses values placed outside the range read, a cell XLSX cannot hold, or an existing file, writing nothing', async () => {
		const shifted = sheetRoutes(
			[grid('S1', 'T', 2, 2)],
			{},
			{
				[`GET ${VALUES}/S1!A1%3AB2`]: () => ({ valueRange: { range: 'S1!A2:B3', values: [[1], [2]] } }),
			},
		);
		const p = ports();
		const out = await run('export', ['sht_1'], { out: 'x.xlsx' }, shifted, { context: p });
		expect(out.error?.message).toContain('Feishu returned values outside the range read');
		const wide = sheetRoutes(
			[grid('S1', 'T', 1, 1)],
			{},
			{
				[`GET ${VALUES}/S1!A1%3AA1`]: () => ({ valueRange: { values: [[1, 2]] } }),
			},
		);
		expect((await run('export', ['sht_1'], { out: 'x.xlsx' }, wide, { context: p })).error?.message).toContain(
			'outside the range read',
		);
		const long = await run(
			'export',
			['sht_1'],
			{ out: 'x.xlsx' },
			sheetRoutes([grid('S1', 'T', 1, 1)], { S1: [['x'.repeat(40_000)]] }),
			{
				context: p,
			},
		);
		expect(long.error?.message).toBe(
			'A cell has more than 32767 characters, which XLSX cannot hold; export it to .csv',
		);
		const bell = await run(
			'export',
			['sht_1'],
			{ out: 'x.xlsx' },
			sheetRoutes([grid('S1', 'T', 1, 1)], { S1: [['\u0007']] }),
			{
				context: p,
			},
		);
		expect(bell.error?.message).toContain('control character');
		expect(p.written).toEqual([]);
		const refused = ports();
		refused.writeBytes.mockRejectedValueOnce(new ServiceCliInputError('Output file already exists'));
		const exists = await run('export', ['sht_1'], { out: 'x.csv', sheet: 'S2' }, sheetRoutes(sheets, cells), {
			context: refused,
		});
		expect(exists.error?.message).toBe(
			'Cannot write --out: Output file already exists; pass --overwrite to replace it',
		);
	});

	it.each([
		[{}, '--out is required'],
		[{ out: 'x.txt' }, '--out must name a .xlsx or .csv file'],
		[{ out: 'x.csv', sheet: ['A', 'B'] }, 'A CSV file holds one sheet; give one --sheet'],
	])('refuses before any request (%#)', async (options, message) => {
		const p = ports();
		const out = await run('export', ['sht_1'], options, sheetRoutes(sheets, cells), { context: p });
		expect(out.error?.message).toBe(message);
		expect(out.seen).toEqual([]);
	});

	it('refuses an XLSX export on a host without the codec before any request; CSV still works', async () => {
		const { writeBytes } = ports();
		const out = await run('export', ['sht_1'], { out: 'x.xlsx' }, sheetRoutes(sheets, cells), {
			context: { writeBytes },
		});
		expect(out.error?.message).toBe('Host does not support XLSX workbooks');
		expect(out.seen).toEqual([]);
		const csv = await run('export', ['sht_1'], { out: 'x.csv', sheet: 'S2' }, sheetRoutes(sheets, cells), {
			context: { writeBytes },
		});
		expect(csv.error).toBeUndefined();
	});
});

describe('sheets diff', () => {
	const files = {
		'@book.xlsx': book([
			{
				name: 'Data',
				rows: [
					['id', 'name'],
					[1, 'a'],
					[2, 'b'],
				],
				formulas: 1,
			},
			{ name: 'New', rows: [['x']] },
		]),
	};
	const listed = [grid('S1', 'Data', 10, 3), grid('S2', 'Old', 5, 5)];
	const cells = {
		S1: [
			['id', 'name'],
			['1', 'a'],
			[3, 'b', 'remote'],
		],
	};
	// B2 is a formula whose result equals the file's value; A3 one whose result differs.
	const formulas = { S1: [[], [null, '=LOWER("A")'], ['=1+2']] };

	it('compares the sheets of the same title as text and lists missing and extra sheets, reading only matched grids', async () => {
		const p = ports(files);
		const out = await run('diff', ['sht_1'], { xlsx: 'book.xlsx' }, sheetRoutes(listed, cells, {}, formulas), {
			readOnly: true,
			context: p,
		});
		expect(out.error).toBeUndefined();
		expect(out.result).toEqual({
			sheets: [
				{
					name: 'Data',
					status: 'changed',
					sheetId: 'S1',
					source: { rows: 3, columns: 2 },
					formulas: 1,
					target: { rows: 3, columns: 3 },
					changedCells: 2,
					// The file's number 1 and Feishu's text "1" compare the same but differ in type.
					typeChangedCells: 1,
					targetFormulas: 2,
					sameFormulaCells: 1,
					samples: [
						{ cell: 'A3', source: '2', target: '3' },
						{ cell: 'C3', source: '', target: 'remote' },
					],
				},
				{ name: 'New', status: 'missing', source: { rows: 1, columns: 1 } },
				{ name: 'Old', status: 'extra', sheetId: 'S2' },
			],
			same: 0,
			changed: 1,
			missing: 1,
			extra: 1,
			changedCells: 2,
			typeChangedCells: 1,
			targetFormulas: 2,
			sameFormulaCells: 1,
			reads: 2,
			note: expect.stringContaining('Cells compare as text'),
		});
		expect(p.readBytes).toHaveBeenCalledWith('@book.xlsx', expect.objectContaining({ maxBytes: 64 * 1024 * 1024 }));
		expect(p.xlsx.read).toHaveBeenCalledWith(files['@book.xlsx'], { maxCells: 500_000 });
		// The grid is read once for values and once in the formula view.
		expect(
			out.seen
				.filter((entry) => entry.path.startsWith(`${VALUES}/`))
				.map((entry) => [decodeURIComponent(entry.path.slice(VALUES.length + 1)), entry.query]),
		).toEqual([
			['S1!A1:C10', { valueRenderOption: 'UnformattedValue', dateTimeRenderOption: 'FormattedString' }],
			['S1!A1:C10', { valueRenderOption: 'Formula' }],
		]);
	});

	it('reports a sheet whose values are all the same but whose Feishu cells hold formulas', async () => {
		const same = await run(
			'diff',
			['sht_1'],
			{ xlsx: 'book.xlsx', sheet: 'New' },
			sheetRoutes([grid('S9', 'New', 2, 2)], { S9: [['x']] }, {}, { S9: [['="x"']] }),
			{ context: ports(files) },
		);
		expect(same.result).toMatchObject({
			sheets: [{ name: 'New', status: 'same', changedCells: 0, targetFormulas: 1, sameFormulaCells: 1 }],
			same: 1,
			targetFormulas: 1,
			sameFormulaCells: 1,
			note: expect.stringContaining('would replace with static values'),
		});
	});

	it('compares only the --sheet sheets, in order, with bounded samples, and reports a same sheet', async () => {
		const p = ports(files);
		const out = await run(
			'diff',
			['sht_1'],
			{ xlsx: '@book.xlsx', sheet: ['Data'], 'max-samples': '1' },
			sheetRoutes(listed, cells),
			{
				context: p,
			},
		);
		expect(out.result).toMatchObject({
			sheets: [{ name: 'Data', changedCells: 2, samples: [{ cell: 'A3' }] }],
			extra: 0,
		});
		expect(p.xlsx.read).toHaveBeenCalledWith(files['@book.xlsx'], { sheets: ['Data'], maxCells: 500_000 });
		const same = await run(
			'diff',
			['sht_1'],
			{ xlsx: 'book.xlsx', sheet: 'New' },
			sheetRoutes([grid('S9', 'New', 1, 1)], { S9: [['x']] }),
			{
				context: ports(files),
			},
		);
		expect(same.result).toMatchObject({
			sheets: [{ name: 'New', status: 'same', changedCells: 0, samples: [] }],
			same: 1,
		});
	});

	it.each([
		[{}, '--xlsx is required'],
		[{ xlsx: 'missing.xlsx' }, 'Cannot read --xlsx file "missing.xlsx"'],
		[{ xlsx: 'book.xlsx', sheet: ['Data', 'Nope'] }, '--sheet 2 is not a sheet of the workbook'],
		[{ xlsx: 'book.xlsx', sheet: ['Data', 'Data'] }, '--sheet 2 repeats an earlier one'],
		[{ xlsx: 'book.xlsx', 'max-samples': '1001' }, '--max-samples must be an integer between 0 and 1000'],
	])('refuses before any request (%#)', async (options, message) => {
		const out = await run('diff', ['sht_1'], options, sheetRoutes(listed, cells), { context: ports(files) });
		expect(out.error?.message).toBe(message);
		expect(out.seen).toEqual([]);
	});

	it('passes the codec usage errors on and hides any other failure', async () => {
		const p = ports(files);
		(p.xlsx.read as ReturnType<typeof vi.fn>).mockRejectedValueOnce(
			new CliUsageError('The workbook sheets read hold more than 500000 cells'),
		);
		const limit = await run('diff', ['sht_1'], { xlsx: 'book.xlsx' }, sheetRoutes(listed, cells), { context: p });
		expect(limit.error?.message).toBe('The workbook sheets read hold more than 500000 cells');
		(p.xlsx.read as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('zip: secret detail'));
		const broken = await run('diff', ['sht_1'], { xlsx: 'book.xlsx' }, sheetRoutes(listed, cells), { context: p });
		expect(broken.error?.message).toBe('Cannot read --xlsx as an XLSX workbook');
		expect([...limit.seen, ...broken.seen]).toEqual([]);
	});
});

describe('sheets import', () => {
	const rows = (count: number) => Array.from({ length: count }, (_, index) => [`r${index + 1}`, index]);
	const files = {
		'@book.xlsx': book([
			{ name: 'Data', rows: rows(3), formulas: 2, merges: 1 },
			{ name: 'New', rows: [['n', true]] },
			{ name: 'Empty', rows: [] },
		]),
		'@big.xlsx': book([{ name: 'Data', rows: rows(12_001) }]),
		'@wide.xlsx': book([{ name: 'Data', rows: [Array.from({ length: 101 }, () => 'x')] }]),
		'@blank.xlsx': book([{ name: 'Data', rows: [] }]),
		'@space.xlsx': book([{ name: ' Data', rows: [['x']] }]),
		'@ragged.xlsx': book([{ name: 'Data', rows: [['a', 'b', 'c'], [], ['d']] }]),
	};
	const listed = [grid('S1', 'Data', 200, 20), { sheet_id: 'B1', title: 'Base', resource_type: 'bitable' }];
	const answers: Record<string, Answer> = {
		[APPEND]: (seen) => ({
			updates: { updatedRange: (seen.body as { valueRange: { range: string } }).valueRange.range },
		}),
		[WRITE]: (seen) => ({ updatedRange: (seen.body as { valueRange: { range: string } }).valueRange.range }),
		[ADD]: () => ({ replies: [{ addSheet: { properties: { sheetId: 'S9', title: 'New', index: 2 } } }] }),
	};
	const body = (entry: Seen) =>
		entry.body as { valueRange?: { range: string; values: unknown[][] }; requests?: unknown };
	const high = { yes: true, 'confirm-high-risk': true };

	it('appends into the sheet of the same title and adds a missing sheet before its values, as one account', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const out = await run('import', ['sht_1'], { xlsx: 'book.xlsx', yes: true }, sheetRoutes(listed, {}, answers), {
				identity,
				context: ports(files),
			});
			expect(out.error).toBeUndefined();
			expect(out.seen.map((entry) => [entry.method, entry.path, entry.query, body(entry)])).toEqual([
				['GET', 'sheets/v3/spreadsheets/sht_1/sheets/query', {}, undefined],
				[
					'POST',
					'sheets/v2/spreadsheets/sht_1/values_append',
					// Rows are inserted by default: Feishu's own default (OVERWRITE) can overwrite rows below.
					{ insertDataOption: 'INSERT_ROWS' },
					{ valueRange: { range: 'S1!A1:B3', values: rows(3) } },
				],
				[
					'POST',
					'sheets/v2/spreadsheets/sht_1/sheets_batch_update',
					{},
					{ requests: [{ addSheet: { properties: { title: 'New', index: 2 } } }] },
				],
				[
					'POST',
					'sheets/v2/spreadsheets/sht_1/values_append',
					{ insertDataOption: 'INSERT_ROWS' },
					{ valueRange: { range: 'S9!A1:B1', values: [['n', true]] } },
				],
			]);
			expect(new Set(out.seen.map((entry) => entry.auth))).toEqual(new Set([identity === 'user' ? USER : TENANT]));
			expect(out.result).toEqual({
				spreadsheetToken: 'sht_1',
				mode: 'append',
				sheets: [
					{ name: 'Data', sheetId: 'S1', created: false, rows: 3, columns: 2, batches: 1, formulas: 2, merges: 1 },
					{ name: 'New', sheetId: 'S9', created: true, rows: 1, columns: 2, batches: 1 },
					{ name: 'Empty', created: false, rows: 0, columns: 0, batches: 0 },
				],
				steps: 3,
				note: expect.stringContaining('a rerun appends again'),
			});
		}
	});

	it('overwrites from A1 in row batches moving down, as a high-risk write, with --insert-data-option refused', async () => {
		const out = await run(
			'import',
			['sht_1'],
			{ xlsx: 'big.xlsx', mode: 'overwrite', yes: true, 'confirm-high-risk': true },
			sheetRoutes(listed, {}, answers),
			{ context: ports(files) },
		);
		expect(out.error).toBeUndefined();
		expect(out.seen.filter((entry) => entry.method === 'PUT').map((entry) => body(entry).valueRange!.range)).toEqual([
			'S1!A1:B5000',
			'S1!A5001:B10000',
			'S1!A10001:B12001',
		]);
		expect(out.result).toMatchObject({
			mode: 'overwrite',
			steps: 3,
			note: expect.stringContaining('cells outside it'),
		});
		// The file's whole range is written: shorter and empty rows carry empty cells up to the widest row.
		const ragged = await run(
			'import',
			['sht_1'],
			{ xlsx: 'ragged.xlsx', mode: 'overwrite', ...high },
			sheetRoutes(listed, {}, answers),
			{
				context: ports(files),
			},
		);
		expect(ragged.seen.filter((entry) => entry.method === 'PUT').map((entry) => body(entry).valueRange)).toEqual([
			{
				range: 'S1!A1:C3',
				values: [
					['a', 'b', 'c'],
					[null, null, null],
					['d', null, null],
				],
			},
		]);
		const appended = await run(
			'import',
			['sht_1'],
			{ xlsx: 'ragged.xlsx', yes: true },
			sheetRoutes(listed, {}, answers),
			{
				context: ports(files),
			},
		);
		expect(appended.seen.filter((entry) => entry.method === 'POST').map((entry) => body(entry).valueRange)).toEqual([
			{ range: 'S1!A1:C3', values: [['a', 'b', 'c'], [], ['d']] },
		]);
		const p = ports(files);
		const option = await run(
			'import',
			['sht_1'],
			{ xlsx: 'book.xlsx', mode: 'overwrite', 'insert-data-option': 'INSERT_ROWS', ...high },
			sheetRoutes(listed, {}, answers),
			{
				context: p,
			},
		);
		expect(option.error?.message).toBe('--insert-data-option applies to --mode append only');
		expect(p.readBytes).not.toHaveBeenCalled();
	});

	describe('Feishu formulas in the range an overwrite writes', () => {
		const cells = { S1: [['r1', 0, 'x'], ['r2', 1], ['r3', 2], ['below']] };
		// B2 and A3 are formulas inside the file's range A1:B3; C1 (outside its columns) and A4 (below it) are not read.
		const formulas = { S1: [[null, null, '=C9'], [null, { type: 'formula', text: '=A1' }], ['=B1'], ['=A1']] };
		const routes = (sheets: Sheet[] = listed) => sheetRoutes(sheets, cells, answers, formulas);
		const writes = (seen: Seen[]) => seen.filter((entry) => entry.method !== 'GET');

		it('reads the range in the formula view before any write and refuses with the count, writing nothing', async () => {
			const out = await run('import', ['sht_1'], { xlsx: 'book.xlsx', mode: 'overwrite', ...high }, routes(), {
				context: ports(files),
			});
			expect(out.error?.message).toBe(
				'--mode overwrite would replace 2 Feishu formula cells with static values (workbook sheet 1: 2); nothing was ' +
					'written; pass --replace-formulas to replace them',
			);
			expect(out.error).toBeInstanceOf(ServiceCliInputError);
			expect(writes(out.seen)).toEqual([]);
			// Only the existing sheet is read, over the file's range; the sheet to add and the empty one are not.
			expect(
				out.seen
					.filter((entry) => entry.path.startsWith(`${VALUES}/`))
					.map((entry) => [decodeURIComponent(entry.path.slice(VALUES.length + 1)), entry.query]),
			).toEqual([['S1!A1:B3', { valueRenderOption: 'Formula' }]]);
			// The range read stays inside the sheet's grid: the formulas below its two rows do not exist there.
			const small = await run(
				'import',
				['sht_1'],
				{ xlsx: 'book.xlsx', mode: 'overwrite', ...high },
				routes([grid('S1', 'Data', 2, 1)]),
				{ context: ports(files) },
			);
			expect(small.error).toBeUndefined();
			expect(reads(small.seen)).toEqual(['S1!A1:A2']);
			expect(small.result).toMatchObject({ replacedFormulas: 0, reads: 1 });
		});

		it('replaces them with --replace-formulas and counts them per sheet and in total', async () => {
			const out = await run(
				'import',
				['sht_1'],
				{ xlsx: 'book.xlsx', mode: 'overwrite', 'replace-formulas': true, ...high },
				routes(),
				{ context: ports(files) },
			);
			expect(out.error).toBeUndefined();
			expect(writes(out.seen).map((entry) => [entry.method, body(entry).valueRange?.range ?? 'addSheet'])).toEqual([
				['PUT', 'S1!A1:B3'],
				['POST', 'addSheet'],
				['PUT', 'S9!A1:B1'],
			]);
			expect(out.result).toMatchObject({
				mode: 'overwrite',
				sheets: [
					{ name: 'Data', sheetId: 'S1', replacedFormulas: 2 },
					{ name: 'New', sheetId: 'S9', created: true },
					{ name: 'Empty', created: false },
				],
				replacedFormulas: 2,
				reads: 1,
				note: expect.stringContaining('--replace-formulas'),
			});
			expect((out.result as { sheets: object[] }).sheets[1]).not.toHaveProperty('replacedFormulas');
		});

		it('leaves an append unchecked and refuses --replace-formulas outside an overwrite before reading the file', async () => {
			const out = await run('import', ['sht_1'], { xlsx: 'book.xlsx', yes: true }, routes(), { context: ports(files) });
			expect(out.error).toBeUndefined();
			expect(reads(out.seen)).toEqual([]);
			expect(writes(out.seen).map((entry) => entry.path)).toEqual([
				'sheets/v2/spreadsheets/sht_1/values_append',
				'sheets/v2/spreadsheets/sht_1/sheets_batch_update',
				'sheets/v2/spreadsheets/sht_1/values_append',
			]);
			expect(out.result).not.toHaveProperty('replacedFormulas');
			expect(out.result).toMatchObject({ note: expect.stringContaining('INSERT_ROWS, the default') });
			const p = ports(files);
			const refused = await run(
				'import',
				['sht_1'],
				{ xlsx: 'book.xlsx', yes: true, 'replace-formulas': true },
				routes(),
				{ context: p },
			);
			expect(refused.error?.message).toBe('--replace-formulas applies to --mode overwrite only');
			expect(p.readBytes).not.toHaveBeenCalled();
			expect(refused.seen).toEqual([]);
		});

		it('previews an overwrite without reading formulas, saying the check runs first', async () => {
			const test = routeHarness({}, { readOnly: true });
			const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
			const invoke = await command('sheets', 'import').prepare(
				cliContext(
					['sht_1'],
					{ xlsx: 'book.xlsx', mode: 'overwrite', 'replace-formulas': true, 'dry-run': true },
					{ readOnly: true, ...ports(files) },
				),
			);
			const preview = (await invoke(client, {})) as { requests: { method: string }[] };
			expect(preview).toMatchObject({
				dryRun: true,
				mode: 'overwrite',
				replaceFormulas: true,
				note: expect.stringContaining('formula view'),
			});
			expect(preview.requests.map((request) => request.method)).toEqual(['PUT', 'PUT']);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		});
	});

	it.each([
		[{ xlsx: 'book.xlsx' }, {}, 'requires --yes'],
		[{ xlsx: 'book.xlsx', mode: 'overwrite', yes: true }, {}, 'is a high-risk write and requires --confirm-high-risk'],
		[{ xlsx: 'book.xlsx', yes: true }, { readOnly: true }, 'Selected service is read-only'],
		[{ xlsx: 'book.xlsx', mode: 'replace', yes: true }, {}, '--mode must be one of'],
	])('gates before reading the workbook (%#)', async (options, setup, message) => {
		const p = ports(files);
		const out = await run('import', ['sht_1'], options, sheetRoutes(listed, {}, answers), { ...setup, context: p });
		expect(out.error?.message).toContain(message);
		expect(p.readBytes).not.toHaveBeenCalled();
		expect(out.seen).toEqual([]);
	});

	it.each([
		['wide.xlsx', {}, 'Workbook sheet 1: Sheets values may have at most 100 columns'],
		['blank.xlsx', {}, 'The selected workbook sheets are empty; nothing to import'],
		['space.xlsx', {}, 'Workbook sheet 1 has a name with leading or trailing spaces'],
		['book.xlsx', { sheet: ['Nope'] }, '--sheet 1 is not a sheet of the workbook'],
	])('refuses a workbook that does not fit before any request (%s)', async (xlsx, extra, message) => {
		const out = await run(
			'import',
			['sht_1'],
			{ xlsx, ...extra, ...high, mode: 'overwrite' },
			sheetRoutes(listed, {}, answers),
			{
				context: ports(files),
			},
		);
		expect(out.error?.message).toBe(message);
		expect(out.seen).toEqual([]);
	});

	it('refuses a title that matches a sheet that is not a grid, or two sheets, after the list and before any write', async () => {
		const base = { '@base.xlsx': book([{ name: 'Base', rows: [['x']] }]) };
		const out = await run('import', ['sht_1'], { xlsx: 'base.xlsx', yes: true }, sheetRoutes(listed, {}, answers), {
			context: ports(base),
		});
		expect(out.error?.message).toBe('Workbook sheet 1 matches a sheet that is not a grid');
		const twice = sheetRoutes([grid('S1', 'Data', 1, 1), grid('S2', 'Data', 1, 1)], {}, answers);
		const dup = await run('import', ['sht_1'], { xlsx: 'book.xlsx', yes: true }, twice, { context: ports(files) });
		expect(dup.error?.message).toBe('Workbook sheet 1 matches more than one sheet of the spreadsheet');
		expect([...out.seen, ...dup.seen].map((entry) => entry.method)).toEqual(['GET', 'GET']);
	});

	it('reports the confirmed steps when a batch fails partway, and what a rerun does', async () => {
		let calls = 0;
		const failing = {
			...answers,
			[WRITE]: (seen: Seen) =>
				++calls === 2 ? Response.json({ code: 90202, msg: 'upstream text' }) : answers[WRITE]!(seen),
		};
		const out = await run(
			'import',
			['sht_1'],
			{ xlsx: 'big.xlsx', mode: 'overwrite', ...high },
			sheetRoutes(listed, {}, failing),
			{
				context: ports(files),
			},
		);
		expect(out.error?.message).toMatch(
			/^Feishu sheets import failed at step 2 of 3 \(sheet 1: rows 5001\.\.10000\): .+; completed 1 of 3 steps \(through sheet 1: rows 1\.\.5000\); rerunning writes the same cells again$/u,
		);
		expect(out.error?.message).not.toContain('upstream text');
	});

	it('previews the steps with positions and sizes only, on a read-only service, without credentials or requests', async () => {
		const p = ports(files);
		const test = routeHarness({}, { readOnly: true });
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
		const run = await command('sheets', 'import').prepare(
			cliContext(['sht_1'], { xlsx: 'book.xlsx', 'dry-run': true }, { readOnly: true, ...p }),
		);
		const preview = await run(client, {});
		expect(preview).toMatchObject({
			dryRun: true,
			mode: 'append',
			sheets: [
				{ sheet: 1, rows: 3, columns: 2, batches: 1, formulas: 2, merges: 1 },
				{ sheet: 2, rows: 1, columns: 2, batches: 1 },
				{ sheet: 3, rows: 0, columns: 0, batches: 0 },
			],
			note: expect.stringContaining('known only when run'),
		});
		const requests = (preview as { requests: unknown[] }).requests;
		expect(requests).toHaveLength(2);
		expect(requests[0]).toEqual({
			method: 'POST',
			path: '/open-apis/sheets/v2/spreadsheets/{spreadsheet_token}/values_append',
			query: { insertDataOption: 'INSERT_ROWS' },
			body: { valueRange: '<redacted>' },
		});
		const text = JSON.stringify(preview);
		// The declared insertDataOption query key is not a sheet title: drop it before looking for one.
		const shown = text.replaceAll('insertDataOption', '');
		for (const secret of ['Data', 'New', 'r1', 'sht_1']) expect(shown).not.toContain(secret);
		expect(test.fetch).not.toHaveBeenCalled();
		expect(test.getEnv).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
