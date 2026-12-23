import { mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';
import { createNativeHost } from '../native';

/**
 * Base reads and export through the real woctl registration: a Base link reduced offline, `--page-all` and JSONL from
 * the binding snapshot on a read-only service, the cut-off notice, and an export written by the Node host's own write
 * port (create only, `--overwrite` replaces, a link is refused).
 */
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';
const LINK = `https://acme.feishu.cn/base/${APP}?table=${TABLE}`;
const SEARCH = `bitable/v1/apps/${APP}/tables/${TABLE}/records/search`;
const record = (index: number) => ({ record_id: `rec${index}`, fields: { Name: [{ type: 'text', text: `Task, ${index}` }], Done: index === 0 } });

function fixture() {
	const requests = vi.fn<typeof fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const route = `${init?.method} ${url.pathname.slice('/open-apis/'.length)}`;
		const index = Number(url.searchParams.get('page_token')?.slice(1) ?? 0);
		const data: Record<string, unknown> = {
			'GET authen/v1/user_info': { open_id: 'ou_me' },
			[`GET bitable/v1/apps/${APP}/tables/${TABLE}/fields`]: {
				items: [{ field_name: 'Name', type: 1 }, { field_name: 'Done', type: 7 }],
				has_more: false,
			},
			[`POST ${SEARCH}`]: { items: [record(index)], has_more: index < 1, ...(index < 1 ? { page_token: 'p1' } : {}) },
		};
		if (!Object.hasOwn(data, route)) throw new Error(`Unexpected fixture route: ${route}`);
		return Response.json({ code: 0, data: data[route] });
	});
	const store = {
		load: vi.fn(async () => ({ accessToken: 'fixture-user', expiresAt: Date.now() + 60_000, scopes: [], openId: 'ou_me' })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'));
	const native = createNativeHost({ config: join(tmpdir(), 'woctl-base-unused.yaml') });
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: true, options }] }),
		hostExtensions: [createFeishuHostExtension({ authStore: store })],
		fetch: requests,
		getEnv,
		readText: native.readText,
		writeBytes: native.writeBytes,
		writePolicies: native.writePolicies,
	});
	const stdout: string[] = [];
	const stderr: string[] = [];
	const io = {
		signal: new AbortController().signal,
		stdout: (text: string) => stdout.push(text),
		stderr: (text: string) => stderr.push(text),
	};
	const business = () =>
		requests.mock.calls
			.filter(([url]) => !String(url).includes('/auth/') && !String(url).includes('/authen/'))
			.map(([url, init]) => {
				const parsed = new URL(String(url));
				return [init?.method, parsed.pathname, Object.fromEntries(parsed.searchParams), init?.body === undefined ? undefined : JSON.parse(String(init.body)), new Headers(init?.headers).get('authorization')];
			});
	const lines = () => stdout.join('').trim().split('\n').map((line) => JSON.parse(line));
	return { cli, io, stdout, stderr, business, lines, requests };
}

it('pages through the records of the table a Base link names on a read-only service, one record per line', async () => {
	const f = fixture();
	const filter = '{"conjunction":"and","conditions":[{"field_name":"Done","operator":"is","value":["true"]}]}';
	expect(await f.cli.executeLine(`feishu base records '${LINK}' --filter '${filter}' --page-all --output jsonl`, f.io)).toEqual({ exitCode: 0 });
	expect(f.lines()).toEqual([record(0), record(1)]);
	const body = { filter: JSON.parse(filter) };
	expect(f.business()).toEqual([
		['POST', `/open-apis/${SEARCH}`, {}, body, 'Bearer fixture-tenant'],
		['POST', `/open-apis/${SEARCH}`, { page_token: 'p1' }, body, 'Bearer fixture-tenant'],
	]);
	// One page printed without its cursor says how to read on and exits 3.
	const single = fixture();
	expect(await single.cli.executeLine(`feishu base records ${APP} ${TABLE} --output jsonl`, single.io)).toEqual({ exitCode: 3 });
	expect(single.stderr.join('')).toBe('Feishu base records printed one page and more results remain; read on with --page-token p1, or --page-all\n');
});

it('refuses a wiki link and a view with a filter before any request', async () => {
	const f = fixture();
	await expect(f.cli.executeLine('feishu base get https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKlMn', f.io)).rejects.toThrow(
		'App token is a wiki link; find the object behind it first with: woctl feishu resolve <link>',
	);
	await expect(f.cli.executeLine(`feishu base records ${APP} ${TABLE} --view vewAbc --filter '{}'`, f.io)).rejects.toThrow(
		'--view cannot be combined with --filter or --sort',
	);
	expect(f.requests).not.toHaveBeenCalled();
});

it('exports a table to a new CSV file as one user, refuses to overwrite it, and replaces it only with --overwrite', async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-base-')));
	try {
		const out = join(root, 'tasks.csv');
		const csv = 'record_id,Name,Done\r\nrec0,"Task, 0",true\r\nrec1,"Task, 1",false\r\n';
		const f = fixture();
		await f.cli.executeLine(`feishu --as user base export '${LINK}' --out ${out} --json`, f.io);
		expect(JSON.parse(f.stdout.join(''))).toEqual({
			path: out,
			format: 'csv',
			tableId: TABLE,
			records: 2,
			columns: 3,
			omittedFields: { outsideView: 0, unnamed: 0 },
			pages: 2,
			bytes: csv.length,
			note: expect.stringContaining('CSV is a text projection'),
		});
		expect(await readFile(out, 'utf8')).toBe(csv);
		expect(new Set(f.business().map((entry) => entry[4]))).toEqual(new Set(['Bearer fixture-user']));
		// An existing file stays as it was; --overwrite replaces it in one step.
		await writeFile(out, 'mine');
		const again = fixture();
		await expect(again.cli.executeLine(`feishu --as user base export '${LINK}' --out ${out}`, again.io)).rejects.toThrow(
			'Cannot write --out: Output file already exists; pass --overwrite to replace it',
		);
		expect(await readFile(out, 'utf8')).toBe('mine');
		const replace = fixture();
		await replace.cli.executeLine(`feishu base export ${APP} ${TABLE} --out ${out} --overwrite --json`, replace.io);
		expect(await readFile(out, 'utf8')).toBe(csv);
		// A link at the path is never written through, even with --overwrite.
		const target = join(root, 'target.csv');
		await writeFile(target, 'kept');
		const linked = join(root, 'linked.jsonl');
		await symlink(target, linked);
		for (const flags of ['', '--overwrite']) {
			const g = fixture();
			await expect(g.cli.executeLine(`feishu base export ${APP} ${TABLE} --out ${linked} ${flags}`, g.io)).rejects.toThrow('Cannot write --out');
		}
		expect(await readFile(target, 'utf8')).toBe('kept');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
