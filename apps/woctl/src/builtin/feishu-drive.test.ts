import { type FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli, type CliHost } from '../createCli';

/**
 * Drive multipart uploads and collaborators through the real woctl registration: the host's ranged port, stderr
 * progress, and the runtime's wire projection of each part (Base64 across the transport).
 */
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const DOC = 'AbCdEfGhIjKlMnOpQrStUvWxYz1';

function fixture(host: Partial<CliHost> = {}, readOnly = false) {
	const forms: Record<string, unknown>[] = [];
	const requests = vi.fn<typeof fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const route = `${init?.method} ${url.pathname.slice('/open-apis/'.length)}`;
		if (init?.body instanceof FormData) {
			const form: Record<string, unknown> = {};
			for (const [key, value] of init.body.entries() as Iterable<[string, unknown]>)
				form[key] = value instanceof Blob ? [...new Uint8Array(await value.arrayBuffer())] : value;
			forms.push(form);
		}
		const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
		const data: Record<string, unknown> = {
			'POST drive/v1/files/upload_prepare': { upload_id: 'upFixture1', block_size: 4, block_num: Math.ceil((body?.size ?? 0) / 4) },
			'POST drive/v1/files/upload_part': {},
			'POST drive/v1/files/upload_finish': { file_token: 'boxFixture' },
			[`GET drive/v1/permissions/${DOC}/members`]: { items: [{ member_type: 'openid', member_id: 'ou_1', perm: 'view' }] },
			'POST drive/v1/medias/upload_all': { file_token: 'boxMedia' },
			'GET drive/v1/import_tasks/7001': { result: { job_status: 0, token: 'doxNew' } },
		};
		if (route === 'GET drive/v1/export_tasks/file/boxExport/download') return new Response(Uint8Array.from([1, 2, 3]));
		if (!Object.hasOwn(data, route)) throw new Error(`Unexpected fixture route: ${route}`);
		return Response.json({ code: 0, data: data[route] });
	});
	const store = { load: vi.fn(), save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); } } satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'));
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly, options }] }),
		hostExtensions: [createFeishuHostExtension({ authStore: store })],
		fetch: requests,
		getEnv,
		...host,
	});
	const stdout: string[] = [];
	const stderr: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: (text: string) => stderr.push(text) };
	const routes = () => requests.mock.calls.map(([url, init]) => `${init?.method} ${new URL(String(url)).pathname}`).filter((route) => !route.includes('/auth/'));
	return { cli, io, stdout, stderr, forms, routes, requests };
}

const file = (bytes: number[]) => ({
	size: bytes.length,
	version: 'v1',
	read: vi.fn(async (offset: number, length: number) => Uint8Array.from(bytes.slice(offset, offset + length))),
	stat: vi.fn(async () => ({ size: bytes.length, version: 'v1' })),
	close: vi.fn(async () => undefined),
});

it('uploads in parts through the host port and the runtime wire, with progress on stderr only', async () => {
	const source = file([1, 2, 3, 4, 5, 6, 7, 8, 9]);
	const openBytes = vi.fn(async () => source);
	const f = fixture({ openBytes });
	await f.cli.executeLine('feishu drive upload ./big.bin --folder fld_1 --multipart --yes --json', f.io);
	expect(JSON.parse(f.stdout.join(''))).toEqual({ file_token: 'boxFixture', multipart: { size: 9, blocks: 3 } });
	expect(f.routes()).toEqual([
		'POST /open-apis/drive/v1/files/upload_prepare',
		'POST /open-apis/drive/v1/files/upload_part',
		'POST /open-apis/drive/v1/files/upload_part',
		'POST /open-apis/drive/v1/files/upload_part',
		'POST /open-apis/drive/v1/files/upload_finish',
	]);
	expect(f.forms.map((form) => [form.seq, form.file])).toEqual([['0', [1, 2, 3, 4]], ['1', [5, 6, 7, 8]], ['2', [9]]]);
	// An upload follows a link the user named: the host is never asked to refuse one.
	expect(openBytes).toHaveBeenCalledWith('@./big.bin', { signal: expect.any(AbortSignal) });
	expect(f.stderr.join('')).toContain('Feishu drive upload: sent part 3 of 3 (100%)\n');
	expect(f.stdout.join('')).not.toContain('sent part');
});

it('refuses file output on a host without a write port, before reading the document', async () => {
	const f = fixture();
	await expect(f.cli.executeLine(`feishu docs export ${DOC} --out notes.md`, f.io)).rejects.toThrow(
		'Host does not support file output for --out or --assets',
	);
	expect(f.requests).not.toHaveBeenCalled();
});

it('refuses ranged input it cannot give, before any request', async () => {
	const without = fixture();
	// The host leaves out a port it lacks, so the command refuses before touching anything.
	await expect(without.cli.executeLine('feishu drive upload ./a.bin --folder fld_1 --yes', without.io)).rejects.toThrow(
		'Feishu drive upload needs ranged file input, which this host does not support',
	);
	const stdin = fixture({ openBytes: vi.fn() });
	await expect(stdin.cli.executeLine('feishu drive upload - --name a --folder fld_1 --multipart --yes', stdin.io)).rejects.toThrow(
		'--multipart needs a file path',
	);
	expect(without.requests).not.toHaveBeenCalled();
	expect(stdin.requests).not.toHaveBeenCalled();
});

it('carries one part across service call as Base64, and lists collaborators on a read-only service', async () => {
	const f = fixture();
	await f.cli.executeLine(`service call work uploadDriveFilePart --yes --input '{"uploadId":"upX","seq":0,"fileBase64":"AQID","byteLength":3}' --json`, f.io);
	expect(f.forms).toEqual([{ upload_id: 'upX', seq: '0', size: '3', file: [1, 2, 3] }]);
	const reader = fixture({}, true);
	await reader.cli.executeLine(`feishu drive members https://acme.feishu.cn/docx/${DOC} --json`, reader.io);
	expect(JSON.parse(reader.stdout.join(''))).toEqual({ items: [{ member_type: 'openid', member_id: 'ou_1', perm: 'view' }] });
	await expect(
		reader.cli.executeLine(`feishu drive share ${DOC} --type docx --member-type openid --member-id ou_1 --yes --confirm-high-risk`, reader.io),
	).rejects.toThrow('read-only');
});

it('uploads media through the host port and the runtime wire, and downloads an export as Base64', async () => {
	const source = file([5, 6, 7]);
	const f = fixture({ openBytes: vi.fn(async () => source) });
	await f.cli.executeLine(
		`feishu drive media-upload ./a.md --parent-type ccm_import_open --extra '{"obj_type":"docx","file_extension":"md"}' --yes --json`,
		f.io,
	);
	expect(JSON.parse(f.stdout.join(''))).toEqual({ file_token: 'boxMedia' });
	expect(f.forms).toEqual([
		{ file_name: 'a.md', parent_type: 'ccm_import_open', size: '3', extra: '{"obj_type":"docx","file_extension":"md"}', file: [5, 6, 7] },
	]);
	f.stdout.length = 0;
	await f.cli.executeLine('feishu drive task 7001 --kind import --json', f.io);
	expect(JSON.parse(f.stdout.join(''))).toEqual({ result: { job_status: 0, token: 'doxNew' } });
	f.stdout.length = 0;
	await f.cli.executeLine('feishu drive export-download boxExport --json', f.io);
	expect(JSON.parse(f.stdout.join(''))).toMatchObject({ fileToken: 'boxExport', byteLength: 3, contentBase64: 'AQID' });
});
