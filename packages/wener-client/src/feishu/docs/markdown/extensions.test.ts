import { describe, expect, it } from 'vitest';
import {
	type FeishuConvertedBlock,
	type FeishuConvertedBlocks,
	feishuCalloutMarker,
	feishuEscapeMarkdownText,
	feishuMarkdownExtensions,
} from './extensions';
import { buildMarkdownFromDocBlock, type FeishuMarkdownBlock } from './feishuDocxToMarkdown';
import { FeishuMarkdownError } from './sync';

const ALICE = 'ou_0123456789abcdef0123456789abcdef';
/** What a misplaced mention is refused with: a marker not back where it was, or a paragraph not one block. */
const MISPLACED = /cannot be placed exactly as written|its paragraph must convert to exactly one/u;
const BOB = 'ou_fedcba9876543210fedcba9876543210';

const run = (content: string, style?: Record<string, unknown>) => ({
	text_run: { content, ...(style ? { text_element_style: style } : {}) },
});
const block = (id: string, type: number, payload: Record<string, unknown>, children?: string[]) =>
	({ block_id: id, block_type: type, ...payload, ...(children ? { children } : {}) }) as FeishuConvertedBlock;
const KEYS: Record<number, string> = { 2: 'text', 3: 'heading1', 12: 'bullet', 13: 'ordered', 14: 'code', 17: 'todo' };
const marked = (id: string, content: string) => block(id, 2, { text: { elements: [run(content)] } });
/** The marker paragraphs around the segments that hold mentions, in order. */
const anchorsOf = (extensions: { markdown: string }) =>
	extensions.markdown.split('\n').filter((line) => /^woctl[0-9a-f]{12}[pq]\d{6}$/u.test(line));
/** A conversion with each group of top-level blocks between the marker paragraphs of the next segment. */
function segments(extensions: { markdown: string }, groups: FeishuConvertedBlock[][]): FeishuConvertedBlocks {
	const anchors = anchorsOf(extensions);
	const top: string[] = [];
	const blocks: FeishuConvertedBlock[] = [];
	for (const [index, group] of groups.entries()) {
		blocks.push(
			marked(`open_${index}`, anchors[2 * index]!),
			...group,
			marked(`close_${index}`, anchors[2 * index + 1]!),
		);
		top.push(`open_${index}`, ...group.map((entry) => entry.block_id), `close_${index}`);
	}
	return { first_level_block_ids: top, blocks };
}

/**
 * A small stand-in for Feishu's conversion, enough for these documents: paragraphs, headings, bulleted and numbered
 * items (two spaces nest one level), fenced code, CommonMark backslash escapes undone; every run plain text.
 */
function convert(markdown: string): FeishuConvertedBlocks {
	const blocks: FeishuConvertedBlock[] = [];
	const top: string[] = [];
	const text = (value: string) => value.replace(/\\([!-/:-@[-`{-~])/gu, '$1');
	const add = (type: number, content: string, parents: string[], depth: number) => {
		const id = `tmp_${blocks.length}`;
		blocks.push(block(id, type, { [KEYS[type]!]: { elements: [run(type === 14 ? content : text(content))] } }));
		const parent = depth ? blocks.find((entry) => entry.block_id === parents[depth - 1]) : undefined;
		if (parent) parent.children = [...(parent.children ?? []), id];
		else top.push(id);
		parents[depth] = id;
	};
	const lines = markdown.split('\n');
	const parents: string[] = [];
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]!;
		if (!line.trim()) continue;
		if (line.startsWith('```')) {
			const code: string[] = [];
			while (++index < lines.length && !lines[index]!.startsWith('```')) code.push(lines[index]!);
			add(14, code.join('\n'), parents, 0);
			continue;
		}
		const item = /^((?: {2})*)(- \[[ x]\] |[-*] |\d+\. )(.*)$/u.exec(line);
		if (item) {
			const type = item[2]!.startsWith('- [') ? 17 : /^\d/u.test(item[2]!) ? 13 : 12;
			add(type, item[3]!, parents, item[1]!.length / 2);
			continue;
		}
		const heading = /^# (.*)$/u.exec(line);
		if (heading) {
			add(3, heading[1]!, parents, 0);
			continue;
		}
		const paragraph = [line];
		while (index + 1 < lines.length && lines[index + 1]!.trim()) paragraph.push(lines[++index]!);
		add(2, paragraph.join('\n'), parents, 0);
	}
	return { first_level_block_ids: top, blocks };
}

/** Pulled blocks as a page, rendered, read back and converted: the blocks a write would send. */
async function roundTrip(blocks: FeishuConvertedBlock[], top: string[]) {
	const page = block('page', 1, { page: { elements: [] } }, top);
	const markdown = buildMarkdownFromDocBlock([page, ...blocks] as FeishuMarkdownBlock[], { includeTitle: false });
	const extensions = await feishuMarkdownExtensions(markdown);
	return { markdown, extensions, restored: extensions.restore(convert(extensions.markdown)) };
}

/** A tree as types, attributes and text, without block IDs, for comparing a round trip. */
function shape(converted: FeishuConvertedBlocks) {
	const byId = new Map(converted.blocks.map((entry) => [entry.block_id, entry]));
	const of = (id: string): unknown => {
		const entry = byId.get(id)!;
		const { block_id: _id, children, parent_id: _parent, ...rest } = entry;
		return { ...rest, ...(children?.length ? { children: children.map(of) } : {}) };
	};
	return converted.first_level_block_ids.map(of);
}

describe('Feishu mention and callout Markdown', () => {
	it('writes a callout marker with the attributes it can hold, and marks the rest incomplete', () => {
		expect(feishuCalloutMarker({ emoji_id: 'bulb', background_color: 5, border_color: 5, text_color: 2 })).toEqual({
			marker: '[!callout emoji_id=bulb background_color=5 border_color=5 text_color=2]',
			complete: true,
		});
		expect(feishuCalloutMarker({})).toEqual({ marker: '[!callout]', complete: true });
		expect(feishuCalloutMarker({ emoji_id: null, background_color: 15 })).toEqual({
			marker: '[!callout background_color=15]',
			complete: true,
		});
		for (const callout of [
			{ emoji_id: 'two words' },
			{ background_color: 16 },
			{ border_color: 0 },
			{ text_color: 1.5 },
			{ emoji_id: 'bulb', shadow: 1 },
		])
			expect(feishuCalloutMarker(callout).complete).toBe(false);
		expect(feishuCalloutMarker({ emoji_id: 'bulb', shadow: 1 }).marker).toBe('[!callout emoji_id=bulb incomplete]');
	});

	it('escapes text a write would read as a mention or a callout marker, keeping escapes already there', () => {
		expect(feishuEscapeMarkdownText(`see [@${ALICE}] and [!callout x] and [!Callout]`)).toBe(
			`see \\[@${ALICE}\\] and \\[!callout x] and \\[!Callout]`,
		);
		expect(feishuEscapeMarkdownText(`\\[@${ALICE}]`)).toBe(`\\[@${ALICE}\\]`);
		expect(feishuEscapeMarkdownText(`\\\\[@${ALICE}]`)).toBe(`\\\\\\[@${ALICE}\\]`);
		expect(feishuEscapeMarkdownText('[@ou_short] [@on_0123456789abcdef0123]')).toBe(
			'[@ou_short] [@on_0123456789abcdef0123]',
		);
	});

	it('renders mentions and callouts, escaping look-alikes outside code', () => {
		const blocks = [
			block('p1', 2, {
				text: {
					elements: [run('Ask '), { mention_user: { user_id: ALICE } }, run('(PM) about '), run(`[@${BOB}]`)],
				},
			}),
			block('q1', 15, { quote: { elements: [run('[!callout emoji_id=x]')] } }),
			block('code', 14, { code: { elements: [run(`[@${BOB}] [!callout]`)] } }),
			block('c1', 19, { callout: { emoji_id: 'bulb', background_color: 3, border_color: 3 } }, ['c1t', 'c1b', 'c1o']),
			block('c1t', 2, { text: { elements: [run('Heads up '), { mention_user: { user_id: BOB } }] } }),
			block('c1b', 12, { bullet: { elements: [run('one')] } }, ['c1n']),
			block('c1n', 12, { bullet: { elements: [run('nested')] } }),
			block('c1o', 13, { ordered: { elements: [run('first')] } }),
		];
		const page = block('page', 1, { page: { elements: [] } }, ['p1', 'q1', 'code', 'c1']);
		expect(buildMarkdownFromDocBlock([page, ...blocks] as FeishuMarkdownBlock[], { includeTitle: false })).toBe(
			[
				`Ask [@${ALICE}]\\(PM) about \\[@${BOB}\\]`,
				'',
				'> \\[!callout emoji_id=x]',
				'',
				'```text',
				`[@${BOB}] [!callout]`,
				'```',
				'',
				'> [!callout emoji_id=bulb background_color=3 border_color=3]',
				`> Heads up [@${BOB}]`,
				'>',
				'> - one',
				'>   - nested',
				'> 1. first',
				'',
			].join('\n'),
		);
	});

	it('never lets text split across elements read back as a mention or a callout marker', async () => {
		const half = ALICE.slice(0, 10);
		const blocks = [
			// `[@` and `ou_…]` in two runs (one underlined, which is not written), and `[!` and `callout…]` in a quote.
			block('p1', 2, { text: { elements: [run('see [@'), run(`${ALICE}] now`, { underline: true })] } }),
			block('p2', 2, { text: { elements: [run(`[@${half}`), run(`${ALICE.slice(10)}]`)] } }),
			block('q1', 15, { quote: { elements: [run('[!'), run('callout emoji_id=x]')] } }),
			block('q2', 34, { quote_container: {} }, ['q2t']),
			block('q2t', 2, { text: { elements: [run('[!Call'), run('out]')] } }),
			// A real mention after a backslash, and between backticks of the text.
			block('p3', 2, { text: { elements: [run('C:\\'), { mention_user: { user_id: BOB } }] } }),
			block('p4', 2, { text: { elements: [run('a `'), { mention_user: { user_id: BOB } }, run('` b')] } }),
		];
		const top = ['p1', 'p2', 'q1', 'q2', 'p3', 'p4'];
		const page = block('page', 1, { page: { elements: [] } }, top);
		const markdown = buildMarkdownFromDocBlock([page, ...blocks] as FeishuMarkdownBlock[], { includeTitle: false });
		expect(markdown).toBe(
			[
				`see \\[@${ALICE}] now`,
				'',
				`\\[@${ALICE}]`,
				'',
				'> \\[!callout emoji_id=x]',
				'',
				'> \\[!Callout]',
				'',
				`C:\\\\[@${BOB}]`,
				'',
				`a \\\`[@${BOB}]\\\` b`,
				'',
			].join('\n'),
		);
		// Read back: only the two real mentions, and no callout.
		const { extensions, restored } = await roundTrip(blocks, top);
		expect(extensions).toMatchObject({ mentions: 2, callouts: 0 });
		const mentioned = restored.blocks.flatMap((entry) =>
			((entry.text as { elements?: Array<{ mention_user?: { user_id: string } }> })?.elements ?? [])
				.filter((element) => element.mention_user)
				.map((element) => element.mention_user!.user_id),
		);
		expect(mentioned).toEqual([BOB, BOB]);
	});

	it('leaves Markdown without mentions or callouts exactly as it is', async () => {
		for (const markdown of ['Plain\n\n> quote\n', `\\[@${ALICE}] and \`[@${ALICE}]\``, 'a\r\nb'])
			expect((await feishuMarkdownExtensions(markdown)).markdown).toBe(markdown);
	});

	it('marks mentions outside code, escapes and links, and callouts at the top level', async () => {
		const markdown = [
			`Hi [@${ALICE}], [@${BOB}](https://x.test) \\[@${ALICE}] \`[@${ALICE}]\``,
			'',
			'```',
			`[@${ALICE}]`,
			'```',
			'',
			'> ```',
			`> [@${ALICE}]`,
			'> ```',
			'',
			'> [!callout emoji_id=bulb border_color=2]',
			`> Note [@${BOB}]`,
			'>',
			'> - item',
		].join('\n');
		const extensions = await feishuMarkdownExtensions(markdown);
		expect(extensions).toMatchObject({ mentions: 2, callouts: 1 });
		const prefix = /woctl[0-9a-f]{12}/u.exec(extensions.markdown)![0];
		// Each segment holding a mention goes between its marker paragraphs.
		expect(extensions.markdown).toBe(
			[
				`${prefix}p000000`,
				'',
				`Hi ${prefix}m000000, [@${BOB}](https://x.test) \\[@${ALICE}] \`[@${ALICE}]\``,
				'',
				`${prefix}q000000`,
				'',
				'```',
				`[@${ALICE}]`,
				'```',
				'',
				'> ```',
				`> [@${ALICE}]`,
				'> ```',
				'',
				`${prefix}s000000`,
				'',
				`${prefix}p000001`,
				'',
				`Note ${prefix}m000001`,
				'',
				`${prefix}q000001`,
				'',
				'- item',
				'',
				`${prefix}e000000`,
			].join('\n'),
		);
		// The same text always gets the same markers.
		expect((await feishuMarkdownExtensions(markdown)).markdown).toBe(extensions.markdown);
	});

	it('refuses a callout it cannot read exactly as written, before any conversion', async () => {
		const cases: Array<[string, string]> = [
			['Text\n> [!callout]\n> body', 'Callout 1 (line 2) must follow a blank line'],
			['> quote\n> [!callout]\n> body', 'Callout 1 (line 2) starts inside a quote'],
			['> [!callout]\n> body\nlazy', 'Callout 1 (line 1) must be followed by a blank line'],
			['> [!callout]\n>\n', 'Callout 1 (line 1) is empty'],
			['> [!callout emoji_id=bulb incomplete]\n> body', 'Callout 1 (line 1) is marked incomplete'],
			['> [!callout shadow=1]\n> body', 'holds an attribute other than emoji_id'],
			['> [!callout emoji_id=a emoji_id=b]\n> body', 'names emoji_id twice'],
			['> [!callout border_color=9]\n> body', "the marker's border_color is not a value Feishu takes"],
			['> [!callout background_color=05]\n> body', "the marker's background_color is not a value Feishu takes"],
			['> [!Callout]\n> body', 'the marker line must be only [!callout key=value …], in lower case'],
			['> [!callout] Title\n> body', 'with nothing after it'],
			['  > [!callout]\n  > body', 'must start at the beginning of its line'],
		];
		for (const [markdown, message] of cases) {
			const failure = await feishuMarkdownExtensions(markdown).catch((error: unknown) => error);
			expect(failure).toBeInstanceOf(FeishuMarkdownError);
			expect((failure as Error).message).toContain(message);
		}
		// A marker in fenced code is code.
		expect((await feishuMarkdownExtensions('```\n> [!callout]\n```')).callouts).toBe(0);
	});

	it('rebuilds pulled mentions and callouts through a conversion, and escaped look-alikes as text', async () => {
		const blocks = [
			block('p1', 2, {
				text: {
					elements: [
						run('Ask '),
						{ mention_user: { user_id: ALICE } },
						run('(PM) and '),
						{ mention_user: { user_id: BOB } },
						run(` not [@${BOB}]`),
					],
				},
			}),
			block('c1', 19, { callout: { emoji_id: 'bulb', background_color: 3, border_color: 3, text_color: 5 } }, [
				'c1t',
				'c1b',
			]),
			block('c1t', 2, { text: { elements: [run('Heads up '), { mention_user: { user_id: ALICE } }] } }),
			block('c1b', 12, { bullet: { elements: [run('one')] } }, ['c1n']),
			block('c1n', 12, { bullet: { elements: [run('nested')] } }),
			block('after', 2, { text: { elements: [run('After')] } }),
			block('c2', 19, { callout: {} }, ['c2d']),
			block('c2d', 17, { todo: { elements: [run('task')] } }),
		];
		const top = ['p1', 'c1', 'after', 'c2'];
		const { restored, extensions } = await roundTrip(blocks, top);
		expect(extensions).toMatchObject({ mentions: 3, callouts: 2 });
		expect(shape(restored)).toEqual(shape({ first_level_block_ids: top, blocks }));
		// The callouts get UUID-shaped temporary IDs that no converted block has.
		const callouts = restored.blocks.filter((entry) => entry.block_type === 19);
		expect(callouts.map((entry) => entry.block_id)).toEqual([
			expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u),
			expect.stringMatching(/^[0-9a-f]{8}-/u),
		]);
		expect(new Set(restored.blocks.map((entry) => entry.block_id)).size).toBe(restored.blocks.length);
		expect(JSON.stringify(restored)).not.toMatch(/woctl[0-9a-f]{12}/u);
	});

	it('keeps the formatting of the text a mention is written in', async () => {
		const extensions = await feishuMarkdownExtensions(`**see [@${ALICE}] now**`);
		const marker = /woctl[0-9a-f]{12}m000000/u.exec(extensions.markdown)![0];
		const restored = extensions.restore(
			segments(extensions, [[block('t', 2, { text: { elements: [run(`see ${marker} now`, { bold: true })] } })]]),
		);
		expect(restored.first_level_block_ids).toEqual(['t']);
		expect(restored.blocks).toEqual([
			block('t', 2, {
				text: {
					elements: [
						run('see ', { bold: true }),
						{ mention_user: { user_id: ALICE, text_element_style: { bold: true } } },
						run(' now', { bold: true }),
					],
				},
			}),
		]);
	});

	it('refuses mentions that come back in another paragraph or another order, so no one else is mentioned', async () => {
		const extensions = await feishuMarkdownExtensions(`Ask [@${ALICE}] today\n\nAsk [@${BOB}] later, then [@${ALICE}]`);
		const [m0, m1, m2] = [0, 1, 2].map(
			(index) => new RegExp(`woctl[0-9a-f]{12}m00000${index}`, 'u').exec(extensions.markdown)![0],
		);
		// As written: each in its own paragraph, in order.
		const written = segments(extensions, [
			[marked('a', `Ask ${m0} today`)],
			[marked('b', `Ask ${m1} later, then ${m2}`)],
		]);
		expect(JSON.stringify(extensions.restore(written).blocks)).toContain(`"user_id":"${BOB}"`);
		for (const groups of [
			// The two paragraphs' markers swapped; within a paragraph reversed; one moved to the other paragraph in order.
			[[marked('a', `Ask ${m1} today`)], [marked('b', `Ask ${m0} later, then ${m2}`)]],
			[[marked('a', `Ask ${m0} today`)], [marked('b', `Ask ${m2} later, then ${m1}`)]],
			[[marked('a', `Ask ${m0} today ${m1}`)], [marked('b', `Ask later, then ${m2}`)]],
			// Both paragraphs merged between the first pair of markers.
			[[marked('a', `Ask ${m0} today Ask ${m1} later, then ${m2}`)], [marked('b', 'x')]],
		])
			expect(() => extensions.restore(segments(extensions, groups))).toThrow(MISPLACED);
		// A segment's marker paragraphs missing, or out of order.
		const anchors = anchorsOf(extensions);
		const blocks = [marked('a', `Ask ${m0} today`), marked('b', `Ask ${m1} later, then ${m2}`)];
		const ids = anchors.map((_, index) => `x${index}`);
		for (const top of [
			[ids[0]!, 'a', ids[1]!, 'b'],
			[ids[2]!, 'b', ids[3]!, ids[0]!, 'a', ids[1]!],
		])
			expect(() =>
				extensions.restore({
					first_level_block_ids: top,
					blocks: [...anchors.map((anchor, index) => marked(ids[index]!, anchor)), ...blocks],
				}),
			).toThrow(MISPLACED);
	});

	it('refuses a paragraph with mentions that does not come back as exactly one block holding just them', async () => {
		const item = (id: string, content: string, children?: string[]) =>
			block(id, 12, { bullet: { elements: [run(content)] } }, children);
		const markerOf = (extensions: { markdown: string }) => /woctl[0-9a-f]{12}m000000/u.exec(extensions.markdown)![0];
		// A tight list is one segment of two items: as written (two blocks) and with the mention moved to the next item
		// (same open ID, another task), it is refused.
		const tight = await feishuMarkdownExtensions(`- review [@${ALICE}]\n- approve`);
		const m = markerOf(tight);
		for (const group of [
			[item('a', `review ${m}`), item('b', 'approve')],
			[item('a', 'review'), item('b', `approve ${m}`)],
		])
			expect(() => tight.restore(segments(tight, [group]))).toThrow('its paragraph must convert to exactly one');
		// Set apart by a blank line, each item is a segment of its own: as written it passes, moved it is refused.
		const loose = await feishuMarkdownExtensions(`- review [@${ALICE}]\n\n- approve`);
		const n = markerOf(loose);
		const [open, close] = anchorsOf(loose);
		const converted = (first: string, second: string) => ({
			first_level_block_ids: ['x0', 'a', 'x1', 'b'],
			blocks: [marked('x0', open!), item('a', first), marked('x1', close!), item('b', second)],
		});
		const restored = loose.restore(converted(`review ${n}`, 'approve'));
		expect(restored.first_level_block_ids).toEqual(['a', 'b']);
		expect(restored.blocks[0]).toEqual(
			block('a', 12, { bullet: { elements: [run('review '), { mention_user: { user_id: ALICE } }] } }),
		);
		expect(() => loose.restore(converted('review', `approve ${n}`))).toThrow(MISPLACED);
		// One item with nested blocks, and a paragraph split into two blocks, are refused too.
		const nested = await feishuMarkdownExtensions(`- review [@${ALICE}]\n  - sub`);
		const withChild = segments(nested, [[item('a', `review ${markerOf(nested)}`, ['s'])]]);
		withChild.blocks.push(item('s', 'sub'));
		expect(() => nested.restore(withChild)).toThrow('its paragraph must convert to exactly one');
		const split = await feishuMarkdownExtensions(`Ask [@${ALICE}]\nand more`);
		expect(() =>
			split.restore(segments(split, [[marked('a', `Ask ${markerOf(split)}`), marked('b', 'and more')]])),
		).toThrow('its paragraph must convert to exactly one');
		// Code is no text block a mention may be in.
		expect(() =>
			split.restore(segments(split, [[block('c', 14, { code: { elements: [run(`Ask ${markerOf(split)}`)] } })]])),
		).toThrow('its paragraph must convert to exactly one');
	});

	it('refuses a conversion that did not put each marker back exactly where it was', async () => {
		const mention = await feishuMarkdownExtensions(`[x [@${ALICE}]](https://x.test)`);
		const marker = /woctl[0-9a-f]{12}m000000/u.exec(mention.markdown)![0];
		const paragraph = (elements: unknown[], type = 2) =>
			segments(mention, [[block('t', type, { [KEYS[type]!]: { elements } })]]);
		for (const converted of [
			// In a link, in code, gone, twice, inside an image's source, and copied into a link besides its place.
			paragraph([run(`x ${marker}`, { link: { url: 'https%3A%2F%2Fx.test' } })]),
			paragraph([run(marker, { inline_code: true })]),
			paragraph([run(marker)], 14),
			paragraph([run('x')]),
			paragraph([run(`${marker} ${marker}`)]),
			segments(mention, [
				[block('t', 2, { text: { elements: [run('x')] } }), block('i', 27, { image: { token: marker } })],
			]),
			paragraph([run(marker), run('x', { link: { url: `https://x.test/${marker}` } })]),
		])
			expect(() => mention.restore(converted as FeishuConvertedBlocks)).toThrow(MISPLACED);
		// The same answer without the link is fine: each case above fails for its own reason.
		expect(() => mention.restore(paragraph([run(`x ${marker}`)]))).not.toThrow();
		const callout = await feishuMarkdownExtensions('> [!callout]\n> # Heading');
		const [start, end] = callout.markdown.split(/\n\n# Heading\n\n/u);
		expect(() =>
			callout.restore({
				first_level_block_ids: ['s', 'h', 'e'],
				blocks: [marked('s', start!), block('h', 3, { heading1: { elements: [run('Heading')] } }), marked('e', end!)],
			}),
		).toThrow('Callout 1 holds blocks a callout cannot hold (only paragraphs, lists and to-dos)');
		for (const converted of [
			// The end marker missing, merged into the body, or the start formatted.
			{ first_level_block_ids: ['s', 'h'], blocks: [marked('s', start!), marked('h', `Heading\n${end}`)] },
			{
				first_level_block_ids: ['s', 'h', 'e'],
				blocks: [
					block('s', 2, { text: { elements: [run(start!, { bold: true })] } }),
					marked('h', 'Heading'),
					marked('e', end!),
				],
			},
			{ first_level_block_ids: ['s', 'e'], blocks: [marked('s', start!), marked('e', end!)] },
		])
			expect(() => callout.restore(converted)).toThrow('cannot be placed exactly as written');
	});
});
