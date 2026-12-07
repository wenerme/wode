import { posix } from 'node:path';
import { feishuMarkdownDigest, readFeishuMarkdown } from '@wener/client/feishu/docs/markdown';
import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliInputContext, ServiceCliPaths, ServiceCliWriteOptions } from '../../cli/ServiceCliDefinition';
import { createFeishuServiceToolClient } from './client';
import { feishuRenderDocxBlocks } from '../flows/docx';
import { type Answer, cliContext, command, routeHarness, type Seen, TENANT, USER } from './routes.fixture';

/**
 * User mentions and callouts through `docs pull`, `docs push`, `docs diff --convert` and `docs write`: pulled as
 * `[@ou_…]` and `> [!callout …]`, marked before Feishu converts the Markdown and rebuilt into `mention_user` elements
 * and callout blocks before anything is written; a document or file they cannot come back from exactly is refused.
 */
const DOC = 'doxcnMentionCalloutAB';
const PATH = `docx/v1/documents/${DOC}`;
const DESCENDANT = `POST ${PATH}/blocks/${DOC}/descendant`;
const DELETE = `DELETE ${PATH}/blocks/${DOC}/children/batch_delete`;
const CONVERT = 'POST docx/v1/documents/blocks/convert';
const ALICE = 'ou_0123456789abcdef0123456789abcdef';
const BOB = 'ou_fedcba9876543210fedcba9876543210';
const FILE = '/work/notes/plan.md';
/** What a misplaced mention is refused with: a marker not back where it was, or a paragraph not one block. */
const MISPLACED = /cannot be placed exactly as written|its paragraph must convert to exactly one/u;

const run = (content: string, style?: Record<string, unknown>) => ({
	text_run: { content, ...(style ? { text_element_style: style } : {}) },
});
const mention = (id: string, style?: Record<string, unknown>) => ({
	mention_user: { user_id: id, ...(style ? { text_element_style: style } : {}) },
});
type Block = Record<string, unknown> & { block_id: string; block_type: number; parent_id: string };
const text = (id: string, elements: unknown[], parent = DOC): Block => ({
	block_id: id,
	block_type: 2,
	parent_id: parent,
	text: { elements },
});
const bullet = (id: string, content: string, parent: string, children?: string[]): Block => ({
	block_id: id,
	block_type: 12,
	parent_id: parent,
	bullet: { elements: [run(content)] },
	...(children ? { children } : {}),
});
const callout = (id: string, attributes: Record<string, unknown>, children: string[], parent = DOC): Block => ({
	block_id: id,
	block_type: 19,
	parent_id: parent,
	callout: attributes,
	children,
});

/** A paragraph with a mention, then a callout holding a paragraph with a mention and a bulleted item. */
const DOCUMENT: Block[] = [
	text('t1', [run('Ask '), mention(ALICE), run(' today')]),
	callout('c1', { emoji_id: 'bulb', background_color: 3, border_color: 3 }, ['c1a', 'c1b']),
	text('c1a', [run('Heads up '), mention(BOB)], 'c1'),
	bullet('c1b', 'check', 'c1'),
];

/**
 * Feishu for one document at revision 7 titled "Plan". The conversion makes, per Markdown paragraph, a bulleted or
 * numbered item for `- ` and `N. ` lines (an indented one nested under the item before it) and a paragraph otherwise,
 * with CommonMark escapes undone; each batch appends `new_N` blocks.
 */
function feishu(blocks: Block[] = DOCUMENT) {
	const state = {
		revision: 7,
		children: blocks.filter((block) => block.parent_id === DOC).map((block) => block.block_id),
		created: 0,
		converted: [] as string[],
	};
	const routes: Record<string, Answer> = {
		[`GET ${PATH}`]: () => ({ document: { document_id: DOC, revision_id: state.revision, title: 'Plan' } }),
		[`GET ${PATH}/blocks`]: () => ({
			items: [
				{ block_id: DOC, block_type: 1, children: [...state.children], page: { elements: [run('Plan')] } },
				...blocks,
			],
			has_more: false,
		}),
		[`GET ${PATH}/blocks/${DOC}`]: () => ({ block: { block_id: DOC, children: [...state.children] } }),
		[CONVERT]: (seen) => {
			const content = (seen.body as { content: string }).content;
			state.converted.push(content);
			const unescape = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/gu, '$1');
			const out: Record<string, unknown>[] = [];
			const top: string[] = [];
			const item = /^( *)(- |(\d+)\. )(.*)$/u;
			for (const paragraph of content
				.split(/\n{2,}/u)
				.map((part) => part.trim())
				.filter(Boolean)) {
				const list = item.test(paragraph.split('\n')[0]!);
				let parent: Record<string, unknown> | undefined;
				for (const [index, line] of (list ? paragraph.split('\n') : [paragraph]).entries()) {
					const id = `tmp_${out.length}`;
					const match = list ? item.exec(line) : null;
					if (!match) {
						top.push(id);
						out.push({ block_id: id, block_type: 2, text: { elements: [run(unescape(line))] } });
						continue;
					}
					const ordered = match[3] !== undefined;
					// A list that does not start at 1 may come back with its start as the first item's sequence (not verified).
					const style = ordered && !index && match[3] !== '1' ? { style: { sequence: match[3] } } : {};
					const entry = {
						block_id: id,
						block_type: ordered ? 13 : 12,
						[ordered ? 'ordered' : 'bullet']: { elements: [run(unescape(match[4]!))], ...style },
					};
					// An indented item nests under the item before it.
					if (match[1] && parent) parent.children = [...((parent.children as string[]) ?? []), id];
					else {
						top.push(id);
						parent = entry;
					}
					out.push(entry);
				}
			}
			return { first_level_block_ids: top, blocks: out };
		},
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
	};
	return { routes, state };
}

/** An in-memory folder for pull, push and diff. */
function disk(files: Record<string, string> = {}) {
	const state = new Map(Object.entries(files));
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
	const openBytes = vi.fn(async (value: string) => {
		const content = state.get(value.slice(1));
		if (content === undefined) throw Object.assign(new Error('no such file'), { code: 'ENOENT' });
		const data = new TextEncoder().encode(content);
		return {
			size: data.byteLength,
			read: async (offset: number, length: number) => data.subarray(offset, offset + length),
			stat: async () => ({ size: data.byteLength }),
			close: async () => undefined,
		};
	});
	const listFiles = vi.fn(async (path: string) => {
		const root = posix.resolve('/work', path);
		return state.has(root) ? [root] : [...state.keys()].filter((file) => file.startsWith(`${root}/`)).sort();
	});
	const writeBytes = vi.fn(async (path: string, content: Uint8Array, _options?: ServiceCliWriteOptions) => {
		state.set(path, new TextDecoder().decode(content));
	});
	const context: Partial<ServiceCliInputContext> = { readText, openBytes, listFiles, writeBytes, paths };
	return { state, context };
}

/** Run a command against a harness kept open, so the requests of a failed run can be inspected. */
async function invoke(
	name: string,
	args: string[],
	routes: Record<string, Answer>,
	options: Record<string, unknown>,
	setup: { files?: ReturnType<typeof disk>; identity?: 'user'; readOnly?: boolean } = {},
) {
	const test = routeHarness(routes, { readOnly: setup.readOnly ?? false });
	try {
		const client = await createFeishuServiceToolClient(test.runtime, 'im', {
			readOnly: setup.readOnly ?? false,
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		const ctx = cliContext(args, options as never, {
			...setup.files?.context,
			readOnly: setup.readOnly ?? false,
			serviceConfig: { domain: 'feishu' },
			...(setup.identity ? { identity: setup.identity } : {}),
		});
		// A refusal while preparing (before any request) counts as the run's error too.
		return await Promise.resolve()
			.then(async () => (await command('docs', name).prepare(ctx))(client, {}))
			.then(
				(result) => ({ result: result as Record<string, unknown>, error: undefined, ...test }),
				(error: Error) => ({ result: undefined, error, ...test }),
			);
	} finally {
		await test.runtime.close();
	}
}

const confirm = { yes: true, 'confirm-high-risk': true };
const calls = (seen: readonly Seen[]) => seen.map((entry) => `${entry.method} ${entry.path}`);
const writes = (seen: readonly Seen[]) =>
	seen.filter((entry) => entry.method !== 'GET' && !entry.path.endsWith('/convert'));

/** Pull the document into `notes/plan.md`, then append `addition` to its body. */
async function pulledAndEdited(blocks: Block[] = DOCUMENT, addition = 'Added line') {
	const files = disk({ [FILE]: `---\nfeishu_doc_id: ${DOC}\n---\n` });
	const pulled = await invoke('pull', ['notes/plan.md'], feishu(blocks).routes, {}, { files });
	expect(pulled.error).toBeUndefined();
	const raw = files.state.get(FILE)!;
	files.state.set(FILE, `${raw}\n${addition}\n`);
	return { files, raw };
}

describe('Feishu docs mentions and callouts', () => {
	it('pulls mentions and callouts in the format a push rebuilds, and records it', async () => {
		const { raw } = await pulledAndEdited();
		const file = readFeishuMarkdown(raw);
		expect(file.feishu).toMatchObject({ feishu_doc_revision: '7', feishu_doc_format: '2' });
		expect(file.body).toBe(
			[
				'',
				'# Plan',
				'',
				`Ask [@${ALICE}] today`,
				'',
				'> [!callout emoji_id=bulb background_color=3 border_color=3]',
				`> Heads up [@${BOB}]`,
				'>',
				'> - check',
				'',
			].join('\n'),
		);
		expect(file.feishu.feishu_doc_digest).toBe(await feishuMarkdownDigest(file.body));
	});

	it('pushes an edited file with its mentions and callouts rebuilt, as they were, before anything is written', async () => {
		const { files } = await pulledAndEdited();
		const { routes, state } = feishu();
		const { result, seen, error } = await invoke('push', ['notes/plan.md'], routes, confirm, { files });
		expect(error).toBeUndefined();
		expect(calls(seen)).toEqual([
			`GET ${PATH}`,
			`GET ${PATH}/blocks`,
			CONVERT,
			DESCENDANT,
			`GET ${PATH}`,
			`GET ${PATH}/blocks/${DOC}`,
			DELETE,
		]);
		// Feishu converts markers only: no mention or callout syntax reaches it.
		expect(state.converted[0]).not.toMatch(/\[@ou_|\[!callout/u);
		const sent = seen[3]!.body as { children_id: string[]; descendants: Block[] };
		const callouts = sent.descendants.filter((block) => block.block_type === 19);
		expect(callouts).toEqual([
			{
				block_id: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-8/u),
				block_type: 19,
				callout: { emoji_id: 'bulb', background_color: 3, border_color: 3 },
				children: [expect.any(String), expect.any(String)],
			},
		]);
		expect(sent.children_id).toEqual([expect.any(String), callouts[0]!.block_id, expect.any(String)]);
		// What was sent renders back to the file's body: nothing was lost or moved.
		const page = { block_id: 'page', block_type: 1, children: sent.children_id, page: { elements: [] } };
		expect(await feishuRenderDocxBlocks([page, ...sent.descendants])).toBe(
			`Ask [@${ALICE}] today\n\n> [!callout emoji_id=bulb background_color=3 border_color=3]\n> Heads up [@${BOB}]\n>\n> - check\n\nAdded line\n`,
		);
		expect(JSON.stringify(sent)).toContain(`{"mention_user":{"user_id":"${ALICE}"}}`);
		expect(result).toMatchObject({ status: 'pushed', revision: 9 });
		expect(result).not.toHaveProperty('dropped');
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([TENANT]));
	});

	it('pushes as the user too, every request as that account, with mentions by open ID unchanged', async () => {
		const { files } = await pulledAndEdited();
		const { result, seen } = await invoke('push', ['notes/plan.md'], feishu().routes, confirm, {
			files,
			identity: 'user',
		});
		expect(result).toMatchObject({ status: 'pushed' });
		expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([USER]));
		const sent = JSON.stringify(seen.find((entry) => entry.path.endsWith('/descendant'))!.body);
		expect(sent).toContain(`"user_id":"${ALICE}"`);
		expect(sent).toContain(`"user_id":"${BOB}"`);
		// No user ID type is asked for: Feishu's default, the open ID the pull wrote.
		expect(seen.every((entry) => entry.query.user_id_type === undefined)).toBe(true);
	});

	it('previews the mentions and callouts it would rebuild, reading nothing remote', async () => {
		const { files } = await pulledAndEdited();
		const { result, fetch } = await invoke(
			'push',
			['notes/plan.md'],
			{},
			{ 'dry-run': true },
			{
				files,
				readOnly: true,
			},
		);
		expect(result).toMatchObject({ dryRun: true, status: 'planned', mentions: 2, callouts: 1 });
		expect(fetch).not.toHaveBeenCalled();
	});

	it('refuses mentions and callouts from a file pulled in an older format, saying to pull it again', async () => {
		const { files, raw } = await pulledAndEdited();
		const older = raw.replace('feishu_doc_format: "2"\n', '');
		files.state.set(FILE, `${older}\nAdded line\n`);
		const blocked = await invoke('push', ['notes/plan.md'], feishu().routes, confirm, { files });
		expect(blocked.error?.message).toBe(
			'The document holds blocks a push cannot rebuild from Markdown (callout x1); edit it in Feishu instead, ' +
				'nothing was written; the file was pulled in a format a push cannot rebuild mentions and callouts from, so ' +
				'pull the document again (docs pull <link> --out <new file> leaves this file as it is)',
		);
		expect(writes(blocked.seen)).toEqual([]);
		// Mentions alone: the flag lets it through, and they are sent as the text the file holds, never read as mentions.
		const plain = [text('t1', [run('Ask '), mention(ALICE)])];
		const mentioned = await pulledAndEdited(plain);
		const body = mentioned.files.state.get(FILE)!.replace('feishu_doc_format: "2"\n', '');
		mentioned.files.state.set(FILE, body);
		const refused = await invoke('push', ['notes/plan.md'], feishu(plain).routes, confirm, {
			files: mentioned.files,
		});
		expect(refused.error?.message).toBe(
			'1 block(s) the push would delete hold content Markdown cannot rebuild as it is (mention_user x1); pass ' +
				'--drop-unsupported-elements to push anyway, nothing was written; the file was pulled in a format a push ' +
				'cannot rebuild mentions and callouts from, so pull the document again (docs pull <link> --out <new file> ' +
				'leaves this file as it is)',
		);
		const forced = await invoke(
			'push',
			['notes/plan.md'],
			feishu(plain).routes,
			{ ...confirm, 'drop-unsupported-elements': true },
			{ files: mentioned.files },
		);
		expect(forced.result).toMatchObject({
			status: 'pushed',
			droppedElements: { kinds: { mention_user: 1 } },
			formatNote: expect.stringContaining('were sent as text; pull the document again to push mentions and callouts'),
		});
		const sent = JSON.stringify(forced.seen.find((entry) => entry.path.endsWith('/descendant'))!.body);
		expect(sent).not.toContain('mention_user');
		expect(sent).toContain(`Ask [@${ALICE}]`);
	});

	it('never reads mention or callout syntax from a file pulled in an older format, where it may be plain text', async () => {
		// The document holds only text that looks like a mention and a callout; an older pull wrote it unescaped.
		const lookalike = [
			text('t1', [run(`Ask [@${ALICE}] today`)]),
			{ block_id: 'q1', block_type: 15, parent_id: DOC, quote: { elements: [run('[!callout emoji_id=bulb]')] } },
		];
		const raw = [
			'---',
			`feishu_doc_id: ${DOC}`,
			'feishu_doc_revision: "7"',
			`feishu_doc_digest: ${await feishuMarkdownDigest('# Plan\n')}`,
			'---',
			'',
			'# Plan',
			'',
			`Ask [@${ALICE}] today`,
			'',
			'> [!callout emoji_id=bulb]',
			'> Added line',
			'',
		].join('\n');
		const files = disk({ [FILE]: raw });
		const { routes, state } = feishu(lookalike);
		const { result, seen, error } = await invoke('push', ['notes/plan.md'], routes, confirm, { files });
		expect(error).toBeUndefined();
		expect(result).toMatchObject({ status: 'pushed', formatNote: expect.stringContaining('sent as text') });
		expect(result).not.toHaveProperty('dropped');
		// Feishu converts the text as written, and no mention or callout is built from it.
		expect(state.converted[0]).toBe(`Ask [@${ALICE}] today\n\n> [!callout emoji_id=bulb]\n> Added line`);
		const sent = JSON.stringify(seen.find((entry) => entry.path.endsWith('/descendant'))!.body);
		expect(sent).not.toMatch(/mention_user|"block_type":19/u);
		// Its preview says so too, and counts nothing.
		const preview = await invoke('push', ['notes/plan.md'], {}, { 'dry-run': true }, { files, readOnly: true });
		expect(preview.result).toMatchObject({ formatNote: expect.stringContaining('sent as text') });
		expect(preview.result).not.toHaveProperty('mentions');
	});

	it('pushes text split across runs that looks like a mention or a callout as text, from a current file', async () => {
		const split = [
			text('t1', [run('Ask [@'), run(`${ALICE}] today`)]),
			{ block_id: 'q1', block_type: 15, parent_id: DOC, quote: { elements: [run('[!'), run('callout]')] } },
		];
		const { files, raw } = await pulledAndEdited(split);
		expect(readFeishuMarkdown(raw).body).toContain(`Ask \\[@${ALICE}] today\n\n> \\[!callout]`);
		const { result, seen } = await invoke('push', ['notes/plan.md'], feishu(split).routes, confirm, { files });
		expect(result).toMatchObject({ status: 'pushed' });
		expect(result).not.toHaveProperty('formatNote');
		const sent = JSON.stringify(seen.find((entry) => entry.path.endsWith('/descendant'))!.body);
		expect(sent).not.toMatch(/mention_user|"block_type":19/u);
		expect(sent).toContain(`Ask [@${ALICE}] today`);
	});

	it('refuses mentions and callouts a write cannot rebuild as they are, even from a current file', async () => {
		// Pulled, they do not read back as callouts: one in a list item (written right after it), one with an attribute
		// the marker cannot hold (marked incomplete), an empty one. Refused before any request.
		const local: Array<[Block[], string]> = [
			[
				[bullet('b1', 'item', DOC, ['n1']), callout('n1', {}, ['n1t'], 'b1'), text('n1t', [run('x')], 'n1')],
				'Callout 1 (line 4) must follow a blank line',
			],
			[
				[callout('c1', { emoji_id: 'bulb', shadow: 2 }, ['c1t']), text('c1t', [run('x')], 'c1')],
				'Callout 1 (line 3) is marked incomplete',
			],
			[[callout('c1', {}, [])], 'Callout 1 (line 3) is empty'],
		];
		for (const [blocks, message] of local) {
			const { files } = await pulledAndEdited(blocks);
			const { error, seen } = await invoke('push', ['notes/plan.md'], feishu(blocks).routes, confirm, { files });
			expect(error?.message).toContain(message);
			expect(seen).toEqual([]);
		}
		// A callout holding a heading reads back, but a callout cannot hold one; one in a quote reads back as a quote:
		// either document is refused.
		const heading: Block[] = [
			callout('c1', {}, ['h1']),
			{ block_id: 'h1', block_type: 3, parent_id: 'c1', heading1: { elements: [run('H')] } },
		];
		const quoted: Block[] = [
			{ block_id: 'q1', block_type: 34, parent_id: DOC, quote_container: {}, children: ['qc'] },
			callout('qc', { emoji_id: 'bulb' }, ['qct'], 'q1'),
			text('qct', [run('inside')], 'qc'),
		];
		for (const blocks of [heading, quoted]) {
			const pulled = await pulledAndEdited(blocks);
			const blocked = await invoke('push', ['notes/plan.md'], feishu(blocks).routes, confirm, {
				files: pulled.files,
			});
			expect(blocked.error?.message).toBe(
				'The document holds blocks a push cannot rebuild from Markdown (callout x1); edit it in Feishu instead, ' +
					'nothing was written',
			);
			expect(writes(blocked.seen)).toEqual([]);
		}
		// Mentions with formatting, in code, or by another ID are content Markdown cannot rebuild as it is.
		const inline = [
			text('t1', [mention(ALICE, { bold: true })]),
			{ block_id: 'k1', block_type: 14, parent_id: DOC, code: { elements: [mention(ALICE)] } },
			text('t2', [mention('ou_short')]),
			text('t3', [mention(BOB, { comment_ids: [] })]),
		];
		const { files } = await pulledAndEdited(inline);
		const { error } = await invoke('push', ['notes/plan.md'], feishu(inline).routes, confirm, { files });
		expect(error?.message).toBe(
			'3 block(s) the push would delete hold content Markdown cannot rebuild as it is (formatted mention x1, ' +
				'mention_user x2); pass --drop-unsupported-elements to push anyway, nothing was written',
		);
	});

	it('refuses a callout it cannot read before any request, and a conversion that moved a marker before any write', async () => {
		const { files } = await pulledAndEdited(DOCUMENT, 'Text\n> [!callout]\n> body');
		const local = await invoke('push', ['notes/plan.md'], feishu().routes, confirm, { files });
		expect(local.error?.message).toContain('Callout 2 (line 11) must follow a blank line');
		expect(local.seen).toEqual([]);
		// Feishu answers with a mention marker turned into a link: nothing is written.
		const edited = await pulledAndEdited();
		const { routes } = feishu();
		const convert = routes[CONVERT]!;
		routes[CONVERT] = (seen, init) => {
			const answer = convert(seen, init) as { blocks: Array<{ text?: { elements: unknown[] } }> };
			const marked = answer.blocks.find((block) => JSON.stringify(block).includes('m000000'))!;
			marked.text = {
				elements: (marked.text!.elements as Array<{ text_run: Record<string, unknown> }>).map((element) => ({
					text_run: { ...element.text_run, text_element_style: { link: { url: 'https%3A%2F%2Fx.test' } } },
				})),
			};
			return answer;
		};
		const moved = await invoke('push', ['notes/plan.md'], routes, confirm, { files: edited.files });
		expect(moved.error?.message).toContain(
			'Feishu converted the Markdown so that its mentions and callouts cannot be placed exactly as written',
		);
		expect(writes(moved.seen)).toEqual([]);
	});

	it('pulls a list item holding a mention apart from its neighbours, so the file pushes as it is', async () => {
		const list: Block[] = [
			bullet('b0', '起草', DOC),
			{ block_id: 'b1', block_type: 12, parent_id: DOC, bullet: { elements: [run('审核 '), mention(ALICE)] } },
			bullet('b2', '批准', DOC),
			bullet('b3', '归档', DOC),
		];
		// Only the item with the mention stands apart; the others stay one tight list.
		const { files, raw } = await pulledAndEdited(list);
		expect(readFeishuMarkdown(raw).body).toBe(`\n# Plan\n\n- 起草\n\n- 审核 [@${ALICE}]\n\n- 批准\n- 归档\n`);
		// Unchanged, the push writes nothing.
		const same = disk({ [FILE]: raw });
		const unchanged = await invoke('push', ['notes/plan.md'], feishu(list).routes, confirm, { files: same });
		expect(unchanged.result).toMatchObject({ status: 'unchanged' });
		expect(writes(unchanged.seen)).toEqual([]);
		// Another paragraph edited: pushed with the mention in the item it was in.
		const pushed = await invoke('push', ['notes/plan.md'], feishu(list).routes, confirm, { files });
		expect(pushed.error).toBeUndefined();
		expect(pushed.result).toMatchObject({ status: 'pushed' });
		const sent = pushed.seen.find((entry) => entry.path.endsWith('/descendant'))!.body as { descendants: Block[] };
		expect(sent.descendants.filter((entry) => entry.block_type === 12).map((entry) => entry.bullet)).toEqual([
			{ elements: [run('起草')] },
			{ elements: [run('审核 '), mention(ALICE)] },
			{ elements: [run('批准')] },
			{ elements: [run('归档')] },
		]);
		// A conversion that moves the mention (same open ID) to the next item writes nothing.
		const { routes } = feishu(list);
		const convert = routes[CONVERT]!;
		routes[CONVERT] = (seen, init) => {
			const answer = convert(seen, init) as { blocks: Array<{ block_type: number; bullet?: { elements: unknown[] } }> };
			const marker = /woctl[0-9a-f]{12}m000000/u.exec(JSON.stringify(answer))![0];
			const items = answer.blocks.filter((entry) => entry.block_type === 12);
			items[1]!.bullet = { elements: [run('审核 ')] };
			items[2]!.bullet = { elements: [run(`批准 ${marker}`)] };
			return answer;
		};
		const moved = await invoke('push', ['notes/plan.md'], routes, confirm, { files });
		expect(moved.error?.message).toMatch(MISPLACED);
		expect(writes(moved.seen)).toEqual([]);
		// Written tight by hand, the item shares its paragraph with the next one: refused, as before.
		files.state.set(FILE, files.state.get(FILE)!.replace(`[@${ALICE}]\n\n- 批准`, `[@${ALICE}]\n- 批准`));
		const tight = await invoke('push', ['notes/plan.md'], feishu(list).routes, confirm, { files });
		expect(tight.error?.message).toContain('its paragraph must convert to exactly one');
		expect(writes(tight.seen)).toEqual([]);
	});

	it('keeps numbered lists numbered when an item with a mention stands apart, and still refuses one with sub-items', async () => {
		const ordered = (id: string, elements: unknown[], children?: string[]): Block => ({
			block_id: id,
			block_type: 13,
			parent_id: DOC,
			ordered: { elements },
			...(children ? { children } : {}),
		});
		const list = [
			ordered('o1', [run('第一')]),
			ordered('o2', [run('第二 '), mention(ALICE)]),
			ordered('o3', [run('第三')]),
		];
		const { files, raw } = await pulledAndEdited(list);
		expect(readFeishuMarkdown(raw).body).toContain(`1. 第一\n\n2. 第二 [@${ALICE}]\n\n3. 第三\n`);
		const { result, seen } = await invoke('push', ['notes/plan.md'], feishu(list).routes, confirm, { files });
		expect(result).toMatchObject({ status: 'pushed' });
		// The marker paragraphs split the list in three; the fake gives each later list its start as a sequence, as
		// Feishu may. The items keep their order and the mention its item, and they render with the same numbers.
		const sent = seen.find((entry) => entry.path.endsWith('/descendant'))!.body as {
			children_id: string[];
			descendants: Block[];
		};
		expect(sent.descendants.filter((entry) => entry.block_type === 13).map((entry) => entry.ordered)).toEqual([
			{ elements: [run('第一')] },
			{ elements: [run('第二 '), mention(ALICE)], style: { sequence: '2' } },
			{ elements: [run('第三')], style: { sequence: '3' } },
		]);
		const page = { block_id: 'page', block_type: 1, children: sent.children_id, page: { elements: [] } };
		expect(await feishuRenderDocxBlocks([page, ...sent.descendants])).toContain(
			`1. 第一\n\n2. 第二 [@${ALICE}]\n\n3. 第三\n`,
		);
		// An item holding a mention with a sub-item still converts to a block with children: refused.
		const nested = [
			ordered('o1', [run('第一 '), mention(ALICE)], ['o1a']),
			{ ...bullet('o1a', '子项', 'o1') },
			ordered('o2', [run('第二')]),
		];
		const withChild = await pulledAndEdited(nested);
		expect(readFeishuMarkdown(withChild.raw).body).toContain(`1. 第一 [@${ALICE}]\n  - 子项\n\n2. 第二`);
		const refused = await invoke('push', ['notes/plan.md'], feishu(nested).routes, confirm, {
			files: withChild.files,
		});
		expect(refused.error?.message).toContain('its paragraph must convert to exactly one');
		expect(writes(refused.seen)).toEqual([]);
	});

	it('writes nothing when the conversion swaps mentions between paragraphs or within one', async () => {
		/** Feishu's answer with two mention markers swapped wherever they are. */
		const swapping = (blocks: Block[]) => {
			const { routes } = feishu(blocks);
			const convert = routes[CONVERT]!;
			routes[CONVERT] = (seen, init) => {
				const prefix = /woctl[0-9a-f]{12}/u.exec((seen.body as { content: string }).content)![0];
				const text = JSON.stringify(convert(seen, init))
					.replaceAll(`${prefix}m000000`, 'SWAP')
					.replaceAll(`${prefix}m000001`, `${prefix}m000000`)
					.replaceAll('SWAP', `${prefix}m000001`);
				return JSON.parse(text);
			};
			return routes;
		};
		const within = [text('t1', [run('Ask '), mention(ALICE), run(' and '), mention(BOB)])];
		for (const blocks of [DOCUMENT, within]) {
			const { files } = await pulledAndEdited(blocks);
			const { error, seen } = await invoke('push', ['notes/plan.md'], swapping(blocks), confirm, { files });
			expect(error?.message).toMatch(MISPLACED);
			expect(writes(seen)).toEqual([]);
		}
		const { error, seen } = await invoke('write', [DOC], swapping([]), {
			yes: true,
			markdown: `Ask [@${ALICE}]\n\nAsk [@${BOB}]`,
		});
		expect(error?.message).toMatch(MISPLACED);
		expect(writes(seen)).toEqual([]);
	});

	it('compares a pulled file as the same through a conversion with --convert', async () => {
		const files = disk({ [FILE]: `---\nfeishu_doc_id: ${DOC}\n---\n` });
		await invoke('pull', ['notes/plan.md'], feishu().routes, {}, { files });
		const { result } = await invoke('diff', ['notes/plan.md'], feishu().routes, { convert: true }, { files });
		expect(result).toMatchObject({ same: 1, files: [{ status: 'same' }] });
	});

	it('pulls a file in an older format again even when nothing changed, and only then leaves it alone', async () => {
		const { raw } = await pulledAndEdited();
		const files = disk({ [FILE]: raw.replace('feishu_doc_format: "2"\n', '') });
		const again = await invoke('pull', ['notes/plan.md'], feishu().routes, {}, { files });
		expect(again.result).toMatchObject({ pulled: 1 });
		expect(again.seen.some((entry) => entry.path.endsWith('/blocks'))).toBe(true);
		expect(files.state.get(FILE)).toBe(raw);
		const third = await invoke('pull', ['notes/plan.md'], feishu().routes, {}, { files });
		expect(third.result).toMatchObject({ unchanged: 1 });
		expect(third.seen.some((entry) => entry.path.endsWith('/blocks'))).toBe(false);
	});

	it('writes mentions and callouts with docs write, as the tenant or the user', async () => {
		const markdown = `Hi [@${ALICE}]\n\n> [!callout emoji_id=warning border_color=2]\n> Careful [@${BOB}]`;
		for (const identity of [undefined, 'user'] as const) {
			const { routes } = feishu([]);
			const { result, seen, error } = await invoke(
				'write',
				[DOC],
				routes,
				{ yes: true, markdown },
				identity ? { identity } : {},
			);
			expect(error).toBeUndefined();
			expect(result).toMatchObject({ document_revision_id: 8 });
			const sent = seen.find((entry) => entry.path.endsWith('/descendant'))!.body as {
				children_id: string[];
				descendants: Block[];
			};
			expect(sent.children_id).toHaveLength(2);
			expect(sent.descendants).toEqual([
				{ block_id: 'tmp_1', block_type: 2, text: { elements: [run('Hi '), mention(ALICE)] } },
				{
					block_id: sent.children_id[1],
					block_type: 19,
					callout: { emoji_id: 'warning', border_color: 2 },
					children: ['tmp_5'],
				},
				{ block_id: 'tmp_5', block_type: 2, text: { elements: [run('Careful '), mention(BOB)] } },
			]);
			expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([identity === 'user' ? USER : TENANT]));
		}
		// A preview counts them without reading anything remote; one it cannot read is refused before any request.
		const preview = await invoke('write', [DOC], {}, { 'dry-run': true, markdown }, { readOnly: true });
		expect(preview.result).toMatchObject({ dryRun: true, mentions: 2, callouts: 1 });
		expect(preview.fetch).not.toHaveBeenCalled();
		const broken = await invoke('write', [DOC], feishu([]).routes, { yes: true, markdown: '> [!callout]\n>' });
		expect(broken.error?.message).toContain('Callout 1 (line 1) is empty');
		expect(broken.seen).toEqual([]);
	});

	it('splits batches at 100 mentions and refuses a block with more', async () => {
		const many = (count: number) => Array.from({ length: count }, () => `[@${ALICE}]`).join(' ');
		const split = await invoke('write', [DOC], feishu([]).routes, {
			yes: true,
			markdown: `${many(60)}\n\n${many(60)}`,
		});
		expect(split.seen.filter((entry) => entry.path.endsWith('/descendant'))).toHaveLength(2);
		const refused = await invoke('write', [DOC], feishu([]).routes, { yes: true, markdown: many(101) });
		expect(refused.error?.message).toContain('A Markdown block holds more than 100 user mentions; split it');
		expect(writes(refused.seen)).toEqual([]);
	});
});
