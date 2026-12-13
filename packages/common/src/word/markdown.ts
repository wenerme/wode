import type { Relationship } from './index';
import { check } from './types';
import { A, attr, child, children, type Element, R, val, W, WP } from './xml';

interface InlineText {
	text: string;
	mark?: string;
}

/** Merge Word's fragmented runs before emitting Markdown delimiters. */
function formatInline(parts: InlineText[]): string {
	const output: string[] = [];
	let pending: string[] = [];
	let mark = '';
	const flush = () => {
		const text = pending.join('');
		pending = [];
		if (!mark || !text.trim()) output.push(text);
		else {
			const start = text.length - text.trimStart().length;
			const end = text.trimEnd().length;
			output.push(text.slice(0, start), mark, text.slice(start, end), [...mark].reverse().join(''), text.slice(end));
		}
	};
	for (const part of parts) {
		if (!part.text) continue;
		const next = part.mark ?? '';
		if (next !== mark) {
			flush();
			mark = next;
		}
		pending.push(part.text);
	}
	flush();
	return output.join('');
}

// Word text is literal, not Markdown source. Numeric bracket entities avoid the
// renderer's backslash-delimited math syntax. Other escapes preserve punctuation.
const escape = (s: string) =>
	s
		.replace(/[\u007f-\u009f]/gu, '')
		.replace(/([\\`*_~\[\]<>&$!])/gu, (c) => (c === '[' || c === ']' ? `&#${c.charCodeAt(0)};` : `\\${c}`));
const toggle = (e?: Element) => (e ? !['0', 'false', 'off'].includes(attr(e, 'val') ?? '') : undefined);
const enabled = (e?: Element) => Boolean(toggle(e));
const strikeToggle = (pr?: Element) => {
	const s = toggle(child(pr, 'strike')),
		d = toggle(child(pr, 'dstrike'));
	if (s === undefined && d === undefined) return undefined;
	return Boolean(s || d);
};
export function destination(url: string) {
	return url.replace(/[\s()<>\\"|\u0000-\u001f\u007f-\u009f]/gu, (c) =>
		c === '(' ? '%28' : c === ')' ? '%29' : encodeURIComponent(c),
	);
}
function descendant(e: Element, name: string, uri: string): Element | undefined {
	if (e.name === name && e.uri === uri) return e;
	for (const n of e.kids) {
		const found = descendant(n, name, uri);
		if (found) return found;
	}
	return undefined;
}
function indexed(root: Element | undefined, name: string, key: string) {
	return new Map(children(root, name).map((e) => [attr(e, key), e]));
}
function collect(parent: Element, name: string): Element[] {
	const out: Element[] = [];
	for (const n of parent.kids) {
		if (n.uri !== W) continue;
		if (n.name === name) out.push(n);
		else if (n.name === 'sdt') {
			const content = child(n, 'sdtContent');
			if (content) out.push(...collect(content, name));
		} else if (n.name === 'sdtContent' || n.name === 'ins' || n.name === 'moveTo' || n.name === 'customXml') {
			out.push(...collect(n, name));
		}
	}
	return out;
}
const plainParagraph = (text: string) =>
	text
		.replace(/^[ \t]+/gm, '')
		.replace(
			/^(#{1,6}(?=\s|$)|[-+](?=\s|$)|\d{1,9}[.)](?=\s|$)|(?:=+|-+)(?=[ \t]*$))/gm,
			(_, marker: string) => marker.slice(0, -1) + '\\' + marker.slice(-1),
		);

export function renderBody(
	body: Element,
	styles: Element | undefined,
	numbering: Element | undefined,
	rels: Map<string, Relationship>,
	image: (path: string) => string | undefined,
	warnings: Set<string>,
) {
	const styleMap = indexed(styles, 'style', 'styleId');
	const abstracts = indexed(numbering, 'abstractNum', 'abstractNumId'),
		nums = indexed(numbering, 'num', 'numId');
	const levels = new Map<Element, Map<string | undefined, Element>>();
	const levelFor = (parent: Element | undefined, name: string, depth: string) => {
		if (!parent) return undefined;
		if (!levels.has(parent)) levels.set(parent, indexed(parent, name, 'ilvl'));
		return levels.get(parent)!.get(depth);
	};
	const counters = new Map<string, number[]>();
	let expanded = 0;
	let tableDepth = 0;
	const budget = (length: number) => {
		expanded += length;
		check(expanded <= 24 * 1024 * 1024);
	};
	function runMark(pr: Element | undefined) {
		let bold = toggle(child(pr, 'b')),
			italic = toggle(child(pr, 'i')),
			strike = strikeToggle(pr);
		let styleId = val(pr, 'rStyle');
		const seen = new Set<string>();
		while (styleId && !seen.has(styleId)) {
			check(seen.size < 64);
			seen.add(styleId);
			const s = styleMap.get(styleId),
				sr = child(s, 'rPr');
			bold ??= toggle(child(sr, 'b'));
			italic ??= toggle(child(sr, 'i'));
			strike ??= strikeToggle(sr);
			const name = (val(s, 'name') ?? styleId).toLowerCase();
			if (bold === undefined && name === 'strong') bold = true;
			if (italic === undefined && name === 'emphasis') italic = true;
			styleId = val(s, 'basedOn');
		}
		return (strike ? '~~' : '') + (bold ? '**' : '') + (italic ? '*' : '');
	}
	function drawing(e: Element) {
		const props = descendant(e, 'docPr', WP),
			blip = descendant(e, 'blip', A);
		const rawAlt = attr(props, 'descr', '')?.trim() || attr(props, 'title', '')?.trim() || 'Image';
		const alt = escape(rawAlt.replace(/\s+/gu, ' '));
		const rel = rels.get(attr(blip, 'embed', R) || attr(blip, 'link', R) || '');
		if (rel?.type === 'image') {
			if (!rel.external) {
				const href = image(rel.target);
				if (href) {
					const out = `![${alt}](${href})`;
					budget(out.length);
					return out;
				}
			} else if (/^https?:\/\//i.test(rel.target)) {
				warnings.add('External images are represented as links.');
				const out = `[${alt}](${destination(rel.target)})`;
				budget(out.length);
				return out;
			}
		}
		warnings.add('An unsupported drawing or missing image was replaced with its label.');
		budget(alt.length);
		return alt;
	}
	function inline(e: Element): InlineText[] {
		if (e.uri !== W) {
			warnings.add('Unsupported embedded content was omitted.');
			return [];
		}
		const contents = () => e.kids.flatMap(inline);
		switch (e.name) {
			case 't': {
				const text = escape(e.text.replace(/\r\n?|\n/g, ' '));
				budget(text.length);
				return [{ text }];
			}
			case 'tab':
				budget(1);
				return [{ text: '\t' }];
			case 'noBreakHyphen':
				budget(1);
				return [{ text: '-' }];
			case 'cr':
			case 'br':
				budget(3);
				return [{ text: '  \n' }];
			case 'drawing':
				return [{ text: drawing(e) }];
			case 'ins':
			case 'moveTo':
			case 'smartTag':
			case 'sdtContent':
			case 'fldSimple':
			case 'customXml':
				return contents();
			case 'sdt':
				return child(e, 'sdtContent')?.kids.flatMap(inline) ?? [];
			case 'r': {
				const text = formatInline(contents()),
					mark = runMark(child(e, 'rPr'));
				if (mark && text.trim()) budget(mark.length * 2);
				return [{ text, mark }];
			}
			case 'hyperlink': {
				const parts = contents(),
					anchor = attr(e, 'anchor'),
					rel = rels.get(attr(e, 'id', R) ?? '');
				const target = rel?.type === 'hyperlink' && rel.external ? rel.target : '';
				const safeTarget = target && /^(?:https?:\/\/|mailto:|#)/i.test(target) ? target : '';
				const href = safeTarget
					? safeTarget + (anchor && !safeTarget.includes('#') ? `#${anchor}` : '')
					: !rel && anchor
						? `#${anchor}`
						: '';
				if (href) {
					const encoded = destination(href);
					budget(encoded.length + 4);
					const label = formatInline(parts).replace(/[ \t]*[\r\n]+[ \t]*/g, ' ');
					return [{ text: `[${label}](${encoded})` }];
				}
				warnings.add('A hyperlink target was omitted.');
				return parts;
			}
			case 'object':
			case 'pict':
			case 'footnoteReference':
			case 'endnoteReference':
				warnings.add('An embedded object or note reference was omitted.');
		}
		return [];
	}
	function paragraph(e: Element, listStack: number[]) {
		const pr = child(e, 'pPr');
		let styleId = val(pr, 'pStyle'),
			outline = val(pr, 'outlineLvl');
		let numId = val(child(pr, 'numPr'), 'numId'),
			depth = val(child(pr, 'numPr'), 'ilvl');
		const seen = new Set<string>();
		while (styleId && !seen.has(styleId)) {
			check(seen.size < 64);
			seen.add(styleId);
			const s = styleMap.get(styleId),
				p = child(s, 'pPr');
			outline ??= val(p, 'outlineLvl');
			const heading = /^heading\s*([1-9])$/i.exec(val(s, 'name') ?? '') ?? /^heading([1-9])$/i.exec(styleId);
			if (outline === undefined && heading) outline = String(Number(heading[1]) - 1);
			numId ??= val(child(p, 'numPr'), 'numId');
			depth ??= val(child(p, 'numPr'), 'ilvl');
			styleId = val(s, 'basedOn');
		}
		const text = formatInline(e.kids.flatMap(inline));
		if (!text.trim()) return { text: '', list: false };
		if (outline !== undefined && /^[0-8]$/.test(outline)) {
			const hashes = Math.min(6, +outline + 1);
			const heading = text
				.replace(/[ \t]*[\r\n]+[ \t]*/g, ' ')
				.trim()
				.replace(/(^|[ \t]+)(#+)$/, '$1\\$2');
			budget(hashes + 1);
			return { text: `${'#'.repeat(hashes)} ${heading}`, list: false };
		}
		if (!numId || numId === '0') return { text: plainParagraph(text), list: false };
		const level = /^[0-8]$/.test(depth ?? '') ? Number(depth) : 0;
		const num = nums.get(numId),
			abstract = abstracts.get(val(num, 'abstractNumId'));
		const override = levelFor(num, 'lvlOverride', String(level));
		const lvl = child(override, 'lvl') ?? levelFor(abstract, 'lvl', String(level));
		const format = val(lvl, 'numFmt');
		if (format === 'none') return { text: plainParagraph(text), list: false };
		const counts = counters.get(numId) ?? [];
		counts.length = level + 1;
		const start = val(override, 'startOverride') ?? val(lvl, 'start') ?? '1';
		counts[level] = counts[level] === undefined ? (/^\d{1,9}$/.test(start) ? Number(start) : 1) : counts[level] + 1;
		counters.set(numId, counts);
		if (format !== 'decimal' && format !== 'bullet') warnings.add('A list numbering format was simplified.');
		while (listStack.length && listStack[listStack.length - 1] > level) listStack.pop();
		if (!listStack.length || listStack[listStack.length - 1] < level) listStack.push(level);
		const indent = listStack.length - 1;
		const prefix = '    '.repeat(indent) + (format && format !== 'bullet' ? `${counts[level]}. ` : '- ');
		budget(prefix.length);
		return {
			text: prefix + text.replace(/^[ \t]+/gm, ''),
			list: true,
		};
	}
	function table(e: Element) {
		if (tableDepth > 0) warnings.add('Nested tables were flattened.');
		tableDepth++;
		try {
			const rows = collect(e, 'tr');
			const cells = rows.map((row) => {
				const out: string[] = [];
				for (const cell of collect(row, 'tc')) {
					const pr = child(cell, 'tcPr');
					const spanAttr = val(pr, 'gridSpan');
					const span = spanAttr && /^[1-9]\d*$/.test(spanAttr) ? Number(spanAttr) : 1;
					check(span <= 4096);
					if (span > 1 || child(pr, 'vMerge') || child(pr, 'hMerge')) {
						warnings.add('Merged table cells were flattened.');
					}
					out.push(
						blocks(cell)
							.replace(/[ \t]*[\r\n]+[ \t]*/g, '<br>')
							.replace(/\|/g, '\\|'),
					);
					if (span > 1) {
						budget((span - 1) * 3);
						for (let i = 1; i < span; i++) out.push('');
					}
				}
				return out;
			});
			const width = cells.reduce((w, r) => Math.max(w, r.length), 0);
			if (!width) return '';
			budget((cells.length + 2) * (width * 3 + 4) + width * 3);
			const line = (r: string[], fill = '') =>
				'| ' + Array.from({ length: width }, (_, i) => r[i] ?? fill).join(' | ') + ' |';
			const header = enabled(child(child(rows[0], 'trPr'), 'tblHeader')) ? cells.shift()! : [];
			return [line(header), line([], '---'), ...cells.map((r) => line(r))].join('\n');
		} finally {
			tableDepth--;
		}
	}
	function blocks(e: Element): string {
		const result: string[] = [];
		let previousList = false;
		const listStack: number[] = [];
		for (const n of e.kids) {
			let text: string,
				list = false;
			if (n.uri !== W) {
				warnings.add('Unsupported embedded content was omitted.');
				continue;
			}
			if (n.name === 'p') ({ text, list } = paragraph(n, listStack));
			else if (n.name === 'tbl') text = table(n);
			else if (n.name === 'sdt') {
				const content = child(n, 'sdtContent');
				text = content ? blocks(content) : '';
			} else if (['sdtContent', 'ins', 'moveTo', 'customXml'].includes(n.name)) text = blocks(n);
			else {
				if (n.name === 'altChunk') warnings.add('An alternative-format part was omitted.');
				continue;
			}
			if (!text) continue;
			if (!list) listStack.length = 0;
			if (result.length) {
				const sep = list && previousList ? '\n' : '\n\n';
				budget(sep.length);
				result.push(sep);
			}
			result.push(text);
			previousList = list;
		}
		return result.join('');
	}
	return blocks(body);
}
