import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type FeishuAuthStore, FeishuServiceProvider } from '@wener/common/service/feishu';
import { createServiceProviderAdapter, createServiceRuntime, ServiceProviderRegistry } from '@wener/common/service/runtime';
import { createHttpServiceRuntimeClient } from '@wener/common/service/runtime/client';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createNativeHost } from '../native';
import { createFeishuHostExtension } from '../commands/feishu-host';

const options = { domain: 'lark', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const spreadsheet = { spreadsheet: { token: 'sht_test', title: 'Book', future: [true] } };
const range = 'My Sheet!A1:B2';
const values = { revision: 5, spreadsheetToken: 'sht_test', valueRange: { range, values: [[1, { app_secret: 'business' }], [null, false]], future: true }, extension: [1] };
const files = { files: [{ token: 'file_test', name: 'Results', extension: true }], next_page_token: 'page+/=', has_more: true };
const metas = { metas: [{ doc_token: 'doc_test', title: 'Results', private_extension: [1, null] }], failed_list: [{ code: 42, token: 'sht_test', future: true }] };
const search = { docs_entities: [{ docs_token: 'doc_test', title: 'Results' }], total: 4, has_more: true };
const document = { document: { title: 'Notes', revision_id: 7, future: 1 }, extra: true };
const raw = { content: 'Raw  text\n', extra: { block_format: [1] } };
const blocks = [
	{ block_id: 'root', block_type: 1, parent_id: '', children: ['p'], page: { elements: [{ text_run: { content: 'Notes' } }] } },
	{ block_id: 'p', block_type: 2, parent_id: 'root', text: { elements: [{ text_run: { content: 'Body' } }] }, extra: true },
];
const bytes = new Uint8Array([0, 255, 8, 10]);
const jsonFile = '{"code":917,"msg":"business"}';

function fixture() {
	const store = {
		load: vi.fn(async () => ({ accessToken: 'fixture-user', expiresAt: Date.now() + 60_000, scopes: [] })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => name === 'APP_ID' ? 'cli_test' : 'fixture-secret');
	const calls: unknown[] = [];
	const fetcher = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(url.origin).toBe('https://open.larksuite.com');
		expect(init?.redirect).toBe('error');
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant', expire: 300 });
		const path = url.pathname.replace(/^\/open-apis\//u, '');
		calls.push([init?.method, path, Object.fromEntries(url.searchParams), init?.body ? JSON.parse(String(init.body)) : undefined, new Headers(init?.headers).get('authorization')]);
		const ok = (data: unknown) => Response.json({ code: 0, data });
		switch (path) {
			case 'drive/v1/files': return ok(url.searchParams.has('page_token') ? { files: [], has_more: false } : files);
			case 'drive/v1/metas/batch_query': return ok(metas);
			case 'suite/docs-api/search/object': return ok(search);
			case 'drive/v1/files/file_test/download':
			case 'im/v1/messages/om_test/resources/file_test':
				return new Response(bytes, { headers: { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="result.bin"' } });
			case 'drive/v1/files/empty/download': return new Response(null);
			case 'drive/v1/files/json_file/download':
				return new Response(jsonFile, { headers: { 'content-type': 'application/json', 'content-disposition': 'attachment; filename="data.json"' } });
			case 'drive/v1/files/error/download':
				return Response.json({ code: 9123, msg: 'unsafe remote diagnostic' }, { headers: { 'x-tt-logid': 'fixture-log' } });
			case 'docx/v1/documents/doc_test': return ok(document);
			case 'docx/v1/documents/doc_test/raw_content': return ok(raw);
			case 'docx/v1/documents/doc_test/blocks':
				if (url.searchParams.get('page_token') === 'blocks+/=') return ok({ items: blocks.slice(1), has_more: false });
				return ok(url.searchParams.get('page_size') === '500'
					? { items: blocks, has_more: false }
					: { items: blocks.slice(0, 1), has_more: true, page_token: 'blocks+/=', future: 1 });
			case 'sheets/v3/spreadsheets/sht_test': return ok(spreadsheet);
			case `sheets/v2/spreadsheets/sht_test/values/${encodeURIComponent(range)}`: return ok(values);
			default: throw new Error(`Unexpected fixture route: ${path}`);
		}
	});
	const config = createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: true, options }] });
	const writeBytes = vi.fn(async (_path: string, _bytes: Uint8Array, _options: { signal: AbortSignal }) => {});
	const env = { config, hostExtensions: [createFeishuHostExtension({ authStore: store })], fetch: fetcher, getEnv, writeBytes, writePolicies: ['refuse'] as const };
	const cli = createCli(env);
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (line: string) => stdout.push(line) };
	const run = async (command: string) => {
		await cli.executeLine(`feishu ${command} --json`, io);
		return JSON.parse(stdout.at(-1)!);
	};
	return { env, cli, stdout, io, run, calls, fetcher, store, getEnv, writeBytes };
}

const bot = 'Bearer fixture-tenant';
const user = 'Bearer fixture-user';

it.each(['drive download file_test', 'file download om_test file_test --type file'])('%s refuses unsafe output and preserves existing bytes', async (command) => {
	const f = fixture();
	const root = await mkdtemp(join(tmpdir(), 'woctl-download-'));
	try {
		const agent = { ...f.io, outputDefaults: { format: 'json', compact: true } as const };
		await expect(f.cli.executeLine(`feishu ${command}`, agent)).rejects.toThrow(/--out|--json/u);
		expect(f.fetcher).not.toHaveBeenCalled();
		await f.cli.executeLine(`feishu ${command} --out saved.bin`, agent);
		expect(f.writeBytes).toHaveBeenCalledWith('saved.bin', bytes, { existing: 'refuse', signal: expect.any(AbortSignal) });
		expect(f.stdout.at(-1)).not.toContain('contentBase64');
		f.fetcher.mockClear();
		const path = join(root, 'existing.bin');
		const line = `feishu ${command} --out "${path}"`;
		for (const ports of [{ writeBytes: undefined }, { writePolicies: [] }]) {
			await expect(createCli({ ...f.env, ...ports }).executeLine(line, f.io)).rejects.toThrow(/host does not support/i);
		}
		expect(f.fetcher).not.toHaveBeenCalled();
		await createCli({ ...f.env, writeBytes: undefined, writePolicies: [] }).executeLine(`feishu ${command} --json`, f.io);
		expect(JSON.parse(f.stdout.at(-1)!)).toMatchObject({ contentBase64: 'AP8ICg==' });
		await writeFile(path, 'original');
		const host = createNativeHost({ config: join(root, 'woctl.yaml') });
		const writeBytes = vi.fn(host.writeBytes!);
		await expect(createCli({ ...f.env, writeBytes, writePolicies: host.writePolicies }).executeLine(line, f.io)).rejects.toThrow('Output file already exists');
		expect(writeBytes).toHaveBeenCalledWith(path, bytes, { existing: 'refuse', signal: expect.any(AbortSignal) });
		expect(await readFile(path, 'utf8')).toBe('original');
	} finally { await rm(root, { recursive: true, force: true }); }
});

it('lists Drive folder pages and allows metadata and user search read POSTs on a read-only service', async () => {
	const f = fixture();
	const first = await f.run('drive list --folder fld_test --page-size 25');
	expect(first).toEqual(files);
	expect(await f.run(`drive list --folder fld_test --page-size 25 --page-token ${first.next_page_token}`)).toEqual({ files: [], has_more: false });
	expect(await f.run('drive stat --file docx:doc_test --file sheet:sht_test --with-url --user-id-type union_id')).toEqual(metas);
	expect(await f.run('drive list --query Results --count 10 --offset 5')).toEqual(search);
	expect(f.calls).toEqual([
		['GET', 'drive/v1/files', { folder_token: 'fld_test', page_size: '25' }, undefined, bot],
		['GET', 'drive/v1/files', { folder_token: 'fld_test', page_size: '25', page_token: 'page+/=' }, undefined, bot],
		['POST', 'drive/v1/metas/batch_query', { user_id_type: 'union_id' }, { request_docs: [{ doc_type: 'docx', doc_token: 'doc_test' }, { doc_type: 'sheet', doc_token: 'sht_test' }], with_url: true }, bot],
		['POST', 'suite/docs-api/search/object', {}, { search_key: 'Results', count: 10, offset: 5 }, user],
	]);
});

it('keeps Docx metadata, raw text and block fields while Markdown is opt-in', async () => {
	const f = fixture();
	expect(await f.run('docs get doc_test --as me')).toEqual(document);
	expect(await f.run('docs raw doc_test --lang 1')).toEqual(raw);
	const first = await f.run('docs blocks doc_test --page-size 1 --revision=-1 --user-id-type user_id');
	expect(first).toEqual({ items: [blocks[0]], has_more: true, page_token: 'blocks+/=', future: 1 });
	expect(await f.run(`docs blocks doc_test --page-size 1 --page-token ${first.page_token}`)).toEqual({ items: [blocks[1]], has_more: false });
	// Markdown lives in docs export, which reads every page; docs blocks no longer takes --markdown.
	expect(await f.run('docs export doc_test')).toEqual({ markdown: '# Notes\n\nBody\n' });
	await expect(f.run('docs blocks doc_test --markdown')).rejects.toThrow('Unknown option: --markdown');
	expect(f.calls).toEqual([
		['GET', 'docx/v1/documents/doc_test', {}, undefined, user],
		['GET', 'docx/v1/documents/doc_test/raw_content', { lang: '1' }, undefined, bot],
		['GET', 'docx/v1/documents/doc_test/blocks', { page_size: '1', document_revision_id: '-1', user_id_type: 'user_id' }, undefined, bot],
		['GET', 'docx/v1/documents/doc_test/blocks', { page_size: '1', page_token: 'blocks+/=' }, undefined, bot],
		['GET', 'docx/v1/documents/doc_test/blocks', { page_size: '500' }, undefined, bot],
	]);
});

it('uses the Sheets v2 values URL and keeps raw values and extensions outside explicit display redaction', async () => {
	const f = fixture();
	expect(await f.run('sheets get sht_test --user-id-type open_id')).toEqual(spreadsheet);
	const read = `sheets read sht_test "${range}" --as user --value-render Formula --date-time-render Serial`;
	expect(await f.run(read)).toEqual(values);
	expect((await f.run(`${read} --redact`)).valueRange.values[0][1].app_secret).not.toEqual('business');
	expect(await f.run(read)).toEqual(values);
	const call = ['GET', `sheets/v2/spreadsheets/sht_test/values/${encodeURIComponent(range)}`, { valueRenderOption: 'Formula', dateTimeRenderOption: 'Serial' }, undefined, user];
	expect(f.calls).toEqual([['GET', 'sheets/v3/spreadsheets/sht_test', { user_id_type: 'open_id' }, undefined, bot], call, call, call]);
});

it('transports Drive bytes through the remote wire, validates size limits, and handles empty and JSON files', async () => {
	const f = fixture();
	const runtime = createServiceRuntime({
		context: { services: { work: { provider: 'feishu', readOnly: true, options } } },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		providerPorts: { feishu: { auth: { store: f.store } } }, getEnv: f.getEnv, fetch: f.fetcher,
	});
	const transport = vi.fn<typeof fetch>(async (input, init) => {
		const params = { service: 'work' };
		return Response.json(String(input).endsWith('/schema') ? await runtime.getSchema({ params })
			: await runtime.call({ params, body: JSON.parse(String(init?.body)) }));
	});
	try {
		const cli = createCli({ config: f.env.config, writeBytes: f.writeBytes, writePolicies: ['refuse'], runtime: createHttpServiceRuntimeClient({ baseUrl: 'https://fixture.test/', fetch: transport }) });
		await cli.executeLine('feishu drive download file_test --as me --out ./fixture.bin', f.io);
		expect(f.writeBytes).toHaveBeenCalledWith('./fixture.bin', bytes, { existing: 'refuse', signal: expect.any(AbortSignal) });
		expect(transport.mock.calls.filter(([url]) => String(url).endsWith('/call')).map(([, init]) => JSON.parse(String(init?.body))))
			.toEqual([{ toolName: 'downloadDriveFile', input: { fileToken: 'file_test' }, identity: 'user' }]);
		expect(await f.run('drive download file_test --max-bytes 4')).toEqual({ fileToken: 'file_test', filename: 'result.bin', byteLength: 4, contentType: 'application/octet-stream', contentBase64: 'AP8ICg==' });
		expect(await f.run('drive download empty')).toMatchObject({ byteLength: 0, contentBase64: '' });
		expect(atob((await f.run('drive download json_file')).contentBase64)).toBe(jsonFile);
		await expect(f.cli.executeLine('feishu drive download file_test --max-bytes 3 --out ./fixture.bin', f.io)).rejects.toThrow(/size limit/i);
		expect(f.writeBytes).toHaveBeenCalledOnce();
		const error = f.run('drive download error');
		await expect(error).rejects.toThrow('code=9123');
		await expect(error).rejects.not.toThrow('unsafe remote diagnostic');
		expect(f.calls[0]).toEqual(['GET', 'drive/v1/files/file_test/download', {}, undefined, user]);
	} finally { await runtime.close(); }
});

it('rejects invalid cloud inputs and explicit tenant search before credentials and file operations', async () => {
	const f = fixture();
	await expect(f.run('drive list --folder fld_test --query test')).rejects.toThrow('cannot be combined');
	await expect(f.run('drive list --query test --count 11 --offset 189')).rejects.toThrow('must be less than 200');
	await expect(f.run('drive list --query test --as tenant')).rejects.toThrow('identity is not supported');
	await expect(f.run('drive stat --file malformed')).rejects.toThrow('TYPE:TOKEN');
	await expect(f.run('drive download file_test --out ./fixture.bin')).rejects.toThrow('Choose either');
	await expect(f.cli.executeLine('feishu drive download file_test', f.io)).rejects.toThrow('Choose either');
	await expect(f.run('drive download file_test --max-bytes 0')).rejects.toThrow('must be an integer');
	await expect(f.run('docs export doc_test --max-pages 41')).rejects.toThrow('--max-pages must be an integer');
	await expect(f.run('docs get ../escape')).rejects.toThrow('Invalid documentId');
	await expect(f.run('sheets read sht_test ..')).rejects.toThrow('Invalid cell range');
	await expect(f.run(`drive list --page-token ${'x'.repeat(2049)}`)).rejects.toThrow('Invalid pageToken');
	expect(f.fetcher).not.toHaveBeenCalled();
	expect(f.store.load).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.writeBytes).not.toHaveBeenCalled();
});
