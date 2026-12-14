import { posix } from 'node:path';
import { feishuMarkdownDigest, readFeishuMarkdown } from '@wener/client/feishu/docs/markdown';
import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type {
	ServiceCliInputContext,
	ServiceCliListFilesOptions,
	ServiceCliOpenBytesOptions,
	ServiceCliPaths,
	ServiceCliRenameOptions,
	ServiceCliWriteOptions,
} from '../../cli/ServiceCliDefinition';
import { FeishuPullCancelledError } from './docs-pull';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT } from './routes.fixture';

/** `docs pull` and `docs diff` over a fake fetch and an in-memory folder `/work`. */
const DOC = 'doxcnAbCdEfGhIjKlMnOp';
const WIKI_DOC = 'doxcnWikiWikiWikiWiki';
const WIKI = 'wikcnAbCdEfGhIjKlMnOp';
const IMG = 'boxcnImageImageImage';

const text = (id: string, content: string) => ({
	block_id: id,
	block_type: 2,
	text: { elements: [{ text_run: { content } }] },
});
const page = (title: string, children: string[]) => ({
	block_id: 'page',
	block_type: 1,
	children,
	page: { elements: [{ text_run: { content: title } }] },
});

/** Two documents: `DOC` ("Plan", two pages, an image) and the one behind the wiki node ("Wiki"). */
function remote(state: { revision?: number; body?: string; fail?: string } = {}) {
	const revision = () => state.revision ?? 7;
	const routes: Record<string, Answer> = {
		[`GET docx/v1/documents/${DOC}`]: () =>
			state.fail === DOC
				? Response.json({ code: 1770002, msg: 'upstream text' }, { status: 404 })
				: { document: { document_id: DOC, revision_id: revision(), title: 'Plan' } },
		[`GET docx/v1/documents/${DOC}/blocks`]: (seen) =>
			seen.query.page_token === 'p2'
				? { items: [text('b2', state.body ?? 'Second')], has_more: false }
				: {
						items: [
							page('Plan', ['b1', 'i1', 'b2']),
							text('b1', 'First'),
							{ block_id: 'i1', block_type: 27, image: { token: IMG } },
						],
						has_more: true,
						page_token: 'p2',
					},
		[`GET docx/v1/documents/${WIKI_DOC}`]: () => ({
			document: { document_id: WIKI_DOC, revision_id: 3, title: 'Wiki' },
		}),
		[`GET docx/v1/documents/${WIKI_DOC}/blocks`]: () => ({
			items: [page('Wiki', ['w1']), text('w1', 'Node text')],
			has_more: false,
		}),
		'GET wiki/v2/spaces/get_node': () => ({ node: { obj_token: WIKI_DOC, obj_type: 'docx', title: 'Wiki' } }),
		[`GET drive/v1/medias/${IMG}/download`]: () =>
			new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
	};
	return routes;
}
const PLAN = `# Plan\n\nFirst\n\n![](${IMG})\n\nSecond\n`;

/** An in-memory folder: files by path, plus links that a listing skips and a replace refuses. */
function disk(files: Record<string, string>) {
	const state = new Map(Object.entries(files));
	const links = new Set<string>();
	/** Image paths that are folders, or files that cannot be opened. */
	const folders = new Set<string>();
	const unreadable = new Set<string>();
	/** What a link in `links` resolves to, when it does. */
	const linked = new Map<string, Uint8Array>();
	const paths: ServiceCliPaths = {
		resolve: (path) => posix.resolve('/work', path),
		join: (folder, name) => posix.join(folder, name),
		dirname: (path) => posix.dirname(path),
		relative: (from, to) => posix.relative(from, to),
		directory: async (path) => posix.resolve('/work', path),
		file: async (path) => posix.resolve('/work', path),
	};
	const readText = vi.fn(async (value: string) => {
		const content = state.get(value.slice(1));
		if (content === undefined) throw new CliUsageError('Input file not found');
		return content;
	});
	const listFiles = vi.fn(async (path: string, options: ServiceCliListFilesOptions) => {
		const root = posix.resolve('/work', path);
		if (state.has(root)) return [root];
		return [...state.keys()]
			.filter(
				(file) =>
					file.startsWith(`${root}/`) &&
					!links.has(file) &&
					options.ext.includes(posix.extname(file).toLowerCase()) &&
					!file.split('/').some((part) => options.skip.includes(part)),
			)
			.sort();
	});
	// Images are kept as bytes, Markdown as text.
	const images = new Map<string, Uint8Array>();
	const writeBytes = vi.fn(async (path: string, content: Uint8Array, options?: ServiceCliWriteOptions) => {
		if ((state.has(path) || images.has(path)) && options?.existing === 'refuse')
			throw new CliUsageError('Output file already exists');
		if (links.has(path)) throw new CliUsageError('Output path is a link or not a regular file');
		if (path.endsWith('.md')) state.set(path, new TextDecoder().decode(content));
		else images.set(path, content);
	});
	// Local images are compared through the ranged port, slice by slice.
	// A link is refused under `noFollow`; otherwise it is followed to what `linked` holds for it (if anything).
	const openBytes = vi.fn(async (value: string, options?: ServiceCliOpenBytesOptions) => {
		const path = value.slice(1);
		if (unreadable.has(path)) throw Object.assign(new Error('permission denied'), { code: 'EACCES' });
		if (links.has(path) && options?.noFollow) throw new CliUsageError('Input is a link');
		if (folders.has(path)) throw new CliUsageError('Input is not a regular file');
		const content = links.has(path) ? linked.get(path) : images.get(path);
		if (!content) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
		return {
			size: content.byteLength,
			read: async (offset: number, length: number) => content.subarray(offset, offset + length),
			stat: async () => ({ size: content.byteLength }),
			close: async () => undefined,
		};
	});
	const removeFile = vi.fn(async (path: string, _options?: { signal?: AbortSignal }) => {
		images.delete(path);
	});
	// `refuse` fails on anything at the target; `replace` refuses a link or a folder there.
	const renameFile = vi.fn(async (from: string, to: string, options: ServiceCliRenameOptions) => {
		const content = images.get(from);
		if (!content) throw new CliUsageError('Input file not found');
		const taken = images.has(to) || links.has(to) || folders.has(to) || unreadable.has(to);
		if (options.existing === 'refuse' && taken) throw new CliUsageError('Output file already exists');
		if (links.has(to) || folders.has(to)) throw new CliUsageError('Output path is a link or not a regular file');
		images.delete(from);
		images.set(to, content);
		return {};
	});
	const context: Partial<ServiceCliInputContext> = {
		readText,
		openBytes,
		listFiles,
		writeBytes,
		removeFile,
		renameFile,
		paths,
		progress: vi.fn(),
	};
	/** Staged files left in the image folder. */
	const staged = () => [...images.keys()].filter((path) => path.endsWith('.tmp'));
	return {
		state,
		images,
		links,
		linked,
		folders,
		unreadable,
		context,
		readText,
		openBytes,
		listFiles,
		writeBytes,
		removeFile,
		renameFile,
		staged,
	};
}

const legacy = (extra = '') =>
	[
		'---',
		'title: "Release: plan"',
		'tags:',
		'  - a',
		`feishu_doc_id: ${DOC}`,
		'feishu_doc_url: https://acme.feishu.cn/docx/doxcnAbCdEfGhIjKlMnOp',
		extra,
		'---',
		'',
		'# Plan',
		'',
		'old body',
		'',
	]
		.filter((line, index) => line !== '' || index !== 6)
		.join('\n');
const wiki = `---\nfeishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}\n---\n\n# Wiki\n`;

const pull = (
	options: Record<string, unknown>,
	routes: Record<string, Answer>,
	files: ReturnType<typeof disk>,
	args = ['notes'],
) =>
	runCommand('docs', 'pull', args, options as never, routes, {
		context: files.context,
		serviceConfig: { domain: 'feishu' },
	});
const blockReads = (seen: Seen[]) => seen.filter((entry) => entry.path.endsWith('/blocks'));

describe('Feishu docs pull', () => {
	it('pulls every file the frontmatter names, keeps other frontmatter bytes, and records the revision and digest', async () => {
		const files = disk({
			'/work/notes/plan.md': legacy(),
			'/work/notes/sub/wiki.md': wiki,
			'/work/notes/plain.md': '# no frontmatter\n',
			'/work/notes/attachments/x.md': legacy(),
		});
		const { result, seen } = await pull({}, remote(), files);
		expect(result).toMatchObject({ pulled: 2, unchanged: 0, skipped: 0, failed: 0, ignored: 1 });
		expect((result as { files: unknown[] }).files).toEqual([
			{ file: 'notes/plan.md', status: 'pulled', document: DOC, revision: 7, localModified: 'unknown' },
			{ file: 'notes/sub/wiki.md', status: 'pulled', document: WIKI_DOC, revision: 3, localModified: 'unknown' },
		]);
		const plan = files.state.get('/work/notes/plan.md')!;
		expect(plan).toBe(
			legacy(
				`feishu_doc_revision: "7"\nfeishu_doc_digest: ${await feishuMarkdownDigest(PLAN)}\nfeishu_doc_format: "2"`,
			).replace('# Plan\n\nold body\n', PLAN),
		);
		// The wiki URL stays as the target; the docx ID behind it is added.
		expect(readFeishuMarkdown(files.state.get('/work/notes/sub/wiki.md')!).feishu).toMatchObject({
			feishu_doc_url: `https://acme.feishu.cn/wiki/${WIKI}`,
			feishu_doc_id: WIKI_DOC,
			feishu_doc_revision: '3',
		});
		// Blocks are read at the recorded revision, every request as the same tenant.
		expect(blockReads(seen).map((entry) => entry.query)).toEqual([
			{ page_size: '500', document_revision_id: '7' },
			{ page_size: '500', document_revision_id: '7', page_token: 'p2' },
			{ page_size: '500', document_revision_id: '3' },
		]);
		expect(seen.every((entry) => entry.auth === TENANT)).toBe(true);
		expect(files.listFiles).toHaveBeenCalledWith('notes', expect.objectContaining({ maxFiles: 5000, maxDepth: 32 }));
	});

	it('leaves an up-to-date file alone without reading its blocks, and a remote change pulls again', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		await pull({}, remote(), files);
		const first = files.state.get('/work/notes/plan.md');
		const again = await pull({}, remote(), files);
		expect(again.result).toMatchObject({ unchanged: 1, pulled: 0 });
		expect(blockReads(again.seen)).toEqual([]);
		expect(files.state.get('/work/notes/plan.md')).toBe(first);
		const changed = await pull({}, remote({ revision: 9, body: 'Edited remotely' }), files);
		expect(changed.result).toMatchObject({
			pulled: 1,
			files: [{ localModified: false, baseRevision: '7', revision: 9 }],
		});
		expect(files.state.get('/work/notes/plan.md')).toContain('Edited remotely');
	});

	it('skips a body edited since its pull, before any remote call, and --force replaces it', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		await pull({}, remote(), files);
		files.state.set('/work/notes/plan.md', files.state.get('/work/notes/plan.md')!.replace('First', 'Mine'));
		const skipped = await pull({}, remote({ revision: 9 }), files);
		expect(skipped.result).toMatchObject({ skipped: 1, files: [{ status: 'skipped', localModified: true }] });
		expect(skipped.seen.filter((entry) => entry.path.startsWith('docx'))).toEqual([]);
		expect(command('docs', 'pull').exitCode!(skipped.result)).toBe(1);
		expect(files.state.get('/work/notes/plan.md')).toContain('Mine');
		const forced = await pull({ force: true }, remote({ revision: 9 }), files);
		expect(forced.result).toMatchObject({ pulled: 1 });
		expect(files.state.get('/work/notes/plan.md')).not.toContain('Mine');
	});

	it('downloads images next to each file with --assets, and later pulls keep those links', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { result } = await pull({ assets: 'attachments' }, remote(), files);
		expect(result).toMatchObject({ pulled: 1, files: [{ images: 1 }] });
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([1, 2, 3]);
		// Staged as a new file with this run's marker, written before the Markdown, moved into place after it.
		const [stagedWrite, markdownWrite] = files.writeBytes.mock.calls;
		expect(stagedWrite![0]).toMatch(new RegExp(`^/work/notes/attachments/\\.${IMG}\\.png\\.[0-9a-f-]{36}\\.tmp$`, 'u'));
		expect(stagedWrite![2]).toMatchObject({ existing: 'refuse' });
		expect(markdownWrite![0]).toBe('/work/notes/plan.md');
		expect(files.renameFile).toHaveBeenCalledWith(stagedWrite![0], `/work/notes/attachments/${IMG}.png`, {
			existing: 'refuse',
			signal: expect.any(AbortSignal),
		});
		expect(files.staged()).toEqual([]);
		expect(files.state.get('/work/notes/plan.md')).toContain(`![](attachments/${IMG}.png)`);
		// Without --assets, a remote change keeps the image link already in the file.
		await pull({}, remote({ revision: 9, body: 'More' }), files);
		expect(files.state.get('/work/notes/plan.md')).toContain(`![](attachments/${IMG}.png)`);
		await expect(
			Promise.resolve().then(() =>
				command('docs', 'pull').prepare(cliContext(['notes'], { assets: '../up' }, files.context)),
			),
		).rejects.toThrow('--assets must be a folder relative to the Markdown files');
	});

	it('leaves an identical image alone, and skips the whole file when one differs, unless --force', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		await pull({ assets: 'attachments' }, remote(), files);
		files.writeBytes.mockClear();
		files.renameFile.mockClear();
		// Identical: the remote change rewrites the Markdown only.
		await pull({ assets: 'attachments' }, remote({ revision: 9, body: 'More' }), files);
		expect(files.writeBytes.mock.calls.map(([path]) => path)).toEqual(['/work/notes/plan.md']);
		expect(files.renameFile).not.toHaveBeenCalled();
		// Only the local image was changed: nothing is written for this file, the Markdown included.
		files.images.set(`/work/notes/attachments/${IMG}.png`, new Uint8Array([9]));
		const before = files.state.get('/work/notes/plan.md');
		files.writeBytes.mockClear();
		const skipped = await pull({ assets: 'attachments' }, remote({ revision: 10, body: 'Again' }), files);
		expect(skipped.result).toMatchObject({
			skipped: 1,
			files: [
				{
					status: 'skipped',
					reason: '1 image(s) in attachments differ from Feishu; nothing was written, pass --force to replace them',
				},
			],
		});
		expect(files.writeBytes).not.toHaveBeenCalled();
		expect(files.state.get('/work/notes/plan.md')).toBe(before);
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([9]);
		const forced = await pull({ assets: 'attachments', force: true }, remote({ revision: 10, body: 'Again' }), files);
		expect(forced.result).toMatchObject({ pulled: 1 });
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([1, 2, 3]);
		expect(files.state.get('/work/notes/plan.md')).toContain('Again');
		expect(files.staged()).toEqual([]);
	});

	it('never takes an image it cannot open for a missing one: the file fails and nothing is written', async () => {
		const target = `/work/notes/attachments/${IMG}.png`;
		for (const [kind, reason] of [
			['unreadable', 'EACCES'],
			['link', 'Input is a link'],
			['folder', 'Input is not a regular file'],
		] as const) {
			const files = disk({ '/work/notes/plan.md': legacy() });
			if (kind === 'unreadable') files.unreadable.add(target);
			else if (kind === 'link') files.links.add(target);
			else files.folders.add(target);
			for (const force of [false, true]) {
				const { result } = await pull({ assets: 'attachments', force }, remote(), files);
				expect(result).toMatchObject({
					failed: 1,
					files: [
						{
							status: 'failed',
							reason: `Cannot compare existing image ${IMG}.png (${reason}); nothing was written`,
						},
					],
				});
				expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
				expect(files.renameFile).not.toHaveBeenCalled();
				expect(files.staged()).toEqual([]);
			}
		}
	});

	it('refuses a link to an image before writing anything, even one to the same content', async () => {
		const target = `/work/notes/attachments/${IMG}.png`;
		for (const [content, force] of [
			[[1, 2, 3], false],
			[[9], true],
		] as const) {
			const files = disk({ '/work/notes/plan.md': legacy() });
			files.links.add(target);
			files.linked.set(target, new Uint8Array(content));
			const { result } = await pull({ assets: 'attachments', force }, remote(), files);
			expect(result).toMatchObject({
				failed: 1,
				files: [
					{
						status: 'failed',
						reason: `Cannot compare existing image ${IMG}.png (Input is a link); nothing was written`,
					},
				],
			});
			expect(files.openBytes).toHaveBeenCalledWith(`@${target}`, { label: 'Feishu image', noFollow: true });
			expect(files.writeBytes).not.toHaveBeenCalled();
			expect(files.renameFile).not.toHaveBeenCalled();
			expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
			expect([...files.linked.get(target)!]).toEqual(content);
		}
	});

	it('moves a missing image in only if still nothing is there, and replaces only under --force', async () => {
		const target = `/work/notes/attachments/${IMG}.png`;
		// Created by someone else after the comparison: the move refuses it, the staged file is kept.
		const files = disk({ '/work/notes/plan.md': legacy() });
		const write = files.writeBytes.getMockImplementation()!;
		files.writeBytes.mockImplementation(async (path, content, options) => {
			await write(path, content, options);
			if (path.endsWith('.md')) files.images.set(target, new Uint8Array([7]));
		});
		const { result } = await pull({ assets: 'attachments' }, remote(), files);
		const pending = files.staged();
		expect(pending).toHaveLength(1);
		expect(result).toMatchObject({ partial: 1, files: [{ status: 'partial', pending }] });
		expect(files.renameFile).toHaveBeenCalledWith(pending[0], target, expect.objectContaining({ existing: 'refuse' }));
		expect([...files.images.get(target)!]).toEqual([7]);
		// --force replaces a regular file that differs.
		const forced = disk({ '/work/notes/plan.md': legacy() });
		forced.images.set(target, new Uint8Array([9]));
		expect((await pull({ assets: 'attachments', force: true }, remote(), forced)).result).toMatchObject({ pulled: 1 });
		expect(forced.renameFile).toHaveBeenCalledWith(
			expect.any(String),
			target,
			expect.objectContaining({ existing: 'replace' }),
		);
		expect([...forced.images.get(target)!]).toEqual([1, 2, 3]);
		// A link put there after the comparison is refused under --force too.
		const swapped = disk({ '/work/notes/plan.md': legacy() });
		swapped.images.set(target, new Uint8Array([9]));
		const swap = swapped.writeBytes.getMockImplementation()!;
		swapped.writeBytes.mockImplementation(async (path, content, options) => {
			await swap(path, content, options);
			if (path.endsWith('.md')) {
				swapped.images.delete(target);
				swapped.links.add(target);
			}
		});
		const linked = await pull({ assets: 'attachments', force: true }, remote(), swapped);
		expect(linked.result).toMatchObject({ partial: 1, files: [{ pending: swapped.staged() }] });
		expect(swapped.staged()).toHaveLength(1);
	});

	/** Two images: `IMG` (exists locally and differs, so --force replaces it) and a new one. */
	function twoImages(files: ReturnType<typeof disk>) {
		const second = 'boxcnSecondSecondSec';
		const routes = remote();
		const blocks = routes[`GET docx/v1/documents/${DOC}/blocks`]!;
		routes[`GET docx/v1/documents/${DOC}/blocks`] = (seen, init) => {
			const page = blocks(seen, init) as { items: unknown[] };
			return seen.query.page_token === 'p2'
				? { ...page, items: [...page.items, { block_id: 'i2', block_type: 27, image: { token: second } }] }
				: page;
		};
		routes[`GET drive/v1/medias/${second}/download`] = () =>
			new Response(new Uint8Array([4]), { headers: { 'content-type': 'image/png' } });
		files.images.set(`/work/notes/attachments/${IMG}.png`, new Uint8Array([8]));
		return { routes, second };
	}

	it('changes nothing when the Markdown cannot be written: the staged images are removed', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		const write = files.writeBytes.getMockImplementation()!;
		files.writeBytes.mockImplementation(async (path, content, options) => {
			if (path.endsWith('.md')) throw new CliUsageError('No space left on the device');
			return write(path, content, options);
		});
		const { result } = await pull({ assets: 'attachments', force: true }, routes, files);
		expect(result).toMatchObject({
			failed: 1,
			files: [{ status: 'failed', reason: 'Cannot write the Markdown file: No space left on the device' }],
		});
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([8]);
		expect(files.images.has(`/work/notes/attachments/${second}.png`)).toBe(false);
		expect(files.staged()).toEqual([]);
		expect(files.renameFile).not.toHaveBeenCalled();
		expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
	});

	it('reports a commit whose images did not all move into place, keeping the Markdown and the staged files', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		const move = files.renameFile.getMockImplementation()!;
		files.renameFile.mockImplementation(async (from, to, options) => {
			if (to.endsWith(`${second}.png`)) throw new CliUsageError('Device busy');
			return move(from, to, options);
		});
		const { result } = await pull({ assets: 'attachments', force: true }, routes, files);
		const pending = files.staged();
		expect(pending).toHaveLength(1);
		expect(result).toMatchObject({
			partial: 1,
			files: [
				{
					status: 'partial',
					reason:
						'the Markdown was updated, but 1 of 2 image(s) were not moved into place; their staged files are listed in pending',
					pending,
				},
			],
		});
		expect(command('docs', 'pull').exitCode!(result)).toBe(1);
		expect(files.state.get('/work/notes/plan.md')).toContain('feishu_doc_revision: "7"');
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([1, 2, 3]);
	});

	it('tells an image left out of place from one in place whose staged name could not be removed', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		const move = files.renameFile.getMockImplementation()!;
		// The new image moves in, but its staged name stays (a hard link whose source could not be unlinked).
		files.renameFile.mockImplementation(async (from, to, options) => {
			if (!to.endsWith(`${second}.png`)) return move(from, to, options);
			const content = files.images.get(from)!;
			await move(from, to, options);
			files.images.set(from, content);
			return { sourceLeft: true };
		});
		const { result } = await pull({ assets: 'attachments', force: true }, routes, files);
		const leftover = files.staged();
		expect(leftover).toHaveLength(1);
		expect(result).toMatchObject({
			partial: 1,
			files: [
				{
					status: 'partial',
					reason:
						'the Markdown was updated, but 1 image(s) were moved into place but their staged names could not be removed; ' +
						'the files listed in leftover only need deleting',
					leftover,
				},
			],
		});
		expect((result as { files: Record<string, unknown>[] }).files[0]).not.toHaveProperty('pending');
		expect([...files.images.get(`/work/notes/attachments/${second}.png`)!]).toEqual([4]);
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([1, 2, 3]);
		// Both at once: one out of place, one in place with its staged name left.
		const both = disk({ '/work/notes/plan.md': legacy() });
		const two = twoImages(both);
		const moveBoth = both.renameFile.getMockImplementation()!;
		both.renameFile.mockImplementation(async (from, to, options) => {
			if (to.endsWith(`${two.second}.png`)) throw new CliUsageError('Device busy');
			const content = both.images.get(from)!;
			await moveBoth(from, to, options);
			both.images.set(from, content);
			return { sourceLeft: true };
		});
		const mixed = (await pull({ assets: 'attachments', force: true }, two.routes, both)).result as {
			files: { reason: string; pending: string[]; leftover: string[] }[];
		};
		const [file] = mixed.files;
		expect(file!.reason).toBe(
			'the Markdown was updated, but 1 of 2 image(s) were not moved into place; their staged files are listed in pending; ' +
				'and 1 image(s) were moved into place but their staged names could not be removed; the files listed in leftover only need deleting',
		);
		expect(file!.pending).toHaveLength(1);
		expect(file!.leftover).toHaveLength(1);
		expect(file!.pending[0]).toContain(two.second);
		expect(file!.leftover[0]).toContain(IMG);
	});

	it('stops a cancelled pull before the Markdown, cleaning up; once the Markdown is written, the commit finishes', async () => {
		for (const stage of ['download', 'stage', 'markdown'] as const) {
			const files = disk({ '/work/notes/plan.md': legacy() });
			const { routes, second } = twoImages(files);
			const controller = new AbortController();
			if (stage === 'download') {
				routes[`GET drive/v1/medias/${second}/download`] = () => {
					controller.abort(new Error('stopped'));
					return new Response(new Uint8Array([4]), { headers: { 'content-type': 'image/png' } });
				};
			} else {
				const write = files.writeBytes.getMockImplementation()!;
				files.writeBytes.mockImplementation(async (path, content, options) => {
					await write(path, content, options);
					// After the first staged image, or right before the Markdown would be written.
					if (stage === 'stage' || path.includes(second)) controller.abort(new Error('stopped'));
				});
			}
			await expect(
				runCommand('docs', 'pull', ['notes'], { assets: 'attachments', force: true }, routes, {
					context: files.context,
					signal: controller.signal,
				}),
			).rejects.toThrow('stopped');
			expect(files.staged()).toEqual([]);
			expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
			expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([8]);
			// Cleanup ran with its own time, not the cancelled command's signal.
			for (const [, options] of files.removeFile.mock.calls) expect(options?.signal?.aborted).toBe(false);
		}
		// A cancellation that arrives after the Markdown is written does not stop the images moving into place.
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		const controller = new AbortController();
		const write = files.writeBytes.getMockImplementation()!;
		files.writeBytes.mockImplementation(async (path, content, options) => {
			await write(path, content, options);
			if (path.endsWith('.md')) controller.abort(new Error('stopped'));
		});
		const { result } = await runCommand('docs', 'pull', ['notes'], { assets: 'attachments', force: true }, routes, {
			context: files.context,
			signal: controller.signal,
		});
		expect(result).toMatchObject({ pulled: 1 });
		expect(files.images.has(`/work/notes/attachments/${second}.png`)).toBe(true);
		expect(files.staged()).toEqual([]);
	});

	it('reports both the cancellation and the staged files it could not remove', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		const controller = new AbortController();
		routes[`GET drive/v1/medias/${second}/download`] = () => {
			controller.abort(new Error('stopped'));
			return new Response(new Uint8Array([4]), { headers: { 'content-type': 'image/png' } });
		};
		files.removeFile.mockImplementation(async () => {
			throw new CliUsageError('Device busy');
		});
		const error = await runCommand('docs', 'pull', ['notes'], { assets: 'attachments', force: true }, routes, {
			context: files.context,
			signal: controller.signal,
		}).catch((error: unknown) => error);
		const pending = files.staged();
		expect(pending).toHaveLength(1);
		expect(error).toBeInstanceOf(FeishuPullCancelledError);
		expect(error).toMatchObject({
			pending,
			message: `stopped; cancelled with 1 staged image file(s) left that could not be removed: ${pending[0]}`,
		});
		expect((error as FeishuPullCancelledError).reason).toBe(controller.signal.reason);
		expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
	});

	it('removes what it staged when a later image fails to download', async () => {
		const files = disk({ '/work/notes/plan.md': legacy() });
		const { routes, second } = twoImages(files);
		routes[`GET drive/v1/medias/${second}/download`] = () =>
			Response.json({ code: 1770001, msg: 'upstream text' }, { status: 400 });
		const { result } = await pull({ assets: 'attachments', force: true }, routes, files);
		expect(result).toMatchObject({
			failed: 1,
			files: [{ status: 'failed', reason: expect.stringContaining('failed to download image 2 of 2') }],
		});
		expect(files.removeFile).toHaveBeenCalledTimes(1);
		expect(files.staged()).toEqual([]);
		expect(files.state.get('/work/notes/plan.md')).toBe(legacy());
		expect([...files.images.get(`/work/notes/attachments/${IMG}.png`)!]).toEqual([8]);
	});

	it('pulls a link or ID into --out as a new file, and never replaces an existing one without --force', async () => {
		const files = disk({});
		const link = `https://acme.feishu.cn/wiki/${WIKI}?from=copy`;
		const { result } = await pull({ out: 'notes/wiki.md' }, remote(), files, [link]);
		expect(result).toMatchObject({ pulled: 1, files: [{ file: 'notes/wiki.md', document: WIKI_DOC }] });
		expect(readFeishuMarkdown(files.state.get('/work/notes/wiki.md')!).feishu).toMatchObject({
			feishu_doc_id: WIKI_DOC,
			feishu_doc_url: `https://acme.feishu.cn/wiki/${WIKI}`,
		});
		expect(files.writeBytes.mock.calls[0]![2]).toMatchObject({ existing: 'refuse' });
		const exists = await pull({ out: 'notes/wiki.md' }, remote(), files, [link]);
		expect(exists.result).toMatchObject({
			failed: 1,
			files: [
				{
					reason:
						'Cannot write the Markdown file: Output file already exists; pull it by its path, or pass --force to replace it',
				},
			],
		});
		// Several links go into the --out folder, by token.
		await pull({ out: 'more' }, remote(), disk({}), [DOC, link]).then(({ result: several }) =>
			expect((several as { files: { file: string }[] }).files.map((file) => file.file)).toEqual([
				`more/${DOC}.md`,
				`more/${WIKI}.md`,
			]),
		);
	});

	it('refuses wode-feishu-cli comment-aware files unless --no-comments, which drops only the reference', async () => {
		const files = disk({
			'/work/notes/plan.md': legacy('feishu_comments: attachments/plan.comments.json'),
			'/work/notes/attachments/plan.comments.json': '{}',
		});
		const refused = await pull({}, remote(), files);
		expect(refused.result).toMatchObject({
			failed: 1,
			files: [
				{
					status: 'failed',
					reason: expect.stringContaining('keep using wode-feishu-cli for it, or pass --no-comments'),
				},
			],
		});
		expect(refused.seen).toEqual([]);
		await pull({ comments: false }, remote(), files);
		expect(files.state.get('/work/notes/plan.md')).not.toContain('feishu_comments');
		expect(files.state.get('/work/notes/attachments/plan.comments.json')).toBe('{}');
	});

	it('reports each file on its own: a failing document, a file changed during the pull, a planted link', async () => {
		const files = disk({
			'/work/notes/a.md': `---\nfeishu_doc_id: ${DOC}\n---\n`,
			'/work/notes/b.md': wiki,
			'/work/notes/c.md': '---\nfeishu_doc_id: "../x"\n---\n',
		});
		const { result } = await pull({}, remote({ fail: DOC }), files);
		expect(result).toMatchObject({ pulled: 1, failed: 2 });
		const [a, b, c] = (result as { files: { status: string; reason?: string }[] }).files;
		expect(a).toMatchObject({ status: 'failed', reason: expect.stringMatching(/code=1770002/u) });
		expect(a!.reason).not.toContain('upstream text');
		expect(b).toMatchObject({ status: 'pulled' });
		expect(c).toMatchObject({ status: 'failed', reason: 'feishu_doc_id is not a document ID' });
		expect(command('docs', 'pull').exitCode!(result)).toBe(1);

		const racing = disk({ '/work/notes/a.md': `---\nfeishu_doc_id: ${DOC}\n---\n` });
		racing.readText.mockImplementationOnce(async () => `---\nfeishu_doc_id: ${DOC}\n---\n`);
		racing.readText.mockImplementationOnce(async () => 'edited meanwhile');
		const raced = await pull({}, remote(), racing);
		expect(raced.result).toMatchObject({
			files: [{ status: 'failed', reason: 'the file changed while it was pulled; nothing was written' }],
		});
		expect(racing.writeBytes).not.toHaveBeenCalled();

		const planted = disk({ '/work/notes/a.md': `---\nfeishu_doc_id: ${DOC}\n---\n` });
		planted.links.add('/work/notes/a.md');
		planted.listFiles.mockImplementationOnce(async () => ['/work/notes/a.md']);
		const linked = await pull({}, remote(), planted);
		expect(linked.result).toMatchObject({
			files: [
				{ status: 'failed', reason: 'Cannot write the Markdown file: Output path is a link or not a regular file' },
			],
		});
	});

	it('names files as the user spelled them, and refuses frontmatter it would have to guess at', async () => {
		const files = disk({
			'/work/notes/sub/a.md': `---\nfeishu_doc_id: ${DOC}\n---\n`,
			'/work/notes/dup.md': `---\nfeishu_doc_id: ${DOC}\nfeishu_doc_id: ${WIKI_DOC}\n---\n`,
			'/work/notes/long.md': `---\nfeishu_doc_url: >\n  https://acme.feishu.cn/docx/${DOC}\n---\n`,
			'/work/notes/comments.md': `---\nfeishu_doc_id: ${DOC}\nfeishu_comments: |\n  attachments/a.comments.json\n---\n`,
		});
		const { result } = await pull({}, remote(), files, ['./notes/', 'notes/sub/a.md']);
		expect(
			(result as { files: { file: string; status: string; reason?: string }[] }).files.map(
				({ file, status, reason }) => [file, status, reason],
			),
		).toEqual([
			['./notes/comments.md', 'failed', expect.stringContaining('pulled with comments by wode-feishu-cli')],
			['./notes/dup.md', 'failed', 'the frontmatter has feishu_doc_id more than once; keep one'],
			['./notes/long.md', 'failed', 'the frontmatter value of feishu_doc_url spans lines; write it on one line'],
			['./notes/sub/a.md', 'pulled', undefined],
		]);
		// --no-comments cannot drop a reference written over several lines; it says so instead of guessing.
		const dropped = await pull({ comments: false }, remote(), files, ['notes/comments.md']);
		expect(dropped.result).toMatchObject({
			files: [
				{ status: 'failed', reason: 'the frontmatter value of feishu_comments spans lines; write it on one line' },
			],
		});
	});

	it('plans a dry run from the local files alone', async () => {
		const files = disk({ '/work/notes/plan.md': legacy('feishu_doc_digest: sha256:0'), '/work/notes/b.md': wiki });
		const test = routeHarness(remote());
		const run = await command('docs', 'pull').prepare(
			cliContext(['notes', DOC], { 'dry-run': true, out: 'more' }, { ...files.context, readOnly: true }),
		);
		expect(run.local).toBeTypeOf('function');
		expect(await run.local!({})).toEqual({
			dryRun: true,
			sources: { files: 2, links: 1 },
			ignored: 0,
			partial: 0,
			files: [
				{ file: 'notes/b.md', status: 'planned', localModified: 'unknown' },
				{
					file: 'notes/plan.md',
					status: 'skipped',
					localModified: true,
					reason: 'the body was edited since it was pulled',
				},
				{ file: `more/${DOC}.md`, status: 'planned' },
			],
			failed: 0,
			skipped: 1,
		});
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it.each([
		[[DOC], {}, '--out is required to pull a link or document ID'],
		[
			[`https://acme.larksuite.com/wiki/${WIKI}`],
			{ out: 'x' },
			'The link is a Lark link, but the selected service uses Feishu',
		],
		[['https://acme.feishu.cn/sheets/shtcnAbCdEfGhIjKlMn'], { out: 'x' }, 'Source 1 must be a docx or wiki link or ID'],
		[[], {}, 'Give at least one Markdown file, folder, link or document ID'],
	])('refuses %j before any request', async (args, options, message) => {
		const files = disk({});
		const test = routeHarness({});
		await expect(
			Promise.resolve().then(() =>
				command('docs', 'pull').prepare(
					cliContext(args, options, { ...files.context, serviceConfig: { domain: 'feishu' } }),
				),
			),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});

describe('Feishu docs diff', () => {
	it('compares the local body with the remote render, after normalizing title, blank lines and local links', async () => {
		const pulledPlan = `---\nfeishu_doc_id: ${DOC}\nfeishu_doc_revision: "7"\n---\n\n${PLAN.replace(
			`![](${IMG})`,
			`![](attachments/${IMG}.png)`,
		)}\n\n\n`;
		const files = disk({
			'/work/notes/plan.md': pulledPlan,
			'/work/notes/edited.md': `---\nfeishu_doc_id: ${DOC}\n---\n\n# Plan\n\nFirst [see](../ref/other.md#x)\n\nSecond\n`,
			// Outside the folder being compared, so it is only a link target.
			'/work/ref/other.md': '---\nfeishu_doc_url: https://acme.feishu.cn/docx/OtherOtherOther1\n---\n',
		});
		const { result } = await runCommand('docs', 'diff', ['notes'], {}, remote(), { context: files.context });
		const report = result as {
			files: { file: string; status: string; diff?: string }[];
			changed: number;
			same: number;
		};
		expect(report).toMatchObject({ changed: 1, same: 1, failed: 0 });
		const edited = report.files.find((file) => file.file === 'notes/edited.md')!;
		expect(edited).toMatchObject({ status: 'changed', document: DOC, revision: 7, localModified: 'unknown' });
		expect(edited.diff).toBe(
			[
				`--- remote ${DOC}@7`,
				'+++ local notes/edited.md',
				'@@ -1,5 +1,3 @@',
				'-First',
				'-',
				`-![](${IMG})`,
				'+First [see](https://acme.feishu.cn/docx/OtherOtherOther1#x)',
				' ',
				' Second',
				'',
			].join('\n'),
		);
		expect(report.files.find((file) => file.file === 'notes/plan.md')).toMatchObject({
			status: 'same',
			diff: '',
			baseRevision: '7',
		});
		expect(files.writeBytes).not.toHaveBeenCalled();
	});

	it('renders the local file through Feishu conversion with --convert', async () => {
		const files = disk({ '/work/plan.md': `---\nfeishu_doc_id: ${DOC}\n---\n\n* First\n` });
		const routes = {
			...remote(),
			'POST docx/v1/documents/blocks/convert': () => ({
				first_level_block_ids: ['t1'],
				blocks: [{ block_id: 't1', block_type: 12, bullet: { elements: [{ text_run: { content: 'First' } }] } }],
			}),
		};
		const { result, seen } = await runCommand('docs', 'diff', ['plan.md'], { convert: true }, routes, {
			context: files.context,
		});
		expect(seen.filter((entry) => entry.path.endsWith('/convert')).map((entry) => entry.body)).toEqual([
			{ content: '\n* First\n', content_type: 'markdown' },
		]);
		expect((result as { files: { diff: string }[] }).files[0]!.diff).toContain('+- First');
	});

	it('refuses links as sources, and comment-aware files per file', async () => {
		const files = disk({ '/work/c.md': `---\nfeishu_doc_id: ${DOC}\nfeishu_comments: x.json\n---\n` });
		await expect(
			Promise.resolve().then(() => command('docs', 'diff').prepare(cliContext([DOC], {}, files.context))),
		).rejects.toThrow('Source 1 is a link or ID; docs diff compares local files, pull it first');
		const { result } = await runCommand('docs', 'diff', ['c.md'], {}, remote(), { context: files.context });
		expect(result).toMatchObject({
			failed: 1,
			files: [
				{
					status: 'failed',
					reason: 'it was pulled with comments by wode-feishu-cli; keep using wode-feishu-cli for it',
				},
			],
		});
	});
});
