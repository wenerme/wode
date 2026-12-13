import { stripAnsi } from '@wener/utils/ansi';
import stringWidth from 'string-width';
import { describe, expect, it } from 'vitest';
import {
	collectTerminalMarkdownImages,
	describeTerminalImage,
	extractMainMarkdown,
	renderTerminalMarkdown,
	renderTuiText,
	stripMarkdownComments,
} from './index';

const MermaidFlow = '```mermaid\nflowchart LR\n  A[Start] --> B[Done]\n```';
const MermaidArt = '┌───────┐    ┌──────┐\n│ Start ├───▶│ Done │\n└───────┘    └──────┘\n';
const plainDisplay = (value: string) => stripAnsi(value.replace(/\x1b\]8;;[^\x07\x1b]*(?:\x07|\x1b\\)/gu, ''));

describe('browser-safe wcli text rendering', () => {
	it('renders GFM headings, tables, lists and fences with explicit color control', () => {
		const source =
			'# Heading\n\n- **bold**\n- `code`\n\n| Name | Value |\n| --- | --- |\n| item | 42 |\n\n```ts\nconst n = 1;\n```';
		const plain = renderTerminalMarkdown(source, { color: false });
		expect(plain).toContain('Heading');
		expect(plain).toContain('- bold');
		expect(plain).toContain('Name');
		expect(plain).toContain('const n = 1;');
		expect(plain).not.toContain('\x1b');
		expect(renderTerminalMarkdown(source, { color: true })).toContain('\x1b[');
	});
	it('keeps all heading levels visible with or without color, including Setext headings', () => {
		const source = 'First\n=====\n\nSecond\n------\n\n### **Third**\n\n#### Fourth\n\n##### Fifth\n\n###### Sixth';
		const expected = '# First\n\n## Second\n\n### Third\n\n#### Fourth\n\n##### Fifth\n\n###### Sixth\n';
		expect(renderTerminalMarkdown(source)).toBe(expected);
		expect(plainDisplay(renderTerminalMarkdown(source, { color: true }))).toBe(expected);
	});
	it('draws a Unicode grid with row separators and GFM column alignment', () => {
		const source = '| Item | Qty | Status |\n| :--- | ---: | :---: |\n| 中文 | 2 | OK |\n| Done | 101 | |';
		const expected = [
			'┌──────┬─────┬────────┐',
			'│ Item │ Qty │ Status │',
			'├──────┼─────┼────────┤',
			'│ 中文 │   2 │   OK   │',
			'├──────┼─────┼────────┤',
			'│ Done │ 101 │        │',
			'└──────┴─────┴────────┘',
			'',
		].join('\n');
		expect(renderTerminalMarkdown(source)).toBe(expected);
		expect(plainDisplay(renderTerminalMarkdown(source, { color: true }))).toBe(expected);
	});
	it('keeps inline HTML line breaks in GFM table cells', () => {
		const source = '| Place |\n| --- |\n| 北京<br>上海<BR />深圳 |';
		expect(renderTerminalMarkdown(source)).toContain('│ 北京  │\n│ 上海  │\n│ 深圳  │');
	});
	it('hard-wraps long table cells, preserving CJK, emoji, styling and OSC 8 links without breaking the grid', () => {
		const source =
			'| Name | Link |\n| --- | --- |\n| **长文本🚀abcdefghijklmnopqrstuvwxyz** | [documentation](https://example.com/docs) |';
		const width = 25;
		const rendered = renderTerminalMarkdown(source, { width, color: true, link: 'always' });
		const lines = plainDisplay(rendered).trimEnd().split('\n');
		expect(lines[0]).toMatch(/^┌─+┬─+┐$/u);
		expect(lines.at(-1)).toMatch(/^└─+┴─+┘$/u);
		expect(lines.every((line) => stringWidth(line) === width)).toBe(true);
		const rows = lines
			.filter((line) => line.startsWith('│'))
			.slice(1)
			.map((line) => line.split('│').slice(1, -1));
		expect(rows.map((row) => row[0].trim()).join('')).toBe('长文本🚀abcdefghijklmnopqrstuvwxyz');
		expect(rows.map((row) => row[1].trim()).join('')).toBe('documentation');
		expect(rendered).toContain('\x1b]8;;https://example.com/docs');
	});
	it('keeps the source table if there is not enough room for the borders and cells', () => {
		const source = '| A | B | C | D | E | F |\n| --- | --- | --- | --- | --- | --- |\n| 1 | 2 | 3 | 4 | 5 | 6 |';
		expect(renderTerminalMarkdown(source, { width: 20 })).toBe(`${source}\n`);
	});
	it('draws Mermaid fences in place and preserves raw Markdown or regular code fences', () => {
		const source = `# Before\n\n${MermaidFlow.replace('mermaid', 'MERMAID title')}\n\n## After`;
		expect(renderTerminalMarkdown(source)).toBe(`# Before\n\n${MermaidArt}\n## After\n`);
		expect(renderTuiText(source, { input: 'md', format: 'text', color: true })).toBe(renderTerminalMarkdown(source));
		expect(renderTuiText(source, { input: 'md', format: 'md' })).toBe(`${source}\n`);
		expect(renderTerminalMarkdown(`\`\`\`\`md\n${MermaidFlow}\n\`\`\`\``)).toBe(`${MermaidFlow}\n`);
	});
	it.each([
		['sequenceDiagram\n  participant Alice\n  participant Bob\n  Alice->>Bob: Hello', 'Hello', '▶'],
		['stateDiagram-v2\n  [*] --> Ready\n  Ready --> Done', 'Ready', '▼'],
		['classDiagram\n  class Animal\n  Animal <|-- Duck', 'Duck', '△'],
		['erDiagram\n  USER ||--o{ ORDER : places', 'places', '│'],
		['pie\n title Pets\n "Dogs" : 4', 'Dogs', '█'],
		['mindmap\n  root((Plan))\n    Write\n    Read', 'Write', '├──'],
		['timeline\n  title Plan\n  Monday : Draft', 'Draft', '─'],
		['gitGraph\n  commit id: "start"\n  commit id: "finish"', 'finish', '●'],
	])('renders supported diagram type %s', (diagram, label, glyph) => {
		const rendered = renderTerminalMarkdown(`~~~mermaid\n${diagram}\n~~~`);
		expect(rendered).toContain(label);
		expect(rendered).toContain(glyph);
		expect(rendered).not.toContain('~~~mermaid');
	});
	it('retains diagrams with warnings, unsupported types or excessive width as source', () => {
		const invalid = '```mermaid\nflowchart LR\n A --> B\n broken !\n other ?\n```';
		const unsupported = '```mermaid\ngantt\n title Plan\n```';
		expect(renderTerminalMarkdown(invalid)).toContain(`${invalid}\nMermaid diagram not rendered:`);
		expect(renderTerminalMarkdown(invalid)).toContain('(+1 more)');
		expect(renderTerminalMarkdown(unsupported)).toContain(
			`${unsupported}\nMermaid diagram not rendered: unsupported or invalid diagram`,
		);
		expect(renderTerminalMarkdown(MermaidFlow, { width: 20 })).toBe(
			`${MermaidFlow}\nMermaid diagram not rendered: needs 21 columns, 20 available\n`,
		);
	});
	it('uses the actual available width and preserves indentation inside quotes and lists', () => {
		const quoted = MermaidFlow.split('\n')
			.map((line) => `> ${line}`)
			.join('\n');
		expect(renderTerminalMarkdown(quoted, { width: 22 })).toContain('needs 21 columns, 20 available');
		expect(renderTerminalMarkdown(quoted, { width: 23 })).toBe(
			MermaidArt.trimEnd()
				.split('\n')
				.map((line) => `> ${line}\n`)
				.join(''),
		);
		const listed = MermaidFlow.split('\n')
			.map((line, index) => `${index ? '  ' : '- '}${line}`)
			.join('\n');
		expect(renderTerminalMarkdown(listed, { width: 23 })).toBe(
			MermaidArt.trimEnd()
				.split('\n')
				.map((line, index) => `${index ? '  ' : '- '}${line}\n`)
				.join(''),
		);
	});
	it('uses diagram colors only when enabled and links only text labels in explicit link mode', () => {
		const source = '```mermaid\nflowchart TD\n A[Docs] --> B[Done]\n click A "https://example.com/docs"\n```';
		const plain = renderTerminalMarkdown(source, { color: false, link: 'always' });
		expect(plain).not.toContain('\x1b');
		const colored = renderTerminalMarkdown(source, { color: true });
		expect(colored).toContain('\x1b[36m');
		expect(colored).not.toContain('\x1b]8;');
		const linked = renderTerminalMarkdown(source, { color: true, link: 'always' });
		expect(linked.split('\x1b]8;;https://example.com/docs')).toHaveLength(2);
		expect(plain).toContain('Docs: https://example.com/docs');
		expect(`${plainDisplay(linked)}Docs: https://example.com/docs\n`).toBe(plain);
		const unsafe = renderTerminalMarkdown(source.replace('https://example.com/docs', 'javascript:example'), {
			color: true,
			link: 'always',
		});
		expect(unsafe).not.toContain('\x1b]8;;javascript:');
	});
	it('uses detected hyperlink support automatically for ordinary links and degrades to visible hrefs without duplicates', () => {
		const source = 'See [docs](https://example.test/docs), https://example.test, and [local](./readme.md).';
		const caps = { images: null, hyperlinks: true, trueColor: true };
		const output = renderTerminalMarkdown(source, { color: true, capabilities: caps });
		expect(output).toContain('\x1b]8;;https://example.test/docs\x1b\\');
		expect(output).not.toContain('\x1b]8;;./readme.md');
		expect(renderTerminalMarkdown(source, { width: 120 })).toBe(
			'See docs (https://example.test/docs), https://example.test, and local (./readme.md).\n',
		);
		expect(renderTerminalMarkdown(source, { color: true, capabilities: caps, link: 'never' })).not.toContain('\x1b]8;');
		expect(renderTerminalMarkdown('[launch](custom:target)', { color: true, link: 'always' })).not.toContain('\x1b]8;');
	});
	it('places only standalone local image paragraphs and never wraps their binary protocol payload', () => {
		const source =
			'Before.\n\n![pic](a.png)\n\nAfter ![remote](https://example.test/a.png).\n\n| A |\n| --- |\n| ![](a.png) |\n\n```md\n![code](code.png)\n```';
		const data = Uint8Array.from(
			atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
			(c) => c.charCodeAt(0),
		);
		const info = describeTerminalImage(data, 'a.png')!;
		const images = new Map([['a.png', { ...info, image: { data } }]]);
		expect(collectTerminalMarkdownImages(source)).toEqual(['a.png']);
		const output = renderTerminalMarkdown(source, { width: 40, image: 'kitty', images, color: false });
		expect(output).toContain('Before.\n\n\x1b_G');
		expect(output).toContain('\x1b\\\n\nAfter\n![remote](https://example.test/a.png).');
		expect(output.match(/\x1b_G/gu)).toHaveLength(1);
		expect(output).toContain('Image: a.png');
		expect(output).toContain('![code](code.png)');
		const plain = renderTuiText(source, { input: 'md', format: 'text', image: 'kitty', images });
		expect(plain).not.toContain('\x1b');
		expect(plain).toContain('![pic](a.png)');
		expect(renderTerminalMarkdown('![pic](a.png)', { images, image: 'never', fallback: 'describe' })).toContain(
			'a.png image/png 1x1',
		);
		expect(renderTerminalMarkdown('![pic](a.png)', { image: 'never', fallback: 'none' })).toBe('');
	});
	it('does not request loading remote URLs, quoted/table/list images, or fenced source', () => {
		expect(
			collectTerminalMarkdownImages(
				[
					'![r](https://example.test/r.png)',
					'![](//example.test/a.png)',
					'![](file://example.test/a.png)',
					'![](file:////host/share/a.png)',
					'![](< https://example.test/spaced.png >)',
					'![](< //host/share/spaced.png >)',
					'> ![](quote.png)',
					'- ![](list.png)',
					'![local](local.png)',
				].join('\n\n'),
			),
		).toEqual(['local.png']);
	});
	it('wraps standalone image text fallbacks to width while leaving protocol payloads unwrapped', () => {
		const longFallback = renderTerminalMarkdown(
			'![very long image description](very-long-image-filename-example.png)',
			{
				width: 24,
				image: 'never',
			},
		);
		expect(longFallback.trimEnd().split('\n').length).toBeGreaterThan(1);
		expect(
			longFallback
				.trimEnd()
				.split('\n')
				.every((line) => stringWidth(line) <= 24),
		).toBe(true);
	});
	it('limits image placements even when the document repeats a loaded reference', () => {
		const data = Uint8Array.from(
			atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
			(c) => c.charCodeAt(0),
		);
		const images = new Map([['a.png', { ...describeTerminalImage(data, 'a.png')!, image: { data } }]]);
		const source = Array.from({ length: 70 }, () => '![pic](a.png)').join('\n\n');
		const output = renderTerminalMarkdown(source, { image: 'kitty', images });
		expect(output.match(/\x1b_G/gu)).toHaveLength(64);
		expect(output.match(/!\[pic\]\(a\.png\)/gu)).toHaveLength(6);
	});
	it('renders inline and display LaTeX in Markdown, also inside a GFM table', () => {
		const source = [
			String.raw`## Formula $x^2$`,
			String.raw`Euler: $e^{i\pi}+1=0$ and \(\alpha^2+\beta^2\).`,
			String.raw`$$\frac{x^2+1}{x-1}$$`,
			String.raw`\[\begin{pmatrix}1&2\\3&4\end{pmatrix}\]`,
			'| Name | Formula |\n| --- | --- |\n| sum | $x_i^2$ |',
		].join('\n\n');
		const rendered = renderTerminalMarkdown(source);
		expect(rendered).toContain('## Formula x²\n\nEuler: e^(iπ)+1 = 0 and α²+β².');
		expect(rendered).toContain('\nx²+1\n────\nx-1\n');
		expect(rendered).toContain('⎛ 1 │ 2 ⎞\n⎝ 3 │ 4 ⎠');
		expect(rendered).toContain('│ sum  │ xᵢ²     │');
		expect(renderTuiText(source, { input: 'markdown', format: 'md' })).toBe(`${source}\n`);
	});
	it('renders math fences and standalone TeX expressions without a LaTeX executable', () => {
		const formula = String.raw`\frac{x^2+1}{x-1}`;
		const fraction = 'x²+1\n────\nx-1\n';
		expect(renderTerminalMarkdown(`\`\`\`tex\n${formula}\n\`\`\``)).toBe(fraction);
		expect(renderTerminalMarkdown(`~~~LaTeX\n${formula}\n~~~`)).toBe(fraction);
		expect(renderTuiText(formula, { source: 'formula.tex' })).toBe(fraction);
		expect(renderTuiText(formula, { input: 'latex', format: 'text' })).toBe(fraction);
		expect(renderTuiText(formula, { input: 'tex', format: 'md' })).toBe(`\`\`\`latex\n${formula}\n\`\`\`\n`);
		const document = String.raw`\documentclass{article}` + '\n' + String.raw`\begin{document}Hello\end{document}`;
		expect(renderTuiText(document, { source: 'document.tex' })).toBe(`${document}\n`);
	});
	it('does not rewrite currency, shell variables or ordinary code, and keeps unsupported or oversized math', () => {
		const source = 'Costs $5 and $10; $HOME/$USER; `$x$`.';
		expect(renderTerminalMarkdown(source)).toBe('Costs $5 and $10; $HOME/$USER; $x$.\n');
		const invalid = String.raw`Unknown $x + \unknown{y}$ and \(\unknown{x}\).`;
		expect(renderTerminalMarkdown(invalid)).toBe(`${invalid}\n`);
		const tooWide = '$$\\frac{abcdefghijklmnopqrstuvwxyz}{1}$$';
		expect(renderTerminalMarkdown(tooWide, { width: 20 })).toBe(`${tooWide}\n`);
		expect(renderTerminalMarkdown(`\`\`\`js\nconst template = "$x$";\n\`\`\``)).toBe('const template = "$x$";\n');
		const orphan = '$$\nx^2\n| Name | Value |\n| --- | --- |\n| A | B |';
		expect(renderTerminalMarkdown(orphan)).toContain('$$\nx^2\n\n┌──────┬───────┐');
	});
	it('keeps CommonMark escaped bracket labels as text while rendering unambiguous bracket math', () => {
		const source =
			String.raw`Use \[not a link\] and \(not-a-link\). \(x+y\)` +
			'\n\n' +
			String.raw`\[draft\]` +
			'\n\n' +
			String.raw`\[1\]`;
		expect(renderTerminalMarkdown(source)).toBe('Use [not a link] and (not-a-link). x+y\n\n[draft]\n\n[1]\n');
	});
	it('wraps long list items to the remaining display width', () => {
		const rendered = renderTerminalMarkdown('- List\n  - LongTextabcdefghijklmnopqrstuvwxyz0123456789', { width: 20 });
		expect(rendered).toContain('  - LongText');
		expect(rendered.split('\n').every((line) => stringWidth(line) <= 20)).toBe(true);
		expect(
			rendered
				.split('\n')
				.map((line) => line.trim())
				.join(''),
		).toContain('LongTextabcdefghijklmnopqrstuvwxyz0123456789');
	});
	it('strips comments outside fences and does not emit unsafe links or raw ANSI', () => {
		const source = '<!-- hidden -->\n```html\n<!-- visible -->\n```';
		expect(stripMarkdownComments(source)).not.toContain('hidden');
		expect(stripMarkdownComments(source)).toContain('visible');
		const output = renderTerminalMarkdown(
			'[bad](javascript:alert) [](javascript:alert(1)) [good](https://example.com)\n\x1b[31mraw\x1b_Gapc-payload\x1b\\\x1bPdcs-payload\x1b\\\x1b^pm-payload\x1b\\\x1bXsos-payload\x1b\\',
			{
				color: false,
				link: 'always',
			},
		);
		expect(output).not.toContain('javascript:');
		expect(output).not.toContain('\x1b');
		expect(output).not.toContain('apc-payload');
		expect(output).not.toContain('dcs-payload');
		expect(output).not.toContain('pm-payload');
		expect(output).not.toContain('sos-payload');
		expect(output).toContain('https://example.com');

		// Empty rendered table cells must not fall back to raw cell markdown.
		const table = '| Col |\n| --- |\n| [](javascript:alert(1)) |\n| <span></span> |\n| ![](a.png) |';
		const renderedTable = renderTerminalMarkdown(table, { fallback: 'none' });
		expect(renderedTable).not.toContain('javascript:');
		expect(renderedTable).not.toContain('<span>');
		expect(renderedTable).not.toContain('a.png');

		// Unclosed OSC escapes must strip in linear time without quadratic backtracking.
		const start = performance.now();
		const stripped = renderTerminalMarkdown(`${'\x1b]'.repeat(10000)}ok`);
		expect(performance.now() - start).toBeLessThan(1000);
		expect(stripped).not.toContain('\x1b');
		expect(stripped).toContain('ok');
	});
	it('pretty prints JSON by filename and converts structured data between formats', () => {
		expect(renderTuiText('{"n":1}', { source: 'package.json' })).toBe('{\n  "n": 1\n}\n');
		expect(renderTuiText('[{"id":"01","text":"a,b"}]', { input: 'json', format: 'csv' })).toBe('id,text\n01,"a,b"\n');
		expect(JSON.parse(renderTuiText('n: 1', { input: 'yaml', format: 'json' }))).toEqual({ n: 1 });
		expect(() => renderTuiText('private-input', { input: 'json' })).toThrow('Invalid JSON input');
	});
	it('extracts main Markdown while retaining short content', () => {
		expect(
			extractMainMarkdown('# Article\n\nBody text\n\nPrivacy Policy', { title: 'Article', minChars: 0 }),
		).toContain('Body text');
		expect(extractMainMarkdown('short')).toBe('short');
	});
	it.each(['Menu', 'Sign in\nPrivacy policy', '\n\n'])('handles fully filtered Markdown: %j', (source) => {
		expect(extractMainMarkdown(source)).toBe(source.trim());
	});
});
