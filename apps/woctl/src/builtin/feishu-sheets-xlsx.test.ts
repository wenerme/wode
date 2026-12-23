import { mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli, type CliHost } from '../createCli';
import { createNativeHost } from '../native';
import { createWebCli } from '../web';

/**
 * Sheets and local XLSX through the real woctl registration: the Node host's file ports and XLSX codec (real
 * workbooks in a temporary folder), export that only creates unless --overwrite, a typed import and its local
 * preview, and hosts without the codec refused before any request.
 */
const TOKEN = 'shtcnAbCdEfGhIjKlMn';
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const native = createNativeHost({ config: join(tmpdir(), 'woctl-sheets-unused.yaml') });
const remote: Record<string, unknown[][]> = {
	S1: [
		['item', 'amount', 'paid', 'due'],
		['tea', 12.5, true, '2024/01/31'],
		['=1+1', 3, false, null],
	],
};
/** What the formula view shows over `remote`: D2 and B3 hold formulas; A3 is text that only looks like one. */
const formulaView: Record<string, unknown[][]> = {
	S1: [[], [null, null, null, '=DATE(2024,1,31)'], [null, '=1+2']],
};
const column = (letters: string) => [...letters].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0);

let root: string;
beforeEach(async () => {
	root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-sheets-')));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

function fixture(host: Partial<CliHost> = {}, readOnly = false) {
	const requests = vi.fn<typeof fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const path = url.pathname.slice('/open-apis/'.length);
		const base = `sheets/v2/spreadsheets/${TOKEN}`;
		if (path === 'authen/v1/user_info') return Response.json({ code: 0, data: { open_id: 'ou_me' } });
		if (path === `sheets/v3/spreadsheets/${TOKEN}/sheets/query`)
			return Response.json({
				code: 0,
				data: { sheets: [{ sheet_id: 'S1', title: 'Ledger', index: 0, resource_type: 'sheet', grid_properties: { row_count: 50, column_count: 4 } }] },
			});
		if (path.startsWith(`${base}/values/`)) {
			const range = decodeURIComponent(path.slice(`${base}/values/`.length));
			const [, id, c1, r1, c2, r2] = /^([^!]+)!([A-Z]+)(\d+):([A-Z]+)(\d+)$/u.exec(range)!;
			const formula = url.searchParams.get('valueRenderOption') === 'Formula';
			const values = (remote[id!] ?? [])
				.map((row, r) => row.map((cell, c) => (formula ? (formulaView[id!]?.[r]?.[c] ?? cell) : cell)))
				.slice(Number(r1) - 1, Number(r2))
				.map((row) => row.slice(column(c1!) - 1, column(c2!)));
			return Response.json({ code: 0, data: { revision: 1, valueRange: { range, values } } });
		}
		const body = JSON.parse(String(init?.body ?? '{}'));
		if (path === `${base}/values_append` || path === `${base}/values`)
			return Response.json({ code: 0, data: { updates: { updatedRange: body.valueRange.range }, updatedRange: body.valueRange.range } });
		if (path === `${base}/sheets_batch_update`)
			return Response.json({ code: 0, data: { replies: [{ addSheet: { properties: { sheetId: 'S7', title: 'New' } } }] } });
		throw new Error(`Unexpected fixture route: ${init?.method} ${path}`);
	});
	const store = {
		load: vi.fn(async () => ({ accessToken: 'fixture-user', expiresAt: Date.now() + 60_000, scopes: [], openId: 'ou_me' })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly, options }] }),
		hostExtensions: [createFeishuHostExtension({ authStore: store })],
		fetch: requests,
		getEnv: (name) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'),
		readText: native.readText,
		readBytes: native.readBytes,
		writeBytes: native.writeBytes,
		writePolicies: native.writePolicies,
		xlsx: native.xlsx,
		...host,
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: () => {} };
	const business = () =>
		requests.mock.calls
			.filter(([url]) => !String(url).includes('/auth/') && !String(url).includes('/authen/'))
			.map(([url, init]) => [init?.method, decodeURIComponent(new URL(String(url)).pathname), init?.body === undefined ? undefined : JSON.parse(String(init.body))]);
	const json = () => JSON.parse(stdout.join(''));
	return { cli, io, requests, business, json };
}

it('exports a sheet to a new XLSX through the Node codec, refuses an existing file, and replaces it only with --overwrite', async () => {
	const out = join(root, 'ledger.xlsx');
	const f = fixture({}, true);
	await f.cli.executeLine(`feishu --as user sheets export ${TOKEN} --out ${out} --json`, f.io);
	expect(f.json()).toMatchObject({ path: out, format: 'xlsx', sheets: [{ sheetId: 'S1', title: 'Ledger', name: 'Ledger', rows: 3, columns: 4 }], reads: 1 });
	expect(f.business()).toEqual([
		['GET', `/open-apis/sheets/v3/spreadsheets/${TOKEN}/sheets/query`, undefined],
		['GET', `/open-apis/sheets/v2/spreadsheets/${TOKEN}/values/S1!A1:D50`, undefined],
	]);
	const written = await native.xlsx!.read(new Uint8Array(await readFile(out)), { maxCells: 100 });
	// Text that looks like a formula stays text; Feishu's formatted dates stay their text.
	expect(written.sheets).toEqual([
		{
			name: 'Ledger',
			rows: [
				['item', 'amount', 'paid', 'due'],
				['tea', 12.5, true, '2024/01/31'],
				['=1+1', 3, false],
			],
			formulas: 0,
			merges: 0,
		},
	]);
	const before = await readFile(out);
	const again = fixture({}, true);
	await expect(again.cli.executeLine(`feishu sheets export ${TOKEN} --out ${out}`, again.io)).rejects.toThrow(
		'Cannot write --out: Output file already exists; pass --overwrite to replace it',
	);
	expect(await readFile(out)).toEqual(before);
	const csv = join(root, 'ledger.csv');
	await writeFile(csv, 'mine');
	const replace = fixture({}, true);
	await replace.cli.executeLine(`feishu sheets export ${TOKEN} --out ${csv} --overwrite --json`, replace.io);
	expect(await readFile(csv, 'utf8')).toBe('item,amount,paid,due\r\ntea,12.5,TRUE,2024/01/31\r\n=1+1,3,FALSE,\r\n');
	// A link at the path is never written through.
	const target = join(root, 'target.xlsx');
	await writeFile(target, 'kept');
	await symlink(target, join(root, 'linked.xlsx'));
	const linked = fixture({}, true);
	await expect(linked.cli.executeLine(`feishu sheets export ${TOKEN} --out ${join(root, 'linked.xlsx')} --overwrite`, linked.io)).rejects.toThrow('Cannot write --out');
	expect(await readFile(target, 'utf8')).toBe('kept');
});

it('compares a local workbook with the sheets of the same title on a read-only service', async () => {
	const file = join(root, 'book.xlsx');
	await writeFile(
		file,
		await native.xlsx!.write([
			{ name: 'Ledger', rows: [['item', 'amount', 'paid', 'due'], ['tea', 12.5, true, '2024/01/31'], ['=1+1', 4]] },
			{ name: 'New', rows: [['x']] },
		]),
	);
	const f = fixture({}, true);
	await f.cli.executeLine(`feishu sheets diff ${TOKEN} --xlsx ${file} --json`, f.io);
	expect(f.json()).toMatchObject({
		sheets: [
			{
				name: 'Ledger',
				status: 'changed',
				sheetId: 'S1',
				changedCells: 2,
				samples: [{ cell: 'B3', source: '4', target: '3' }, { cell: 'C3', source: '', target: 'FALSE' }],
				// D2 and B3 hold formulas, and the text A3 reads like one; D2 and A3 compare the same as the file.
				targetFormulas: 3,
				sameFormulaCells: 2,
				typeChangedCells: 0,
			},
			{ name: 'New', status: 'missing' },
		],
		changed: 1,
		missing: 1,
		extra: 0,
		reads: 2,
	});
});

it('previews an import locally from a real workbook, then imports typed values as the bound account', async () => {
	const file = join(root, 'book.xlsx');
	const excelize = await (await import('common/xlsx')).loadExcelize();
	const book = excelize.NewFile();
	book.SetSheetName('Sheet1', 'Ledger');
	book.SetSheetRow('Ledger', 'A1', ['item', 'amount', 'paid', 'due', 'code']);
	book.SetSheetRow('Ledger', 'A2', ['tea', 12.5, true, 45322, '007']);
	book.SetCellStyle('Ledger', 'D2', 'D2', book.NewStyle({ NumFmt: 14 }).style);
	book.NewSheet('New');
	book.SetSheetRow('New', 'A1', ['x']);
	await writeFile(file, book.WriteToBuffer().buffer as Uint8Array);

	const preview = fixture({}, true);
	await preview.cli.executeLine(`feishu sheets import ${TOKEN} --xlsx ${file} --dry-run --json`, preview.io);
	expect(preview.json()).toMatchObject({ dryRun: true, mode: 'append', sheets: [{ sheet: 1, rows: 2, columns: 5, batches: 1 }, { sheet: 2, rows: 1, columns: 1 }] });
	expect(JSON.stringify(preview.json())).not.toContain('tea');
	expect(preview.requests).not.toHaveBeenCalled();

	const readOnly = fixture({}, true);
	await expect(readOnly.cli.executeLine(`feishu sheets import ${TOKEN} --xlsx ${file} --yes`, readOnly.io)).rejects.toThrow('Selected service is read-only');
	const unconfirmed = fixture();
	await expect(
		unconfirmed.cli.executeLine(`feishu sheets import ${TOKEN} --xlsx ${file} --mode overwrite --yes`, unconfirmed.io),
	).rejects.toThrow('--confirm-high-risk');
	expect([...readOnly.requests.mock.calls, ...unconfirmed.requests.mock.calls]).toEqual([]);

	const f = fixture();
	// D2 of the range written holds a formula: the overwrite stops after reading it, before any write.
	await expect(
		f.cli.executeLine(`feishu --as user sheets import ${TOKEN} --xlsx ${file} --mode overwrite --yes --confirm-high-risk --json`, f.io),
	).rejects.toThrow('--mode overwrite would replace 1 Feishu formula cell with static values (workbook sheet 1: 1); nothing was written');
	expect(f.business().map(([method]) => method)).toEqual(['GET', 'GET']);
	f.requests.mockClear();
	await f.cli.executeLine(
		`feishu --as user sheets import ${TOKEN} --xlsx ${file} --mode overwrite --replace-formulas --yes --confirm-high-risk --json`,
		f.io,
	);
	expect(f.business()).toEqual([
		['GET', `/open-apis/sheets/v3/spreadsheets/${TOKEN}/sheets/query`, undefined],
		// The file's range within the grid (4 columns), in the formula view.
		['GET', `/open-apis/sheets/v2/spreadsheets/${TOKEN}/values/S1!A1:D2`, undefined],
		[
			'PUT',
			`/open-apis/sheets/v2/spreadsheets/${TOKEN}/values`,
			{ valueRange: { range: 'S1!A1:E2', values: [['item', 'amount', 'paid', 'due', 'code'], ['tea', 12.5, true, '2024-01-31', '007']] } },
		],
		['POST', `/open-apis/sheets/v2/spreadsheets/${TOKEN}/sheets_batch_update`, { requests: [{ addSheet: { properties: { title: 'New', index: 1 } } }] }],
		['PUT', `/open-apis/sheets/v2/spreadsheets/${TOKEN}/values`, { valueRange: { range: 'S7!A1:A1', values: [['x']] } }],
	]);
	expect(new URL(String(f.requests.mock.calls.find(([url]) => String(url).includes('/values/'))![0])).searchParams.get('valueRenderOption')).toBe('Formula');
	expect(f.json()).toMatchObject({
		mode: 'overwrite',
		sheets: [
			{ name: 'Ledger', sheetId: 'S1', created: false, replacedFormulas: 1 },
			{ name: 'New', sheetId: 'S7', created: true },
		],
		steps: 3,
		replacedFormulas: 1,
	});
});

it('refuses XLSX commands on hosts without the codec or binary input, before any runtime access', async () => {
	const file = join(root, 'book.xlsx');
	await writeFile(file, await native.xlsx!.write([{ name: 'Ledger', rows: [['x']] }]));
	const noCodec = fixture({ xlsx: undefined });
	await expect(noCodec.cli.executeLine(`feishu --as user sheets diff ${TOKEN} --xlsx ${file}`, noCodec.io)).rejects.toThrow(
		'Host does not support XLSX workbooks',
	);
	await expect(noCodec.cli.executeLine(`feishu sheets import ${TOKEN} --xlsx ${file} --dry-run`, noCodec.io)).rejects.toThrow(
		'Host does not support XLSX workbooks',
	);
	await expect(noCodec.cli.executeLine(`feishu sheets export ${TOKEN} --out ${join(root, 'x.xlsx')}`, noCodec.io)).rejects.toThrow(
		'Host does not support XLSX workbooks',
	);
	expect(noCodec.requests).not.toHaveBeenCalled();
	const runtime = { getSchema: vi.fn(async () => ({ identities: ['tenant', 'user'], tools: {} })), call: vi.fn(async () => ({})) };
	const web = createWebCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', options }] }),
		runtime,
	});
	const io = { signal: new AbortController().signal, stdout: () => {} };
	for (const line of [
		`feishu --as user sheets diff ${TOKEN} --xlsx book.xlsx`,
		`feishu sheets import ${TOKEN} --xlsx book.xlsx --yes`,
		`feishu sheets export ${TOKEN} --out book.xlsx`,
	])
		await expect(web.executeLine(line, io)).rejects.toThrow(/^Host does not support (binary file input|file output)$/u);
	expect(runtime.getSchema).not.toHaveBeenCalled();
	expect(runtime.call).not.toHaveBeenCalled();
});
