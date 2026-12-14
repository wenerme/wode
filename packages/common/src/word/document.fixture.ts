import { strToU8, zipSync } from 'fflate';
import { A, R, W, WP } from './xml';

/** Minimal offline OOXML package with caller-supplied WordprocessingML paragraphs. */
export const WordFixtureNamespaces = `xmlns:x="${W}" xmlns:d="${A}" xmlns:wp="${WP}" xmlns:q="${R}"`;
export const wordFixtureRelationship = (id: string, type: string, target: string, external = false) =>
	`<Relationship Id="${id}" Type="${R}/${type}" Target="${target}" ${external ? 'TargetMode="External"' : ''}/>`;
const relationships = (s: string) =>
	`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${s}</Relationships>`;
export const wordFixtureDocument = (s: string) =>
	`<x:document ${WordFixtureNamespaces}><x:body>${s}</x:body></x:document>`;
/** Raw XML text, not escaped on behalf of the caller. */
export const wordFixtureParagraph = (s: string) => `<x:p><x:r><x:t>${s}</x:t></x:r></x:p>`;
export const wordFixturePicture = (id: string, external = false) =>
	`<x:r><x:drawing><wp:inline><wp:docPr id="1" descr="图"/><d:graphic><d:graphicData><d:blip q:${external ? 'link' : 'embed'}="${id}"/></d:graphicData></d:graphic></wp:inline></x:drawing></x:r>`;

export function createDocxFixture(body: string, parts: Record<string, string | Uint8Array> = {}, links = '') {
	const files = {
		'[Content_Types].xml': `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
		'_rels/.rels': relationships(wordFixtureRelationship('main', 'officeDocument', '/word/document.xml')),
		'word/document.xml': wordFixtureDocument(body),
		'word/_rels/document.xml.rels': relationships(links),
		...parts,
	};
	return zipSync(
		Object.fromEntries(
			Object.entries(files).map(([key, value]) => [key, typeof value === 'string' ? strToU8(value) : value]),
		),
	);
}

export const WordFixtureImage = Uint8Array.from(
	atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='),
	(c) => c.charCodeAt(0),
);

export function createWordReportFixture() {
	const heading = (style: string, text: string) =>
		`<x:p><x:pPr><x:pStyle x:val="${style}"/></x:pPr><x:r><x:t>${text}</x:t></x:r></x:p>`;
	const table = `<x:tbl><x:tr><x:trPr><x:tblHeader/></x:trPr><x:tc>${wordFixtureParagraph('Item')}</x:tc><x:tc>${wordFixtureParagraph('Qty')}</x:tc></x:tr><x:tr><x:tc>${wordFixtureParagraph('中文')}</x:tc><x:tc>${wordFixtureParagraph('1')}</x:tc></x:tr></x:tbl>`;
	return createDocxFixture(
		heading('Heading1', 'Report') +
			heading('Heading2', 'Overview') +
			wordFixtureParagraph('Plain text &amp; literal &lt;tag&gt;.') +
			table +
			`<x:p>${wordFixturePicture('img')}</x:p>`,
		{ 'word/media/logo.png': WordFixtureImage },
		wordFixtureRelationship('img', 'image', 'media/logo.png'),
	);
}
