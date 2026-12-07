import { describe, expect, it } from 'vitest';
import { feishuDocxMarkdown, feishuMarkdownImages } from './content';
import {
	FEISHU_DOCX_BATCH_TARGET,
	feishuDocxBatches,
	feishuDocxClientToken,
	feishuEstimateDocxBatches,
	feishuEstimateDocxBlocks,
} from './docx-blocks';

const text = (id: string, children?: string[]) => ({ block_id: id, block_type: 2, ...(children ? { children } : {}) });

describe('Docx Markdown tidy-up', () => {
	it('normalizes line endings and blank runs but leaves fenced code as written', () => {
		const code = '```\n\n\n\nkeep\n```';
		expect(feishuDocxMarkdown(`\r\n\r\n# T\r\n\r\n\r\n\r\nbody  \n\n${code}\n\n\n`)).toEqual({
			markdown: `# T\n\nbody  \n\n${code}`,
			images: 0,
		});
	});

	it.each([
		['![a](x.png)', 1],
		['![a][ref]\n\n[ref]: https://example.test/a.png', 1],
		['![a][]\n\n[a]: https://example.test/a.png', 1],
		['![Logo]\n\n[logo]: https://example.test/a.png', 1],
		['![not an image]', 0],
		['\\![escaped](x.png)', 0],
		['\\\\![two backslashes, then a real image](x.png)', 1],
		['\\\\\\![three backslashes escape it](x.png)', 0],
		['`![code span](x.png)`', 0],
		['``a ` ![still code](x.png)``', 0],
		['`unclosed ![image](x.png)', 1],
		// A code span never reaches across a blank line.
		['`open\n\n![image](x.png)\n\nclose`', 1],
		['`a\n![in one paragraph](x.png)`', 0],
		['\\`not code ![image](x.png)`', 1],
		['\\<img src="x">', 0],
		// Indented code blocks are not recognized: an image there still counts (fail closed).
		['para\n\n    ![indented](x.png)', 1],
		// Fences: a four-backtick fence is closed only by four or more backticks.
		['````\n```\n![inside](x)\n```\n````\n![after](x.png)', 1],
		['````\n![inside](x)\n```\n![still inside](x)', 0],
		['~~~\n![inside](x)\n~~~~~\n![after](x.png)', 1],
		['~~~\n![inside](x)\n```\n![still inside](x)\n~~~\n![after](x.png)', 1],
		['   ```js\n![inside](x)\n   ```  \n![after](x.png)', 1],
		['```a`b\n![not a fence](x.png)', 1],
		['<img src="a.png">', 1],
	])('counts images in %j', (markdown, images) => {
		expect(feishuDocxMarkdown(markdown).images).toBe(images);
	});

	it('counts Markdown and HTML images outside fenced code only', () => {
		const source =
			'![a](x.png) ![b][ref] <IMG src="y">\n\n```\n![c](z)\n```\n~~~md\n<img src="w">\n~~~\n`![inline](q)`';
		// Inline code spans are code too.
		expect(feishuDocxMarkdown(source).images).toBe(3);
	});
});

describe('Docx batches', () => {
	it('keeps each top-level subtree together, in order, and drops read-only fields', () => {
		const table = {
			block_id: 't',
			block_type: 31,
			parent_id: 'p',
			children: ['c'],
			table: { cells: ['c'], merge_info: [{}], property: { row_size: 1, column_size: 1, column_width: [100] } },
		};
		const batches = feishuDocxBatches({
			first_level_block_ids: ['a', 't'],
			blocks: [text('a'), table, text('c', ['d']), text('d')],
		});
		expect(batches).toEqual([
			{
				childrenId: ['a', 't'],
				descendants: [
					text('a'),
					{
						block_id: 't',
						block_type: 31,
						children: ['c'],
						table: { property: { row_size: 1, column_size: 1, column_width: [100] } },
					},
					text('c', ['d']),
					text('d'),
				],
			},
		]);
	});

	it('starts a new batch past the target and refuses a subtree over the API limit or an incomplete tree', () => {
		const ids = Array.from({ length: FEISHU_DOCX_BATCH_TARGET + 1 }, (_, index) => `b${index}`);
		const batches = feishuDocxBatches({ first_level_block_ids: ids, blocks: ids.map((id) => text(id)) });
		expect(batches.map((batch) => batch.childrenId.length)).toEqual([FEISHU_DOCX_BATCH_TARGET, 1]);
		const leaves = Array.from({ length: 1000 }, (_, index) => text(`l${index}`));
		expect(() =>
			feishuDocxBatches({
				first_level_block_ids: ['r'],
				blocks: [
					text(
						'r',
						leaves.map((leaf) => leaf.block_id),
					),
					...leaves,
				],
			}),
		).toThrow('converts to more than 1000 Docx blocks');
		expect(() => feishuDocxBatches({ first_level_block_ids: ['r'], blocks: [text('r', ['missing'])] })).toThrow(
			'incomplete block tree',
		);
	});

	it.each([
		['a duplicate block ID', ['a'], [text('a'), text('a')], 'duplicate block ID'],
		['a cycle', ['r'], [text('r', ['c']), text('c', ['r'])], 'reached twice'],
		['a child shared by two roots', ['a', 'b'], [text('a', ['c']), text('b', ['c']), text('c')], 'reached twice'],
		['a repeated root', ['a', 'a'], [text('a')], 'reached twice'],
		['an orphan block', ['a'], [text('a'), text('orphan')], 'outside the document tree'],
		['a missing child', ['a'], [text('a', ['missing'])], 'incomplete block tree'],
	])('refuses a conversion with %s', (_name, roots, blocks, message) => {
		expect(() => feishuDocxBatches({ first_level_block_ids: roots, blocks })).toThrow(message);
	});

	it('estimates blocks from Markdown for previews', () => {
		const markdown = [
			'# T',
			'',
			'a',
			'b',
			'',
			'- x',
			'- y',
			'',
			'```',
			'code',
			'```',
			'',
			'| a | b |',
			'| - | - |',
			'| 1 | 2 |',
		].join('\n');
		expect(feishuEstimateDocxBlocks(markdown)).toEqual([1, 1, 1, 1, 1, 9]);
		expect(feishuEstimateDocxBatches([])).toBe(1);
		expect(feishuEstimateDocxBatches([150, 40, 300, 1])).toBe(3);
	});

	it('derives UUID-shaped tokens from the document, the idempotency key and the batch only', async () => {
		const base = { documentId: 'doc', key: 'k', batch: 1 };
		const token = await feishuDocxClientToken(base);
		expect(token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u);
		expect(await feishuDocxClientToken(base)).toBe(token);
		for (const change of [{ documentId: 'other' }, { key: 'j' }, { batch: 2 }])
			expect(await feishuDocxClientToken({ ...base, ...change })).not.toBe(token);
	});
});

describe('Markdown images in order', () => {
	it('lists inline, reference and HTML images with their destinations, by the rules the count uses', () => {
		const markdown = [
			'Intro ![a](attachments/a.png "title") and ![b](<my images/b.png>)',
			'',
			'![c][ref] ![ref] ![Ref][] ![none][missing]',
			'',
			'<img src="x.png"> `![code](x.png)` \\![escaped](x.png)',
			'',
			'```',
			'![fenced](x.png)',
			'```',
			'',
			'[ref]: ./c.png',
		].join('\n');
		expect(feishuMarkdownImages(markdown)).toEqual([
			{ kind: 'inline', src: 'attachments/a.png', written: 'attachments/a.png' },
			{ kind: 'inline', src: 'my images/b.png', written: 'my images/b.png' },
			{ kind: 'reference', src: './c.png', written: './c.png' },
			{ kind: 'reference', src: './c.png', written: './c.png' },
			{ kind: 'reference', src: './c.png', written: './c.png' },
			{ kind: 'reference', problem: 'undefined' },
			{ kind: 'html' },
		]);
		// The count before conversion is the same list.
		expect(feishuDocxMarkdown(markdown).images).toBe(7);
	});

	it('reads a destination as CommonMark does: balanced parentheses, angle brackets, escapes and titles', () => {
		const one = (markdown: string) => feishuMarkdownImages(markdown)[0];
		expect(one('![](图(a.png)/封面.jpg)')).toEqual({
			kind: 'inline',
			src: '图(a.png)/封面.jpg',
			written: '图(a.png)/封面.jpg',
		});
		expect(one('![x](<my file (1).png>)')).toMatchObject({ src: 'my file (1).png' });
		expect(one('![x](a\\(1\\).png)')).toEqual({ kind: 'inline', src: 'a(1).png', written: 'a\\(1\\).png' });
		for (const title of ['"t"', "'t'", '(t)', '"a (b) c"'])
			expect(one(`![x](a.png ${title})`)).toMatchObject({ kind: 'inline', src: 'a.png' });
		expect(one('![x](\n  a.png\n  "t"\n)')).toMatchObject({ src: 'a.png' });
		expect(one('[r]: <my (file).png> "t"\n\n![x][r]')).toMatchObject({ kind: 'reference', src: 'my (file).png' });
		// No single destination: still an image, without a source, so a write refuses it.
		for (const markdown of [
			'![x](a.png "unterminated)',
			'![x](<a.png)',
			'![x](a.png b.png)',
			'![x](a(b.png)',
			'![x](a&amp;b.png)',
		])
			expect(one(markdown), markdown).toEqual({ kind: 'inline', problem: 'unreadable' });
		// A quote right after the destination is part of it, as in CommonMark.
		expect(one('![x](a.png"t")')).toMatchObject({ src: 'a.png"t"' });
		expect(feishuDocxMarkdown('![x](a(b.png)').images).toBe(1);
		// An unclosed description is text.
		expect(feishuMarkdownImages('![x (a.png)')).toEqual([]);
	});
});
