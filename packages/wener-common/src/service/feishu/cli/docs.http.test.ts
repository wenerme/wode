import { describe, expect, it, vi } from 'vitest';
import { feishuDocxClientToken } from '../docx-blocks';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** Docx writes end to end: CLI → tool client → runtime → provider → fake fetch. */
const converted = (count: number) => ({
	first_level_block_ids: Array.from({ length: count }, (_, index) => `tmp_${index}`),
	blocks: Array.from({ length: count }, (_, index) => ({
		block_id: `tmp_${index}`,
		block_type: 2,
		parent_id: '',
		text: { elements: [{ text_run: { content: `line ${index}` } }] },
	})),
});
const DOC = 'docx/v1/documents/doc_1';
const DESCENDANT = `POST ${DOC}/blocks/doc_1/descendant`;
const DELETE = `DELETE ${DOC}/blocks/doc_1/children/batch_delete`;

/**
 * A document at revision 7 holding `original`; each descendant write appends real blocks `new_N` and bumps
 * the revision. `latest` overrides what the latest page shows; `revision` overrides the latest revision.
 */
function writeRoutes(
	options: { blocks?: number; original?: string[]; latest?: () => string[]; revision?: () => number } = {},
) {
	const original = options.original ?? ['old_1', 'old_2'];
	const state = { revision: 7, children: [...original], created: 0, reads: 0 };
	const routes: Record<string, Answer> = {
		'POST docx/v1/documents/blocks/convert': () => converted(options.blocks ?? 3),
		// The read before writing sees revision 7; later reads may see someone else's edit.
		[`GET ${DOC}`]: () => ({
			document: {
				document_id: 'doc_1',
				revision_id: state.reads++ ? (options.revision?.() ?? state.revision) : state.revision,
			},
		}),
		[`GET ${DOC}/blocks/doc_1`]: (seen) => ({
			block: {
				block_id: 'doc_1',
				children: seen.query.document_revision_id === '7' ? original : (options.latest?.() ?? state.children),
			},
		}),
		[DESCENDANT]: (seen) => {
			const temporary = (seen.body as { children_id: string[] }).children_id;
			const relations = temporary.map((id) => ({ temporary_block_id: id, block_id: `new_${state.created++}` }));
			state.children.push(...relations.map((relation) => relation.block_id));
			return { document_revision_id: ++state.revision, block_id_relations: relations };
		},
		[DELETE]: (seen) => {
			const { start_index, end_index } = seen.body as { start_index: number; end_index: number };
			state.children.splice(start_index, end_index - start_index);
			return { document_revision_id: ++state.revision };
		},
		'POST docx/v1/documents': () => ({ document: { document_id: 'doc_new', revision_id: 1 } }),
		'POST docx/v1/documents/doc_new/blocks/doc_new/descendant': () => ({ document_revision_id: 2 }),
	};
	return { routes, state };
}
const writes = (seen: readonly Seen[]) =>
	seen.filter((entry) => entry.method !== 'GET' && !entry.path.endsWith('/convert'));
const highRisk = { yes: true, 'confirm-high-risk': true };
const overwrite = { markdown: 'x', mode: 'overwrite', ...highRisk };

/** Run against a harness kept open, so the requests of a failed run can be inspected. */
async function attempt(
	name: string,
	args: string[],
	options: Record<string, unknown>,
	routes: Record<string, Answer>,
	identity?: 'user',
) {
	const test = routeHarness(routes);
	const client = await createFeishuServiceToolClient(test.runtime, 'im', {
		readOnly: false,
		...(identity ? { identity } : {}),
	});
	const run = await command('docs', name).prepare(cliContext(args, options as never, identity ? { identity } : {}));
	const outcome = await run(client, {}).then(
		(result) => ({ result, error: undefined }),
		(error: Error) => ({ result: undefined, error }),
	);
	await test.runtime.close();
	return { ...outcome, seen: test.seen, test };
}

describe('Feishu docs write over HTTP', () => {
	it('converts on the server, then appends the batches in order at the chained revisions as one account', async () => {
		const markdown = '# Title\n\nbody';
		const { seen, result } = await runCommand(
			'docs',
			'write',
			['doc_1'],
			{ markdown, yes: true },
			writeRoutes({ blocks: 250 }).routes,
			{ identity: 'user' },
		);
		expect(seen.map((entry) => `${entry.method} ${entry.path}`)).toEqual([
			'POST docx/v1/documents/blocks/convert',
			`GET ${DOC}`,
			`GET ${DOC}/blocks/doc_1`,
			DESCENDANT,
			DESCENDANT,
		]);
		expect(seen[0]!.body).toEqual({ content_type: 'markdown', content: markdown });
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		const [first, second] = writes(seen) as [Seen, Seen];
		// No --idempotency-key: no client_token.
		expect(first.query).toEqual({ document_revision_id: '7' });
		expect(second.query).toEqual({ document_revision_id: '8' });
		const body = (entry: Seen) => entry.body as { children_id: string[]; descendants: object[]; index: number };
		// Appended at the end; whole subtrees per batch, read-only fields removed.
		expect([
			body(first).index,
			body(first).children_id.length,
			body(second).index,
			body(second).children_id.length,
		]).toEqual([-1, 200, -1, 50]);
		expect(body(first).descendants[0]).toEqual({
			block_id: 'tmp_0',
			block_type: 2,
			text: { elements: [{ text_run: { content: 'line 0' } }] },
		});
		expect(result).toMatchObject({
			document_revision_id: 9,
			steps: [{ produced: { revision: '8' } }, { produced: { revision: '9' } }],
		});
	});

	it('derives client tokens from the document, --idempotency-key and the batch, stable across reruns', async () => {
		const run = async (key: string, revision: number) => {
			const { routes } = writeRoutes({ blocks: 250 });
			routes[`GET ${DOC}`] = () => ({ document: { document_id: 'doc_1', revision_id: revision } });
			const { seen } = await runCommand(
				'docs',
				'write',
				['doc_1'],
				{ markdown: 'x', yes: true, 'idempotency-key': key },
				routes,
			);
			return writes(seen).map((entry) => entry.query.client_token);
		};
		const first = await run('release-42', 7);
		expect(first).toEqual(
			await Promise.all(
				[1, 2].map((batch) => feishuDocxClientToken({ documentId: 'doc_1', key: 'release-42', batch })),
			),
		);
		expect(first[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
		// The same key sends the same tokens even after the document moved on; another key does not.
		expect(await run('release-42', 9)).toEqual(first);
		expect((await run('release-43', 7))[0]).not.toBe(first[0]);
		await expect(
			runCommand('docs', 'write', ['doc_1'], { markdown: 'x', yes: true, 'idempotency-key': 'has space' }, {}),
		).rejects.toThrow('--idempotency-key must be 1 to 128 printable ASCII characters');
	});

	it('overwrites by writing first, checking the latest revision and blocks, and deleting at that revision', async () => {
		const { seen } = await runCommand('docs', 'write', ['doc_1'], overwrite, writeRoutes({ blocks: 3 }).routes);
		expect(seen.map((entry) => `${entry.method} ${entry.path} ${entry.query.document_revision_id ?? ''}`)).toEqual([
			'POST docx/v1/documents/blocks/convert ',
			`GET ${DOC} `,
			`GET ${DOC}/blocks/doc_1 7`,
			`${DESCENDANT} 7`,
			`GET ${DOC} `,
			`GET ${DOC}/blocks/doc_1 -1`,
			`${DELETE} 8`,
		]);
		expect(seen.at(-1)!.body).toEqual({ start_index: 0, end_index: 2 });
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([TENANT]));
	});

	it.each([
		['the latest revision moved on', { revision: () => 99 }],
		['a block was inserted', { latest: () => ['someone_else', 'old_1', 'old_2', 'new_0', 'new_1', 'new_2'] }],
		['the old blocks were reordered', { latest: () => ['old_2', 'old_1', 'new_0', 'new_1', 'new_2'] }],
		['a new block is missing', { latest: () => ['old_1', 'old_2', 'new_0', 'new_2'] }],
	] as const)('deletes nothing when %s after writing, and reports what needs cleanup', async (_name, change) => {
		const { routes } = writeRoutes({ blocks: 3, ...change });
		const { error, seen } = await attempt('write', ['doc_1'], overwrite, routes);
		expect(error?.message).toBe(
			'Feishu docs write failed at step 2 of 2 (delete the previous blocks): the document changed after the new ' +
				'blocks were written, so nothing was deleted; wrote batches 1..1 of 1 to document doc_1; the new content is ' +
				'in place and the 2 previous block(s) were kept, so the document needs manual cleanup (3 new top-level block(s))',
		);
		expect(seen.some((entry) => entry.method === 'DELETE')).toBe(false);
	});

	it('reports a rejected batch as not applied and an unconfirmed one as possibly applied', async () => {
		const failing = (answer: () => unknown) => {
			const { routes } = writeRoutes({ blocks: 450 });
			const write = routes[DESCENDANT]!;
			let calls = 0;
			routes[DESCENDANT] = (seen) => (++calls === 2 ? answer() : write(seen));
			return routes;
		};
		const rejected = await attempt(
			'write',
			['doc_1'],
			{ markdown: 'x', yes: true },
			failing(() => Response.json({ code: 1770001, msg: 'private upstream detail' })),
		);
		expect(rejected.error?.message).toMatch(
			/^Feishu docs write failed at step 2 of 3 \(batch 2 of 3\): [^;]+; wrote batches 1\.\.1 of 3 to document doc_1; rerunning will write the content again$/u,
		);
		expect(rejected.error?.message).not.toContain('private upstream detail');
		for (const answer of [
			() => {
				throw new Error('socket hang up with private detail');
			},
			() => Response.json({ code: 1770000, msg: 'x' }, { status: 503 }),
			() => ({ unexpected: true }),
		]) {
			const unknown = await attempt(
				'write',
				['doc_1'],
				{ markdown: 'x', yes: true, 'idempotency-key': 'k1' },
				failing(answer),
			);
			expect(unknown.error?.message).toMatch(
				/^Feishu docs write could not confirm step 2 of 3 \(batch 2 of 3\): [^;]+; it may have been applied, check before rerunning; wrote batches 1\.\.1 of 3 to document doc_1; rerunning with the same --idempotency-key skips the batches already written$/u,
			);
			expect(unknown.error?.message).not.toContain('private detail');
			expect(writes(unknown.seen)).toHaveLength(2);
		}
	});

	it('reports an unconfirmed deletion and an unconfirmed creation as unknown', async () => {
		const { routes } = writeRoutes({ blocks: 3 });
		routes[DELETE] = () => {
			throw new Error('network');
		};
		const deletion = await attempt('write', ['doc_1'], overwrite, routes);
		expect(deletion.error?.message).toMatch(
			/could not confirm step 2 of 2 \(delete the previous blocks\): .+; it may have been applied, check before rerunning; wrote batches 1\.\.1 of 1 to document doc_1; whether the 2 previous block\(s\) were deleted is unknown, check the document$/u,
		);
		const create = writeRoutes().routes;
		create['POST docx/v1/documents'] = () => {
			throw new Error('network');
		};
		const created = await attempt('create', [], { title: 'T', markdown: 'x', yes: true }, create);
		expect(created.error?.message).toMatch(
			/could not confirm step 1 of 2 \(create the document\): .+; whether the document was created is unknown; rerunning may create another document$/u,
		);
		expect(created.seen.filter((entry) => entry.path.endsWith('/descendant'))).toEqual([]);
	});

	it('binds every read and batch to the account that started; a switched grant stops the next batch', async () => {
		const probe = routeHarness({});
		let current = await probe.store.load();
		await probe.runtime.close();
		const { routes } = writeRoutes({ blocks: 250 });
		const post = routes[DESCENDANT]!;
		routes[DESCENDANT] = (seen: Seen) => {
			current = { ...current, accessToken: 'u-other', openId: 'ou_other' };
			return post(seen);
		};
		const harness = routeHarness(routes);
		harness.store.load.mockImplementation(async () => current);
		const client = await createFeishuServiceToolClient(harness.runtime, 'im', { readOnly: false, identity: 'user' });
		const run = await command('docs', 'write').prepare(
			cliContext(['doc_1'], { markdown: 'x', yes: true }, { identity: 'user' }),
		);
		await expect(run(client, {})).rejects.toThrow(
			'failed at step 2 of 2 (batch 2 of 2): Feishu caller does not match the bound principal; wrote batches 1..1 of 2',
		);
		expect(writes(harness.seen)).toHaveLength(1);
		await harness.runtime.close();
	});

	it('creates a document and writes the converted Markdown into it, converting before anything is created', async () => {
		const { seen, result } = await runCommand(
			'docs',
			'create',
			[],
			{ title: 'Notes', folder: 'fld_1', markdown: '# Notes', yes: true },
			writeRoutes({ blocks: 2 }).routes,
		);
		expect(seen.map((entry) => `${entry.method} ${entry.path}`)).toEqual([
			'POST docx/v1/documents/blocks/convert',
			'POST docx/v1/documents',
			'POST docx/v1/documents/doc_new/blocks/doc_new/descendant',
		]);
		expect(seen[1]!.body).toEqual({ title: 'Notes', folder_token: 'fld_1' });
		expect(seen[2]!.query).toEqual({ document_revision_id: '1' });
		expect(result).toMatchObject({
			steps: [{ produced: { document_id: 'doc_new' } }, { produced: { revision: '2' } }],
		});
		const plain = await runCommand('docs', 'create', [], { title: 'Plain', yes: true }, writeRoutes().routes);
		expect(plain.seen.map((entry) => entry.path)).toEqual(['docx/v1/documents']);
		expect(plain.result).toEqual({ document: { document_id: 'doc_new', revision_id: 1 } });
	});

	it('names the created document when its first batch is rejected', async () => {
		const { routes } = writeRoutes();
		routes['POST docx/v1/documents/doc_new/blocks/doc_new/descendant'] = () =>
			Response.json({ code: 1770006, msg: 'x' });
		const { error } = await attempt('create', [], { title: 'T', markdown: 'x', yes: true }, routes);
		expect(error?.message).toMatch(
			/\(batch 1 of 1\): [^;]+; created document doc_new; wrote none of 1 batches; rerunning will create another document$/u,
		);
	});

	const remote = 'Image 1 is a remote or data: URL; docs writes upload local image files only';
	const reference = 'Image 1 is a reference image (![alt][ref]); write it inline as ![](path) to upload it';
	it.each([
		['an inline remote image', '![chart](https://x.test/c.png)', remote],
		['a reference image', '![a][r]\n\n[r]: https://example.test/a.png', reference],
		['a collapsed reference image', '![logo][]\n\n[logo]: https://example.test/a.png', reference],
		['a shortcut reference image', '![Logo]\n\n[logo]: https://example.test/a.png', reference],
		// A reference image is refused even with a local file: its definition is read elsewhere in the text.
		['a reference local image', '![x][p]\n\n[p]: a.png extra\n[p]: b.png', reference],
		['a data: image', '![x](data:image/png;base64,AAAA)', remote],
		['an HTML image', '<p><img src="https://example.test/a.png"></p>', 'Image 1 is HTML (<img>)'],
		['an absolute path', '![x](/tmp/a.png)', 'Image 1 must be a path relative to the Markdown file'],
		['a file that is not an image', '![x](notes.txt)', 'Image 1 is not a png, jpeg, gif, webp, bmp, svg or tiff file'],
	])('refuses %s before any request', async (_name, markdown, message) => {
		const { routes } = writeRoutes();
		const test = routeHarness(routes);
		const ctx = cliContext(['doc_1'], { markdown: `a\n\n${markdown}\n\n\`\`\`\n![code](x)\n\`\`\``, yes: true });
		await expect(Promise.resolve().then(() => command('docs', 'write').prepare(ctx))).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		// docs create does not upload images at all: it points to docs write.
		const create = cliContext([], { title: 'T', markdown: `a\n\n${markdown}`, yes: true });
		await expect(Promise.resolve().then(() => command('docs', 'create').prepare(create))).rejects.toThrow(
			'docs create cannot upload Markdown images (1); create the document, then add the Markdown with docs write',
		);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('refuses converted images and an incomplete conversion before any write', async () => {
		for (const [converted, message] of [
			[
				{ first_level_block_ids: ['i'], blocks: [{ block_id: 'i', block_type: 27, image: {} }] },
				'Feishu converted 1 image(s) but the Markdown lists 0 local image(s); nothing was written',
			],
			// As the conversion returns Markdown images: image blocks with an empty token, and their sources.
			[
				{
					first_level_block_ids: ['t', 'i1', 'i2'],
					blocks: [
						{ block_id: 't', block_type: 2, text: { elements: [] } },
						{ block_id: 'i1', block_type: 27, image: { token: '' } },
						{ block_id: 'i2', block_type: 27, image: { token: '' } },
					],
					block_id_to_image_urls: [
						{ block_id: 'i1', image_url: 'https://example.test/a.png' },
						{ block_id: 'i2', image_url: './b.png' },
					],
				},
				'Feishu converted 2 image(s) but the Markdown lists 0 local image(s)',
			],
			[
				{
					first_level_block_ids: ['t'],
					blocks: [{ block_id: 't', block_type: 2 }],
					block_id_to_image_urls: [{ block_id: 'gone', image_url: 'https://example.test/a.png' }],
				},
				'Feishu listed images the conversion did not place in the document; nothing was written',
			],
			[
				{ first_level_block_ids: ['f'], blocks: [{ block_id: 'f', block_type: 23, file: {} }] },
				'1 converted block(s) that need an upload',
			],
			[
				{
					first_level_block_ids: ['a'],
					blocks: [
						{ block_id: 'a', block_type: 2 },
						{ block_id: 'orphan', block_type: 2 },
					],
				},
				'blocks outside the document tree',
			],
		] as const) {
			const { routes } = writeRoutes();
			routes['POST docx/v1/documents/blocks/convert'] = () => converted;
			const { error, seen } = await attempt('write', ['doc_1'], { markdown: 'x', yes: true }, routes);
			expect(error?.message).toContain(message);
			expect(writes(seen)).toEqual([]);
		}
	});
});

describe('Feishu docs write gates and previews', () => {
	it.each([
		['write', ['doc_1'], { markdown: '@notes.md', yes: true }, { readOnly: true }, 'read-only'],
		['write', ['doc_1'], { markdown: '@notes.md' }, {}, 'requires --yes'],
		['write', ['doc_1'], { markdown: '@notes.md', mode: 'overwrite', yes: true }, {}, '--confirm-high-risk'],
		['write', ['doc_1'], { markdown: '@notes.md', mode: 'replace', yes: true }, {}, '--mode must be one of'],
		['create', [], { title: 'T', markdown: '-' }, {}, 'requires --yes'],
		['create', [], { title: 'T', markdown: '-', yes: true }, { readOnly: true }, 'read-only'],
	] as const)('docs %s refuses before reading the Markdown (%#)', async (name, args, options, extra, message) => {
		const ctx = cliContext([...args], options, extra);
		await expect(Promise.resolve().then(() => command('docs', name).prepare(ctx))).rejects.toThrow(message);
		expect(ctx.readText).not.toHaveBeenCalled();
	});

	it('previews an overwrite from a local estimate on a read-only service, with no request or credential', async () => {
		const { result, fetch, getEnv, store } = await runCommand(
			'docs',
			'write',
			['doc_private'],
			{ markdown: '# T', mode: 'overwrite', 'dry-run': true, 'idempotency-key': 'k1' },
			{},
			{ readOnly: true },
		);
		expect(result).toEqual({
			dryRun: true,
			estimated: true,
			batches: 1,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/descendant',
					query: { document_revision_id: '<redacted>', client_token: '<redacted>' },
					body: { children_id: '<redacted>', descendants: '<redacted>', index: '<redacted>' },
				},
				{
					method: 'DELETE',
					path: '/open-apis/docx/v1/documents/{document_id}/blocks/{block_id}/children/batch_delete',
					query: { document_revision_id: '<redacted>', client_token: '<redacted>' },
					body: { start_index: '<redacted>', end_index: '<redacted>' },
					uses: ['revision from step 1'],
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
	});

	it('refuses Markdown images in a preview too', async () => {
		await expect(
			runCommand(
				'docs',
				'write',
				['doc_x'],
				{ markdown: '![a][r]\n\n[r]: https://example.test/a.png', 'dry-run': true },
				{},
				{ readOnly: true },
			),
		).rejects.toThrow('Image 1 is a reference image');
	});

	it('previews a create with Markdown as the create and the estimated batches', async () => {
		const table = ['| a | b |', '| - | - |', ...Array.from({ length: 60 }, () => '| 1 | 2 |')].join('\n');
		const { result, fetch } = await runCommand(
			'docs',
			'create',
			[],
			{ title: 'T', markdown: `# T\n\n${table}\n\ntext`, 'dry-run': true },
			{},
			{ readOnly: true },
		);
		// 1 heading, a 61x2 table (1 + 244 blocks) and a paragraph: three batches of at most 200 per subtree group.
		expect(result).toMatchObject({ dryRun: true, estimated: true, batches: 3 });
		const requests = (result as { requests: { path: string; uses?: string[] }[] }).requests;
		expect(requests.map((request) => request.path.split('/').at(-1))).toEqual([
			'documents',
			'descendant',
			'descendant',
			'descendant',
		]);
		expect(requests[1]!.uses).toEqual(['document_id from step 1', 'revision from step 1']);
		expect(requests[2]!.uses).toEqual(['document_id from step 1', 'revision from step 2']);
		expect(fetch).not.toHaveBeenCalled();
		vi.restoreAllMocks();
	});
});
