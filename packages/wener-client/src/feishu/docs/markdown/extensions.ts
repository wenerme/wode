import { sha256 } from '@wener/utils';
import { BlockType } from '../../document';
import { FeishuMarkdownError } from './sync';

/**
 * The two things Markdown has no syntax for that Feishu documents hold often, user mentions and callouts, written by
 * `docs pull`/`docs export` (see `feishuDocxToMarkdown.ts`) in a form a write reads back before anything is written.
 * Pure and browser-safe.
 *
 * **Mention**: `[@ou_<20 to 40 hex>]`, the open ID of the user (as wode-feishu-cli wrote and read it). It is a
 * mention outside fenced code and code spans, when its `[` is not backslash-escaped and no `(` follows its `]` (then
 * it is the link CommonMark reads). Unlike CommonMark, it stays a mention where a reference definition of that label
 * would make it a link. A render escapes text of that shape (`\[@ou_…\]`) and a `(` right after a mention.
 *
 * **Callout**: a blockquote at the start of a line, after a blank line (or the start of the text), whose first line is
 * only the marker `[!callout key=value …]`; its lines up to the next line not starting with `>` (which must be blank)
 * are the body, Markdown of paragraphs, lists and to-dos. The keys are the callout's own: `emoji_id` (letters, digits,
 * `_`, `+`, `-`), `background_color` (1 to 15), `border_color` and `text_color` (1 to 7); one Feishu does not set is
 * left out. A render that cannot write every attribute adds `incomplete`, which a write refuses. CommonMark readers
 * see a quote whose first line is the marker; wode-feishu-cli's `> **warning** text` stays a quote (it reads the
 * same as a quote that starts in bold, and keeps no colors). A render escapes `[!callout` in text (`\[!callout`).
 *
 * A render escapes look-alikes in each text element and again in the text the elements join into, so text split across
 * elements (`[@` in one run, `ou_…]` in the next) never reads as a mention or a marker; only a real mention does.
 *
 * Before a conversion, each mention and each callout's bounds become plain markers, and each blank-line separated
 * segment holding a mention is put between two marker paragraphs. Afterwards each marker must come back exactly once
 * where it was put: every mention in text outside code and links, each segment holding mentions as exactly one text
 * block without nested blocks (a paragraph, heading, quote, list item or to-do) holding exactly its mentions, all of
 * them in the order written; a callout's bounds as paragraphs of their own at the top level, around blocks a callout
 * holds. Anything else stops the write before anything is written (so a tight list with a mention, which converts to
 * several blocks, is refused: its items must be set apart by blank lines).
 */

/** The Markdown format `docs pull` records as `feishu_doc_format`: mentions and callouts as above. */
export const FEISHU_MARKDOWN_FORMAT = '2';

/** A user's open ID as a mention writes it. */
export const FEISHU_MENTION_OPEN_ID = /^ou_[0-9a-f]{20,40}$/u;
const MENTION = /\[@(ou_[0-9a-f]{20,40})\]/gu;

/** Block types a callout holds, at any depth: paragraphs, bulleted and numbered lists and to-dos (as lark-cli allows). */
export const FEISHU_CALLOUT_CHILDREN: ReadonlySet<number> = new Set([
	BlockType.text,
	BlockType.bullet,
	BlockType.ordered,
	BlockType.todo,
]);
/**
 * Text block types a segment holding mentions may convert to, as one block without children: the text blocks a push
 * rebuilds (paragraphs, headings, list items, to-dos, quotes); never code.
 */
const MENTION_BLOCKS: ReadonlySet<number> = new Set([
	BlockType.text,
	BlockType.heading1,
	BlockType.heading2,
	BlockType.heading3,
	BlockType.heading4,
	BlockType.heading5,
	BlockType.heading6,
	BlockType.heading7,
	BlockType.heading8,
	BlockType.heading9,
	BlockType.bullet,
	BlockType.ordered,
	BlockType.quote,
	BlockType.todo,
]);

/** A callout's attributes, as the Docx API names them. */
export interface FeishuCalloutStyle {
	emoji_id?: string;
	background_color?: number;
	border_color?: number;
	text_color?: number;
}

const EMOJI = /^[A-Za-z0-9_+-]{1,64}$/u;
/** Each attribute in the order a marker writes it, with what it may hold. */
const ATTRIBUTES: ReadonlyArray<[keyof FeishuCalloutStyle, (value: unknown) => boolean]> = [
	['emoji_id', (value) => typeof value === 'string' && EMOJI.test(value)],
	['background_color', (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 15],
	['border_color', (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7],
	['text_color', (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 7],
];

/**
 * The marker for a callout's attributes, and whether it holds all of them: one with an attribute out of range or one
 * this format does not know is marked `incomplete`.
 */
export function feishuCalloutMarker(callout: unknown): { marker: string; complete: boolean } {
	const record = callout !== null && typeof callout === 'object' ? (callout as Record<string, unknown>) : {};
	const parts: string[] = [];
	let complete = true;
	for (const [key, valid] of ATTRIBUTES) {
		const value = record[key];
		if (value === undefined || value === null) continue;
		if (valid(value)) parts.push(`${key}=${value}`);
		else complete = false;
	}
	const known = new Set<string>(ATTRIBUTES.map(([key]) => key));
	if (Object.entries(record).some(([key, value]) => !known.has(key) && value !== undefined && value !== null))
		complete = false;
	if (!complete) parts.push('incomplete');
	return { marker: `[!callout${parts.map((part) => ` ${part}`).join('')}]`, complete };
}

/** A line that tries to be a callout marker (any letter case, indented or not); it must then be one exactly. */
const MARKER_START = /^ {0,3}> ?\[!callout(?=[ \t\]])/iu;
const MARKER = /^> ?\[!callout((?:[ \t]+[^\s\]]+)*)[ \t]*\][ \t]*$/u;

const fail = (message: string) => new FeishuMarkdownError(message);

/** The attributes of a marker line; anything it cannot read exactly is refused. */
function readMarker(line: string, label: string): FeishuCalloutStyle {
	const match = MARKER.exec(line);
	if (!match)
		throw fail(
			line.startsWith('>')
				? `${label}: the marker line must be only [!callout key=value …], in lower case, with nothing after it`
				: `${label} must start at the beginning of its line (an indented one may belong to a list)`,
		);
	const style: Record<string, string | number> = {};
	for (const token of match[1]!
		.trim()
		.split(/[ \t]+/u)
		.filter(Boolean)) {
		if (token === 'incomplete')
			throw fail(
				`${label} is marked incomplete: Feishu had attributes this Markdown cannot hold; remove the word to write the callout without them`,
			);
		const [key, value, ...rest] = token.split('=');
		const attribute = ATTRIBUTES.find(([name]) => name === key);
		if (!attribute || value === undefined || rest.length)
			throw fail(
				`${label}: the marker holds an attribute other than emoji_id, background_color, border_color or text_color`,
			);
		if (key! in style) throw fail(`${label}: the marker names ${key} twice`);
		const parsed = key === 'emoji_id' ? value : /^[1-9]\d?$/u.test(value) ? Number(value) : Number.NaN;
		if (!attribute[1](parsed)) throw fail(`${label}: the marker's ${key} is not a value Feishu takes`);
		style[key!] = parsed;
	}
	return style as FeishuCalloutStyle;
}

/** A fenced code block opening as CommonMark reads one (a backtick fence's info string has no backtick). */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/u;
const fenceOpen = (text: string) => {
	const open = FENCE.exec(text);
	return open && !(open[1]![0] === '`' && open[2]!.includes('`')) ? open[1]! : undefined;
};
const fenceCloses = (text: string, fence: string) =>
	new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`, 'u').test(text);

/** Blockquote markers at the start of a line (`> > `), how many, and the text after them. */
function quoted(line: string): { depth: number; rest: string } {
	const prefix = /^(?: {0,3}> ?)*/u.exec(line)![0];
	return { depth: prefix.split('>').length - 1, rest: line.slice(prefix.length) };
}

/**
 * Callouts out of the text, each replaced by its body between two marker paragraphs. Fenced code at the top level is
 * skipped; a marker that is not the first line of a blockquote after a blank line, a body not followed by a blank
 * line or an empty body is refused.
 */
function extractCallouts(text: string, start: (index: number) => string, end: (index: number) => string) {
	const lines = text.split('\n');
	const out: string[] = [];
	const callouts: FeishuCalloutStyle[] = [];
	let fence: string | undefined;
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]!;
		if (fence) {
			out.push(line);
			if (fenceCloses(line, fence)) fence = undefined;
			continue;
		}
		const opened = fenceOpen(line);
		if (opened) {
			fence = opened;
			out.push(line);
			continue;
		}
		if (!MARKER_START.test(line)) {
			out.push(line);
			continue;
		}
		const label = `Callout ${callouts.length + 1} (line ${index + 1})`;
		const previous = index ? lines[index - 1]! : '';
		if (previous.trim())
			throw fail(
				previous.trimStart().startsWith('>')
					? `${label} starts inside a quote; put a blank line before the callout`
					: `${label} must follow a blank line`,
			);
		const style = readMarker(line, label);
		const body: string[] = [];
		let next = index + 1;
		for (; next < lines.length && /^ {0,3}>/u.test(lines[next]!); next++)
			body.push(lines[next]!.replace(/^ {0,3}> ?/u, ''));
		if (next < lines.length && lines[next]!.trim())
			throw fail(`${label} must be followed by a blank line (a line without > would continue it)`);
		const content = body
			.join('\n')
			.replace(/^(?:[ \t]*\n)+/u, '')
			.trimEnd();
		if (!content.trim()) throw fail(`${label} is empty; a callout needs a paragraph, list or to-do`);
		out.push(start(callouts.length), '', content, '', end(callouts.length));
		callouts.push(style);
		index = next - 1;
	}
	return { text: out.join('\n'), callouts };
}

/** Whether the character at `index` is escaped: an odd run of backslashes right before it. */
function escaped(text: string, index: number): boolean {
	let count = 0;
	for (let at = index - 1; at >= 0 && text[at] === '\\'; at--) count++;
	return count % 2 === 1;
}

/** Blank out inline code spans as CommonMark reads them, keeping every offset; one paragraph at a time. */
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

/**
 * The text with code blanked out, offsets kept: fenced code blocks, inside blockquotes too (a fence ends with its
 * closing line at the same depth, or where its quote ends), then inline code spans per paragraph.
 */
function withoutCode(text: string): string {
	const lines = text.split('\n');
	let fence: { fence: string; depth: number } | undefined;
	const masked = lines.map((line) => {
		const { depth, rest } = quoted(line);
		if (fence) {
			if (depth < fence.depth) fence = undefined;
			else {
				if (depth === fence.depth && fenceCloses(rest, fence.fence)) fence = undefined;
				return ' '.repeat(line.length);
			}
		}
		const opened = fenceOpen(rest);
		if (opened) {
			fence = { fence: opened, depth };
			return ' '.repeat(line.length);
		}
		return line;
	});
	return masked
		.join('\n')
		.split(/(\n[^\S\n]*\n)/u)
		.map((part, index) => (index % 2 ? part : withoutCodeSpans(part)))
		.join('');
}

/** The mentions of the text (outside code, not escaped, not a link's text): each user ID and where it is written. */
function findMentions(text: string): Array<{ id: string; at: number; end: number }> {
	const masked = withoutCode(text);
	const found: Array<{ id: string; at: number; end: number }> = [];
	for (const match of masked.matchAll(MENTION)) {
		const at = match.index!;
		const end = at + match[0].length;
		if (escaped(text, at) || text[end] === '(') continue;
		found.push({ id: match[1]!, at, end });
	}
	return found;
}

/**
 * The blank-line separated segments of the text, as line ranges: fenced code stays in one, and a segment whose first
 * line is indented continues the one before it (a list item's next paragraph, indented code).
 */
function segmentsOf(lines: readonly string[]): Array<{ first: number; last: number }> {
	const segments: Array<{ first: number; last: number }> = [];
	let current: { first: number; last: number } | undefined;
	let fence: string | undefined;
	for (const [index, line] of lines.entries()) {
		if (fence) {
			current!.last = index;
			if (fenceCloses(line, fence)) fence = undefined;
			continue;
		}
		if (!line.trim()) {
			current = undefined;
			continue;
		}
		if (!current) {
			const previous = segments.at(-1);
			current = previous && /^[ \t]/u.test(line) ? previous : { first: index, last: index };
			if (current !== previous) segments.push(current);
		}
		current.last = index;
		fence = fenceOpen(line);
	}
	return segments;
}

/** Text that a write reads as a mention or a callout marker. */
const LOOKALIKE = /\[@ou_[0-9a-f]{20,40}\]|\[!callout/giu;

/**
 * Text written so a write reads it back as the same text: a mention-shaped `[@ou_…]` becomes `\[@ou_…\]` (an odd run
 * of backslashes before each bracket) and `[!callout` (any case) becomes `\[!callout`. Not for code.
 */
export function feishuEscapeMarkdownText(text: string): string {
	if (!text.includes('[')) return text;
	let out = '';
	let last = 0;
	const escape = (at: number) => (escaped(text, at) ? '' : '\\');
	for (const match of text.matchAll(LOOKALIKE)) {
		const at = match.index!;
		const value = match[0];
		const mention = value.startsWith('[@');
		out += `${text.slice(last, at)}${escape(at)}${mention ? `${value.slice(0, -1)}\\]` : value}`;
		last = at + value.length;
	}
	return out + text.slice(last);
}

/**
 * One piece of a block's rendered inline Markdown: `text` (escaped with {@link feishuEscapeMarkdownText}, its other
 * characters written as they are), a real user `mention`, inline `code`, or `syntax` whose brackets are Markdown's own
 * (a link, its text and destination escaped already).
 */
export interface FeishuInlinePart {
	text: string;
	kind: 'text' | 'mention' | 'code' | 'syntax';
}

/**
 * Join a block's inline parts so a write reads back only its real mentions: text that reads as a mention or a callout
 * marker only once joined (`[@` ending one text, `ou_…]` starting the next) gets its `[` escaped; a real mention never
 * has its `[` escaped by a backslash written before it (that backslash is doubled), and when backticks of the text
 * would put a real mention in a code span, the text's backticks are written escaped.
 */
export function feishuJoinInlineMarkdown(parts: readonly FeishuInlinePart[]): string {
	const join = (list: readonly FeishuInlinePart[]) => {
		let offset = 0;
		const spans = list.map((part) => {
			const span = { kind: part.kind, start: offset };
			offset += part.text.length;
			return span;
		});
		return { text: list.map((part) => part.text).join(''), spans };
	};
	let { text, spans } = join(parts);
	if (!text.includes('[')) return text;
	const spansOfCode = (value: string) =>
		value
			.split(/(\n[^\S\n]*\n)/u)
			.map((part, index) => (index % 2 ? part : withoutCodeSpans(part)))
			.join('');
	const masked = spansOfCode(text);
	if (spans.some((span) => span.kind === 'mention' && masked[span.start] !== text[span.start]))
		({ text, spans } = join(
			parts.map((part) =>
				part.kind === 'text'
					? {
							...part,
							text: part.text.replace(/`/gu, (tick, at: number, whole: string) => (escaped(whole, at) ? tick : '\\`')),
						}
					: part,
			),
		));
	const owner = (at: number) => {
		let found = spans[0]!;
		for (const span of spans) if (span.start <= at) found = span;
		return found;
	};
	const insert = new Set<number>();
	for (const match of text.matchAll(LOOKALIKE))
		if (!escaped(text, match.index!) && owner(match.index!).kind === 'text') insert.add(match.index!);
	for (const span of spans) if (span.kind === 'mention' && escaped(text, span.start)) insert.add(span.start);
	let out = text;
	for (const at of [...insert].sort((a, b) => b - a)) out = `${out.slice(0, at)}\\${out.slice(at)}`;
	return out;
}

/** A converted block as a write takes it. */
export type FeishuConvertedBlock = { block_id: string; block_type: number; children?: string[] } & Record<
	string,
	unknown
>;
export interface FeishuConvertedBlocks {
	first_level_block_ids: string[];
	blocks: FeishuConvertedBlock[];
}

export interface FeishuMarkdownExtensions {
	/** The Markdown to convert: mentions and callouts replaced by markers; the input itself when it has neither. */
	markdown: string;
	mentions: number;
	callouts: number;
	/**
	 * The conversion of {@link FeishuMarkdownExtensions.markdown} with every marker made back into a `mention_user`
	 * element or a callout block; other fields are kept. A marker that did not come back exactly once where it was put
	 * throws {@link FeishuMarkdownError} (nothing should be written then).
	 */
	restore<T extends FeishuConvertedBlocks>(converted: T): T;
}

const isRecord = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object';
/** Whether a style sets anything (a value other than `false`, `null` or an empty list). */
const styled = (style: unknown, ignore: readonly string[] = []) =>
	isRecord(style) &&
	Object.entries(style).some(
		([key, value]) =>
			!ignore.includes(key) &&
			value !== undefined &&
			value !== null &&
			value !== false &&
			!(Array.isArray(value) && !value.length),
	);

/** A UUID-shaped temporary block ID, as the old CLI gave the callouts it built (version 8 layout). */
async function blockId(seed: string): Promise<string> {
	const hex = await sha256(seed, 'hex');
	const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const pad = (index: number) => String(index).padStart(6, '0');

/**
 * Read the mentions and callouts of Markdown before a conversion (see the module notes): the text to convert, and
 * how to make the markers back into what they stand for. A callout the text cannot hold exactly as written throws
 * {@link FeishuMarkdownError} with a fixed message naming its number and line.
 *
 * Each blank-line separated segment holding a mention is also put between two marker paragraphs, so that every
 * segment can be checked to come back as exactly one text block holding just its mentions, in the order written.
 */
export async function feishuMarkdownExtensions(source: string): Promise<FeishuMarkdownExtensions> {
	const markdown = source.replace(/\r\n?/gu, '\n');
	// Letters and digits only, so a conversion keeps them as written; derived from the text, so it cannot be in it.
	const prefix = `woctl${(await sha256(markdown, 'hex')).slice(0, 12)}`;
	if (markdown.includes(prefix)) throw fail('The Markdown holds the text woctl uses to mark mentions and callouts');
	const start = (index: number) => `${prefix}s${pad(index)}`;
	const end = (index: number) => `${prefix}e${pad(index)}`;
	const opening = (index: number) => `${prefix}p${pad(index)}`;
	const closing = (index: number) => `${prefix}q${pad(index)}`;
	const extracted = extractCallouts(markdown, start, end);
	const found = findMentions(extracted.text);
	const { callouts } = extracted;
	if (!found.length && !callouts.length)
		return { markdown: source, mentions: 0, callouts: 0, restore: (converted) => converted };
	const mentions = found.map((mention) => mention.id);
	// The segment of each mention: segments holding one are numbered in order (`anchored`), each mention names its own.
	const lines = extracted.text.split('\n');
	const segments = segmentsOf(lines);
	const segmentOfLine = new Array<number>(lines.length).fill(-1);
	for (const [index, segment] of segments.entries())
		for (let line = segment.first; line <= segment.last; line++) segmentOfLine[line] = index;
	const lineStarts: number[] = [];
	let offset = 0;
	for (const line of lines) {
		lineStarts.push(offset);
		offset += line.length + 1;
	}
	const lineOf = (at: number) => {
		let line = 0;
		while (line + 1 < lineStarts.length && lineStarts[line + 1]! <= at) line++;
		return line;
	};
	const anchored: number[] = [];
	const segmentOfMention: number[] = [];
	for (const mention of found) {
		const segment = segmentOfLine[lineOf(mention.at)]!;
		if (segment < 0) throw fail('A mention could not be placed in the Markdown; nothing was written');
		if (anchored.at(-1) !== segment) anchored.push(segment);
		segmentOfMention.push(anchored.length - 1);
	}
	// Mentions become markers (no line changes), then each anchored segment goes between its marker paragraphs.
	let replaced = '';
	let last = 0;
	for (const [index, mention] of found.entries()) {
		replaced += `${extracted.text.slice(last, mention.at)}${prefix}m${pad(index)}`;
		last = mention.end;
	}
	replaced += extracted.text.slice(last);
	const firsts = new Map(anchored.map((segment, ordinal) => [segments[segment]!.first, ordinal]));
	const lasts = new Map(anchored.map((segment, ordinal) => [segments[segment]!.last, ordinal]));
	const out: string[] = [];
	for (const [index, line] of replaced.split('\n').entries()) {
		const open = firsts.get(index);
		if (open !== undefined) out.push(opening(open), '');
		out.push(line);
		const close = lasts.get(index);
		if (close !== undefined) out.push('', closing(close));
	}
	const ids = await Promise.all(callouts.map((_, index) => blockId(`${prefix}\ncallout\n${index}`)));
	const lost = () =>
		fail(
			'Feishu converted the Markdown so that its mentions and callouts cannot be placed exactly as written ' +
				'(a mention moved, in a link, in code or in an image, or a callout that is not a block of its own); ' +
				'nothing was written',
		);
	return {
		markdown: out.join('\n'),
		mentions: mentions.length,
		callouts: callouts.length,
		restore(converted) {
			// Every marker comes back exactly once, and nowhere else (a link, an image, a field this module never reads).
			const expected = mentions.length + 2 * callouts.length + 2 * anchored.length;
			if (JSON.stringify(converted.blocks).split(prefix).length - 1 !== expected) throw lost();
			const byId = new Map(converted.blocks.map((block) => [block.block_id, block]));
			if (ids.some((id) => byId.has(id))) throw lost();
			/** A paragraph of its own holding only this marker (blanks around it aside), unformatted. */
			const isMarker = (id: string, text: string) => {
				const block = byId.get(id);
				if (block?.block_type !== BlockType.text || block.children?.length) return false;
				const elements = isRecord(block.text) ? block.text.elements : undefined;
				if (!Array.isArray(elements) || elements.length !== 1 || !isRecord(elements[0])) return false;
				const run = elements[0].text_run;
				return (
					Object.keys(elements[0]).length === 1 &&
					isRecord(run) &&
					typeof run.content === 'string' &&
					run.content.trim() === text &&
					!styled(run.text_element_style)
				);
			};
			/**
			 * The top-level blocks between `open(k)` and `close(k)` for each k in order, at the top level and nowhere else;
			 * gives the rest of the top level and, for the blocks between, which k they are in.
			 */
			const between = (
				top: readonly string[],
				count: number,
				open: (index: number) => string,
				close: (index: number) => string,
				visit: (inner: string[], index: number, rest: string[]) => void,
			) => {
				const rest: string[] = [];
				const removed: string[] = [];
				let index = 0;
				for (let at = 0; at < top.length; at++) {
					const id = top[at]!;
					if (index >= count || !isMarker(id, open(index))) {
						rest.push(id);
						continue;
					}
					let stop = at + 1;
					while (stop < top.length && !isMarker(top[stop]!, close(index))) stop++;
					if (stop >= top.length || stop === at + 1) throw lost();
					visit(top.slice(at + 1, stop), index, rest);
					removed.push(id, top[stop]!);
					index++;
					at = stop;
				}
				if (index !== count) throw lost();
				return { rest, removed };
			};
			// The top-level blocks each segment holding a mention became, its marker paragraphs gone.
			const segmentOfTop = new Map<string, number>();
			const innerOf: string[][] = [];
			const paragraphs = between(
				converted.first_level_block_ids,
				anchored.length,
				opening,
				closing,
				(inner, k, rest) => {
					innerOf[k] = inner;
					for (const id of inner) {
						segmentOfTop.set(id, k);
						rest.push(id);
					}
				},
			);
			const mentionOf = new RegExp(`${prefix}m(\\d{6})`, 'gu');
			/** The mention markers in a block's own text, in order. */
			const markersOf = (block: FeishuConvertedBlock) => {
				const indices: number[] = [];
				for (const value of Object.values(block)) {
					if (!isRecord(value) || !Array.isArray(value.elements)) continue;
					for (const element of value.elements as unknown[]) {
						const run = isRecord(element) ? element.text_run : undefined;
						const content = isRecord(run) ? run.content : undefined;
						if (typeof content === 'string')
							for (const match of content.matchAll(mentionOf)) indices.push(Number(match[1]));
					}
				}
				return indices;
			};
			// Each segment holding mentions became exactly one text block without nested blocks (a paragraph, heading,
			// quote, list item or to-do; a callout's child inside one), holding exactly its mentions in their order: a mention
			// can then only be where it was written, never in the next list item or another block of the segment.
			for (const [k, inner] of innerOf.entries()) {
				const block = inner.length === 1 ? byId.get(inner[0]!) : undefined;
				const expected = segmentOfMention.flatMap((segment, index) => (segment === k ? [index] : []));
				const actual = block ? markersOf(block) : [];
				if (
					!block ||
					!MENTION_BLOCKS.has(block.block_type) ||
					block.children?.length ||
					actual.length !== expected.length ||
					actual.some((index, at) => index !== expected[at])
				)
					throw fail(
						`Mention ${expected[0]! + 1}: its paragraph must convert to exactly one paragraph, heading, quote, list ` +
							'item or to-do without nested blocks, holding just its mentions (put each list item holding a mention ' +
							'after a blank line); nothing was written',
					);
			}
			// Each mention comes back in a block of its own segment, and all of them in the order written (depth first).
			const order: number[] = [];
			const visited = new Set<string>();
			const visit = (id: string, segment: number | undefined, depth: number) => {
				const block = byId.get(id);
				if (!block || visited.has(id) || depth > 64) return;
				visited.add(id);
				for (const value of Object.values(block)) {
					if (!isRecord(value) || !Array.isArray(value.elements)) continue;
					for (const element of value.elements as unknown[]) {
						const run = isRecord(element) ? element.text_run : undefined;
						const content = isRecord(run) ? run.content : undefined;
						if (typeof content !== 'string') continue;
						for (const match of content.matchAll(mentionOf)) {
							const index = Number(match[1]);
							if (index >= mentions.length || segmentOfMention[index] !== segment) throw lost();
							order.push(index);
						}
					}
				}
				for (const child of block.children ?? []) visit(child, segment, depth + 1);
			};
			for (const id of paragraphs.rest) visit(id, segmentOfTop.get(id), 0);
			if (order.length !== mentions.length || order.some((index, at) => index !== at)) throw lost();
			const gone = new Set(paragraphs.removed);
			const found = new Set<number>();
			const blocks = converted.blocks
				.filter((block) => !gone.has(block.block_id))
				.map((block): FeishuConvertedBlock => {
					let next: FeishuConvertedBlock | undefined;
					for (const [key, value] of Object.entries(block)) {
						if (!isRecord(value) || !Array.isArray(value.elements)) continue;
						let changed = false;
						const elements: unknown[] = [];
						for (const element of value.elements as unknown[]) {
							const run = isRecord(element) ? element.text_run : undefined;
							const content = isRecord(run) ? run.content : undefined;
							if (typeof content !== 'string' || !content.includes(`${prefix}m`)) {
								elements.push(element);
								continue;
							}
							const style = (run as Record<string, unknown>).text_element_style;
							if (
								block.block_type === BlockType.code ||
								Object.keys(element as object).length !== 1 ||
								(isRecord(style) && (styled(style.link) || style.inline_code === true))
							)
								throw lost();
							let last = 0;
							const piece = (text: string) => {
								if (text) elements.push({ text_run: { ...(run as object), content: text } });
							};
							for (const match of content.matchAll(mentionOf)) {
								const index = Number(match[1]);
								if (index >= mentions.length || found.has(index)) throw lost();
								found.add(index);
								piece(content.slice(last, match.index));
								elements.push({
									mention_user: { user_id: mentions[index], ...(styled(style) ? { text_element_style: style } : {}) },
								});
								last = match.index! + match[0].length;
							}
							piece(content.slice(last));
							changed = true;
						}
						if (changed) next = { ...(next ?? block), [key]: { ...value, elements } };
					}
					return next ?? block;
				});
			if (found.size !== mentions.length) throw lost();
			if (!callouts.length) return { ...converted, first_level_block_ids: paragraphs.rest, blocks };
			const current = new Map(blocks.map((block) => [block.block_id, block]));
			/** Whether a block and its subtree are only what a callout holds. */
			const holdable = (id: string, depth: number): boolean => {
				const block = current.get(id);
				if (!block || depth > 64 || !FEISHU_CALLOUT_CHILDREN.has(block.block_type)) return false;
				return (block.children ?? []).every((child) => holdable(child, depth + 1));
			};
			const made: FeishuConvertedBlock[] = [];
			const wrapped = between(paragraphs.rest, callouts.length, start, end, (children, index, rest) => {
				if (!children.every((child) => holdable(child, 0)))
					throw fail(
						`Callout ${index + 1} holds blocks a callout cannot hold (only paragraphs, lists and to-dos); nothing was written`,
					);
				made.push({
					block_id: ids[index]!,
					block_type: BlockType.callout,
					callout: { ...callouts[index] },
					children,
				});
				rest.push(ids[index]!);
			});
			const removed = new Set(wrapped.removed);
			return {
				...converted,
				first_level_block_ids: wrapped.rest,
				blocks: [...blocks.filter((block) => !removed.has(block.block_id)), ...made],
			};
		},
	};
}
