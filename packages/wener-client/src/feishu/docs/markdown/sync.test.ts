import { describe, expect, it } from 'vitest';
import {
	FeishuMarkdownError,
	feishuAttachmentLinks,
	feishuFrontmatterProblem,
	feishuMarkdownDigest,
	feishuUnifiedDiff,
	hasFeishuCommentMarkup,
	normalizeFeishuMarkdown,
	readFeishuMarkdown,
	rewriteFeishuMarkdownLinks,
	updateFeishuMarkdown,
} from './sync';

/** A file as wode-feishu-cli wrote it, then edited by hand: nested YAML, quotes, comments, a wiki URL. */
const legacy = [
	'---',
	'title: "Release: plan" # quoted, with a colon',
	'tags:',
	'  - feishu',
	'  - "two words"',
	'meta: { owner: wener, nested: [1, 2] }',
	'feishu_doc_id: doxcnAbCdEfGhIjKlMnOp',
	"feishu_doc_url: 'https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKl'",
	'feishu_docs_folder_id: fldcnAbCdEfGhIjKl',
	'---',
	'',
	'# Plan',
	'',
	'![](attachments/boxcnAbCdEfGhIjKl.png)',
	'',
].join('\n');

describe('readFeishuMarkdown', () => {
	it('reads the feishu_* scalars of a legacy file, unquoted, and leaves the rest alone', () => {
		const file = readFeishuMarkdown(legacy);
		expect(file.hasFrontmatter).toBe(true);
		expect(file.feishu).toEqual({
			feishu_doc_id: 'doxcnAbCdEfGhIjKlMnOp',
			feishu_doc_url: 'https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKl',
			feishu_docs_folder_id: 'fldcnAbCdEfGhIjKl',
		});
		expect(file.body).toBe('\n# Plan\n\n![](attachments/boxcnAbCdEfGhIjKl.png)\n');
		expect(readFeishuMarkdown('# no frontmatter\n')).toEqual({
			hasFrontmatter: false,
			feishu: {},
			keys: {},
			body: '# no frontmatter\n',
		});
		// Indented keys belong to a nested map, and block scalars are not values these keys take.
		expect(readFeishuMarkdown('---\nx:\n  feishu_doc_id: nested\nfeishu_doc_url: |\n  a\n---\n').feishu).toEqual({});
		expect(readFeishuMarkdown('---\nfeishu_doc_id: "with \\"escape\\""\n---\n').feishu.feishu_doc_id).toBe(
			'with "escape"',
		);
	});

	it('records how each feishu_* key is written, and gives no value to a repeated or multi-line one', () => {
		const file = readFeishuMarkdown(
			[
				'---',
				'feishu_doc_id: doxcnA',
				'feishu_doc_id: doxcnB',
				'feishu_comments: |',
				'  attachments/a.comments.json',
				'feishu_doc_url:',
				'- https://a.feishu.cn/docx/x',
				'feishu_doc_revision: [1,',
				'  2]',
				'feishu_doc_digest:',
				'',
				'nested:',
				'  feishu_doc_id: indented',
				'---',
				'',
			].join('\n'),
		);
		expect(file.keys).toEqual({
			feishu_doc_id: { count: 2, multiline: false, quoted: false },
			feishu_comments: { count: 1, multiline: true, quoted: false },
			feishu_doc_url: { count: 1, multiline: true, quoted: false },
			feishu_doc_revision: { count: 1, multiline: true, quoted: false },
			feishu_doc_digest: { count: 1, multiline: false, quoted: false },
		});
		expect(file.feishu).toEqual({});
		expect(feishuFrontmatterProblem(file)).toBe('the frontmatter has feishu_doc_id more than once; keep one');
		expect(feishuFrontmatterProblem(readFeishuMarkdown('---\nfeishu_doc_url: >\n  x\n---\n'), ['feishu_doc_url'])).toBe(
			'the frontmatter value of feishu_doc_url spans lines; write it on one line',
		);
		expect(feishuFrontmatterProblem(readFeishuMarkdown(legacy), ['feishu_doc_id'])).toBeUndefined();
	});

	it('reads quoted keys as the same keys: a quoted and a bare spelling repeat, and a quoted one is not rewritten', () => {
		const quoted = readFeishuMarkdown(`---\n"feishu_doc_id": doxcnQ\n'feishu_comments': a.json\n---\n`);
		expect(quoted.feishu.feishu_doc_id).toBe('doxcnQ');
		expect(quoted.keys.feishu_doc_id).toEqual({ count: 1, multiline: false, quoted: true });
		expect(hasFeishuCommentMarkup(quoted)).toBe(true);
		expect(feishuFrontmatterProblem(quoted, ['feishu_doc_id'])).toBeUndefined();
		expect(feishuFrontmatterProblem(quoted, ['feishu_doc_id'], { write: true })).toBe(
			'the frontmatter key feishu_doc_id is quoted; write it without quotes',
		);
		const both = readFeishuMarkdown(`---\n"feishu_doc_id": a\nfeishu_doc_id: b\n---\n`);
		expect(feishuFrontmatterProblem(both)).toBe('the frontmatter has feishu_doc_id more than once; keep one');
		expect(() => updateFeishuMarkdown(`---\n"feishu_doc_id": a\n---\n`, { feishu_doc_id: 'b' })).toThrow(
			'the frontmatter key feishu_doc_id is quoted; write it without quotes',
		);
		// A quoted key that is not updated stays as written.
		expect(updateFeishuMarkdown(`---\n'feishu_x': 1\n---\n`, { feishu_doc_id: 'b' })).toBe(
			`---\n'feishu_x': 1\nfeishu_doc_id: b\n---\n`,
		);
	});

	it('marks comment-aware files by their key in any form, or by their spans', () => {
		for (const block of ['feishu_comments: |\n  a.json', 'feishu_comments:\n  - a.json', 'feishu_comments: ""'])
			expect(hasFeishuCommentMarkup(readFeishuMarkdown(`---\n${block}\n---\n`))).toBe(true);
		expect(hasFeishuCommentMarkup(readFeishuMarkdown('---\nfeishu_comments: attachments/x.comments.json\n---\n'))).toBe(
			true,
		);
		expect(hasFeishuCommentMarkup(readFeishuMarkdown('a <span data-feishu-comment-ids="c1">b</span>\n'))).toBe(true);
		expect(hasFeishuCommentMarkup(readFeishuMarkdown(legacy))).toBe(false);
	});
});

describe('updateFeishuMarkdown', () => {
	it('changes only feishu_* lines, in place, and keeps every other byte', () => {
		const next = updateFeishuMarkdown(legacy, {
			feishu_doc_id: 'doxcnNewNewNewNewNewNew',
			feishu_doc_revision: '12',
			feishu_doc_digest: 'sha256:ab12',
		});
		expect(next).toBe(
			legacy
				.replace('feishu_doc_id: doxcnAbCdEfGhIjKlMnOp', 'feishu_doc_id: doxcnNewNewNewNewNewNew')
				.replace(
					'feishu_docs_folder_id: fldcnAbCdEfGhIjKl\n',
					'feishu_docs_folder_id: fldcnAbCdEfGhIjKl\nfeishu_doc_revision: "12"\nfeishu_doc_digest: sha256:ab12\n',
				),
		);
		// The quoted wiki URL line was not in the update, so even its quoting stays.
		expect(next).toContain("feishu_doc_url: 'https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKl'");
		expect(readFeishuMarkdown(next).feishu.feishu_doc_revision).toBe('12');
	});

	it('replaces the body, removes keys, keeps CRLF and creates a block when there is none', () => {
		const crlf = legacy.replaceAll('\n', '\r\n');
		const next = updateFeishuMarkdown(crlf, { feishu_docs_folder_id: undefined }, '# New\n\nText\n');
		expect(next).toContain('meta: { owner: wener, nested: [1, 2] }\r\n');
		expect(next).not.toContain('feishu_docs_folder_id');
		expect(next.endsWith('---\r\n\r\n# New\r\n\r\nText\r\n')).toBe(true);
		expect(updateFeishuMarkdown('# Hi\n', { feishu_doc_id: 'doxcnX' })).toBe(
			'---\nfeishu_doc_id: doxcnX\n---\n\n# Hi\n',
		);
		expect(updateFeishuMarkdown('', { feishu_doc_url: 'https://x.feishu.cn/docx/A?from=b' }, 'B\n')).toBe(
			'---\nfeishu_doc_url: "https://x.feishu.cn/docx/A?from=b"\n---\n\nB\n',
		);
		// Values a YAML reader would take for something else are quoted.
		expect(updateFeishuMarkdown('', { feishu_doc_id: '- x' })).toContain('feishu_doc_id: "- x"');
	});

	it('refuses to guess: a repeated feishu_* key, or an updated one that spans lines; indented keys stay', () => {
		expect(() =>
			updateFeishuMarkdown('---\nfeishu_doc_id: a\nfeishu_doc_id: b\n---\n', { feishu_doc_revision: '1' }),
		).toThrow(FeishuMarkdownError);
		expect(() =>
			updateFeishuMarkdown('---\nfeishu_comments: |\n  a.json\n---\n', { feishu_comments: undefined }),
		).toThrow('the frontmatter value of feishu_comments spans lines; write it on one line');
		expect(() =>
			updateFeishuMarkdown('---\nfeishu_doc_url:\n  - https://x\n---\n', { feishu_doc_url: 'https://y' }),
		).toThrow('spans lines');
		// A multi-line key that is not updated stays, with its lines; an indented feishu_* key is not top level.
		const raw = '---\nnested:\n  feishu_doc_id: inner\nfeishu_comments: |\n  a.json\nfeishu_doc_id: doxcnA\n---\n';
		expect(updateFeishuMarkdown(raw, { feishu_doc_id: 'doxcnB' })).toBe(
			raw.replace('feishu_doc_id: doxcnA', 'feishu_doc_id: doxcnB'),
		);
	});
});

describe('normalizeFeishuMarkdown and feishuMarkdownDigest', () => {
	it('compares leniently: line ends, trailing spaces, leading and repeated blank lines, a title H1', () => {
		const a = '\n\n# Plan  \r\n\r\n\r\n\r\nBody\t\n\n';
		expect(normalizeFeishuMarkdown(a)).toBe('# Plan\n\nBody\n');
		expect(normalizeFeishuMarkdown(a, { title: 'Plan' })).toBe('Body\n');
		expect(normalizeFeishuMarkdown(a, { title: 'Other' })).toBe('# Plan\n\nBody\n');
	});

	it('digests losslessly: only line-end style, a byte order mark and the separator after the frontmatter are ignored', async () => {
		const body = '\n# Plan\n\nline one  \nline two\n\n```\na\n\nb\n```\n';
		const digest = await feishuMarkdownDigest(body);
		expect(digest).toMatch(/^sha256:[0-9a-f]{64}$/u);
		expect(await feishuMarkdownDigest(`\uFEFF\n\n${body.slice(1).replaceAll('\n', '\r\n')}`)).toBe(digest);
		for (const edited of [
			body.replace('one  \n', 'one\n'), // a hard line break removed
			body.replace('a\n\nb', 'a\nb'), // a blank line inside a code block
			body.replace('two\n', 'two \n'), // trailing space
			`${body}\n`, // one more blank line at the end
			body.replace('\n\n```', '\n\n\n```'), // a blank line between blocks
		])
			expect(await feishuMarkdownDigest(edited)).not.toBe(digest);
	});
});

describe('rewriteFeishuMarkdownLinks', () => {
	const urls: Record<string, string> = { 'other.md': 'https://acme.feishu.cn/docx/OtherDoc', 'a b.md': 'https://x/y' };
	const rewrite = (text: string) => rewriteFeishuMarkdownLinks(text, (path) => urls[path]);

	it('rewrites relative Markdown links and references, carrying a fragment', () => {
		expect(rewrite('See [o](other.md#part) and [s](a%20b.md "t").\n\n[ref]: other.md\n')).toBe(
			'See [o](https://acme.feishu.cn/docx/OtherDoc#part) and [s](https://x/y "t").\n\n[ref]: https://acme.feishu.cn/docx/OtherDoc\n',
		);
	});

	it('leaves images, anchors, absolute and external links, unknown files and code alone', () => {
		const text =
			'![i](other.md) [h](#x) [a](/other.md) [e](https://e.test/other.md) [u](missing.md) `[c](other.md)`\n\n```\n[f](other.md)\n```\n';
		expect(rewrite(text)).toBe(text);
	});
});

describe('feishuAttachmentLinks', () => {
	it('finds image links named after a token, first one wins', () => {
		expect([
			...feishuAttachmentLinks(
				'![](attachments/boxcnAbCdEfGhIjKl.png) ![](../shots/imgTokenAbCdEf.JPG) ![](x.png) ![](attachments/boxcnAbCdEfGhIjKl.jpg) [](attachments/notImage12345.txt)',
			),
		]).toEqual([
			['boxcnAbCdEfGhIjKl', 'attachments/boxcnAbCdEfGhIjKl.png'],
			['imgTokenAbCdEf', '../shots/imgTokenAbCdEf.JPG'],
		]);
	});
});

describe('feishuUnifiedDiff', () => {
	it('prints hunks with three lines of context, and nothing for equal inputs', () => {
		const before = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l'].join('\n');
		const after = before.replace('b', 'B').replace('k', 'K\nK2');
		expect(feishuUnifiedDiff(before, before, { from: 'remote', to: 'local' })).toBe('');
		expect(feishuUnifiedDiff(before, after, { from: 'remote', to: 'local' })).toBe(
			[
				'--- remote',
				'+++ local',
				'@@ -1,5 +1,5 @@',
				' a',
				'-b',
				'+B',
				' c',
				' d',
				' e',
				'@@ -8,5 +8,6 @@',
				' h',
				' i',
				' j',
				'-k',
				'+K',
				'+K2',
				' l',
				'',
			].join('\n'),
		);
		expect(feishuUnifiedDiff('', 'x\n', { from: 'a', to: 'b' })).toBe('--- a\n+++ b\n@@ -0,0 +1,1 @@\n+x\n');
	});

	it('summarizes inputs too large to compare', () => {
		const big = Array.from({ length: 3000 }, (_, index) => `l${index}`).join('\n');
		const other = Array.from({ length: 3000 }, (_, index) => `m${index}`).join('\n');
		expect(feishuUnifiedDiff(big, other, { from: 'a', to: 'b' })).toBe(
			'--- a\n+++ b\n@@ too large to diff: 3000 and 3000 changed lines @@\n',
		);
	});
});
