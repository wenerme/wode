import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import type { ServiceCliListFilesOptions, ServiceCliPaths } from '@wener/common/service/cli';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli, type CliHost } from '../createCli';
import { createNativeHost } from '../native';
import { listNativeFiles } from '../native/file-list';
import { createNativePaths } from '../native/file-output';

/**
 * `docs pull` and `docs diff` through the real woctl registration: the host's listing, read and write ports, the
 * exit status of a partly failed pull, and the refusal of a host without a listing port before any request.
 */
const DOC = 'doxcnAbCdEfGhIjKlMnOp';
const IMG = 'boxcnImageImageImage';
const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const file = (body: string, extra = '') => `---\nfeishu_doc_id: ${DOC}\n${extra}---\n\n${body}`;

function fixture(files: Record<string, string>, host: Partial<CliHost> = {}, withImage = false) {
	const state = new Map(Object.entries(files));
	const requests = vi.fn<typeof fetch>(async (request) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const path = url.pathname.slice('/open-apis/'.length);
		if (path === `docx/v1/documents/${DOC}`) return Response.json({ code: 0, data: { document: { revision_id: 4, title: 'Plan' } } });
		if (path === `drive/v1/medias/${IMG}/download`)
			return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } });
		if (path === `docx/v1/documents/${DOC}/blocks`)
			return Response.json({
				code: 0,
				data: {
					items: [
						{ block_id: 'p', block_type: 1, children: ['t', 'i'], page: { elements: [{ text_run: { content: 'Plan' } }] } },
						{ block_id: 't', block_type: 2, text: { elements: [{ text_run: { content: 'Remote' } }] } },
						...(withImage ? [{ block_id: 'i', block_type: 27, image: { token: IMG } }] : []),
					],
					has_more: false,
				},
			});
		throw new Error(`Unexpected fixture route: ${path}`);
	});
	const paths: ServiceCliPaths = {
		resolve: (path) => posix.resolve('/work', path),
		join: (folder, name) => posix.join(folder, name),
		dirname: (path) => posix.dirname(path),
		relative: (from, to) => posix.relative(from, to),
		directory: async (path) => posix.resolve('/work', path),
		file: async (path) => posix.resolve('/work', path),
	};
	const listFiles = vi.fn(async (path: string, _options: ServiceCliListFilesOptions) =>
		[...state.keys()].filter((name) => name.startsWith(`${posix.resolve('/work', path)}/`)).sort(),
	);
	const writeBytes = vi.fn(async (path: string, content: Uint8Array) => {
		state.set(path, new TextDecoder().decode(content));
	});
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: true, options }] }),
		fetch: requests,
		getEnv: (name) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'),
		readText: vi.fn(async (value: string) => {
			const content = state.get(value.slice(1));
			if (content === undefined) throw new Error('missing');
			return content;
		}),
		listFiles,
		writeBytes,
		paths,
		writePolicies: ['refuse', 'replace'],
		...host,
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: () => {} };
	return { cli, io, stdout, state, requests, writeBytes, listFiles };
}

it('pulls on a read-only service, and exits 1 with the full report when a file was skipped', async () => {
	const f = fixture({ '/work/notes/a.md': file('# Plan\n\nOld\n'), '/work/notes/b.md': file('Mine\n', 'feishu_doc_digest: sha256:0\n') });
	const result = await f.cli.executeLine('feishu docs pull notes --json', f.io);
	expect(result).toEqual({ exitCode: 1 });
	const report = JSON.parse(f.stdout.join(''));
	expect(report).toMatchObject({ pulled: 1, skipped: 1, failed: 0 });
	expect(f.state.get('/work/notes/a.md')).toContain('Remote');
	expect(f.state.get('/work/notes/b.md')).toBe(file('Mine\n', 'feishu_doc_digest: sha256:0\n'));
	// A clean pull exits 0.
	const clean = fixture({ '/work/notes/a.md': file('# Plan\n\nOld\n') });
	expect(await clean.cli.executeLine('feishu docs pull notes --json', clean.io)).toEqual({ exitCode: 0 });
	const diff = await clean.cli.executeLine('feishu docs diff notes --json', clean.io);
	expect(diff).toEqual({ exitCode: 0 });
	expect(JSON.parse(clean.stdout.at(-1)!)).toMatchObject({ same: 1, changed: 0 });
});

it('previews a pull locally, and refuses a host without file listing before any request', async () => {
	const f = fixture({ '/work/notes/a.md': file('Old\n') });
	await f.cli.executeLine('feishu docs pull notes --dry-run --json', f.io);
	expect(JSON.parse(f.stdout.join(''))).toMatchObject({ dryRun: true, files: [{ file: 'notes/a.md', status: 'planned' }] });
	expect(f.requests).not.toHaveBeenCalled();
	const web = fixture({}, { listFiles: undefined });
	await expect(web.cli.executeLine('feishu --as user docs diff notes', web.io)).rejects.toThrow(
		'Host does not support listing local files',
	);
	const readOnlyHost = fixture({}, { writePolicies: [] });
	await expect(readOnlyHost.cli.executeLine('feishu docs pull notes', readOnlyHost.io)).rejects.toThrow(
		'Host does not support creating new files only',
	);
	expect(web.requests).not.toHaveBeenCalled();
	expect(readOnlyHost.requests).not.toHaveBeenCalled();
});

/**
 * The Node host's own file ports, in a temporary folder (the pull hands them absolute paths): what an image already
 * there is, decides what a pull may do.
 */
it('pulls images onto disk without ever overwriting what it could not compare, or a link, without --force', async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-pull-')));
	const host = createNativeHost({ config: join(root, 'woctl.yaml') });
	try {
		const setup = async (name: string, prepare?: (image: string) => Promise<void>) => {
			const cwd = join(root, name);
			await mkdir(join(cwd, 'notes/attachments'), { recursive: true });
			await writeFile(join(cwd, 'notes/a.md'), file('Old\n'));
			const image = join(cwd, `notes/attachments/${IMG}.png`);
			await prepare?.(image);
			const writes: string[] = [];
			const native: Partial<CliHost> = {
				readText: host.readText,
				listFiles: (path, listOptions) => listNativeFiles(cwd, path, listOptions),
				writeBytes: (path, content, writeOptions) => {
					writes.push(path);
					return host.writeBytes!(path, content, writeOptions);
				},
				openBytes: host.openBytes,
				removeFile: host.removeFile,
				renameFile: host.renameFile,
				paths: createNativePaths(cwd),
				writePolicies: host.writePolicies,
			};
			const f = fixture({}, native, true);
			const run = async (line: string) => {
				f.stdout.length = 0;
				await f.cli.executeLine(`${line} --json`, f.io);
				return JSON.parse(f.stdout.join(''));
			};
			const folder = async () => (await readdir(join(cwd, 'notes/attachments'))).sort();
			return { cwd, image, run, folder, writes, markdown: () => readFile(join(cwd, 'notes/a.md'), 'utf8') };
		};
		const pull = 'feishu docs pull notes --assets attachments';

		// A missing image is moved in; a differing regular file is replaced only under --force.
		const plain = await setup('plain');
		expect(await plain.run(pull)).toMatchObject({ pulled: 1 });
		expect([...(await readFile(plain.image))]).toEqual([1, 2, 3]);
		await writeFile(plain.image, new Uint8Array([9]));
		expect(await plain.run(`${pull} --force`)).toMatchObject({ pulled: 1, unchanged: 0 });
		expect([...(await readFile(plain.image))]).toEqual([1, 2, 3]);
		expect(await plain.folder()).toEqual([`${IMG}.png`]);

		// What cannot be compared fails the file, with or without --force; nothing is written or left behind.
		const cases: [string, (image: string) => Promise<void>][] = [
			['dangling', (image) => symlink(join(root, 'gone.png'), image)],
			['folder', (image) => mkdir(image)],
		];
		// Permissions do not bind root.
		if (process.getuid?.() !== 0)
			cases.push([
				'unreadable',
				async (image) => {
					await writeFile(image, new Uint8Array([9]));
					await chmod(image, 0o000);
				},
			]);
		for (const [name, prepare] of cases) {
			const local = await setup(name, prepare);
			for (const force of ['', ' --force']) {
				const report = await local.run(`${pull}${force}`);
				expect(report).toMatchObject({ failed: 1, files: [{ status: 'failed' }] });
				expect(report.files[0].reason).toMatch(new RegExp(`^Cannot compare existing image ${IMG}\\.png`, 'u'));
				expect(local.writes).toEqual([]);
				expect(await local.markdown()).toBe(file('Old\n'));
				expect(await local.folder()).toEqual([`${IMG}.png`]);
			}
		}
		await expect(readFile(join(root, 'gone.png'))).rejects.toMatchObject({ code: 'ENOENT' });

		// A link to a real file is never compared through: the same content, or different content under --force, fails
		// the file before anything is written.
		for (const [name, content, force] of [
			['same', [1, 2, 3], ''],
			['differs', [9], ' --force'],
		] as const) {
			const target = join(root, `${name}.png`);
			await writeFile(target, new Uint8Array(content));
			const linked = await setup(`linked-${name}`, (image) => symlink(target, image));
			const report = await linked.run(`${pull}${force}`);
			expect(report).toMatchObject({
				failed: 1,
				files: [{ status: 'failed', reason: `Cannot compare existing image ${IMG}.png (Input is a link); nothing was written` }],
			});
			expect(linked.writes).toEqual([]);
			expect(await linked.markdown()).toBe(file('Old\n'));
			expect(await linked.folder()).toEqual([`${IMG}.png`]);
			expect([...(await readFile(linked.image))]).toEqual(content);
			expect([...(await readFile(target))]).toEqual(content);
		}
	} finally {
		await chmod(join(root, `unreadable/notes/attachments/${IMG}.png`), 0o600).catch(() => undefined);
		await rm(root, { recursive: true, force: true });
	}
});

/**
 * `docs push` through the real registration and the Node host's file ports, in a temporary folder: a plan reads
 * nothing remote, the gate comes first, and a push reports the new baseline without editing the file.
 */
it('pushes a pulled file and reports the baseline without overwriting a concurrent save', async () => {
	const root = await realpath(await mkdtemp(join(tmpdir(), 'woctl-push-')));
	try {
		const { feishuMarkdownDigest } = await import('@wener/client/feishu/docs/markdown');
		const pulled = '# Plan\n\nRemote\n';
		const edited = '# Plan\n\nLocal edit\n';
		const path = join(root, 'notes/plan.md');
		await mkdir(join(root, 'notes'), { recursive: true });
		const before = file(edited, `feishu_doc_revision: "4"\nfeishu_doc_digest: ${await feishuMarkdownDigest(pulled)}\n`);
		const saved = `${before}\nEditor save\n`;
		await writeFile(path, before);
		const remote = { revision: 4, children: ['t'] };
		const sent: string[] = [];
		const requests = vi.fn<typeof fetch>(async (request, init) => {
			const url = new URL(String(request));
			if (url.pathname.endsWith('/tenant_access_token/internal'))
				return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
			const route = `${init?.method ?? 'GET'} ${url.pathname.slice('/open-apis/'.length)}`;
			sent.push(route);
			const data = (value: unknown) => Response.json({ code: 0, data: value });
			const base = `docx/v1/documents/${DOC}`;
			if (route === `GET ${base}`) return data({ document: { revision_id: remote.revision, title: 'Plan' } });
			if (route === `GET ${base}/blocks`)
				return data({
					items: [
						{ block_id: DOC, block_type: 1, children: remote.children, page: { elements: [] } },
						{ block_id: 't', block_type: 2, text: { elements: [{ text_run: { content: 'Remote' } }] } },
					],
					has_more: false,
				});
			if (route === 'POST docx/v1/documents/blocks/convert')
				return data({
					first_level_block_ids: ['tmp'],
					blocks: [{ block_id: 'tmp', block_type: 2, text: { elements: [{ text_run: { content: 'Local edit' } }] } }],
				});
			if (route === `POST ${base}/blocks/${DOC}/descendant`) {
				remote.children = [...remote.children, 'n1'];
				return data({ document_revision_id: ++remote.revision, block_id_relations: [{ temporary_block_id: 'tmp', block_id: 'n1' }] });
			}
			if (route === `GET ${base}/blocks/${DOC}`) return data({ block: { block_id: DOC, children: remote.children } });
			if (route === `DELETE ${base}/blocks/${DOC}/children/batch_delete`) {
				remote.children = remote.children.slice(1);
				await writeFile(path, saved);
				return data({ document_revision_id: ++remote.revision });
			}
			throw new Error(`Unexpected fixture route: ${route}`);
		});
		const host = createNativeHost({ config: join(root, 'woctl.yaml') });
		const cli = createCli({
			config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly: false, options }] }),
			fetch: requests,
			getEnv: (name) => (name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret'),
			readText: host.readText,
			openBytes: host.openBytes,
			paths: createNativePaths(root),
		});
		const stdout: string[] = [];
		const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: () => {} };
		const run = async (line: string) => {
			stdout.length = 0;
			const result = await cli.executeLine(line, io);
			return { result, report: JSON.parse(stdout.join('')) };
		};
		// A plan reads the local file only.
		const plan = await run('feishu docs push notes/plan.md --dry-run --json');
		expect(plan.report).toMatchObject({ dryRun: true, status: 'planned', localModified: true, baseRevision: '4' });
		expect(requests).not.toHaveBeenCalled();
		// The gate comes before the file is read.
		await expect(cli.executeLine('feishu docs push notes/plan.md --yes --json', io)).rejects.toThrow(
			'requires --confirm-high-risk',
		);
		expect(requests).not.toHaveBeenCalled();
		const pushed = await run('feishu docs push notes/plan.md --yes --confirm-high-risk --json');
		expect(pushed.result).toEqual({ exitCode: 0 });
		expect(pushed.report).toMatchObject({
			status: 'pushed', revision: 6, baseline: 'not-updated', digest: await feishuMarkdownDigest(edited), replaced: 1,
		});
		expect(remote.children).toEqual(['n1']);
		expect(await readFile(path, 'utf8')).toBe(saved);
		sent.length = 0;
		await expect(run('feishu docs push notes/plan.md --yes --confirm-high-risk --json')).rejects.toThrow(
			'the file was pulled at revision 4',
		);
		expect(sent).toEqual([`GET docx/v1/documents/${DOC}`]);
		expect(await readFile(path, 'utf8')).toBe(saved);
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});
