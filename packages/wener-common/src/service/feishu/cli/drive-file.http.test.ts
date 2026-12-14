import { describe, expect, it, vi } from 'vitest';
import { byteSource, cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** Drive upload --replace and --wiki, rename, versions and Markdown files over a fake fetch. */
const MIB = 1024 * 1024;
const HIGH = { yes: true, 'confirm-high-risk': true };
const form = (seen: Seen[]) => seen.map((entry) => [entry.method, entry.path, entry.form ?? entry.body]);
const meta = (title: string) => () => ({ metas: [{ doc_token: 'boxA', doc_type: 'file', title }] });

describe('Feishu drive upload --replace and --wiki', () => {
	it('replaces a file in place keeping its name (read first as the same caller), as bot and as user', async () => {
		for (const identity of ['tenant', 'user'] as const) {
			const file = byteSource(5);
			const { seen, result } = await runCommand(
				'drive',
				'upload',
				['./local-name.md'],
				{ replace: 'boxA', ...HIGH },
				{
					'POST drive/v1/metas/batch_query': meta('notes.md'),
					'POST drive/v1/files/upload_all': () => ({ file_token: 'boxA', version: '9' }),
				},
				{ identity, context: { openBytes: file.openBytes } },
			);
			expect(result).toEqual({ file_token: 'boxA', version: '9' });
			expect(form(seen)).toEqual([
				['POST', 'drive/v1/metas/batch_query', { request_docs: [{ doc_token: 'boxA', doc_type: 'file' }] }],
				[
					'POST',
					'drive/v1/files/upload_all',
					{
						file_name: 'notes.md',
						parent_type: 'explorer',
						parent_node: '',
						size: '5',
						file_token: 'boxA',
						file: '<5 bytes>',
					},
				],
			]);
			expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([identity === 'user' ? USER : TENANT]));
		}
	});

	// Six 4 MiB parts through the wire projection; the budget covers a loaded machine.
	it('replaces under --name without reading, and in parts above 20 MiB through prepare with the file token', {
		timeout: 30_000,
	}, async () => {
		const named = await runCommand(
			'drive',
			'upload',
			['./a.md'],
			{ replace: 'https://acme.feishu.cn/file/boxcnAbcdefghij', name: 'b.md', ...HIGH },
			{ 'POST drive/v1/files/upload_all': () => ({ file_token: 'boxcnAbcdefghij' }) },
			{ context: { openBytes: byteSource(3).openBytes } },
		);
		expect(named.seen[0]!.form).toMatchObject({ file_token: 'boxcnAbcdefghij' });
		expect(form(named.seen).map(([, path, body]) => [path, (body as { file_name: string }).file_name])).toEqual([
			['drive/v1/files/upload_all', 'b.md'],
		]);
		const big = await runCommand(
			'drive',
			'upload',
			['./big.bin'],
			{ replace: 'boxA', name: 'big.bin', ...HIGH },
			{
				'POST drive/v1/files/upload_prepare': () => ({ upload_id: 'upRep123', block_size: 4 * MIB, block_num: 6 }),
				'POST drive/v1/files/upload_part': () => ({}),
				'POST drive/v1/files/upload_finish': () => ({ file_token: 'boxA' }),
			},
			{ identity: 'user', context: { openBytes: byteSource(21 * MIB).openBytes } },
		);
		expect(big.result).toEqual({ file_token: 'boxA', multipart: { size: 21 * MIB, blocks: 6 } });
		expect(big.seen[0]!.body).toEqual({
			file_name: 'big.bin',
			parent_type: 'explorer',
			parent_node: '',
			size: 21 * MIB,
			file_token: 'boxA',
		});
	});

	it('replaces with --if-version only while the newest version is the expected one', async () => {
		const routes = (newest: string) => ({
			'GET drive/v1/files/boxA/history': () => ({ items: [{ version: newest }] }),
			'POST drive/v1/files/upload_all': () => ({ file_token: 'boxA', version: '12' }),
		});
		const ok = await runCommand(
			'drive',
			'upload',
			['./a.md'],
			{ replace: 'boxA', name: 'a.md', 'if-version': '11', ...HIGH },
			routes('11'),
			{ identity: 'user', context: { openBytes: byteSource(3).openBytes } },
		);
		expect(ok.seen.map((entry) => entry.path)).toEqual(['drive/v1/files/boxA/history', 'drive/v1/files/upload_all']);
		expect(new Set(ok.seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		const changed = runCommand(
			'drive',
			'upload',
			['./a.md'],
			{ replace: 'boxA', name: 'a.md', 'if-version': '11', ...HIGH },
			routes('12'),
			{ context: { openBytes: byteSource(3).openBytes } },
		);
		await expect(changed).rejects.toThrow(
			'The file changed: its newest version is 12, not the expected 11; nothing was replaced',
		);
		await expect(
			runCommand('drive', 'upload', ['./a.md'], { folder: 'fld_1', 'if-version': '11', yes: true }, {}),
		).rejects.toThrow('--if-version applies to --replace only');
	});

	it('uploads a new file under a wiki node, given by token or by a whole wiki link', async () => {
		for (const wiki of ['wikcnNodeNode1', 'https://acme.feishu.cn/wiki/wikcnNodeNode1']) {
			const { seen } = await runCommand(
				'drive',
				'upload',
				['./a.md'],
				{ wiki, yes: true },
				{ 'POST drive/v1/files/upload_all': () => ({ file_token: 'boxW' }) },
				{ context: { openBytes: byteSource(3).openBytes } },
			);
			expect(seen[0]!.form).toMatchObject({ parent_type: 'wiki', parent_node: 'wikcnNodeNode1', file_name: 'a.md' });
		}
	});

	it.each([
		[{ replace: 'boxA', yes: true }, 'is a high-risk write and requires --confirm-high-risk'],
		[{ replace: 'boxA', folder: 'fld_1', ...HIGH }, '--replace keeps the file where it is'],
		[{ folder: 'fld_1', wiki: 'wikcnA', yes: true }, 'Provide exactly one of --folder or --wiki'],
		[{ yes: true }, 'Provide exactly one of --folder or --wiki'],
		[{ wiki: 'https://acme.feishu.cn/docx/doxcnAbcdefghij', yes: true }, '--wiki must be a wiki node token or link'],
		[{ replace: 'https://acme.feishu.cn/docx/doxcnAbcdefghij', ...HIGH }, '--replace must be a file link or ID'],
	] as const)('refuses %j before the file is touched', async (options, message) => {
		const file = byteSource(5);
		const ctx = cliContext(['./a.md'], options, { openBytes: file.openBytes });
		await expect(Promise.resolve().then(() => command('drive', 'upload').prepare(ctx))).rejects.toThrow(message);
		expect(file.openBytes).not.toHaveBeenCalled();
	});

	it('previews a replacement on a read-only service from the size, naming the read, with no request', async () => {
		const file = byteSource(5);
		const { result, fetch, getEnv } = await runCommand(
			'drive',
			'upload',
			['./a.md'],
			{ replace: 'boxPrivate', 'dry-run': true },
			{},
			{ readOnly: true, context: { openBytes: file.openBytes } },
		);
		expect(result).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/upload_all',
					query: {},
					body: {
						file_name: '<redacted>',
						parent_type: '<redacted>',
						parent_node: '<redacted>',
						size: '<redacted>',
						file_token: '<redacted>',
						file: '<5 bytes>',
					},
				},
			],
			reads: [{ method: 'POST', path: '/open-apis/drive/v1/metas/batch_query' }],
		});
		expect(file.read).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	});
});

describe('Feishu drive rename and versions', () => {
	it('renames a file keeping its extension (one caller), a docx by link and a wiki node by its link', async () => {
		const file = await runCommand(
			'drive',
			'rename',
			['boxA'],
			{ type: 'file', title: 'final', yes: true },
			{ 'POST drive/v1/metas/batch_query': meta('draft.md'), 'PATCH drive/v1/files/boxA': () => ({}) },
			{ identity: 'user' },
		);
		expect(file.result).toEqual({
			fileToken: 'boxA',
			type: 'file',
			title: 'final.md',
			previousTitle: 'draft.md',
			extensionAppended: '.md',
		});
		expect(file.seen.at(-1)).toMatchObject({ query: { type: 'file' }, body: { new_title: 'final.md' }, auth: USER });
		for (const [ref, type, path] of [
			['https://acme.feishu.cn/docx/doxcnAbcdefghij', 'docx', 'drive/v1/files/doxcnAbcdefghij'],
			['https://acme.feishu.cn/wiki/wikcnAbcdefghij', 'wiki', 'drive/v1/files/wikcnAbcdefghij'],
		] as const) {
			const { seen } = await runCommand(
				'drive',
				'rename',
				[ref],
				{ title: 'Plan', yes: true },
				{
					[`PATCH ${path}`]: () => ({}),
				},
			);
			expect(seen.map((entry) => [entry.path, entry.query, entry.body])).toEqual([
				[path, { type }, { new_title: 'Plan' }],
			]);
		}
		await expect(
			runCommand('drive', 'rename', ['doxcnA'], { type: 'docx', title: 'P', exact: true, yes: true }, {}),
		).rejects.toThrow('--exact applies to --type file only');
		await expect(runCommand('drive', 'rename', ['doxcnA'], { title: 'P', yes: true }, {})).rejects.toThrow(
			'--type is required for a token',
		);
		await expect(
			runCommand('drive', 'rename', ['boxA'], { type: 'mindnote', title: 'P', yes: true }, {}),
		).rejects.toThrow('--type');
	});

	it('lists versions with the history cursor as the page token, and pages on with --page-all', async () => {
		const pages: Record<string, unknown> = {
			'': { items: [{ version: '3', edit_time: 300 }], has_more: true },
			'300': { items: [{ version: '2', edit_time: 200 }], has_more: false },
		};
		const { seen, result } = await runCommand(
			'drive version',
			'list',
			['boxA'],
			{ 'page-size': '1', 'page-all': true },
			{ 'GET drive/v1/files/boxA/history': (entry) => pages[entry.query.last_edit_time ?? '']! },
		);
		expect(seen.map((entry) => entry.query)).toEqual([
			{ only_tag: 'true', page_size: '1' },
			{ only_tag: 'true', page_size: '1', last_edit_time: '300' },
		]);
		expect(result).toMatchObject({ items: [{ version: '3' }, { version: '2' }], hasMore: false, pages: 2 });
		// One page that says more remain tells how to read on (the host exits 3 for a cut-off list).
		const one = await runCommand(
			'drive version',
			'list',
			['boxA'],
			{ 'page-size': '1' },
			{
				'GET drive/v1/files/boxA/history': () => pages['']!,
			},
		);
		expect(one.result).toMatchObject({ hasMore: true, pageToken: '300' });
		expect(command('drive version', 'list').moreResults!(one.result)).toContain('--page-token 300');
		await expect(runCommand('drive version', 'list', ['boxA'], { 'page-token': 'abc' }, {})).rejects.toThrow(
			'--page-token must be the pageToken of a previous result',
		);
	});

	it('reverts and deletes a version only with --confirm-high-risk, and downloads one version', async () => {
		const routes = {
			'POST drive/v1/files/boxA/revert': () => ({ version: '9' }),
			'POST drive/v1/files/boxA/version_del': () => ({}),
			'GET drive/v1/files/boxA/download': () =>
				new Response(new Uint8Array([1, 2]), { headers: { 'content-type': 'text/markdown' } }),
		};
		for (const name of ['revert', 'delete'] as const)
			await expect(runCommand('drive version', name, ['boxA'], { version: '7', yes: true }, routes)).rejects.toThrow(
				'requires --confirm-high-risk',
			);
		const revert = await runCommand('drive version', 'revert', ['boxA'], { version: '7', ...HIGH }, routes);
		expect(revert.seen.map((entry) => [entry.path, entry.body])).toEqual([
			['drive/v1/files/boxA/revert', { version: '7' }],
		]);
		const del = await runCommand('drive version', 'delete', ['boxA'], { version: '7', ...HIGH }, routes);
		expect(del.seen.map((entry) => entry.path)).toEqual(['drive/v1/files/boxA/version_del']);
		await expect(runCommand('drive version', 'revert', ['boxA'], { version: 'v7', ...HIGH }, routes)).rejects.toThrow(
			'--version must be a version number',
		);
		const download = await runCommand('drive', 'download', ['boxA'], { version: '7', json: true }, routes);
		expect(download.seen.map((entry) => entry.query)).toEqual([{ version: '7' }]);
		expect(download.result).toMatchObject({ byteLength: 2, contentBase64: 'AQI=' });
	});
});

describe('Feishu drive markdown', () => {
	const md =
		(content: string, name = 'notes.md') =>
		() =>
			new Response(new TextEncoder().encode(content), {
				headers: { 'content-type': 'text/markdown', 'content-disposition': `attachment; filename="${name}"` },
			});

	it('fetches a file or one version as text, or writes it to a new --out file', async () => {
		const routes = { 'GET drive/v1/files/boxA/download': md('# Hi\n') };
		const text = await runCommand('drive markdown', 'fetch', ['boxA'], { version: '7' }, routes, { identity: 'user' });
		expect(text.result).toEqual({ fileToken: 'boxA', version: '7', filename: 'notes.md', bytes: 5, content: '# Hi\n' });
		expect(text.seen.map((entry) => [entry.query, entry.auth])).toEqual([[{ version: '7' }, USER]]);
		const writeBytes = vi.fn(async (_path: string, _data: Uint8Array, _options?: { existing?: string }) => undefined);
		const out = await runCommand('drive markdown', 'fetch', ['boxA'], { out: 'n.md', overwrite: true }, routes, {
			context: { writeBytes },
		});
		expect(out.result).toMatchObject({ path: 'n.md', bytes: 5 });
		expect(
			writeBytes.mock.calls.map(([path, , options]) => [path, (options as { existing: string }).existing]),
		).toEqual([['n.md', 'replace']]);
		await expect(
			runCommand(
				'drive markdown',
				'fetch',
				['boxA'],
				{},
				{
					'GET drive/v1/files/boxA/download': () => new Response(new Uint8Array([0xff, 0xfe])),
				},
			),
		).rejects.toThrow('The file is not UTF-8 text');
		await expect(runCommand('drive markdown', 'fetch', ['boxA'], { overwrite: true }, routes)).rejects.toThrow(
			'--overwrite applies only with --out',
		);
	});

	it('patches a file: download, replace locally, then replace the file as the same caller; nothing on no match', async () => {
		const routes = {
			'GET drive/v1/files/boxA/history': () => ({ items: [{ version: '11' }], has_more: true }),
			'GET drive/v1/files/boxA/download': md('Status: draft'),
			'POST drive/v1/files/upload_all': () => ({ file_token: 'boxA', version: '12' }),
		};
		const { seen, result } = await runCommand(
			'drive markdown',
			'patch',
			['boxA'],
			{ find: 'draft', replace: 'final', ...HIGH },
			routes,
			{ identity: 'user' },
		);
		expect(result).toEqual({
			fileToken: 'boxA',
			updated: true,
			matches: 1,
			bytesBefore: 13,
			bytesAfter: 13,
			versionBefore: '11',
			version: '12',
		});
		expect(command('drive markdown', 'patch').exitCode!(result)).toBe(0);
		expect(seen.filter((entry) => entry.method === 'GET').map((entry) => [entry.path, entry.query])).toEqual([
			['drive/v1/files/boxA/history', { only_tag: 'true', page_size: '1' }],
			['drive/v1/files/boxA/download', { version: '11' }],
			['drive/v1/files/boxA/history', { only_tag: 'true', page_size: '1' }],
		]);
		expect(form(seen.filter((entry) => !entry.path.endsWith('/history')))).toEqual([
			['GET', 'drive/v1/files/boxA/download', undefined],
			[
				'POST',
				'drive/v1/files/upload_all',
				{
					file_name: 'notes.md',
					parent_type: 'explorer',
					parent_node: '',
					size: '13',
					file_token: 'boxA',
					file: '<13 bytes>',
				},
			],
		]);
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		const none = await runCommand('drive markdown', 'patch', ['boxA'], { find: 'zzz', replace: 'y', ...HIGH }, routes);
		expect(none.result).toMatchObject({ updated: false, matches: 0 });
		expect(none.seen.map((entry) => entry.path)).toEqual([
			'drive/v1/files/boxA/history',
			'drive/v1/files/boxA/download',
		]);
		await expect(
			runCommand('drive markdown', 'patch', ['boxA'], { find: 'a', replace: 'b', yes: true }, routes),
		).rejects.toThrow('requires --confirm-high-risk');
		const preview = await runCommand(
			'drive markdown',
			'patch',
			['boxPrivate'],
			{ find: 'secret', replace: 'other', 'dry-run': true },
			{},
			{ readOnly: true },
		);
		expect(preview.fetch).not.toHaveBeenCalled();
		expect(preview.result).toMatchObject({
			dryRun: true,
			reads: [{ method: 'GET' }, { method: 'GET' }, { method: 'GET' }],
			requests: [{ method: 'POST', path: '/open-apis/drive/v1/files/upload_all' }],
		});
		expect(JSON.stringify(preview.result)).not.toMatch(/secret|other|boxPrivate/u);
	});

	it('writes nothing and exits 1 when the file changed between the read and the write', async () => {
		let reads = 0;
		const { seen, result } = await runCommand(
			'drive markdown',
			'patch',
			['boxA'],
			{ find: 'draft', replace: 'final', ...HIGH },
			{
				'GET drive/v1/files/boxA/history': () => ({ items: [{ version: reads++ ? '12' : '11' }] }),
				'GET drive/v1/files/boxA/download': md('Status: draft'),
			},
		);
		expect(result).toMatchObject({
			updated: false,
			matches: 1,
			versionBefore: '11',
			conflict: { read: '11', current: '12' },
		});
		expect(seen.some((entry) => entry.method === 'POST')).toBe(false);
		expect(command('drive markdown', 'patch').exitCode!(result)).toBe(1);
	});
});

describe('Feishu drive rename refuses before reading the harness', () => {
	it('checks the gate before any request', async () => {
		const test = routeHarness({});
		await expect(
			Promise.resolve().then(() =>
				command('drive', 'rename').prepare(cliContext(['boxA'], { type: 'file', title: 'x' }, {})),
			),
		).rejects.toThrow('requires --yes');
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
