import { posix } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliPaths, ServiceCliWriteOptions } from '../../cli/ServiceCliDefinition';
import { type Answer, cliContext, command, routeHarness, runCommand, USER } from './routes.fixture';

/** A POSIX host working in `/work`, where `/work/shots` is a link to the folder `/data/real-shots`. */
const LINKS: Record<string, string> = { '/work/shots': '/data/real-shots' };
const real = (path: string): string => {
	const parent = posix.dirname(path);
	const folder = parent === path ? path : real(parent);
	const joined = posix.join(folder, posix.basename(path));
	return LINKS[joined] ?? joined;
};
const paths: ServiceCliPaths = {
	resolve: (path) => posix.resolve('/work', path),
	join: (folder, name) => posix.join(folder, name),
	dirname: (path) => posix.dirname(path),
	relative: (from, to) => posix.relative(from, to),
	directory: async (path) => real(posix.resolve('/work', path)),
	file: async (path) => {
		const target = posix.resolve('/work', path);
		return posix.join(real(posix.dirname(target)), posix.basename(target));
	},
};

/** A host file system that keeps the write policy: new files only, or replacing a regular file. */
function disk(entries: Record<string, 'file' | 'link' | 'dir'> = {}) {
	const state = new Map(Object.entries(entries));
	const writeBytes = vi.fn(async (path: string, _content: Uint8Array, options?: ServiceCliWriteOptions) => {
		const kind = state.get(path);
		if (kind && options?.existing === 'refuse') throw new CliUsageError('Output file already exists');
		if (kind && kind !== 'file' && options?.existing === 'replace')
			throw new CliUsageError('Output path is a link or not a regular file');
		state.set(path, 'file');
	});
	return { state, writeBytes };
}

/** `docs export` end to end: every page, one account, optional image downloads through the host's write port. */
const DOC = 'doxcnAbCdEfGhIjKlMn';
const BLOCKS = `GET docx/v1/documents/${DOC}/blocks`;
const PNG = new Uint8Array([137, 80, 78, 71]);
const page = (id: string, children: string[]) => ({ block_id: id, block_type: 1, children, page: { elements: [] } });
const text = (id: string, content: string) => ({
	block_id: id,
	block_type: 2,
	text: { elements: [{ text_run: { content } }] },
});
const image = (id: string, token: string) => ({ block_id: id, block_type: 27, image: { token } });

/** Two pages: the page block with a heading-less paragraph and an image, then a second paragraph. */
function pages(token = 'imgTok1', overrides: Record<string, Answer> = {}) {
	return {
		[BLOCKS]: (seen: { query: Record<string, string> }) =>
			seen.query.page_token === 'p2'
				? { items: [text('b2', 'Second')], has_more: false }
				: {
						items: [page(DOC, ['b1', 'i1', 'b2']), text('b1', 'First'), image('i1', token)],
						has_more: true,
						page_token: 'p2',
					},
		[`GET drive/v1/medias/${token}/download`]: () => new Response(PNG, { headers: { 'content-type': 'image/png' } }),
		...overrides,
	} as Record<string, Answer>;
}

describe('Feishu docs export', () => {
	it('reads every page as one user and renders them as one Markdown text', async () => {
		const { seen, result } = await runCommand('docs', 'export', [DOC], {}, pages(), { identity: 'user' });
		expect(seen.map((entry) => [entry.path, entry.query.page_token, entry.auth])).toEqual([
			[`docx/v1/documents/${DOC}/blocks`, undefined, USER],
			[`docx/v1/documents/${DOC}/blocks`, 'p2', USER],
		]);
		expect(result).toEqual({ markdown: 'First\n\n![](imgTok1)\n\nSecond\n' });
	});

	it('downloads images as new files into --assets and links them relative to --out', async () => {
		const { writeBytes } = disk();
		const progress = vi.fn();
		const { seen, result } = await runCommand(
			'docs',
			'export',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ out: 'docs/notes.md', assets: 'docs/assets' },
			pages(),
			{ serviceConfig: { domain: 'feishu' }, context: { writeBytes, paths, progress } },
		);
		expect(seen.map((entry) => entry.path)).toEqual([
			`docx/v1/documents/${DOC}/blocks`,
			`docx/v1/documents/${DOC}/blocks`,
			'drive/v1/medias/imgTok1/download',
		]);
		expect(writeBytes.mock.calls.map(([path, , options]) => [path, options?.existing])).toEqual([
			['/work/docs/assets/imgTok1.png', 'refuse'],
			['/work/docs/notes.md', 'refuse'],
		]);
		expect(new TextDecoder().decode(writeBytes.mock.calls[1]![1])).toBe('First\n\n![](assets/imgTok1.png)\n\nSecond\n');
		expect(result).toEqual({
			path: 'docs/notes.md',
			bytes: 39,
			pages: 2,
			blocks: 4,
			assets: { folder: 'docs/assets', images: 1, bytes: 4, skipped: 0 },
		});
		expect(progress).toHaveBeenCalledWith('Feishu docs export: 4 blocks from 2 page(s); 1 image(s) in docs/assets');
	});

	it.each([
		['docs/assets', undefined, 'docs/assets/imgTok1.png'],
		['/tmp/shots', undefined, '../tmp/shots/imgTok1.png'],
		['/tmp/shots', '/tmp/out/notes.md', '../shots/imgTok1.png'],
		['assets', 'docs/notes.md', '../assets/imgTok1.png'],
		['my assets', 'notes.md', 'my%20assets/imgTok1.png'],
	])('links --assets %s from --out %s (stdout: the working directory) as %s', async (assets, out, link) => {
		const { writeBytes } = disk();
		const { result } = await runCommand('docs', 'export', [DOC], { assets, ...(out ? { out } : {}) }, pages(), {
			context: { writeBytes, paths },
		});
		const markdown = out
			? new TextDecoder().decode(writeBytes.mock.calls.at(-1)![1])
			: (result as { markdown: string }).markdown;
		expect(markdown).toContain(`![](${link})`);
	});

	it('creates only new files: an existing image stops before any Markdown, and links or folders stay refused', async () => {
		const existing = disk({ '/work/a/imgTok1.png': 'file' });
		await expect(
			runCommand('docs', 'export', [DOC], { assets: 'a', out: 'n.md' }, pages(), { context: { ...existing, paths } }),
		).rejects.toThrow(
			'Cannot write image imgTok1.png: Output file already exists; pass --overwrite to replace existing files',
		);
		expect(existing.writeBytes).toHaveBeenCalledTimes(1);
		const replaced = disk({ '/work/a/imgTok1.png': 'file', '/work/n.md': 'file' });
		await runCommand('docs', 'export', [DOC], { assets: 'a', out: 'n.md', overwrite: true }, pages(), {
			context: { ...replaced, paths },
		});
		expect(replaced.writeBytes.mock.calls.map(([, , options]) => options?.existing)).toEqual(['replace', 'replace']);
		for (const kind of ['link', 'dir'] as const) {
			const planted = disk({ '/work/a/imgTok1.png': kind });
			await expect(
				runCommand('docs', 'export', [DOC], { assets: 'a', overwrite: true }, pages(), {
					context: { ...planted, paths },
				}),
			).rejects.toThrow('Cannot write image imgTok1.png: Output path is a link or not a regular file');
		}
		const markdown = disk({ '/work/n.md': 'file' });
		await expect(
			runCommand('docs', 'export', [DOC], { out: 'n.md' }, pages(), { context: { ...markdown, paths } }),
		).rejects.toThrow('Cannot write --out: Output file already exists; pass --overwrite');
	});

	it('writes into the real folder behind a linked --assets, linking by the name the user gave', async () => {
		const { writeBytes } = disk();
		await runCommand('docs', 'export', [DOC], { assets: 'shots', out: 'n.md' }, pages(), {
			context: { writeBytes, paths },
		});
		expect(writeBytes.mock.calls.map(([path]) => path)).toEqual(['/data/real-shots/imgTok1.png', '/work/n.md']);
		expect(new TextDecoder().decode(writeBytes.mock.calls[1]![1])).toContain('![](shots/imgTok1.png)');
	});

	it('resolves --out and --assets once at the start: a link changed during the export moves no write', async () => {
		const links: Record<string, string> = { '/work/docs': '/real-docs' };
		const through = (path: string): string => {
			const parent = posix.dirname(path);
			const joined = parent === path ? path : posix.join(through(parent), posix.basename(path));
			return links[joined] ?? joined;
		};
		const switching: ServiceCliPaths = {
			...paths,
			directory: vi.fn(async (path: string) => through(posix.resolve('/work', path))),
			file: vi.fn(async (path: string) => {
				const target = posix.resolve('/work', path);
				return posix.join(through(posix.dirname(target)), posix.basename(target));
			}),
		};
		const { writeBytes } = disk();
		writeBytes.mockImplementationOnce(async () => {
			// After the first image: the user's folder link now points elsewhere.
			links['/work/docs'] = '/elsewhere';
		});
		await runCommand('docs', 'export', [DOC], { out: 'docs/n.md', assets: 'docs/assets' }, pages(), {
			context: { writeBytes, paths: switching },
		});
		expect(writeBytes.mock.calls.map(([path]) => path)).toEqual(['/real-docs/assets/imgTok1.png', '/real-docs/n.md']);
		expect(switching.file).toHaveBeenCalledTimes(1);
		expect(switching.directory).toHaveBeenCalledTimes(1);
	});

	it.each([
		['a case variant', 'a/IMGTOK1.PNG', 'a', {}],
		['the same path, even with --overwrite', 'a/imgTok1.png', 'a', { overwrite: true }],
	])('refuses an --out that is %s of an image, before writing it', async (_name, out, assets, extra) => {
		const { writeBytes } = disk();
		await expect(
			runCommand('docs', 'export', [DOC], { assets, out, ...extra }, pages(), { context: { writeBytes, paths } }),
		).rejects.toThrow('--out is the path of image imgTok1.png; choose another --out or --assets');
		expect(writeBytes).not.toHaveBeenCalled();
	});

	it.each([
		['the same path', 'a/imgTok1.png', 'a'],
		['an alias through the linked folder', '/data/real-shots/imgTok1.png', 'shots'],
		['the link path of the image', 'shots/imgTok1.png', 'shots'],
	])('refuses an --out that is %s as an image, by real path', async (_name, out, assets) => {
		const { writeBytes } = disk();
		await expect(
			runCommand('docs', 'export', [DOC], { assets, out }, pages(), { context: { writeBytes, paths } }),
		).rejects.toThrow('--out is the path of image imgTok1.png; choose another --out or --assets');
		expect(writeBytes).not.toHaveBeenCalled();
	});

	it('refuses an --out that is the path of an image, before writing that image', async () => {
		const { writeBytes } = disk();
		await expect(
			runCommand('docs', 'export', [DOC], { assets: 'a', out: 'a/imgTok1.png' }, pages(), {
				context: { writeBytes, paths },
			}),
		).rejects.toThrow('--out is the path of image imgTok1.png; choose another --out or --assets');
		expect(writeBytes).not.toHaveBeenCalled();
	});

	it('never names a file after a token that could leave the folder, and keeps its link as the token', async () => {
		const { writeBytes } = disk();
		const { seen, result } = await runCommand('docs', 'export', [DOC], { assets: 'out' }, pages('../../etc/x'), {
			context: { writeBytes, paths },
		});
		expect(seen.some((entry) => entry.path.includes('medias'))).toBe(false);
		expect(writeBytes).not.toHaveBeenCalled();
		expect(result).toMatchObject({ assets: { images: 0, skipped: 1 } });
	});

	it.each([
		[
			'a page without a cursor',
			{ [BLOCKS]: () => ({ items: [page(DOC, [])], has_more: true }) },
			'reported more results without a page token',
		],
		[
			'a repeated cursor',
			{ [BLOCKS]: () => ({ items: [page(DOC, [])], has_more: true, page_token: 'p1' }) },
			'returned a page token seen before',
		],
	])('fails as a whole on %s', async (_name, routes, message) => {
		await expect(runCommand('docs', 'export', [DOC], {}, routes)).rejects.toThrow(message);
	});

	it('fails rather than export part of a document longer than --max-pages', async () => {
		await expect(runCommand('docs', 'export', [DOC], { 'max-pages': '1' }, pages())).rejects.toThrow(
			'The document has more than 1 pages of blocks; raise --max-pages (at most 40)',
		);
	});

	it('bounds the images: their number before any download, and each size', async () => {
		const many = {
			[BLOCKS]: () => ({
				items: [
					page(
						DOC,
						Array.from({ length: 501 }, (_, index) => `i${index}`),
					),
					...Array.from({ length: 501 }, (_, index) => image(`i${index}`, `tok${index}`)),
				],
				has_more: false,
			}),
		};
		const { writeBytes } = disk();
		await expect(
			runCommand('docs', 'export', [DOC], { assets: 'out' }, many, { context: { writeBytes, paths } }),
		).rejects.toThrow('The document has 501 images; --assets takes at most 500');
		expect(writeBytes).not.toHaveBeenCalled();
		const huge = pages('imgTok1', {
			'GET drive/v1/medias/imgTok1/download': () =>
				new Response(new Uint8Array(1), { headers: { 'content-length': String(31 * 1024 * 1024) } }),
		});
		await expect(
			runCommand('docs', 'export', [DOC], { assets: 'out' }, huge, { context: { writeBytes, paths } }),
		).rejects.toThrow(
			/failed to download image 1 of 1: .*size limit.*; 0 image\(s\) were written to out, and no Markdown was written/u,
		);
	});

	it.each([
		[{ out: 'a.md' }, {}, 'Host does not support file output for --out or --assets'],
		[{ assets: 'a' }, { writeBytes: vi.fn() }, 'Host does not support file paths for --assets'],
		[{ overwrite: true }, { writeBytes: vi.fn(), paths }, '--overwrite applies only with --out or --assets'],
	] as const)('refuses %j before any request', async (options, ports, message) => {
		const test = routeHarness({});
		await expect(
			Promise.resolve().then(() => command('docs', 'export').prepare(cliContext([DOC], options as never, ports))),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
