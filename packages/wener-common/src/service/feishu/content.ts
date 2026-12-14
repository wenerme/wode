/**
 * Pure content conversions shared by every host: message content following lark-cli `shortcuts/im/helpers.go`,
 * and the local Markdown tidy-up before a Docx conversion. No I/O: the CLI reads inputs and composes these.
 */

export const FEISHU_UPLOAD_FILE_TYPES = ['opus', 'mp4', 'pdf', 'doc', 'xls', 'ppt', 'stream'] as const;
export type FeishuUploadFileType = (typeof FEISHU_UPLOAD_FILE_TYPES)[number];

/** As lark-cli `detectIMFileType`: the upload type from the extension, `stream` otherwise. */
export function feishuDetectFileType(path: string): FeishuUploadFileType {
	const extension = /\.([A-Za-z0-9]+)$/u.exec(path)?.[1]?.toLowerCase() ?? '';
	if (['opus', 'ogg'].includes(extension)) return 'opus';
	if (['mp4', 'mov', 'avi', 'mkv', 'webm'].includes(extension)) return 'mp4';
	if (extension === 'pdf') return 'pdf';
	if (['doc', 'docx'].includes(extension)) return 'doc';
	if (['xls', 'xlsx', 'csv'].includes(extension)) return 'xls';
	if (['ppt', 'pptx'].includes(extension)) return 'ppt';
	return 'stream';
}

const FENCED = /```[\s\S]*?```/gu;

/**
 * As lark-cli `optimizeMarkdownStyle`: keep code blocks, downgrade headings when H1–H3 are present
 * (H1 → H4, H2–H6 → H5), separate consecutive headings and tables with blank lines, collapse blank
 * runs, and drop images that are not `img_` keys (remote images are not downloaded here).
 */
export function feishuOptimizeMarkdown(text: string): string {
	const blocks: string[] = [];
	let result = text.replace(FENCED, (block) => `___CB_${blocks.push(block) - 1}___`);
	if (/^#{1,3} /mu.test(text)) {
		result = result.replace(/^#{2,6} (.+)$/gmu, '##### $1').replace(/^# (.+)$/gmu, '#### $1');
	}
	result = result
		.replace(/^(#{4,5} .+)\n{1,2}(#{4,5} )/gmu, '$1\n\n$2')
		.replace(/^([^|\n].*)\n(\|.+\|)/gmu, '$1\n\n$2')
		.replace(/((?:^\|.+\|[^\S\n]*\n?)+)/gmu, '$1\n');
	blocks.forEach((block, index) => {
		result = result.replace(`___CB_${index}___`, () => block);
	});
	result = result.replace(/\n{3,}/gu, '\n\n');
	if (result.includes('![')) {
		result = result.replace(/!\[[^\]]*\]\(([^)\s]+)\)/gu, (image, url: string) =>
			url.startsWith('img_') ? image : '',
		);
	}
	return result;
}

/**
 * Replace fenced code blocks as CommonMark reads them: an opening fence of at least three backticks or tildes,
 * indented at most three spaces (a backtick fence's info string has no backtick); a closing fence of the same
 * character, at least as long, indented at most three spaces and followed only by spaces; an unclosed fence runs
 * to the end. Markdown inside is literal text. Indented code blocks are not recognized (fail closed).
 */
function replaceFencedCode(text: string, replace: (block: string) => string): string {
	const lines = text.split('\n');
	const out: string[] = [];
	for (let index = 0; index < lines.length; index++) {
		const open = /^ {0,3}(`{3,}|~{3,})(.*)$/u.exec(lines[index]!);
		if (!open || (open[1]![0] === '`' && open[2]!.includes('`'))) {
			out.push(lines[index]!);
			continue;
		}
		const fence = open[1]!;
		const close = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`, 'u');
		let end = index + 1;
		while (end < lines.length && !close.test(lines[end]!)) end++;
		const last = Math.min(end, lines.length - 1);
		out.push(replace(lines.slice(index, last + 1).join('\n')));
		index = last;
	}
	return out.join('\n');
}
const label = (value: string) => value.trim().replace(/\s+/gu, ' ').toLowerCase();

/** Whether the character at `index` is escaped: an odd run of backslashes right before it. */
function escaped(text: string, index: number): boolean {
	let count = 0;
	for (let at = index - 1; at >= 0 && text[at] === '\\'; at--) count++;
	return count % 2 === 1;
}

/**
 * Blank out inline code spans as CommonMark reads them: an unescaped run of N backticks opens a span that the
 * next run of exactly N backticks closes; a run without a closing match stays literal text. The caller passes one
 * paragraph at a time, so a span never reaches across a blank line.
 */
function withoutCodeSpans(text: string): string {
	let out = '';
	let index = 0;
	while (index < text.length) {
		if (text[index] !== '`' || escaped(text, index)) {
			out += text[index++];
			continue;
		}
		let end = index;
		while (text[end] === '`') end++;
		const run = end - index;
		let close = -1;
		for (let at = end; at < text.length; ) {
			if (text[at] !== '`') {
				at++;
				continue;
			}
			let stop = at;
			while (text[stop] === '`') stop++;
			if (stop - at === run) {
				close = stop;
				break;
			}
			at = stop;
		}
		if (close < 0) {
			out += text.slice(index, end);
			index = end;
			continue;
		}
		out += ' '.repeat(close - index);
		index = close;
	}
	return out;
}

/** A Markdown image, in document order. */
export interface FeishuMarkdownImage {
	/** `inline` `![alt](src)`, `reference` `![alt][ref]`/`![alt][]`/`![ref]`, or `html` `<img>`. */
	kind: 'inline' | 'reference' | 'html';
	/**
	 * The destination with its backslash escapes resolved (angle brackets removed). Absent for HTML, for a reference
	 * never defined, and for a destination that cannot be read as exactly one (see {@link FeishuMarkdownImage.problem}).
	 */
	src?: string;
	/** The destination as written, without angle brackets. */
	written?: string;
	/** Why there is no `src`: a reference that is not defined, or a destination that cannot be read unambiguously. */
	problem?: 'undefined' | 'unreadable';
}

/** ASCII punctuation, which a backslash escapes (CommonMark). */
const ESCAPABLE = /^[!-/:-@[-`{-~]$/u;
const unescapeMarkdown = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/gu, '$1');
/** An HTML entity or numeric character reference: CommonMark decodes it in a destination, a converter may not. */
const ENTITY = /&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/u;

/** Whether a blank line starts at `at` (a line ending, then only spaces or tabs up to the next). */
function blankLineAt(text: string, at: number): boolean {
	if (text[at] !== '\n') return false;
	let next = at + 1;
	while (text[next] === ' ' || text[next] === '\t') next++;
	return next >= text.length || text[next] === '\n';
}

/** The end (after the `]`) of the bracket that opens at `open`, with balanced unescaped brackets; -1 when none. */
function bracketEnd(text: string, open: number): number {
	let depth = 0;
	for (let at = open; at < text.length; at++) {
		const char = text[at]!;
		if (char === '\\') {
			at++;
			continue;
		}
		if (blankLineAt(text, at)) return -1;
		if (char === '[') depth++;
		else if (char === ']' && --depth === 0) return at + 1;
	}
	return -1;
}

/** Past spaces, tabs and at most one line ending. */
function skipSpace(text: string, at: number): number {
	let index = at;
	let lines = 0;
	while (index < text.length) {
		const char = text[index];
		if (char === ' ' || char === '\t') index++;
		else if (char === '\n' && !lines++ && !blankLineAt(text, index)) index++;
		else break;
	}
	return index;
}

/**
 * A link destination at `at`, as CommonMark reads it: `<…>` (no line ending and no unescaped `<` inside, up to the
 * first unescaped `>`), or a run of non-space, non-control characters whose unescaped parentheses balance. Answers
 * the destination with its escapes resolved, as written, and where it ends; `undefined` when there is none, or when
 * it holds an entity reference (which one reader decodes and another may not).
 */
function linkDestination(text: string, at: number): { src: string; written: string; end: number } | undefined {
	const done = (written: string, end: number) =>
		ENTITY.test(written) ? undefined : { src: unescapeMarkdown(written), written, end };
	if (text[at] === '<') {
		for (let index = at + 1; index < text.length; index++) {
			const char = text[index]!;
			if (char === '\\' && ESCAPABLE.test(text[index + 1] ?? '')) {
				index++;
				continue;
			}
			if (char === '\n' || char === '<') return undefined;
			if (char === '>') return done(text.slice(at + 1, index), index + 1);
		}
		return undefined;
	}
	let depth = 0;
	let index = at;
	for (; index < text.length; index++) {
		const char = text[index]!;
		if (char === '\\' && ESCAPABLE.test(text[index + 1] ?? '')) {
			index++;
			continue;
		}
		if (char <= ' ' || char === '\u007f') break;
		if (char === '(') {
			if (++depth > 32) return undefined;
		} else if (char === ')') {
			if (!depth) break;
			depth--;
		}
	}
	if (depth || index === at) return undefined;
	return done(text.slice(at, index), index);
}

/** Where a link title that starts at `at` (`"…"`, `'…'` or `(…)`, escapes allowed) ends; `undefined` when none. */
function linkTitle(text: string, at: number): number | undefined {
	const open = text[at];
	const close = open === '"' ? '"' : open === "'" ? "'" : open === '(' ? ')' : undefined;
	if (!close) return undefined;
	for (let index = at + 1; index < text.length; index++) {
		const char = text[index]!;
		if (char === '\\') {
			index++;
			continue;
		}
		if (blankLineAt(text, index) || (close === ')' && char === '(')) return undefined;
		if (char === close) return index + 1;
	}
	return undefined;
}

/** An inline image's `(destination "title")` from its `(`: the destination and where it ends, or `undefined`. */
function inlineTarget(text: string, open: number): { src: string; written: string; end: number } | undefined {
	const start = skipSpace(text, open + 1);
	if (text[start] === ')') return { src: '', written: '', end: start + 1 };
	const target = linkDestination(text, start);
	if (!target) return undefined;
	const gap = skipSpace(text, target.end);
	if (text[gap] === ')') return { ...target, end: gap + 1 };
	// A title must be set apart from the destination by white space.
	if (gap === target.end) return undefined;
	const title = linkTitle(text, gap);
	if (title === undefined) return undefined;
	const close = skipSpace(text, title);
	return text[close] === ')' ? { ...target, end: close + 1 } : undefined;
}

/** Reference definitions: `[label]: destination` at the start of a line; the first of a label counts. */
function definitions(text: string): Map<string, { src: string; written: string } | undefined> {
	const defined = new Map<string, { src: string; written: string } | undefined>();
	for (const match of text.matchAll(/^ {0,3}\[([^\]\n]+)\]:/gmu)) {
		const name = label(match[1]!);
		if (defined.has(name)) continue;
		const target = linkDestination(text, skipSpace(text, match.index! + match[0].length));
		defined.set(name, target && { src: target.src, written: target.written });
	}
	return defined;
}

/**
 * The images of Markdown text in document order, read as CommonMark reads image syntax: a description with balanced
 * brackets, then an inline `(destination "title")` (balanced or `<…>` destination, backslash escapes, an optional
 * `"…"`, `'…'` or `(…)` title), a full or collapsed reference, or a shortcut reference with a definition; and HTML
 * `<img>`. A `![…](` whose target cannot be read as exactly one destination is still an image, without one, so a
 * write refuses it rather than guess. Fenced code must already be out of the text; inline code spans are blanked per
 * paragraph (never across a blank line), and an image whose `!` is escaped (an odd run of backslashes) is plain
 * text. Other CommonMark edge cases (indented code blocks) are not pursued; they err towards an image.
 */
function imagesOf(markdown: string): FeishuMarkdownImage[] {
	const text = markdown
		.split(/(\n[^\S\n]*\n)/u)
		.map((part, index) => (index % 2 ? part : withoutCodeSpans(part)))
		.join('');
	const defined = definitions(text);
	const reference = (name: string): FeishuMarkdownImage => {
		if (!defined.has(label(name))) return { kind: 'reference', problem: 'undefined' };
		const target = defined.get(label(name));
		return target ? { kind: 'reference', ...target } : { kind: 'reference', problem: 'unreadable' };
	};
	const found: FeishuMarkdownImage[] = [];
	for (let at = 0; at < text.length; at++) {
		if (escaped(text, at)) continue;
		if (text[at] === '<' && /^<img\b/iu.test(text.slice(at, at + 5))) {
			found.push({ kind: 'html' });
			continue;
		}
		if (text[at] !== '!' || text[at + 1] !== '[') continue;
		const close = bracketEnd(text, at + 1);
		// An unclosed `![` is text.
		if (close < 0) continue;
		const alt = text.slice(at + 2, close - 1);
		if (text[close] === '(') {
			const target = inlineTarget(text, close);
			if (target) {
				found.push({ kind: 'inline', src: target.src, written: target.written });
				at = target.end - 1;
			} else {
				found.push({ kind: 'inline', problem: 'unreadable' });
				at = close - 1;
			}
			continue;
		}
		if (text[close] === '[') {
			const end = bracketEnd(text, close);
			if (end >= 0) {
				found.push(reference(text.slice(close + 1, end - 1) || alt));
				at = end - 1;
				continue;
			}
		}
		// A shortcut reference is an image only with a definition.
		if (defined.has(label(alt))) {
			found.push(reference(alt));
			at = close - 1;
		}
	}
	return found;
}

/** The images of Markdown text in document order; fenced code is literal text. */
export function feishuMarkdownImages(markdown: string): FeishuMarkdownImage[] {
	return imagesOf(replaceFencedCode(markdown.replace(/\r\n?/gu, '\n'), () => ''));
}

/**
 * The local tidy-up before a Docx conversion: line endings to `\n`, NUL removed, leading blank lines and trailing
 * blanks dropped and blank runs collapsed outside fenced code, and the images counted (inline, reference and
 * shortcut reference Markdown images and HTML `<img>`, outside code). Headings and other syntax are left
 * for the server conversion.
 */
export function feishuDocxMarkdown(text: string): { markdown: string; images: number } {
	const blocks: string[] = [];
	let result = text.replace(/\r\n?/gu, '\n').replace(/\u0000/gu, '');
	result = replaceFencedCode(result, (block) => `\u0000${blocks.push(block) - 1}\u0000`);
	const images = imagesOf(result).length;
	result = result
		.replace(/\n{3,}/gu, '\n\n')
		.replace(/^\n+/u, '')
		.trimEnd();
	result = result.replace(/\u0000(\d+)\u0000/gu, (_, index: string) => blocks[Number(index)]!);
	return { markdown: result, images };
}

/** As lark-cli `wrapMarkdownAsPost`: `{"zh_cn":{"content":[[{"tag":"md","text":…}]]}}`. */
export function feishuMarkdownPost(markdown: string): string {
	return JSON.stringify({ zh_cn: { content: [[{ tag: 'md', text: feishuOptimizeMarkdown(markdown) }]] } });
}

/**
 * As lark-cli `normalizeAtMentions`: `<at id=…>`/`<at open_id=…>` become `<at user_id="…">`. lark-cli runs it
 * on the encoded JSON, where Go has already escaped `<`, so in effect it only touches raw content; here it
 * runs on text and Markdown before encoding, and raw `--content` is sent unchanged.
 */
export function feishuNormalizeMentions(content: string): string {
	return content.replace(/<at\s+(id|open_id|user_id)=("?)([^"\s/>]+)"?\s*\/?>/gu, '<at user_id="$3">');
}

/**
 * RFC 4180 CSV to rows of strings: comma-separated fields, double quotes around fields that hold commas, quotes
 * (doubled) or line breaks, CRLF or LF line ends, and a leading BOM dropped. Every line break ends a record,
 * so an empty line is a record with one empty field; the end of the input ends the last record only when it has
 * content (a quoted `""` counts), so a final line break adds no record and empty input has none. Every field
 * stays a string; a malformed quote is refused with its line number.
 */
export function feishuParseCsv(text: string): string[][] {
	const source = text.startsWith('\uFEFF') ? text.slice(1) : text;
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	// Whether the current record has consumed anything; it decides whether the end of the input ends a record.
	let consumed = false;
	let line = 1;
	let index = 0;
	const fail = (message: string): never => {
		throw new CsvError(`CSV ${message} on line ${line}`);
	};
	const endRecord = () => {
		row.push(field);
		rows.push(row);
		row = [];
		field = '';
		consumed = false;
	};
	while (index < source.length) {
		const char = source[index]!;
		if (char === '"' && field === '' && !(consumed && source[index - 1] !== ',')) {
			// A quoted field: read to the closing quote, keeping doubled quotes and line breaks.
			consumed = true;
			index++;
			for (;;) {
				if (index >= source.length) fail('has an unterminated quoted field');
				const next = source[index]!;
				if (next === '"') {
					if (source[index + 1] === '"') {
						field += '"';
						index += 2;
						continue;
					}
					index++;
					break;
				}
				if (next === '\n') line++;
				field += next;
				index++;
			}
			const after = source[index];
			if (after !== undefined && after !== ',' && after !== '\n' && after !== '\r')
				fail('has text after a closing quote');
			continue;
		}
		if (char === ',') {
			row.push(field);
			field = '';
			consumed = true;
			index++;
			continue;
		}
		if (char === '\r' || char === '\n') {
			index += char === '\r' && source[index + 1] === '\n' ? 2 : 1;
			endRecord();
			line++;
			continue;
		}
		if (char === '"') fail('has a quote inside an unquoted field');
		field += char;
		consumed = true;
		index++;
	}
	if (consumed) endRecord();
	return rows;
}

/** A malformed CSV input; the message names the line, never the content. */
export class CsvError extends Error {}
