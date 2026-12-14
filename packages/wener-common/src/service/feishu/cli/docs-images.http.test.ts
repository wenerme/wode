import { posix } from 'node:path';
import { feishuMarkdownDigest } from '@wener/client/feishu/docs/markdown';
import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliInputContext, ServiceCliPaths } from '../../cli/ServiceCliDefinition';
import { feishuDocxClientToken } from '../docx-blocks';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/**
 * Local images in `docs write` and `docs push` over a fake fetch and an in-memory folder `/work`: the conversion's
 * empty image blocks, the uploads (`drive/v1/medias/upload_all`, `docx_image`) and `replace_image`, in order.
 */
const DOC = 'doc_1';
const PATH = `docx/v1/documents/${DOC}`;
const DESCENDANT = `POST ${PATH}/blocks/${DOC}/descendant`;
const DELETE = `DELETE ${PATH}/blocks/${DOC}/children/batch_delete`;
const UPLOAD = 'POST drive/v1/medias/upload_all';
const replace = (block: string) => `PATCH ${PATH}/blocks/${block}`;
const MARKDOWN = 'Intro\n\n![a](attachments/a.png)\n\n- item ![b](b.png)\n\ntail';

/** An in-memory folder of files; reads of image content are recorded, opening one for its size is not. */
function disk(files: Record<string, string | Uint8Array>) {
	const state = new Map(
		Object.entries(files).map(([path, value]) => [
			path,
			typeof value === 'string' ? new TextEncoder().encode(value) : value,
		]),
	);
	const sizes = new Map<string, number>();
	const reads = vi.fn((_path: string) => undefined);
	const paths: ServiceCliPaths = {
		resolve: (path) => posix.resolve('/work', path),
		join: (folder, name) => posix.join(folder, name),
		dirname: (path) => posix.dirname(path),
		relative: (from, to) => posix.relative(from, to),
		directory: async (path) => posix.resolve('/work', path),
		file: async (path) => posix.resolve('/work', path),
	};
	const openBytes = vi.fn(async (value: string) => {
		const path = value.slice(1);
		const data = state.get(path);
		if (!data) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
		return {
			size: sizes.get(path) ?? data.byteLength,
			read: async (offset: number, length: number) => {
				reads(path);
				return data.subarray(offset, offset + length);
			},
			stat: async () => ({ size: data.byteLength }),
			close: async () => undefined,
		};
	});
	const readText = vi.fn(async (value: string) => {
		if (!value.startsWith('@')) return value;
		const data = state.get(posix.resolve('/work', value.slice(1)));
		if (!data) throw new CliUsageError('Input file not found');
		return new TextDecoder().decode(data);
	});
	const context: Partial<ServiceCliInputContext> = { paths, openBytes, readText };
	return { state, sizes, reads, context, openBytes };
}
const files = () =>
	disk({
		'/work/notes/plan.md': MARKDOWN,
		'/work/notes/attachments/a.png': new Uint8Array([1, 2, 3]),
		'/work/notes/b.png': new Uint8Array([4, 5, 6, 7, 8]),
	});

/**
 * A document at revision 7 holding `old_1`; the conversion makes a paragraph, an image, a list item holding an image
 * and a paragraph. A batch answers every converted block's real ID (`new_<temporary>`); uploads answer media tokens.
 */
function routes(options: { sources?: { block_id: string; image_url: string }[]; images?: number } = {}) {
	const state = { revision: 7, children: ['old_1'], media: 0 };
	const blocks: Record<string, unknown>[] = [
		{ block_id: 't0', block_type: 2, text: { elements: [{ text_run: { content: 'Intro' } }] } },
		{ block_id: 'i1', block_type: 27, image: { token: '', width: 100, align: 2 } },
		{ block_id: 'l1', block_type: 12, children: ['i2'], bullet: { elements: [{ text_run: { content: 'item' } }] } },
		{ block_id: 'i2', block_type: 27, image: { token: '' }, parent_id: 'l1' },
		{ block_id: 't1', block_type: 2, text: { elements: [{ text_run: { content: 'tail' } }] } },
	];
	const converted = {
		first_level_block_ids: ['t0', 'i1', 'l1', 't1'],
		blocks: options.images === 1 ? blocks.filter((block) => block.block_id !== 'i2') : blocks,
		block_id_to_image_urls: options.sources ?? [
			{ block_id: 'i1', image_url: 'attachments/a.png' },
			{ block_id: 'i2', image_url: 'b.png' },
		],
	};
	if (options.images === 1)
		converted.blocks = converted.blocks.map((b) => (b.block_id === 'l1' ? { ...b, children: [] } : b));
	const answers: Record<string, Answer> = {
		'POST docx/v1/documents/blocks/convert': () => converted,
		[`GET ${PATH}`]: () => ({ document: { document_id: DOC, revision_id: state.revision, title: 'Plan' } }),
		[`GET ${PATH}/blocks/${DOC}`]: () => ({ block: { block_id: DOC, children: [...state.children] } }),
		[DESCENDANT]: (seen) => {
			const body = seen.body as { children_id: string[]; descendants: { block_id: string }[] };
			const relations = body.descendants.map((block) => ({
				temporary_block_id: block.block_id,
				block_id: `new_${block.block_id}`,
			}));
			state.children.push(...body.children_id.map((id) => `new_${id}`));
			return { document_revision_id: ++state.revision, block_id_relations: relations };
		},
		[DELETE]: (seen) => {
			const { start_index, end_index } = seen.body as { start_index: number; end_index: number };
			state.children.splice(start_index, end_index - start_index);
			return { document_revision_id: ++state.revision };
		},
		[UPLOAD]: () => ({ file_token: `boxcnMedia${++state.media}` }),
		[replace('new_i1')]: () => ({ block: { block_id: 'new_i1' }, document_revision_id: ++state.revision }),
		[replace('new_i2')]: () => ({ block: { block_id: 'new_i2' }, document_revision_id: ++state.revision }),
	};
	return { routes: answers, state, converted };
}

const calls = (seen: readonly Seen[]) => seen.map((entry) => `${entry.method} ${entry.path}`);
const writes = (seen: readonly Seen[]) =>
	seen.filter((entry) => entry.method !== 'GET' && !entry.path.endsWith('/convert'));

/** Run `docs write` against a harness kept open, so the requests of a failed run can be inspected. */
async function write(
	disk: ReturnType<typeof files>,
	answers: Record<string, Answer>,
	options: Record<string, unknown> = { markdown: '@notes/plan.md', yes: true },
	identity?: 'user',
) {
	const test = routeHarness(answers);
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', {
			readOnly: false,
			...(identity ? { identity } : {}),
		});
		const ctx = cliContext([DOC], options as never, { ...disk.context, ...(identity ? { identity } : {}) });
		const run = await command('docs', 'write').prepare(ctx);
		return await run(client, {}).then(
			(result) => ({ result: result as Record<string, unknown>, error: undefined, ...test }),
			(error: Error) => ({ result: undefined, error, ...test }),
		);
	} finally {
		await test.runtime.close();
	}
}

describe('Feishu docs write with local images', () => {
	it('writes the blocks with empty images, then uploads each image into its block and sets it, in order', async () => {
		const local = files();
		const { routes: answers } = routes();
		const { result, seen } = await write(local, answers, { markdown: '@notes/plan.md', yes: true }, 'user');
		expect(calls(seen)).toEqual([
			'POST docx/v1/documents/blocks/convert',
			`GET ${PATH}`,
			`GET ${PATH}/blocks/${DOC}`,
			DESCENDANT,
			UPLOAD,
			replace('new_i1'),
			UPLOAD,
			replace('new_i2'),
		]);
		// The image blocks are written empty: the create API refuses a token, and the converted width and align go.
		const descendants = (seen[3]!.body as { descendants: Record<string, unknown>[] }).descendants;
		expect(descendants.filter((block) => block.block_type === 27)).toEqual([
			{ block_id: 'i1', block_type: 27, image: {} },
			{ block_id: 'i2', block_type: 27, image: {} },
		]);
		// Each upload names its real image block and routes to the document; the content is the local file.
		expect(seen[4]!.form).toEqual({
			file_name: 'a.png',
			parent_type: 'docx_image',
			parent_node: 'new_i1',
			size: '3',
			extra: `{"drive_route_token":"${DOC}"}`,
			file: '<3 bytes>',
		});
		expect(seen[6]!.form).toMatchObject({ file_name: 'b.png', parent_node: 'new_i2', size: '5', file: '<5 bytes>' });
		// replace_image at the latest revision, with the token the upload returned.
		expect([seen[5]!.query, seen[5]!.body]).toEqual([
			{ document_revision_id: '-1' },
			{ replace_image: { token: 'boxcnMedia1' } },
		]);
		expect(seen[7]!.body).toEqual({ replace_image: { token: 'boxcnMedia2' } });
		// One account for every read, batch, upload and replace.
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		expect(result).toMatchObject({
			document_revision_id: 10,
			steps: [
				{
					tool: 'createDocxBlockDescendants',
					produced: { revision: '8', image_block_1: 'new_i1', image_block_2: 'new_i2' },
				},
				{ tool: 'uploadDocxImage', produced: { image_1: 'boxcnMedia1' } },
				{ tool: 'replaceDocxImage', produced: { revision: '9' } },
				{ tool: 'uploadDocxImage', produced: { image_2: 'boxcnMedia2' } },
				{ tool: 'replaceDocxImage', produced: { revision: '10' } },
			],
		});
		// Every image was read once, right before its upload.
		expect(local.reads.mock.calls.map(([path]) => path)).toEqual([
			'/work/notes/attachments/a.png',
			'/work/notes/b.png',
		]);
	});

	it('uploads after an overwrite deleted the previous blocks, and keys each replace with --idempotency-key', async () => {
		const { routes: answers } = routes();
		const { seen } = await write(files(), answers, {
			markdown: '@notes/plan.md',
			mode: 'overwrite',
			yes: true,
			'confirm-high-risk': true,
			'idempotency-key': 'k1',
		});
		expect(calls(seen).slice(3)).toEqual([
			DESCENDANT,
			`GET ${PATH}`,
			`GET ${PATH}/blocks/${DOC}`,
			DELETE,
			UPLOAD,
			replace('new_i1'),
			UPLOAD,
			replace('new_i2'),
		]);
		expect(seen.find((entry) => entry.path.endsWith('/new_i2'))!.query.client_token).toBe(
			await feishuDocxClientToken({ documentId: DOC, key: 'k1\nimage', batch: 2 }),
		);
	});

	it('reports the document as written and names the empty image blocks when an image step fails', async () => {
		const failing = (route: string, answer: () => unknown) => {
			const { routes: answers } = routes();
			let calls = 0;
			const original = answers[route]!;
			answers[route] = (seen, init) => (++calls === 1 ? answer() : original(seen, init));
			return answers;
		};
		const rejected = await write(
			files(),
			failing(UPLOAD, () => Response.json({ code: 1061002, msg: 'private text' })),
		);
		expect(rejected.error?.message).toMatch(
			/^Feishu docs write failed at step 2 of 5 \(upload image 1 of 2\): [^;]+; wrote batches 1\.\.1 of 1 to document doc_1; 0 of 2 image\(s\) are in place and 2 are not \(empty image block\(s\) new_i1, new_i2\); insert them in Feishu \(a rerun writes the whole content again\)$/u,
		);
		expect(rejected.error?.message).not.toContain('private text');
		expect(rejected.seen.filter((entry) => entry.method === 'PATCH')).toEqual([]);
		const lost = await write(
			files(),
			failing(replace('new_i2'), () => {
				throw new Error('socket hang up');
			}),
		);
		expect(lost.error?.message).toMatch(
			/could not confirm step 5 of 5 \(place image 2 of 2\): .+; it may have been applied, check before rerunning; wrote batches 1\.\.1 of 1 to document doc_1; 1 of 2 image\(s\) are in place and 1 are not \(empty image block\(s\) new_i2\); whether image 2 was placed is unknown; insert them in Feishu/u,
		);
		const upload = await write(
			files(),
			failing(UPLOAD, () => {
				throw new Error('socket hang up');
			}),
		);
		expect(upload.error?.message).toContain('; image 1 may have been uploaded;');
		// A batch that fails leaves no image uploaded, and says so.
		const batch = await write(
			files(),
			failing(DESCENDANT, () => Response.json({ code: 1770001, msg: 'x' })),
		);
		expect(batch.error?.message).toMatch(
			/wrote none of 1 batches to document doc_1; rerunning will write the content again; none of the 2 image\(s\) were uploaded$/u,
		);
		expect(batch.seen.some((entry) => entry.path.endsWith('upload_all'))).toBe(false);
	});

	it('refuses before any write when the conversion does not hold exactly the local images, in their order', async () => {
		for (const [answers, message] of [
			[routes({ images: 1 }).routes, 'Feishu converted 1 image(s) but the Markdown lists 2 local image(s)'],
			[
				routes({
					sources: [
						{ block_id: 'i1', image_url: 'b.png' },
						{ block_id: 'i2', image_url: 'attachments/a.png' },
					],
				}).routes,
				'Feishu converted the Markdown images in another order or to other sources than they are written',
			],
		] as const) {
			const { error, seen } = await write(files(), answers);
			expect(error?.message).toContain(message);
			expect(writes(seen)).toEqual([]);
		}
		// A source written another way (encoded, ./) still matches.
		const relaxed = routes({
			sources: [
				{ block_id: 'i1', image_url: './attachments/a.png' },
				{ block_id: 'i2', image_url: 'b%2Epng' },
			],
		});
		expect((await write(files(), relaxed.routes)).error).toBeUndefined();
		// A batch that does not report an image block's real ID stops before any upload.
		const { routes: unrelated } = routes();
		const batch = unrelated[DESCENDANT]!;
		unrelated[DESCENDANT] = (seen, init) => ({
			...(batch(seen, init) as object),
			block_id_relations: [{ temporary_block_id: 't0', block_id: 'new_t0' }],
		});
		const missing = await write(files(), unrelated);
		expect(missing.error?.message).toContain(
			'(batch 1 of 1): the batch was written, but Feishu answered with an ambiguous block mapping (an image block left out)',
		);
		expect(missing.seen.some((entry) => entry.path.endsWith('upload_all'))).toBe(false);
	});

	it('refuses missing, empty, oversized and too many images before any request', async () => {
		const run = async (local: ReturnType<typeof files>, markdown = '@notes/plan.md') => {
			const test = routeHarness({});
			const ctx = cliContext([DOC], { markdown, yes: true }, local.context);
			const failure = await Promise.resolve()
				.then(() => command('docs', 'write').prepare(ctx))
				.catch((error: Error) => error);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
			return (failure as Error).message;
		};
		const gone = files();
		gone.state.delete('/work/notes/b.png');
		expect(await run(gone)).toBe('Image 2 was not found');
		const empty = files();
		empty.state.set('/work/notes/b.png', new Uint8Array());
		expect(await run(empty)).toBe('Image 2 is empty');
		const large = files();
		large.sizes.set('/work/notes/b.png', 20 * 1024 * 1024 + 1);
		expect(await run(large)).toBe('Image 2 is larger than 20 MiB');
		const many = files();
		many.state.set(
			'/work/notes/many.md',
			new TextEncoder().encode(Array.from({ length: 101 }, (_, n) => `![${n}](attachments/a.png)`).join('\n\n')),
		);
		expect(await run(many, '@notes/many.md')).toBe('The Markdown has 101 images; one write uploads at most 100');
		// Text and stdin resolve images from the working directory.
		const cwd = disk({ '/work/a.png': new Uint8Array([1]) });
		const test = routeHarness({});
		const ctx = cliContext([DOC], { markdown: '![a](a.png)', 'dry-run': true }, cwd.context);
		await expect((await command('docs', 'write').prepare(ctx))({} as never, {})).resolves.toMatchObject({
			images: { count: 1, bytes: 1 },
		});
		await test.runtime.close();
		// No host file access, no image upload.
		const bare = cliContext([DOC], { markdown: '![a](a.png)', yes: true });
		await expect(Promise.resolve().then(() => command('docs', 'write').prepare(bare))).rejects.toThrow(
			'Host does not support uploading local images',
		);
	});

	it('previews the image steps with the counted size, reading no image and sending nothing', async () => {
		const local = files();
		const { result, fetch } = await runCommand(
			'docs',
			'write',
			[DOC],
			{ markdown: '@notes/plan.md', 'dry-run': true },
			{},
			{ readOnly: true, context: local.context },
		);
		expect(result).toMatchObject({ dryRun: true, estimated: true, images: { count: 2, bytes: 8 } });
		const requests = (result as { requests: { method: string; path: string; body?: unknown }[] }).requests;
		expect(requests.map((request) => `${request.method} ${request.path.split('/').slice(-2).join('/')}`)).toEqual([
			'POST {block_id}/descendant',
			'POST medias/upload_all',
			'PATCH blocks/{block_id}',
			'POST medias/upload_all',
			'PATCH blocks/{block_id}',
		]);
		expect(local.reads).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('Feishu docs write image targets and block mappings', () => {
	it('uploads the file a CommonMark destination names, never a prefix of it', async () => {
		// `图(a.png` is a decoy: a parser that stopped at the first `)` would pick it.
		const local = disk({
			'/work/notes/plan.md': '![cover](图(a.png)/封面.jpg)\n\n![b](<my file (1).png>)',
			'/work/notes/图(a.png': new Uint8Array([9]),
			'/work/notes/图(a.png)/封面.jpg': new Uint8Array([1, 2, 3, 4]),
			'/work/notes/my file (1).png': new Uint8Array([5, 6]),
		});
		const { routes: answers } = routes({
			sources: [
				{ block_id: 'i1', image_url: '图(a.png)/封面.jpg' },
				{ block_id: 'i2', image_url: 'my file (1).png' },
			],
		});
		const { error, seen } = await write(local, answers);
		expect(error).toBeUndefined();
		const uploads = seen.filter((entry) => entry.path.endsWith('upload_all')).map((entry) => entry.form);
		expect(uploads).toMatchObject([
			{ file_name: '封面.jpg', size: '4', file: '<4 bytes>' },
			{ file_name: 'my file (1).png', size: '2', file: '<2 bytes>' },
		]);
		expect(local.reads.mock.calls.map(([path]) => path)).not.toContain('/work/notes/图(a.png');
	});

	it('refuses an image whose target is not exactly one destination, before any request', async () => {
		for (const markdown of [
			'![x](a.png "open)',
			'![x](<a.png)',
			'![x](a.png b.png)',
			'![x](a(b.png)',
			'![x](a&amp;b.png)',
		]) {
			const test = routeHarness({});
			const ctx = cliContext([DOC], { markdown, yes: true }, files().context);
			await expect(
				Promise.resolve().then(() => command('docs', 'write').prepare(ctx)),
				markdown,
			).rejects.toThrow('Image 1 has a target that cannot be read as exactly one path');
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		}
	});

	it('refuses a conversion that lists the sources of only some images, or another source', async () => {
		for (const [sources, message] of [
			[[{ block_id: 'i1', image_url: 'attachments/a.png' }], 'Feishu listed the sources of only some converted images'],
			[
				[
					{ block_id: 'i1', image_url: 'attachments/a.png' },
					{ block_id: 'i2', image_url: 'other.png' },
				],
				'to other sources than they are written',
			],
		] as const) {
			const { error, seen } = await write(files(), routes({ sources: [...sources] }).routes);
			expect(error?.message).toContain(message);
			expect(writes(seen)).toEqual([]);
		}
		// Without any listed source the order pairs them.
		const { error } = await write(files(), routes({ sources: [] }).routes);
		expect(error).toBeUndefined();
	});

	it('stops at a batch whose block mapping is ambiguous: no upload, no replace, the old blocks kept', async () => {
		const overwrite = { markdown: '@notes/plan.md', mode: 'overwrite', yes: true, 'confirm-high-risk': true };
		for (const [relations, what] of [
			// i1 listed twice: the first and the last entry name different blocks.
			[
				(ids: string[]) => [
					...ids.map((id) => ({ temporary_block_id: id, block_id: `new_${id}` })),
					{ temporary_block_id: 'i1', block_id: 'someone_elses_block' },
				],
				'a temporary block ID listed twice',
			],
			// Two temporary blocks given the same real block.
			[
				(ids: string[]) =>
					ids.map((id) => ({ temporary_block_id: id, block_id: id === 'i2' ? 'new_i1' : `new_${id}` })),
				'a block ID given twice',
			],
			[
				(ids: string[]) =>
					ids.filter((id) => id !== 'i2').map((id) => ({ temporary_block_id: id, block_id: `new_${id}` })),
				'an image block left out',
			],
		] as const) {
			const { routes: answers, state } = routes();
			answers[DESCENDANT] = (seen) => {
				const body = seen.body as { children_id: string[]; descendants: { block_id: string }[] };
				state.children.push(...body.children_id.map((id) => `new_${id}`));
				return {
					document_revision_id: ++state.revision,
					block_id_relations: relations(body.descendants.map((block) => block.block_id)),
				};
			};
			const { error, seen } = await write(files(), answers, overwrite);
			expect(error?.message).toContain(
				`(batch 1 of 1): the batch was written, but Feishu answered with an ambiguous block mapping (${what}), so nothing more was sent`,
			);
			expect(error?.message).toContain('the 1 previous block(s) were kept');
			expect(calls(seen).slice(-1)).toEqual([DESCENDANT]);
			expect(seen.some((entry) => entry.method === 'DELETE' || entry.method === 'PATCH')).toBe(false);
			expect(seen.some((entry) => entry.path.endsWith('upload_all'))).toBe(false);
		}
	});
});

describe('Feishu docs push with local images', () => {
	const pulled = '# Plan\n\nOld\n';
	const file = async (body: string) =>
		[
			'---',
			`feishu_doc_id: ${DOC}`,
			'feishu_doc_revision: "7"',
			`feishu_doc_digest: ${await feishuMarkdownDigest(pulled)}`,
			'---',
			'',
			body,
		].join('\n');
	/** A document at revision 7 with a paragraph and, optionally, an image block of its own. */
	function remote(image: boolean) {
		const { routes: answers, state } = routes();
		const blocks = [
			{ block_id: 'old_1', block_type: 2, parent_id: DOC, text: { elements: [{ text_run: { content: 'Old' } }] } },
			...(image ? [{ block_id: 'old_2', block_type: 27, parent_id: DOC, image: { token: 'boxcnRemote' } }] : []),
		];
		state.children = blocks.map((block) => block.block_id);
		answers[`GET ${PATH}/blocks`] = () => ({
			items: [{ block_id: DOC, block_type: 1, children: [...state.children], page: { elements: [] } }, ...blocks],
			has_more: false,
		});
		return answers;
	}
	const push = async (local: ReturnType<typeof disk>, answers: Record<string, Answer>, options: object = {}) =>
		runCommand('docs', 'push', ['notes/plan.md'], { yes: true, 'confirm-high-risk': true, ...options }, answers, {
			context: local.context,
			serviceConfig: { domain: 'feishu' },
		});

	it('uploads the edited body images relative to the file, after the old blocks are deleted', async () => {
		const local = files();
		local.state.set('/work/notes/plan.md', new TextEncoder().encode(await file(`# Plan\n\n${MARKDOWN}\n`)));
		const { result, seen } = await push(local, remote(false));
		expect(calls(seen).slice(-5)).toEqual([DELETE, UPLOAD, replace('new_i1'), UPLOAD, replace('new_i2')]);
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([TENANT]));
		expect(result).toMatchObject({ status: 'pushed', revision: 11, baseline: 'not-updated' });
	});

	it('takes an image the document already holds only with --drop-unsupported-elements, and reports it dropped', async () => {
		const local = files();
		local.state.set('/work/notes/plan.md', new TextEncoder().encode(await file(`# Plan\n\n${MARKDOWN}\n`)));
		const refused = await push(local, remote(true)).catch((error: Error) => error);
		expect((refused as Error).message).toBe(
			'1 block(s) the push would delete hold content Markdown cannot rebuild as it is (image x1); pass ' +
				'--drop-unsupported-elements to push anyway, nothing was written',
		);
		const { result } = await push(local, remote(true), { 'drop-unsupported-elements': true });
		expect(result).toMatchObject({
			status: 'pushed',
			droppedElements: { blocks: 1, kinds: { image: 1 } },
			dropped: '1 block(s) with content Markdown cannot rebuild as it is (image x1)',
		});
	});

	it('plans the uploads from the local file only', async () => {
		const local = files();
		local.state.set('/work/notes/plan.md', new TextEncoder().encode(await file(`# Plan\n\n${MARKDOWN}\n`)));
		const { result, fetch } = await runCommand(
			'docs',
			'push',
			['notes/plan.md'],
			{ 'dry-run': true },
			{},
			{ readOnly: true, context: local.context, serviceConfig: { domain: 'feishu' } },
		);
		expect(result).toMatchObject({
			status: 'planned',
			plan: [
				'check-revision',
				'check-blocks',
				'convert',
				'write-blocks',
				'delete-previous-blocks',
				'upload-images',
				'report-baseline',
			],
			images: { count: 2, bytes: 8 },
		});
		// The Markdown file is read; its images only opened for their size.
		expect(local.reads.mock.calls.map(([path]) => path)).toEqual(['/work/notes/plan.md']);
		expect(fetch).not.toHaveBeenCalled();
	});
});
