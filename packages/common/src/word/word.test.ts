import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { strToU8, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import {
	wordFixtureDocument as doc,
	createDocxFixture as fixture,
	WordFixtureNamespaces as namespaces,
	wordFixtureParagraph as p,
	wordFixturePicture as picture,
	wordFixtureRelationship as rel,
} from './document.fixture';
import { convertDocxToMarkdown as convert, isDocxArchive, WordDocumentError } from './index';
import { A, parseXml, R, W, WP } from './xml';

it('renders inherited headings, run formatting, visible revisions and field results', () => {
	const styles = `<x:styles ${namespaces}><x:style x:styleId="base"><x:pPr><x:outlineLvl x:val="1"/></x:pPr></x:style><x:style x:styleId="local"><x:basedOn x:val="base"/></x:style></x:styles>`;
	const body =
		`<x:p><x:pPr><x:pStyle x:val="local"/></x:pPr><x:r><x:t>中文</x:t></x:r></x:p>` +
		p('0012') +
		`<x:p><x:r><x:rPr><x:b/><x:i/><x:strike/></x:rPr><x:t>A</x:t></x:r><x:ins><x:r><x:tab/><x:t>B</x:t><x:br/></x:r></x:ins><x:del><x:r><x:t>old</x:t></x:r></x:del><x:r><x:instrText>code</x:instrText><x:t>result</x:t></x:r></x:p>`;
	expect(convert(fixture(body, { 'word/styles.xml': styles }, rel('s', 'styles', 'styles.xml'))).markdown).toBe(
		'## 中文\n\n0012\n\n~~***A***~~\tB  \nresult',
	);
});

it('coalesces adjacent runs with identical formatting before adding delimiters', () => {
	const r = (text: string, properties: string) => `<x:r><x:rPr>${properties}</x:rPr><x:t>${text}</x:t></x:r>`;
	const bold = '<x:b/>';
	const body = `<x:p>${r('季度', bold)}${r('报告', bold)}${r(' ', '')}${r('版本', '<x:i/>')}${r('二', '<x:i/>')}</x:p>`;
	const link = `<x:p><x:hyperlink q:id="url">${r('example', bold)}${r(' site', bold)}</x:hyperlink></x:p>`;
	expect(convert(fixture(body + link, {}, rel('url', 'hyperlink', 'https://example.test/', true))).markdown).toBe(
		'**季度报告** *版本二*\n\n[**example site**](https://example.test/)',
	);
});

it('preserves nested levels, start overrides and table headers', () => {
	const numbering = `<x:numbering ${namespaces}><x:abstractNum x:abstractNumId="0"><x:lvl x:ilvl="0"><x:numFmt x:val="decimal"/></x:lvl><x:lvl x:ilvl="1"><x:numFmt x:val="bullet"/></x:lvl></x:abstractNum><x:num x:numId="1"><x:abstractNumId x:val="0"/><x:lvlOverride x:ilvl="0"><x:startOverride x:val="4"/></x:lvlOverride></x:num></x:numbering>`;
	const list = [0, 1, 0]
		.map(
			(i) =>
				`<x:p><x:pPr><x:numPr><x:numId x:val="1"/><x:ilvl x:val="${i}"/></x:numPr></x:pPr><x:r><x:t>X</x:t></x:r></x:p>`,
		)
		.join('');
	const table = (header: boolean) =>
		`<x:tbl><x:tr>${header ? '<x:trPr><x:tblHeader/></x:trPr>' : ''}<x:tc>${p('A|B')}</x:tc></x:tr></x:tbl>`;
	expect(
		convert(
			fixture(
				list + table(true) + table(false),
				{ 'word/numbering.xml': numbering },
				rel('n', 'numbering', 'numbering.xml'),
			),
		).markdown,
	).toBe('4. X\n    - X\n5. X\n\n| A\\|B |\n| --- |\n\n|  |\n| --- |\n| A\\|B |');
});

it('keeps hrefs consistent, reuses image bytes and never loads external images', () => {
	const bytes = Uint8Array.of(137, 80, 78, 71);
	const body = `<x:p>${picture('img')}${picture('img')}${picture('ext', true)}<x:hyperlink q:id="url"><x:r><x:t>site</x:t></x:r></x:hyperlink></x:p>`;
	const input = fixture(
		body,
		{ 'word/media/one.png': bytes },
		rel('img', 'image', 'media/one.png') +
			rel('ext', 'image', 'https://example.test/image', true) +
			rel('url', 'hyperlink', 'https://example.test/', true),
	);
	const imageHref = vi.fn(() => '../my files/(1).png');
	const result = convert(input, { imageHref });
	expect(imageHref).toHaveBeenCalledExactlyOnceWith({ href: 'assets/image-1.png', filename: 'image-1.png' }, 0);
	const href = '../my%20files/%281%29.png';
	expect(result.markdown).toBe(
		`![图](${href})![图](${href})[图](https://example.test/image)[site](https://example.test/)`,
	);
	expect(result.images).toEqual([{ href, filename: 'image-1.png', mediaType: 'image/png', data: bytes }]);
	expect(result.images[0].data.buffer).not.toBe(input.buffer);
	expect(result.warnings).toHaveLength(1);
	expect(convert(input).markdown).toContain('![图](assets/image-1.png)');
});

it('normalizes strict OOXML namespaces and preserves literal text punctuation', () => {
	const strict = doc(p('literal &lt;tag&gt; &amp; $x^2$ [ref]') + p('---') + p('='))
		.replaceAll(W, 'http://purl.oclc.org/ooxml/wordprocessingml/main')
		.replaceAll(A, 'http://purl.oclc.org/ooxml/drawingml/main')
		.replaceAll(R, 'http://purl.oclc.org/ooxml/officeDocument/relationships')
		.replaceAll(WP, 'http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing');
	expect(parseXml(strToU8(strict)).uri).toBe(W);
	expect(convert(fixture('', { 'word/document.xml': strict })).markdown).toBe(
		String.raw`literal \<tag\> \& \$x^2\$ &#91;ref&#93;` + '\n\n--\\-\n\n\\=',
	);
});

it('validates the ZIP envelope, part paths, XML bounds and syntax', () => {
	for (const bytes of [
		new Uint8Array(),
		new Uint8Array(16 * 1024 * 1024 + 1),
		zipSync({ other: strToU8('not Word') }),
		fixture('', { 'word/./unused.xml': '' }),
		fixture('', { 'word/Document.xml': '' }),
		fixture('', { 'word/document.xml': '<!DOCTYPE example>' + doc('') }),
		fixture(p('&undefined;')),
		fixture('<x:p>'),
		fixture('<x:ins>'.repeat(129) + '</x:ins>'.repeat(129)),
		fixture('', {}, rel('x', 'image', '../../outside.png')),
		fixture('', { 'word/document.xml': new Uint8Array(8 * 1024 * 1024 + 1) }),
	]) {
		expect(() => convert(bytes)).toThrow(WordDocumentError);
	}
	expect(convert(fixture(p('ok'), { 'custom/unused.xml': '<invalid' })).markdown).toBe('ok');
});

it('propagates the abort reason', () => {
	const controller = new AbortController(),
		reason = new Error('cancel');
	controller.abort(reason);
	expect(() => convert(new Uint8Array(), { signal: controller.signal })).toThrow(reason);
});

it('recognizes package metadata without parsing the document body', () => {
	expect(isDocxArchive(fixture('', { 'word/document.xml': '<unfinished' }))).toBe(true);
	expect(isDocxArchive(zipSync({ test: strToU8('ok') }))).toBe(false);
	expect(isDocxArchive(strToU8('plain text'))).toBe(false);
	expect(() => isDocxArchive(Uint8Array.of(80, 75, 3, 4))).toThrow(WordDocumentError);
});

it('executes a browser bundle without Node globals or network', async () => {
	const bundle = await build({
		entryPoints: [fileURLToPath(new URL('./index.ts', import.meta.url))],
		bundle: true,
		platform: 'browser',
		format: 'iife',
		globalName: 'Word',
		write: false,
	});
	const result = runInNewContext(`${bundle.outputFiles[0].text}\nWord.convertDocxToMarkdown(data).markdown`, {
		data: fixture(p('独立')),
		TextDecoder,
		TextEncoder,
	});
	expect(result).toBe('独立');
});

it('normalizes CR/LF, flattens heading and hyperlink line breaks, and escapes heading trailing hashes', () => {
	const heading = (level: number, inner: string) =>
		`<x:p><x:pPr><x:outlineLvl x:val="${level}"/></x:pPr>${inner}</x:p>`;
	const body =
		p('a&#13;&#10;b&#13;c&#10;d') +
		heading(0, '<x:r><x:t>Title</x:t><x:br/><x:t>Part #</x:t></x:r>') +
		heading(1, '<x:r><x:t>C#</x:t></x:r>') +
		heading(1, '<x:r><x:t>###</x:t></x:r>') +
		'<x:p><x:hyperlink q:id="url"><x:r><x:t>go</x:t><x:br/><x:t>here</x:t></x:r></x:hyperlink></x:p>' +
		'<x:tbl><x:tr><x:tc><x:p><x:r><x:t>row1</x:t><x:br/><x:t>row2</x:t></x:r></x:p></x:tc></x:tr></x:tbl>';
	expect(convert(fixture(body, {}, rel('url', 'hyperlink', 'https://example.test/', true))).markdown).toBe(
		'a b c d\n\n# Title Part \\#\n\n## C#\n\n## \\###\n\n[go here](https://example.test/)\n\n|  |\n| --- |\n| row1<br>row2 |',
	);
});

it('trims plain paragraph indentation, escapes bare ordered list markers, clamps list depth, and honors numFmt none', () => {
	const numbering = `<x:numbering ${namespaces}><x:abstractNum x:abstractNumId="0"><x:lvl x:ilvl="0"><x:numFmt x:val="decimal"/></x:lvl><x:lvl x:ilvl="1"><x:numFmt x:val="none"/></x:lvl><x:lvl x:ilvl="2"><x:numFmt x:val="bullet"/></x:lvl><x:lvl x:ilvl="3"><x:numFmt x:val="decimal"/></x:lvl></x:abstractNum><x:num x:numId="1"><x:abstractNumId x:val="0"/></x:num></x:numbering>`;
	const item = (ilvl: number, text: string) =>
		`<x:p><x:pPr><x:numPr><x:numId x:val="1"/><x:ilvl x:val="${ilvl}"/></x:numPr></x:pPr><x:r><x:t>${text}</x:t></x:r></x:p>`;
	const body =
		'<x:p><x:r><x:tab/><x:t>indented</x:t></x:r></x:p>' +
		p('    # not a heading') +
		p('1.') +
		p('2)') +
		item(2, 'starts deep') +
		item(3, 'child') +
		item(2, 'sibling') +
		item(1, 'suppressed') +
		item(0, 'top') +
		item(3, 'clamped child');
	const result = convert(fixture(body, { 'word/numbering.xml': numbering }, rel('n', 'numbering', 'numbering.xml')));
	expect(result.markdown).toBe(
		'indented\n\n\\# not a heading\n\n1\\.\n\n2\\)\n\n- starts deep\n    1. child\n- sibling\n\nsuppressed\n\n1. top\n    1. clamped child',
	);
	expect(result.warnings).toEqual([]);
});

it('resolves case-insensitive and percent-encoded OPC parts, skips directories, avoids extensionless mime match, and handles EOCD comment signatures', () => {
	const png = Uint8Array.of(137, 80, 78, 71);
	const files: Record<string, Uint8Array> = {
		'word/': new Uint8Array(),
		'word/media/': new Uint8Array(),
		'[Content_Types].xml': strToU8(
			`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/Document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
		),
		'_rels/.rels': strToU8(
			`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('main', 'officeDocument', '/word/document.xml')}</Relationships>`,
		),
		'word/Document.xml': strToU8(doc(`<x:p>${picture('img')}${picture('bad')}</x:p>`)),
		'word/_rels/Document.xml.rels': strToU8(
			`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rel('img', 'image', 'media/my%20image.png')}${rel('bad', 'image', '/png')}</Relationships>`,
		),
		'word/media/my image.png': png,
		png,
	};
	const baseZip = zipSync(files);
	// Append a 30-byte ZIP comment containing a fake EOCD signature PK\x05\x06.
	const comment = new Uint8Array(30);
	comment.set([0x50, 0x4b, 0x05, 0x06], 2);
	const withComment = new Uint8Array(baseZip.length + comment.length);
	withComment.set(baseZip);
	withComment.set(comment, baseZip.length);
	new DataView(withComment.buffer).setUint16(baseZip.length - 2, comment.length, true);

	const result = convert(withComment);
	expect(result.markdown).toBe('![图](assets/image-1.png)图');
	expect(result.images).toHaveLength(1);
	expect(result.images[0].data).toEqual(png);
	expect(result.warnings).toContain('An unsupported drawing or missing image was replaced with its label.');
});

it('enforces metadata part size caps and avoids pre-allocating untrusted inflate sizes', () => {
	const oversizedMeta = `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${' '.repeat(1024 * 1024)}</Types>`;
	expect(() => convert(fixture(p('ok'), { '[Content_Types].xml': oversizedMeta }))).toThrow(WordDocumentError);

	const oversizedRels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${' '.repeat(1024 * 1024)}</Relationships>`;
	expect(() => convert(fixture(p('ok'), { 'word/_rels/document.xml.rels': oversizedRels }))).toThrow(WordDocumentError);

	// Tamper declared uncompressed size of a deflated entry to 8 MiB with corrupt payload.
	const valid = fixture(p('hello world'.repeat(100)));
	const tampered = new Uint8Array(valid);
	const view = new DataView(tampered.buffer);
	const eocd = tampered.length - 22;
	let pos = view.getUint32(eocd + 16, true);
	const count = view.getUint16(eocd + 10, true);
	for (let i = 0; i < count; i++) {
		const nameLen = view.getUint16(pos + 28, true);
		const name = new TextDecoder().decode(tampered.subarray(pos + 46, pos + 46 + nameLen));
		if (name === 'word/document.xml') {
			const local = view.getUint32(pos + 42, true);
			const fakeSize = 8 * 1024 * 1024;
			view.setUint32(pos + 24, fakeSize, true);
			view.setUint32(local + 22, fakeSize, true);
			const dataStart = local + 30 + nameLen + view.getUint16(local + 28, true);
			tampered[dataStart] ^= 0xff;
			break;
		}
		pos += 46 + nameLen + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
	}
	expect(() => convert(tampered)).toThrow(WordDocumentError);
});

it('guards hyperlink targets, tolerates empty external rel targets, and preserves imageHref callback errors', () => {
	const sp = '<x:r><x:t> </x:t></x:r>';
	const body =
		`<x:p><x:hyperlink q:id="int"><x:r><x:t>secret</x:t></x:r></x:hyperlink>${sp}` +
		`<x:hyperlink x:anchor="sec-1"><x:r><x:t>bookmark</x:t></x:r></x:hyperlink>${sp}` +
		`<x:hyperlink q:id="frag" x:anchor="extra"><x:r><x:t>frag</x:t></x:r></x:hyperlink>${sp}` +
		'<x:hyperlink q:id="empty"><x:r><x:t>empty</x:t></x:r></x:hyperlink></x:p>';
	const links =
		rel('int', 'hyperlink', 'media/one.png') +
		rel('frag', 'hyperlink', 'https://example.test/#keep', true) +
		rel('empty', 'hyperlink', '', true);
	const result = convert(fixture(body, { 'word/media/one.png': Uint8Array.of(1, 2, 3, 4) }, links));
	expect(result.markdown).toBe('secret [bookmark](#sec-1) [frag](https://example.test/#keep) empty');
	expect(result.warnings).toContain('A hyperlink target was omitted.');

	// Duplicate IDs (even with empty external targets) and empty internal non-hyperlink targets still fail.
	expect(() =>
		convert(fixture(p('ok'), {}, rel('dup', 'hyperlink', '', true) + rel('dup', 'hyperlink', '', true))),
	).toThrow(WordDocumentError);
	expect(() => convert(fixture(p('ok'), {}, rel('bad', 'styles', '')))).toThrow(WordDocumentError);

	// Caller errors in imageHref must not be swallowed into WordDocumentError.
	const boom = new TypeError('caller boom');
	expect(() =>
		convert(
			fixture(
				`<x:p>${picture('img')}</x:p>`,
				{ 'word/media/one.png': Uint8Array.of(137, 80, 78, 71) },
				rel('img', 'image', 'media/one.png'),
			),
			{
				imageHref() {
					throw boom;
				},
			},
		),
	).toThrow(boom);
});

it('handles table gridSpan, wrapper unwrapping, nested table warnings, noBreakHyphen, character styles, drawing fallbacks, and nested container budget', () => {
	const styles = `<x:styles ${namespaces}><x:style x:type="character" x:styleId="Strong"><x:name x:val="Strong"/><x:rPr><x:b/></x:rPr></x:style><x:style x:type="character" x:styleId="Emphasis"><x:name x:val="Emphasis"/><x:rPr><x:i/></x:rPr></x:style></x:styles>`;
	const tblSpanOne = `<x:tbl><x:tr><x:tc><x:tcPr><x:gridSpan x:val="1"/></x:tcPr>${p('solo')}</x:tc></x:tr></x:tbl>`;
	expect(convert(fixture(tblSpanOne)).warnings).toEqual([]);

	const tbl =
		'<x:tbl>' +
		`<x:sdt><x:sdtContent><x:tr><x:trPr><x:tblHeader/></x:trPr><x:tc><x:tcPr><x:gridSpan x:val="2"/></x:tcPr>${p('AB')}</x:tc><x:ins><x:tc>${p('C')}</x:tc></x:ins></x:tr></x:sdtContent></x:sdt>` +
		`<x:tr><x:tc>${p('A')}</x:tc><x:tc>${p('B')}</x:tc><x:tc><x:tbl><x:tr><x:tc>${p('inner')}</x:tc></x:tr></x:tbl></x:tc></x:tr>` +
		'</x:tbl>';
	const runs =
		'<x:p><x:r><x:rPr><x:rStyle x:val="Strong"/></x:rPr><x:t>bold</x:t></x:r>' +
		'<x:r><x:t> </x:t></x:r>' +
		'<x:r><x:rPr><x:rStyle x:val="Emphasis"/></x:rPr><x:t>ital</x:t></x:r>' +
		'<x:r><x:t> </x:t></x:r>' +
		'<x:r><x:rPr><x:rStyle x:val="Strong"/><x:b x:val="0"/></x:rPr><x:t>plain</x:t></x:r>' +
		'<x:r><x:t> co</x:t><x:noBreakHyphen/><x:t>op</x:t></x:r></x:p>';
	const drawings =
		'<x:p><x:r><x:drawing><wp:inline><wp:docPr id="1" descr="   " title="Chart"/><d:graphic><d:graphicData><d:blip q:embed="" q:link="ext"/></d:graphicData></d:graphic></wp:inline></x:drawing></x:r>' +
		'<x:r><x:drawing><wp:inline><wp:docPr id="2" descr="  "/><d:graphic><d:graphicData><d:blip q:embed="missing"/></d:graphicData></d:graphic></wp:inline></x:drawing></x:r></x:p>';
	const result = convert(
		fixture(
			tbl + runs + drawings,
			{ 'word/styles.xml': styles },
			rel('s', 'styles', 'styles.xml') + rel('ext', 'image', 'https://example.test/chart.png', true),
		),
	);
	expect(result.markdown).toBe(
		'| AB |  | C |\n| --- | --- | --- |\n| A | B | \\|  \\|<br>\\| --- \\|<br>\\| inner \\| |\n\n**bold** *ital* plain co-op\n\n[Chart](https://example.test/chart.png)Image',
	);
	expect(result.warnings).toContain('Merged table cells were flattened.');
	expect(result.warnings).toContain('Nested tables were flattened.');
	expect(result.warnings).toContain('External images are represented as links.');
	expect(result.warnings).toContain('An unsupported drawing or missing image was replaced with its label.');

	// Deeply nested containers must not double-count leaf output against the 24 MiB budget.
	const payload = 'a'.repeat(1024 * 1024);
	const nested = '<x:sdt><x:sdtContent>'.repeat(30) + p(payload) + '</x:sdtContent></x:sdt>'.repeat(30);
	expect(convert(fixture(nested)).markdown).toBe(payload);
});
