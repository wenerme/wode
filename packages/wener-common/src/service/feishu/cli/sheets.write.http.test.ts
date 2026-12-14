import { describe, expect, it, vi } from 'vitest';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** Sheets v2 writes end to end: CLI → tool client → runtime → provider → fake fetch. */
const VALUES = 'sheets/v2/spreadsheets/sht_1/values';
const APPEND = 'sheets/v2/spreadsheets/sht_1/values_append';
const csv = (rows: number) => Array.from({ length: rows }, (_, index) => `r${index},"x, ${index}"`).join('\r\n');
const files: Record<string, string> = { '@small.csv': 'a,b\n1,2\n', '@big.csv': csv(12_001) };
const readText = vi.fn(async (value: string) => files[value] ?? value);
const routes: Record<string, Answer> = {
	[`PUT ${VALUES}`]: (seen) => ({ updatedRange: (seen.body as { valueRange: { range: string } }).valueRange.range }),
	[`POST ${APPEND}`]: (seen) => ({
		updates: { updatedRange: (seen.body as { valueRange: { range: string } }).valueRange.range },
	}),
	'POST sheets/v2/spreadsheets/sht_1/sheets_batch_update': () => ({
		replies: [{ addSheet: { properties: { sheetId: 'S2', title: 'Q3', index: 1 } } }],
	}),
};
const body = (entry: Seen) => entry.body as { valueRange: { range: string; values: unknown[][] } };

async function attempt(
	name: string,
	args: string[],
	options: Record<string, unknown>,
	answers: Record<string, Answer>,
) {
	const test = routeHarness(answers);
	const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
	const run = await command('sheets', name).prepare(cliContext(args, options as never, { readText }));
	const error = await run(client, {}).then(
		() => undefined,
		(failure: Error) => failure,
	);
	await test.runtime.close();
	return { error, seen: test.seen };
}

describe('Feishu sheets writes over HTTP', () => {
	it('writes JSON rows to the data footprint as bot or user', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const values = '[["a", 1, true, null], ["b"]]';
			const { seen } = await runCommand('sheets', 'write', ['sht_1', 'S1!B2:E9'], { values, yes: true }, routes, {
				identity,
			});
			expect(seen.map((entry) => [entry.method, entry.path, body(entry)])).toEqual([
				['PUT', VALUES, { valueRange: { range: 'S1!B2:E3', values: [['a', 1, true, null], ['b']] } }],
			]);
			expect(seen.map((entry) => entry.auth)).toEqual([identity === 'user' ? USER : TENANT]);
		}
	});

	it('writes a large CSV in row batches moving down the sheet, every field as text', async () => {
		const test = routeHarness(routes);
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const run = await command('sheets', 'write').prepare(
			cliContext(['sht_1', 'S1!A1'], { csv: '@big.csv', yes: true }, { readText }),
		);
		const result = await run(client, {});
		expect(test.seen.map((entry) => body(entry).valueRange.range)).toEqual([
			'S1!A1:B5000',
			'S1!A5001:B10000',
			'S1!A10001:B12001',
		]);
		expect(body(test.seen[0]!).valueRange.values[0]).toEqual(['r0', 'x, 0']);
		expect(body(test.seen[2]!).valueRange.values.at(-1)).toEqual(['r12000', 'x, 12000']);
		expect(result).toMatchObject({ updatedRange: 'S1!A10001:B12001', steps: [{}, {}, {}] });
		await test.runtime.close();
	});

	it('appends with the insert option, each batch from the top of the range', async () => {
		const { seen } = await runCommand(
			'sheets',
			'append',
			['sht_1', 'S1!A1:B1'],
			{ values: '[["a","b"]]', 'insert-data-option': 'INSERT_ROWS', yes: true },
			routes,
		);
		expect(seen.map((entry) => [entry.path, entry.query, body(entry)])).toEqual([
			[APPEND, { insertDataOption: 'INSERT_ROWS' }, { valueRange: { range: 'S1!A1:B1', values: [['a', 'b']] } }],
		]);
	});

	it('inserts rows by default and overwrites only when asked', async () => {
		// Feishu's own default (OVERWRITE) can overwrite rows below the first empty one.
		for (const [option, sent] of [
			[undefined, 'INSERT_ROWS'],
			['OVERWRITE', 'OVERWRITE'],
		] as const) {
			const { seen } = await runCommand(
				'sheets',
				'append',
				['sht_1', 'S1!A1:B1'],
				{ values: '[["a","b"]]', ...(option ? { 'insert-data-option': option } : {}), yes: true },
				routes,
			);
			expect(seen.map((entry) => entry.query)).toEqual([{ insertDataOption: sent }]);
		}
	});

	it('adds a sheet with a title and position', async () => {
		const { seen, result } = await runCommand(
			'sheets',
			'add-sheet',
			['sht_1'],
			{ title: 'Q3', index: '1', yes: true },
			routes,
		);
		expect(seen[0]!.body).toEqual({ requests: [{ addSheet: { properties: { title: 'Q3', index: 1 } } }] });
		expect(result).toMatchObject({ replies: [{ addSheet: { properties: { sheetId: 'S2' } } }] });
	});

	it('reports the rows already appended when a later batch is rejected or unconfirmed', async () => {
		const failing = (answer: () => unknown): Record<string, Answer> => {
			let calls = 0;
			return { ...routes, [`POST ${APPEND}`]: (seen) => (++calls === 2 ? answer() : routes[`POST ${APPEND}`]!(seen)) };
		};
		const options = { csv: '@big.csv', yes: true };
		const rejected = await attempt(
			'append',
			['sht_1', 'S1!A1'],
			options,
			failing(() => Response.json({ code: 90202, msg: 'private detail' })),
		);
		expect(rejected.error?.message).toMatch(
			/^Feishu sheets append failed at step 2 of 3 \(rows 5001\.\.10000\): [^;]+; appended rows 1\.\.5000 of 12001; rerunning will append again$/u,
		);
		expect(rejected.error?.message).not.toContain('private detail');
		const unknown = await attempt(
			'append',
			['sht_1', 'S1!A1'],
			options,
			failing(() => {
				throw new Error('socket closed');
			}),
		);
		expect(unknown.error?.message).toMatch(
			/^Feishu sheets append could not confirm step 2 of 3 \(rows 5001\.\.10000\): .+; it may have been applied, check before rerunning; appended rows 1\.\.5000 of 12001; rerunning will append again$/u,
		);
		expect(unknown.seen).toHaveLength(2);
		const write = await attempt('write', ['sht_1', 'S1!A1'], options, {
			...routes,
			[`PUT ${VALUES}`]: () => Response.json({ code: 90202, msg: 'x' }),
		});
		expect(write.error?.message).toMatch(
			/failed at step 1 of 3 \(rows 1\.\.5000\): [^;]+; wrote none of 12001 rows; rerunning writes the same cells again$/u,
		);
	});

	it('binds every batch to the account that started; a switched grant stops the next batch', async () => {
		const probe = routeHarness({});
		let current = await probe.store.load();
		await probe.runtime.close();
		const test = routeHarness({
			...routes,
			[`PUT ${VALUES}`]: (seen) => {
				current = { ...current, accessToken: 'u-other', openId: 'ou_other' };
				return routes[`PUT ${VALUES}`]!(seen);
			},
		});
		test.store.load.mockImplementation(async () => current);
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false, identity: 'user' });
		const run = await command('sheets', 'write').prepare(
			cliContext(['sht_1', 'S1!A1'], { csv: '@big.csv', yes: true }, { identity: 'user', readText }),
		);
		await expect(run(client, {})).rejects.toThrow(
			'failed at step 2 of 3 (rows 5001..10000): Feishu caller does not match the bound principal; wrote rows 1..5000 of 12001',
		);
		expect(test.seen).toHaveLength(1);
		await test.runtime.close();
	});

	it.each([
		['write', ['sht_1', 'S1!A1'], { csv: '@small.csv' }, {}, 'requires --yes'],
		['write', ['sht_1', 'S1!A1'], { csv: '@small.csv', yes: true }, { readOnly: true }, 'read-only'],
		['append', ['sht_1', 'A1:B2'], { csv: '@small.csv', yes: true }, {}, 'Range must be SHEET_ID!A1'],
		['write', ['sht_1', 'S1!B2:A1'], { csv: '@small.csv', yes: true }, {}, 'Range must be SHEET_ID!A1'],
		[
			'write',
			['sht_1', 'S1!A1'],
			{ csv: '@small.csv', values: '[]', yes: true },
			{},
			'exactly one of --values or --csv',
		],
		['write', ['sht_1', 'S1!A1'], { csv: 'a,b', yes: true }, {}, '--csv takes @file or -'],
		[
			'append',
			['sht_1', 'S1!A1'],
			{ csv: '@small.csv', 'insert-data-option': 'APPEND', yes: true },
			{},
			'must be one of',
		],
	] as const)('sheets %s refuses before reading the values (%#)', async (name, args, options, extra, message) => {
		const ctx = cliContext([...args], options, { ...extra, readText: vi.fn() });
		await expect(Promise.resolve().then(() => command('sheets', name).prepare(ctx))).rejects.toThrow(message);
		expect(ctx.readText).not.toHaveBeenCalled();
	});

	it.each([
		[{ values: '{"a":1}' }, '--values must be an array of rows'],
		[{ values: 'not json' }, '--values must contain valid JSON'],
		[{ values: JSON.stringify([['x'.repeat(50_001)]]) }, '--values must be an array of rows'],
		[{ csv: '-' }, 'more columns than the range'],
		[{ values: '[["a"],["b"],["c"]]' }, 'more rows than the range'],
		[{ values: '[]' }, 'at least one row'],
	])('refuses values that do not fit before any request (%#)', async (options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext(
			['sht_1', 'S1!A1:B2'],
			{ ...options, yes: true },
			{
				readText: vi.fn(async (value: string) => (value === '-' ? 'a,b,c' : value)),
			},
		);
		await expect(Promise.resolve().then(() => command('sheets', 'write').prepare(ctx))).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('previews the batches with their sizes and no cell values, on a read-only service without credentials', async () => {
		const test = routeHarness({}, { readOnly: true });
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
		const run = await command('sheets', 'write').prepare(
			cliContext(['sht_1', 'S1!A1'], { csv: '@big.csv', 'dry-run': true }, { readOnly: true, readText }),
		);
		const preview = await run(client, {});
		expect(preview).toMatchObject({
			dryRun: true,
			batches: 3,
			sizes: [
				{ rows: 5000, columns: 2 },
				{ rows: 5000, columns: 2 },
				{ rows: 2001, columns: 2 },
			],
		});
		const requests = (preview as { requests: unknown[] }).requests;
		expect(requests).toHaveLength(3);
		expect(requests[0]).toEqual({
			method: 'PUT',
			path: '/open-apis/sheets/v2/spreadsheets/{spreadsheet_token}/values',
			query: {},
			body: { valueRange: '<redacted>' },
		});
		expect(JSON.stringify(preview)).not.toContain('r0');
		expect(test.fetch).not.toHaveBeenCalled();
		expect(test.getEnv).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
