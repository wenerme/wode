import { posix } from 'node:path';
import { feishuMarkdownDigest, readFeishuMarkdown } from '@wener/client/feishu/docs/markdown';
import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type {
	ServiceCliInputContext,
	ServiceCliOpenBytesOptions,
	ServiceCliPaths,
	ServiceCliWriteOptions,
} from '../../cli/ServiceCliDefinition';
import { feishuDocxClientToken } from '../docx-blocks';
import { createFeishuServiceToolClient } from './client';
import { FeishuUnfinalizedError } from './command';
import { type Answer, cliContext, command, routeHarness, type Seen, TENANT, USER } from './routes.fixture';

/** `docs push` over a fake fetch and an in-memory folder `/work`. */
const DOC = 'doxcnPushPushPushPushA';
const OTHER = 'doxcnOtherOtherOtherAB';
const WIKI = 'wikcnPushPushPushPushA';
const PATH = `docx/v1/documents/${DOC}`;
const DESCENDANT = `POST ${PATH}/blocks/${DOC}/descendant`;
const DELETE = `DELETE ${PATH}/blocks/${DOC}/children/batch_delete`;
const CONVERT = 'POST docx/v1/documents/blocks/convert';
const PULLED = '# Plan\n\nOld body\n';

const text = (id: string, content: string, extra: object = {}) => ({
	block_id: id,
	block_type: 2,
	parent_id: DOC,
	text: { elements: [{ text_run: { content } }] },
	...extra,
});

/**
 * A document at revision 7 titled "Plan" with two paragraphs. A conversion makes one paragraph block per Markdown
 * paragraph; each batch appends real blocks `new_N` and bumps the revision, as does a deletion. A batch with a
 * `client_token` seen before is answered from the cache and applies nothing, as Feishu's idempotent replay.
 */
function feishu(options: { blocks?: Record<string, unknown>[] } = {}) {
	const blocks = options.blocks ?? [text('b1', 'Plan'), text('b2', 'Old body')];
	const state = {
		revision: 7,
		title: 'Plan',
		// The page holds the top-level blocks; nested ones name their parent.
		children: blocks.filter((block) => block.parent_id === DOC).map((block) => block.block_id as string),
		created: 0,
		tokens: new Map<string, unknown>(),
		converted: [] as string[],
	};
	const routes: Record<string, Answer> = {
		[`GET ${PATH}`]: () => ({ document: { document_id: DOC, revision_id: state.revision, title: state.title } }),
		[`GET ${PATH}/blocks`]: () => ({
			items: [{ block_id: DOC, block_type: 1, children: [...state.children], page: { elements: [] } }, ...blocks],
			has_more: false,
		}),
		[`GET ${PATH}/blocks/${DOC}`]: () => ({ block: { block_id: DOC, children: [...state.children] } }),
		[CONVERT]: (seen) => {
			const content = (seen.body as { content: string }).content;
			state.converted.push(content);
			const paragraphs = content.split(/\n{2,}/u).filter(Boolean);
			return {
				first_level_block_ids: paragraphs.map((_, index) => `tmp_${index}`),
				blocks: paragraphs.map((paragraph, index) => ({ ...text(`tmp_${index}`, paragraph), parent_id: '' })),
			};
		},
		[DESCENDANT]: (seen) => {
			const token = seen.query.client_token;
			if (token && state.tokens.has(token)) return state.tokens.get(token);
			const temporary = (seen.body as { children_id: string[] }).children_id;
			const relations = temporary.map((id) => ({ temporary_block_id: id, block_id: `new_${state.created++}` }));
			state.children.push(...relations.map((relation) => relation.block_id));
			const answer = { document_revision_id: ++state.revision, block_id_relations: relations };
			if (token) state.tokens.set(token, answer);
			return answer;
		},
		[DELETE]: (seen) => {
			const { start_index, end_index } = seen.body as { start_index: number; end_index: number };
			state.children.splice(start_index, end_index - start_index);
			return { document_revision_id: ++state.revision };
		},
		'GET wiki/v2/spaces/get_node': () => ({ node: { obj_token: DOC, obj_type: 'docx', title: 'Plan' } }),
	};
	return { routes, state };
}

/** An in-memory folder: text files by path, and links an open without following refuses (and a replace too). */
function disk(files: Record<string, string>) {
	const state = new Map(Object.entries(files));
	const links = new Set<string>();
	const paths: ServiceCliPaths = {
		resolve: (path) => posix.resolve('/work', path),
		join: (folder, name) => posix.join(folder, name),
		dirname: (path) => posix.dirname(path),
		relative: (from, to) => posix.relative(from, to),
		directory: async (path) => posix.resolve('/work', path),
		file: async (path) => posix.resolve('/work', path),
	};
	const openBytes = vi.fn(async (value: string, options?: ServiceCliOpenBytesOptions) => {
		const path = value.slice(1);
		if (links.has(path) && options?.noFollow) throw new CliUsageError('Input is a link');
		const content = state.get(path);
		if (content === undefined) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
		const data = new TextEncoder().encode(content);
		return {
			size: data.byteLength,
			read: async (offset: number, length: number) => data.subarray(offset, offset + length),
			stat: async () => ({ size: data.byteLength }),
			close: async () => undefined,
		};
	});
	const writeBytes = vi.fn(async (path: string, content: Uint8Array, _options?: ServiceCliWriteOptions) => {
		if (links.has(path)) throw new CliUsageError('Output path is a link or not a regular file');
		state.set(path, new TextDecoder().decode(content));
	});
	const context: Partial<ServiceCliInputContext> = { openBytes, writeBytes, paths };
	return { state, links, context, openBytes, writeBytes };
}

/** A file as `docs pull` leaves it: baseline revision 7 and the digest of `pulled`, with `body` as it is now. */
async function file(body: string, options: { pulled?: string; extra?: string; revision?: string } = {}) {
	const digest = await feishuMarkdownDigest(options.pulled ?? PULLED);
	return [
		'---',
		'title: Plan',
		'tags:',
		'  - a',
		`feishu_doc_id: ${DOC}`,
		`feishu_doc_revision: "${options.revision ?? '7'}"`,
		`feishu_doc_digest: ${digest}`,
		...(options.extra ? [options.extra] : []),
		'---',
		'',
		body,
	].join('\n');
}

const confirm = { yes: true, 'confirm-high-risk': true };
const writes = (seen: readonly Seen[]) =>
	seen.filter((entry) => entry.method !== 'GET' && !entry.path.endsWith('/convert'));
const calls = (seen: readonly Seen[]) => seen.map((entry) => `${entry.method} ${entry.path}`);

/** Push `notes/plan.md` against a harness kept open, so the requests of a failed run can be inspected. */
async function push(
	files: ReturnType<typeof disk>,
	routes: Record<string, Answer>,
	options: Record<string, unknown> = confirm,
	setup: {
		readOnly?: boolean;
		identity?: 'user';
		signal?: AbortSignal;
		args?: string[];
		/** Called once a client call returned, before the flow sees its answer. */
		after?: (tool: string) => void;
	} = {},
) {
	const test = routeHarness(routes, { readOnly: setup.readOnly ?? false });
	try {
		const tools = await createFeishuServiceToolClient(test.runtime, 'im', {
			readOnly: setup.readOnly ?? false,
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		const after = setup.after;
		const client = after
			? new Proxy(tools, {
					get(target, name, receiver) {
						const value = Reflect.get(target, name, receiver);
						if (typeof value !== 'function' || typeof name !== 'string') return value;
						return async (...args: unknown[]) => {
							const answer = await value.apply(target, args);
							after(name);
							return answer;
						};
					},
				})
			: tools;
		const ctx = cliContext(setup.args ?? ['notes/plan.md'], options as never, {
			...files.context,
			readOnly: setup.readOnly ?? false,
			serviceConfig: { domain: 'feishu' },
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		const run = await command('docs', 'push').prepare(ctx);
		return await run(client, { signal: setup.signal }).then(
			(result) => ({ result: result as Record<string, unknown>, error: undefined, ...test }),
			(error: Error) => ({ result: undefined, error, ...test }),
		);
	} finally {
		await test.runtime.close();
	}
}
const many = (count: number) => Array.from({ length: count }, (_, index) => `line ${index}`).join('\n\n');

describe('Feishu docs push', () => {
	it('checks the baseline, overwrites without the title heading, and reports a new baseline without local writes', async () => {
		const edited = '# Plan\n\nNew body\n\nSecond line\n';
		const before = await file(edited);
		const files = disk({ '/work/notes/plan.md': before });
		delete files.context.writeBytes;
		const { routes, state } = feishu();
		const { result, seen } = await push(files, routes);
		expect(calls(seen)).toEqual([
			`GET ${PATH}`,
			`GET ${PATH}/blocks`,
			CONVERT,
			DESCENDANT,
			`GET ${PATH}`,
			`GET ${PATH}/blocks/${DOC}`,
			DELETE,
		]);
		// Blocks are read at the baseline revision; the first write is made at it too.
		expect(seen[1]!.query).toMatchObject({ document_revision_id: '7' });
		expect(state.converted).toEqual(['New body\n\nSecond line']);
		const digest = await feishuMarkdownDigest(edited);
		const token = await feishuDocxClientToken({
			documentId: DOC,
			key: `push\n7\n${await feishuMarkdownDigest('New body\n\nSecond line')}`,
			batch: 1,
		});
		expect(seen[3]!.query).toEqual({ document_revision_id: '7', client_token: token });
		expect(seen[6]!.query).toMatchObject({ document_revision_id: '8' });
		expect(seen[6]!.body).toEqual({ start_index: 0, end_index: 2 });
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([TENANT]));
		expect(result).toEqual({
			file: 'notes/plan.md',
			status: 'pushed',
			document: DOC,
			baseRevision: '7',
			revision: 9,
			localModified: true,
			batches: 1,
			replaced: 2,
			baseline: 'not-updated',
			digest,
			reason: expect.stringContaining(`feishu_doc_revision: "9" and feishu_doc_digest: ${digest}`),
			note: expect.stringContaining('does not refuse a write at a stale revision'),
		});
		expect(state.children).toEqual(['new_0', 'new_1']);
		expect(files.state.get('/work/notes/plan.md')).toBe(before);
		expect(files.openBytes).toHaveBeenCalledOnce();
		expect(command('docs', 'push').exitCode!(result)).toBe(0);
		// A retry before recording the baseline still fails closed.
		const again = await push(files, routes);
		expect(calls(again.seen)).toEqual([`GET ${PATH}`]);
		expect(again.error?.message).toContain('the file was pulled at revision 7');
		expect(files.writeBytes).not.toHaveBeenCalled();
	});

	it('writes nothing for a body unchanged since its pull, even one with images, and never converts it', async () => {
		const body = `${PULLED}\n![](attachments/boxcnImageImageImage.png)\n`;
		const files = disk({ '/work/notes/plan.md': await file(body, { pulled: body }) });
		const { result, seen } = await push(files, feishu().routes);
		expect(calls(seen)).toEqual([`GET ${PATH}`]);
		expect(result).toMatchObject({ status: 'unchanged', localModified: false });
		expect(files.writeBytes).not.toHaveBeenCalled();
	});

	it('reports an unchanged push in full, with the document a wiki link resolved to and the revision read', async () => {
		const docx = disk({ '/work/notes/plan.md': await file(PULLED, { pulled: PULLED }) });
		expect((await push(docx, feishu().routes)).result).toEqual({
			file: 'notes/plan.md',
			status: 'unchanged',
			document: DOC,
			baseRevision: '7',
			localModified: false,
			revision: 7,
		});
		const wiki = disk({
			'/work/notes/plan.md': await file(PULLED, {
				pulled: PULLED,
				extra: `feishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}`,
			}),
		});
		const resolved = await push(wiki, feishu().routes);
		expect(resolved.result).toEqual({
			file: 'notes/plan.md',
			status: 'unchanged',
			baseRevision: '7',
			localModified: false,
			document: DOC,
			revision: 7,
		});
		// The keys keep the order the output always had.
		expect(Object.keys(resolved.result as object)).toEqual([
			'file',
			'status',
			'baseRevision',
			'localModified',
			'document',
			'revision',
		]);
		expect(wiki.writeBytes).not.toHaveBeenCalled();
	});

	it('refuses a document that moved past the baseline revision, before anything is converted or written', async () => {
		for (const [body, hint] of [
			['# Plan\n\nMine\n', 'and both changed; compare with: woctl feishu docs diff <file>, nothing was written'],
			[PULLED, 'the file is unchanged, so pull it with: woctl feishu docs pull <file>'],
		] as const) {
			const files = disk({ '/work/notes/plan.md': await file(body) });
			const { routes, state } = feishu();
			state.revision = 9;
			const { error, seen } = await push(files, routes);
			expect(error?.message).toBe(
				`The document is at revision 9, but the file was pulled at revision 7${body === PULLED ? '; ' : ', '}${hint}`,
			);
			expect(calls(seen)).toEqual([`GET ${PATH}`]);
			expect(files.writeBytes).not.toHaveBeenCalled();
		}
	});

	it('refuses a file without a pull baseline, a comment-aware file and an unusable frontmatter before any request', async () => {
		const baseless = `---\nfeishu_doc_id: ${DOC}\n---\n\n# Plan\n`;
		for (const [content, message] of [
			[
				baseless,
				'The file has no pull baseline (feishu_doc_id, feishu_doc_revision and feishu_doc_digest); pull it first ' +
					'with: woctl feishu docs pull <file>',
			],
			// A wiki link without the document ID a pull records is no baseline either.
			[
				(await file('Body\n')).replace(`feishu_doc_id: ${DOC}`, `feishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}`),
				'The file has no pull baseline (feishu_doc_id, feishu_doc_revision and feishu_doc_digest)',
			],
			[
				await file('Body\n', { extra: 'feishu_comments: plan.comments.json' }),
				'pulled with comments by wode-feishu-cli',
			],
			[await file('Body\n', { extra: `feishu_doc_id: ${OTHER}` }), 'the frontmatter has feishu_doc_id more than once'],
			[
				await file('Body\n', { extra: 'feishu_doc_revision: "8"' }),
				'the frontmatter has feishu_doc_revision more than once',
			],
			[await file('Body\n', { revision: 'latest' }), 'feishu_doc_revision is not a document revision'],
			[`---\ntitle: x\n---\n\nBody\n`, 'Cannot push the file: it has no feishu_doc_id or feishu_doc_url'],
		] as const) {
			const files = disk({ '/work/notes/plan.md': content });
			const { error, seen } = await push(files, feishu().routes).catch((error: Error) => ({ error, seen: [] }));
			expect(error?.message).toContain(message);
			expect(seen).toEqual([]);
		}
		// The source file is opened without following a link.
		const linked = disk({ '/work/notes/plan.md': await file('Body\n') });
		linked.links.add('/work/notes/plan.md');
		await expect(push(linked, feishu().routes)).rejects.toThrow('Cannot read the Markdown file: Input is a link');
		await expect(push(disk({}), feishu().routes)).rejects.toThrow('The Markdown file does not exist');
		// One local file, never a link or several.
		for (const args of [[], ['a.md', 'b.md'], [`https://acme.feishu.cn/docx/${DOC}`]])
			await expect(push(disk({}), feishu().routes, confirm, { args })).rejects.toThrow(
				args.length === 1 ? 'docs push takes a local Markdown file' : 'Give one Markdown file to push',
			);
	});

	it('refuses a missing or remote image in an edited body, and an empty body, before any request', async () => {
		for (const [body, message] of [
			['# Plan\n\n![chart](attachments/chart.png)\n', 'Image 1 was not found'],
			['# Plan\n\n![chart](https://x.test/chart.png)\n', 'Image 1 is a remote or data: URL'],
			['\n', 'The body is empty; docs push does not clear a document'],
		] as const) {
			const files = disk({ '/work/notes/plan.md': await file(body) });
			await expect(push(files, feishu().routes)).rejects.toThrow(message);
		}
		// Only the title heading left: refused once the title is known, still before any write.
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n') });
		const { error, seen } = await push(files, feishu().routes);
		expect(error?.message).toBe('The body holds only the title heading; docs push does not clear a document');
		expect(writes(seen)).toEqual([]);
	});

	it('refuses to delete comment anchors unless --drop-comment-anchors, and blocks Markdown cannot rebuild', async () => {
		const anchored = [
			text('b1', 'Plan', { comment_ids: ['c1'] }),
			{
				...text('b2', 'x'),
				text: { elements: [{ text_run: { content: 'x', text_element_style: { comment_ids: ['c2'] } } }] },
			},
			text('b3', 'plain'),
		];
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const refused = await push(files, feishu({ blocks: anchored }).routes);
		expect(refused.error?.message).toBe(
			'2 block(s) the push would delete anchor comments, whose highlights would be lost (the comments stay); pass ' +
				'--drop-comment-anchors to push anyway, nothing was written',
		);
		expect(calls(refused.seen)).toEqual([`GET ${PATH}`, `GET ${PATH}/blocks`]);
		const dropped = await push(files, feishu({ blocks: anchored }).routes, {
			...confirm,
			'drop-comment-anchors': true,
		});
		expect(dropped.result).toMatchObject({
			status: 'pushed',
			droppedCommentAnchors: 2,
			dropped: '2 block(s) with comment anchors',
			replaced: 3,
		});
		expect(dropped.result).not.toHaveProperty('droppedElements');
		// The default table shows what was dropped next to the status.
		const table = command('docs', 'push').table!(dropped.result);
		expect(table.headers).toContain('dropped');
		expect(table.rows[0]![table.headers.indexOf('dropped')]).toBe('2 block(s) with comment anchors');
		// Images, tables, callouts and anything else Markdown does not convert back stop the push, flag or not.
		const lossy = [
			text('b1', 'Plan'),
			{ block_id: 'i1', block_type: 27, parent_id: DOC, image: { token: 'boxcnX' } },
			{
				block_id: 't1',
				block_type: 31,
				parent_id: DOC,
				children: ['c1'],
				table: { property: { row_size: 1, column_size: 1 } },
			},
			{ block_id: 'c1', block_type: 32, parent_id: 't1', children: [] },
			{ block_id: 'k1', block_type: 19, parent_id: DOC, callout: {} },
			{ block_id: 'z1', block_type: 777, parent_id: DOC },
		];
		const edited = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const blocked = await push(edited, feishu({ blocks: lossy }).routes, { ...confirm, 'drop-comment-anchors': true });
		expect(blocked.error?.message).toBe(
			'The document holds blocks a push cannot rebuild from Markdown (callout x1, table x1, table_cell x1, ' +
				'type 777 x1); edit it in Feishu instead, nothing was written',
		);
		expect(calls(blocked.seen)).toEqual([`GET ${PATH}`, `GET ${PATH}/blocks`]);
		expect(edited.writeBytes).not.toHaveBeenCalled();
	});

	it('rewrites relative links to local Markdown files through their frontmatter, reading only their start', async () => {
		const body = [
			'# Plan',
			'',
			'[Wiki](a.md) and [Doc](sub/b.md#part) and [None](c.md) and [Gone](missing.md)',
			'',
			'[Top](#top) [Web](https://example.test/a.md) [Abs](/abs.md) [Txt](notes.txt)',
			'',
			'```',
			'[Code](a.md)',
			'```',
			'',
		].join('\n');
		const files = disk({
			'/work/notes/plan.md': await file(body),
			'/work/notes/a.md': `---\nfeishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}\nfeishu_doc_id: ${OTHER}\n---\n\n# A\n`,
			'/work/notes/sub/b.md': `---\nfeishu_doc_id: ${OTHER}\n---\n\n# B\n${'x'.repeat(200_000)}`,
			'/work/notes/c.md': '# C without frontmatter\n',
		});
		const { routes, state } = feishu();
		const { result } = await push(files, routes);
		expect(state.converted[0]).toBe(
			[
				`[Wiki](https://acme.feishu.cn/wiki/${WIKI}) and [Doc](https://feishu.cn/docx/${OTHER}#part) and [None](c.md) and [Gone](missing.md)`,
				'',
				'[Top](#top) [Web](https://example.test/a.md) [Abs](/abs.md) [Txt](notes.txt)',
				'',
				'```',
				'[Code](a.md)',
				'```',
			].join('\n'),
		);
		expect(result).toMatchObject({ status: 'pushed', links: { rewritten: 2, kept: 2 } });
		// The linked files are read from their start only, without following... nothing: they are only read.
		const reads = files.openBytes.mock.calls.filter(([value]) => value !== '@/work/notes/plan.md');
		expect(reads.map(([value]) => value).sort()).toEqual([
			'@/work/notes/a.md',
			'@/work/notes/c.md',
			'@/work/notes/missing.md',
			'@/work/notes/sub/b.md',
		]);
		// The file itself keeps its relative links: only what is sent is rewritten.
		expect(files.state.get('/work/notes/plan.md')).toContain('[Wiki](a.md)');
	});

	it('resolves a wiki link online as the bound account, as a user too', async () => {
		const content = await file('# Plan\n\nNew\n', { extra: `feishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}` });
		const files = disk({ '/work/notes/plan.md': content });
		const { result, seen } = await push(files, feishu().routes, confirm, { identity: 'user' });
		expect(calls(seen)[0]).toBe('GET wiki/v2/spaces/get_node');
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		expect(result).toMatchObject({ status: 'pushed', document: DOC });
		expect(readFeishuMarkdown(files.state.get('/work/notes/plan.md')!).feishu).toMatchObject({
			feishu_doc_url: `https://acme.feishu.cn/wiki/${WIKI}`,
			feishu_doc_id: DOC,
			feishu_doc_revision: '7',
		});
	});

	it('refuses a wiki link that now leads to another document than the one pulled, before reading it', async () => {
		const content = await file('# Plan\n\nNew\n', { extra: `feishu_doc_url: https://acme.feishu.cn/wiki/${WIKI}` });
		for (const [node, message] of [
			// Another document at the same revision: only the ID tells them apart.
			[
				{ obj_token: OTHER, obj_type: 'docx', title: 'Plan' },
				'The wiki link now leads to another document than the one the file was pulled from; pull the file again, ' +
					'nothing was written',
			],
			[
				{ obj_token: 'shtcnSheetSheetSheetAB', obj_type: 'sheet', title: 'Plan' },
				'The wiki node no longer holds a docx document; pull the file again, nothing was written',
			],
		] as const) {
			const files = disk({ '/work/notes/plan.md': content });
			const { routes } = feishu();
			routes['GET wiki/v2/spaces/get_node'] = () => ({ node });
			routes[`GET docx/v1/documents/${OTHER}`] = () => ({
				document: { document_id: OTHER, revision_id: 7, title: 'Plan' },
			});
			const { error, seen } = await push(files, routes);
			expect(error?.message).toBe(message);
			expect(calls(seen)).toEqual(['GET wiki/v2/spaces/get_node']);
			expect(files.writeBytes).not.toHaveBeenCalled();
		}
	});

	it('refuses an incomplete block tree before any write: a missing, repeated, looping or stray block', async () => {
		const top = (id: string, children: string[] = []) => text(id, id, { children });
		const nested = (id: string, parent: string, children: string[] = []) => ({
			...text(id, id, { children }),
			parent_id: parent,
		});
		for (const blocks of [
			// b1 names a child the list does not hold, so its comments could not be checked.
			[top('b1', ['gone'])],
			// A child listed under two parents, and a block that names its ancestor.
			[top('b1', ['c1']), top('b2', ['c1']), nested('c1', 'b1')],
			[top('b1', ['c1']), nested('c1', 'b1', ['b1'])],
			// A block outside the page's tree.
			[top('b1'), nested('stray', 'nowhere')],
		]) {
			const listed = blocks.map((block) => ({ ...block, block_type: 12 }));
			const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
			const { error, seen } = await push(files, feishu({ blocks: listed }).routes, {
				...confirm,
				'drop-comment-anchors': true,
				'drop-unsupported-elements': true,
			});
			expect(error?.message).toBe(
				'Feishu returned an incomplete block tree (a child block missing, listed twice or in a loop), so what the ' +
					'push would delete cannot be checked; nothing was written',
			);
			expect(calls(seen)).toEqual([`GET ${PATH}`, `GET ${PATH}/blocks`]);
		}
		// A paragraph with nested blocks would lose them: docs pull writes only list and quote children.
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const paragraph = [top('b1', ['c1']), nested('c1', 'b1')];
		const { error } = await push(files, feishu({ blocks: paragraph }).routes);
		expect(error?.message).toBe(
			'The document holds blocks a push cannot rebuild from Markdown (text with nested blocks x1); edit it in ' +
				'Feishu instead, nothing was written',
		);
		// Nested list items are written, so they can be rebuilt.
		const list = [
			{ ...top('b1', ['c1']), block_type: 12 },
			{ ...nested('c1', 'b1'), block_type: 12 },
		];
		expect(
			(await push(disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') }), feishu({ blocks: list }).routes))
				.result,
		).toMatchObject({ status: 'pushed', replaced: 1 });
	});

	it('refuses inline content Markdown cannot rebuild unless --drop-unsupported-elements, and keeps what it can', async () => {
		const para = (id: string, elements: unknown[], type = 2) => ({
			block_id: id,
			block_type: type,
			parent_id: DOC,
			[type === 14 ? 'code' : 'text']: { elements },
		});
		const run = (content: string, style: object = {}) => ({ text_run: { content, text_element_style: style } });
		// What a round trip keeps: plain text, emphasis, strikethrough, inline code, a plain link; unset styles as false.
		const kept = [
			para('k1', [
				run('plain', { bold: false, italic: false, underline: false, strikethrough: false, inline_code: false }),
				run('bold', { bold: true, italic: true }),
				run('gone', { strikethrough: true, inline_code: true }),
				run('link', { link: { url: 'https%3A%2F%2Fexample.test%2F' } }),
				run('noted', { comment_ids: [] }),
			]),
			para('k2', [run('const x = 1')], 14),
		];
		const plain = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		expect((await push(plain, feishu({ blocks: kept }).routes)).result).toMatchObject({ status: 'pushed' });
		const lossy = [
			para('l1', [run('Due '), { reminder: { create_user_id: 'ou_1', expire_time: 1_800_000_000_000 } }]),
			para('l2', [{ mention_user: { user_id: 'ou_1' } }, { mention_doc: { token: OTHER, obj_type: 22, url: 'x' } }]),
			para('l3', [
				run('u', { underline: true }),
				run('c', { text_color: 3 }),
				run('l', { bold: true, link: { url: 'x' } }),
			]),
			para('l4', [run('x', { bold: true })], 14),
			para('l5', [{ equation: { content: 'E=mc^2' } }, { file: { file_token: 'boxcnF' } }, { inline_block: {} }, {}]),
			para('ok', [run('fine')]),
		];
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const refused = await push(files, feishu({ blocks: lossy }).routes, { ...confirm, 'drop-comment-anchors': true });
		expect(refused.error?.message).toBe(
			'5 block(s) the push would delete hold content Markdown cannot rebuild as it is (equation x1, file x1, formatted ' +
				'code text x1, formatted link x1, inline_block x1, mention_doc x1, mention_user x1, reminder x1, text color x1, ' +
				'underline x1, unknown element x1); pass --drop-unsupported-elements to push anyway, nothing was written',
		);
		expect(calls(refused.seen)).toEqual([`GET ${PATH}`, `GET ${PATH}/blocks`]);
		expect(files.writeBytes).not.toHaveBeenCalled();
		const dropped = await push(files, feishu({ blocks: lossy }).routes, {
			...confirm,
			'drop-unsupported-elements': true,
		});
		// The kinds and counts the refusal named, now as what was dropped.
		const kinds = {
			equation: 1,
			file: 1,
			'formatted code text': 1,
			'formatted link': 1,
			inline_block: 1,
			mention_doc: 1,
			mention_user: 1,
			reminder: 1,
			'text color': 1,
			underline: 1,
			'unknown element': 1,
		};
		const text =
			'5 block(s) with content Markdown cannot rebuild as it is (equation x1, file x1, formatted code text x1, ' +
			'formatted link x1, inline_block x1, mention_doc x1, mention_user x1, reminder x1, text color x1, underline x1, ' +
			'unknown element x1)';
		expect(dropped.result).toMatchObject({
			status: 'pushed',
			droppedElements: { blocks: 5, kinds },
			dropped: text,
			replaced: 6,
		});
		const table = command('docs', 'push').table!(dropped.result);
		expect(table.rows[0]![table.headers.indexOf('dropped')]).toBe(text);
		// Both flags at once: both are listed.
		const anchored = lossy.map((block, index) => (index ? block : { ...block, comment_ids: ['c1'] }));
		const both = await push(
			disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') }),
			feishu({ blocks: anchored }).routes,
			{
				...confirm,
				'drop-comment-anchors': true,
				'drop-unsupported-elements': true,
			},
		);
		expect(both.result).toMatchObject({
			droppedCommentAnchors: 1,
			dropped: `1 block(s) with comment anchors; ${text}`,
		});
	});

	it('stops when someone edits between batches, keeping the previous blocks and the old baseline', async () => {
		const before = await file(`# Plan\n\n${many(250)}\n`);
		// Feishu refuses the second batch at a stale revision (what a revision check should do; not verified live).
		const refusing = feishu();
		const write = refusing.routes[DESCENDANT]!;
		refusing.routes[DESCENDANT] = (seen, init) => {
			if (Number(seen.query.document_revision_id) !== refusing.state.revision)
				return Response.json({ code: 1770064, msg: 'private upstream text' });
			const answer = write(seen, init);
			refusing.state.revision++;
			return answer;
		};
		const files = disk({ '/work/notes/plan.md': before });
		const stale = await push(files, refusing.routes);
		expect(stale.error?.message).toMatch(
			/^Feishu docs push failed at step 2 of 3 \(batch 2 of 2\): [^;]+; wrote batches 1\.\.1 of 2 to document doxcnPushPushPushPushA; the previous blocks were kept; the file's baseline was not updated, so a rerun stops as a conflict; compare with docs diff and pull the file again before pushing$/u,
		);
		expect(stale.error?.message).not.toContain('private upstream text');
		// Feishu applies it anyway: the check before deleting sees the other edit and deletes nothing.
		const applying = feishu();
		const append = applying.routes[DESCENDANT]!;
		applying.routes[DESCENDANT] = (seen, init) => {
			const answer = append(seen, init);
			applying.state.revision++;
			return answer;
		};
		const changed = await push(disk({ '/work/notes/plan.md': before }), applying.routes);
		expect(changed.error?.message).toBe(
			'Feishu docs push failed at step 3 of 3 (delete the previous blocks): the document changed after the new ' +
				'blocks were written, so nothing was deleted; wrote batches 1..2 of 2 to document doxcnPushPushPushPushA; the ' +
				'new content is in place and the 2 previous block(s) were kept, so the document needs manual cleanup (250 new ' +
				"top-level block(s)); the file's baseline was not updated",
		);
		expect(changed.seen.some((entry) => entry.method === 'DELETE')).toBe(false);
		expect(files.state.get('/work/notes/plan.md')).toBe(before);
	});

	it('reports a write that timed out but landed as unknown, and a rerun never writes it twice', async () => {
		const before = await file(`# Plan\n\n${many(450)}\n`);
		const files = disk({ '/work/notes/plan.md': before });
		const { routes, state } = feishu();
		const write = routes[DESCENDANT]!;
		let calls2 = 0;
		routes[DESCENDANT] = (seen, init) => {
			const answer = write(seen, init);
			if (++calls2 === 2) throw new Error('socket hang up with private detail');
			return answer;
		};
		const first = await push(files, routes);
		expect(first.error?.message).toMatch(
			/^Feishu docs push could not confirm step 2 of 4 \(batch 2 of 3\): [^;]+; it may have been applied, check before rerunning; wrote batches 1\.\.1 of 3 to document doxcnPushPushPushPushA; the previous blocks were kept; the file's baseline was not updated, so a rerun stops as a conflict; compare with docs diff and pull the file again before pushing$/u,
		);
		expect(first.error?.message).not.toContain('private detail');
		expect(state.revision).toBe(9);
		expect(files.state.get('/work/notes/plan.md')).toBe(before);
		// The rerun finds the document past the baseline: a conflict, with nothing converted or written.
		const rerun = await push(files, routes);
		expect(rerun.error?.message).toContain('The document is at revision 9, but the file was pulled at revision 7');
		expect(writes(rerun.seen)).toEqual([]);
		expect(state.children).toHaveLength(2 + 400);
	});

	it('sends the same client tokens on a rerun of the same file, and others for another body', async () => {
		const tokens = async (body: string, reject: boolean) => {
			const { routes } = feishu();
			if (reject) routes[DESCENDANT] = () => Response.json({ code: 1770001, msg: 'x' });
			const { seen, error } = await push(disk({ '/work/notes/plan.md': await file(body) }), routes);
			return {
				tokens: writes(seen)
					.filter((entry) => entry.method === 'POST')
					.map((entry) => entry.query.client_token),
				error,
			};
		};
		// A batch refused before it applied leaves the document at the baseline, so the push can run again.
		const refused = await tokens(`# Plan\n\n${many(250)}\n`, true);
		expect(refused.error?.message).toMatch(
			/\(batch 1 of 2\): [^;]+; wrote none of 2 batches to document doxcnPushPushPushPushA; the previous blocks were kept; nothing was written and the file is unchanged, so the push can be run again$/u,
		);
		const rerun = await tokens(`# Plan\n\n${many(250)}\n`, false);
		expect(rerun.tokens[0]).toBe(refused.tokens[0]);
		expect(rerun.tokens).toHaveLength(2);
		expect(new Set(rerun.tokens).size).toBe(2);
		expect((await tokens(`# Plan\n\n${many(251)}\n`, false)).tokens[0]).not.toBe(refused.tokens[0]);
	});

	it('preserves an edit made as the final remote write completes and reports the snapshot digest', async () => {
		const edited = '# Plan\n\nNew\n';
		const digest = await feishuMarkdownDigest(edited);
		const path = '/work/notes/plan.md';
		const before = await file(edited);
		const after = `${before}\nMore\n`;
		const files = disk({ [path]: before });
		const { routes, state } = feishu();
		const { result } = await push(files, routes, confirm, {
			after: (tool) => {
				if (tool === 'deleteDocxBlockChildren') files.state.set(path, after);
			},
		});
		expect(state.converted).toEqual(['New']);
		expect(result).toMatchObject({ status: 'pushed', revision: 9, baseline: 'not-updated', digest });
		expect(files.openBytes).toHaveBeenCalledOnce();
		expect(files.writeBytes).not.toHaveBeenCalled();
		expect(files.state.get(path)).toBe(after);
	});

	it('does not record the baseline once cancelled after the writes, and says Feishu holds the body', async () => {
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const controller = new AbortController();
		const { error } = await push(files, feishu().routes, confirm, {
			signal: controller.signal,
			after: (tool) => {
				if (tool === 'deleteDocxBlockChildren') controller.abort(new Error('stopped'));
			},
		});
		expect(error).toBeInstanceOf(FeishuUnfinalizedError);
		expect(error).toMatchObject({
			message: expect.stringContaining(
				'Feishu now holds the pushed body at revision 9; the source file was not changed (the command was cancelled)',
			),
			report: { status: 'partial', revision: 9, baseline: 'not-updated' },
		});
		expect(files.writeBytes).not.toHaveBeenCalled();
		// Cancelled during the last write: the cancellation itself, and still no local write.
		const during = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const stop = new AbortController();
		const { routes } = feishu();
		const remove = routes[DELETE]!;
		routes[DELETE] = (seen, init) => {
			stop.abort(new Error('stopped'));
			return remove(seen, init);
		};
		expect((await push(during, routes, confirm, { signal: stop.signal })).error?.message).toBe('stopped');
		expect(during.writeBytes).not.toHaveBeenCalled();
	});
});

describe('Feishu docs push gates and previews', () => {
	it.each([
		[{}, {}, 'requires --yes'],
		[{ yes: true }, {}, 'is a high-risk write and requires --confirm-high-risk'],
		[confirm, { readOnly: true }, 'read-only'],
	] as const)('refuses before reading the file (%#)', async (options, extra, message) => {
		const files = disk({ '/work/notes/plan.md': 'x' });
		const ctx = cliContext(['notes/plan.md'], options, { ...files.context, ...extra });
		await expect(Promise.resolve().then(() => command('docs', 'push').prepare(ctx))).rejects.toThrow(message);
		expect(files.openBytes).not.toHaveBeenCalled();
	});

	it('plans from the local file only on a read-only service, with no request or credential', async () => {
		const files = disk({ '/work/notes/plan.md': await file('# Plan\n\nNew\n') });
		const { result, fetch, getEnv, store } = await push(files, {}, { 'dry-run': true }, { readOnly: true });
		expect(result).toEqual({
			dryRun: true,
			status: 'planned',
			baseRevision: '7',
			localModified: true,
			plan: ['check-revision', 'check-blocks', 'convert', 'write-blocks', 'delete-previous-blocks', 'report-baseline'],
			note: expect.stringContaining('Nothing remote was read'),
			revisionNote: expect.stringContaining('does not refuse a write at a stale revision'),
			estimated: true,
			batches: 1,
			requests: [
				expect.objectContaining({ method: 'POST', path: expect.stringMatching(/\/descendant$/u) }),
				expect.objectContaining({ method: 'DELETE', uses: ['revision from step 1'] }),
			],
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
		expect(files.writeBytes).not.toHaveBeenCalled();
		// An unchanged body plans the revision check only.
		const same = disk({ '/work/notes/plan.md': await file(PULLED) });
		const plan = await push(same, {}, { 'dry-run': true }, { readOnly: true });
		expect(plan.result).toMatchObject({
			status: 'planned',
			localModified: false,
			plan: ['check-revision'],
			requests: [],
		});
	});
});
