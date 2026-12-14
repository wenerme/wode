import { sha256 } from '@wener/utils';

/**
 * Pure helpers for keeping local Markdown in step with Feishu documents (`docs pull`, `docs diff`), compatible with
 * the files wode-feishu-cli wrote. Browser-safe: no file system, no Node APIs.
 *
 * Frontmatter is edited line by line, and only top-level single-line `feishu_*` keys are touched; every other byte
 * (nested YAML, quoting, comments, key order) stays as it was. A repeated or multi-line `feishu_*` key is refused,
 * never guessed at. The flat `parseFrontmatter`/`stringifyFrontmatter` helpers must not be used to write such files.
 */

/** The keys this module reads and writes; `feishu_docs_folder_id` is read for compatibility only. */
export interface FeishuDocFrontmatter {
	feishu_doc_id?: string;
	feishu_doc_url?: string;
	feishu_docs_folder_id?: string;
	feishu_folder_id?: string;
	/** wode-feishu-cli's comment sidecar reference; its presence marks a comment-aware file. */
	feishu_comments?: string;
	/** The document revision the body was pulled at. */
	feishu_doc_revision?: string;
	/** `sha256:<hex>` of the body as pulled (see {@link feishuMarkdownDigest}). */
	feishu_doc_digest?: string;
	/**
	 * The Markdown format the body was pulled in (`FEISHU_MARKDOWN_FORMAT`, see `extensions.ts`); a push rebuilds
	 * mentions and callouts only from a body in that format.
	 */
	feishu_doc_format?: string;
}

/** How a top-level `feishu_*` key is written in the frontmatter. */
export interface FeishuFrontmatterKey {
	/** How many times it appears at the top level. */
	count: number;
	/** Its value spans lines (a `|`/`>` block scalar, a sequence or map below it, an unclosed flow collection). */
	multiline: boolean;
	/** At least one occurrence is written with a quoted key (`"feishu_x":`). */
	quoted: boolean;
}

export interface FeishuMarkdownFile {
	/** Whether the file starts with a `---` frontmatter block. */
	hasFrontmatter: boolean;
	/** Top-level `feishu_*` single-line scalars, unquoted; a key written more than once or over several lines is absent. */
	feishu: FeishuDocFrontmatter;
	/** Every top-level `feishu_*` key present, whatever its value. */
	keys: Readonly<Record<string, FeishuFrontmatterKey>>;
	/** The text after the frontmatter block (the whole text without one). */
	body: string;
}

/** A frontmatter this module will not rewrite: it would have to guess which value the reader meant. */
export class FeishuMarkdownError extends Error {
	override name = 'FeishuMarkdownError';
}

/** The opening fence, after an optional byte order mark (kept as part of the fence). */
const OPEN = /^\uFEFF?---[ \t]*\r?\n/u;
/** A top-level `feishu_*` key, bare or quoted (`"feishu_x":`, `'feishu_x':`); groups: name, quote, value. */
const KEY = /^(?:(["'])(feishu_[A-Za-z0-9_]+)\1|(feishu_[A-Za-z0-9_]+))[ \t]*:(.*)$/u;
/** The key name, whether it was quoted, and the text after the colon. */
function keyOf(line: string): { name: string; quoted: boolean; value: string } | undefined {
	const match = KEY.exec(line);
	if (!match) return undefined;
	return { name: (match[2] ?? match[3])!, quoted: match[1] !== undefined, value: match[4]! };
}

/** Split a file into the frontmatter block (without its fences) and the body, keeping every byte. */
function split(raw: string): { fence: string; inner: string; close: string; body: string } | undefined {
	const open = OPEN.exec(raw);
	if (!open) return undefined;
	const rest = raw.slice(open[0].length);
	const close = /(^|\r?\n)---[ \t]*(\r?\n|$)/u.exec(rest);
	if (!close) return undefined;
	const inner = rest.slice(0, close.index + close[1].length);
	return {
		fence: open[0],
		inner,
		close: close[0].slice(close[1].length),
		body: rest.slice(close.index + close[0].length),
	};
}

/** A YAML scalar as written on one line: quotes removed, a trailing comment dropped. */
function scalar(text: string): string | undefined {
	const value = text.trim();
	if (!value) return undefined;
	if (value.startsWith('"')) {
		const match = /^"((?:\\.|[^"\\])*)"/u.exec(value);
		if (!match) return undefined;
		try {
			return JSON.parse(`"${match[1]}"`) as string;
		} catch {
			return undefined;
		}
	}
	if (value.startsWith("'")) {
		const match = /^'((?:''|[^'])*)'/u.exec(value);
		return match ? match[1]!.replaceAll("''", "'") : undefined;
	}
	// Block scalars, flow collections and anchors are not values these keys take.
	if (/^[|>[{&*!]/u.test(value)) return undefined;
	return value.replace(/\s+#.*$/u, '').trim() || undefined;
}

/** A line that continues the value of the top-level key above it: indented, or a sequence item at column 0. */
const CONTINUATION = /^(?:[ \t]|-(?:[ \t]|$))/u;

/**
 * Top-level `feishu_*` keys by line, with how each is written. A key whose value spans lines (a block scalar, a
 * nested sequence or map, an unclosed flow collection) is multiline; its following lines are its own.
 */
function scanKeys(lines: readonly string[]): Map<string, FeishuFrontmatterKey & { values: string[] }> {
	const keys = new Map<string, FeishuFrontmatterKey & { values: string[] }>();
	for (const [index, line] of lines.entries()) {
		const key = keyOf(line);
		if (!key) continue;
		const value = key.value.replace(/\s+#.*$/u, '').trim();
		let next = index + 1;
		while (next < lines.length && (lines[next] === '' || CONTINUATION.test(lines[next]!))) next++;
		// Blank lines alone after a key do not make it multiline.
		const continued = lines.slice(index + 1, next).some((entry) => entry !== '');
		const open = /^[[{]/u.test(value) && !/[\]}]$/u.test(value);
		const multiline = /^[|>]/u.test(value) || continued || open;
		const entry = keys.get(key.name) ?? { count: 0, multiline: false, quoted: false, values: [] };
		entry.count++;
		entry.multiline ||= multiline;
		entry.quoted ||= key.quoted;
		entry.values.push(key.value);
		keys.set(key.name, entry);
	}
	return keys;
}

/** Read a Markdown file's top-level `feishu_*` keys and body. */
export function readFeishuMarkdown(raw: string): FeishuMarkdownFile {
	const parts = split(raw);
	if (!parts) return { hasFrontmatter: false, feishu: {}, keys: {}, body: raw };
	const feishu: Record<string, string> = {};
	const keys: Record<string, FeishuFrontmatterKey> = {};
	for (const [name, entry] of scanKeys(parts.inner.split(/\r?\n/u))) {
		keys[name] = { count: entry.count, multiline: entry.multiline, quoted: entry.quoted };
		// Only a key written once on one line has a value; anything else would be a guess.
		if (entry.count !== 1 || entry.multiline) continue;
		const value = scalar(entry.values[0]!);
		if (value !== undefined) feishu[name] = value;
	}
	return { hasFrontmatter: true, feishu, keys, body: parts.body };
}

/**
 * Why the `feishu_*` keys cannot be used or rewritten as they are, or `undefined`: a `feishu_*` key written more than
 * once at the top level (quoted and bare spellings count as the same key), or one of `keys` (the ones about to be
 * read or written) whose value spans lines. With `write`, one of `keys` written with a quoted key is refused too: a
 * line-based rewrite would have to guess how to spell it.
 */
export function feishuFrontmatterProblem(
	file: Pick<FeishuMarkdownFile, 'keys'>,
	keys: readonly string[] = [],
	options: { write?: boolean } = {},
): string | undefined {
	const repeated = Object.entries(file.keys).find(([, entry]) => entry.count > 1);
	if (repeated) return `the frontmatter has ${repeated[0]} more than once; keep one`;
	const multiline = keys.find((key) => file.keys[key]?.multiline);
	if (multiline) return `the frontmatter value of ${multiline} spans lines; write it on one line`;
	const quoted = options.write ? keys.find((key) => file.keys[key]?.quoted) : undefined;
	if (quoted) return `the frontmatter key ${quoted} is quoted; write it without quotes`;
	return undefined;
}

/** A value written so any YAML reader gets it back as the same string. */
function quote(value: string): string {
	return /^[A-Za-z0-9_./:@+-]+$/u.test(value) && !/^[-+]?(?:\d|\.\d)/u.test(value) && !/:\s|^-/u.test(value)
		? value
		: JSON.stringify(value);
}

/**
 * Set or remove top-level single-line `feishu_*` keys and optionally replace the body. Lines of other keys, nested
 * values (indented `feishu_*` keys included), comments and blank lines stay byte for byte; an updated key keeps its
 * place, a new one goes at the end of the block, and a file without frontmatter gains one. `undefined` removes a key.
 * A repeated `feishu_*` key, or an updated one whose value spans lines or whose key is quoted, throws
 * {@link FeishuMarkdownError}.
 */
export function updateFeishuMarkdown(
	raw: string,
	updates: Readonly<Record<`feishu_${string}`, string | undefined>>,
	body?: string,
): string {
	const parts = split(raw);
	if (parts) {
		const keys = Object.fromEntries(
			[...scanKeys(parts.inner.split(/\r?\n/u))].map(([name, { count, multiline, quoted }]) => [
				name,
				{ count, multiline, quoted },
			]),
		);
		const problem = feishuFrontmatterProblem({ keys }, Object.keys(updates), { write: true });
		if (problem) throw new FeishuMarkdownError(problem);
	}
	const newline = /\r\n/u.test(raw) ? '\r\n' : '\n';
	const pending = new Map(Object.entries(updates));
	if (!parts) {
		const lines = [...pending]
			.filter(([, value]) => value !== undefined)
			.map(([key, value]) => `${key}: ${quote(value!)}`);
		const text = body === undefined ? raw : body.replace(/\r?\n/gu, newline);
		if (!lines.length) return text;
		return `---${newline}${lines.join(newline)}${newline}---${newline}${newline}${text.replace(/^(?:\r?\n)+/u, '')}`;
	}
	const kept: string[] = [];
	const lines = parts.inner.length ? parts.inner.split(/\r?\n/u) : [];
	// A trailing newline before the closing fence splits into a final empty entry; it is restored below.
	const trailing = lines.length > 0 && lines.at(-1) === '';
	if (trailing) lines.pop();
	for (const line of lines) {
		const key = keyOf(line);
		if (!key || !pending.has(key.name)) {
			kept.push(line);
			continue;
		}
		const value = pending.get(key.name);
		pending.delete(key.name);
		if (value !== undefined) kept.push(`${key.name}: ${quote(value)}`);
	}
	for (const [key, value] of pending) if (value !== undefined) kept.push(`${key}: ${quote(value)}`);
	const inner = kept.length ? `${kept.join(newline)}${trailing || kept.length ? newline : ''}` : '';
	const nextBody =
		body === undefined ? parts.body : `${newline}${body.replace(/^(?:\r?\n)+/u, '').replace(/\r?\n/gu, newline)}`;
	return `${parts.fence}${inner}${parts.close}${nextBody}`;
}

/**
 * The body as compared and digested: LF line ends, no trailing whitespace on a line, no leading blank lines, runs
 * of blank lines collapsed to one, exactly one final newline. With `title`, a first-line `# <title>` equal to the
 * page title is dropped (pulled files carry it; the title lives in the document).
 */
export function normalizeFeishuMarkdown(body: string, options: { title?: string } = {}): string {
	let text = body
		.replace(/\r\n?/gu, '\n')
		.split('\n')
		.map((line) => line.replace(/[ \t]+$/u, ''))
		.join('\n')
		.replace(/^\n+/u, '')
		.replace(/\n{3,}/gu, '\n\n');
	const title = options.title?.trim();
	if (title) {
		const heading = /^#[ \t]+(.+)\n?/u.exec(text);
		if (heading && heading[1]!.trim() === title) text = text.slice(heading[0].length).replace(/^\n+/u, '');
	}
	text = text.replace(/\n*$/u, '');
	return text ? `${text}\n` : '';
}

/**
 * The body as the overwrite guard digests it, losslessly: CRLF and lone CR become LF, a leading byte order mark is
 * dropped, and so are the line breaks right after the frontmatter (the separator before the first line). Every other
 * byte counts: trailing spaces (a hard line break), blank lines anywhere (inside code blocks too), the final newline.
 */
export function feishuDigestBody(body: string): string {
	return body
		.replace(/^\uFEFF/u, '')
		.replace(/\r\n?/gu, '\n')
		.replace(/^\n+/u, '');
}

/**
 * `sha256:` and the lowercase hex SHA-256 of the UTF-8 {@link feishuDigestBody}. It guards local edits against an
 * overwrite, so it is deliberately not the lenient {@link normalizeFeishuMarkdown} used to compare.
 */
export async function feishuMarkdownDigest(body: string): Promise<string> {
	return `sha256:${await sha256(feishuDigestBody(body), 'hex')}`;
}

/**
 * Whether wode-feishu-cli made this file comment-aware: a top-level `feishu_comments` key in any form (a single
 * value, a block scalar, a sequence), or comment spans in the body.
 */
export function hasFeishuCommentMarkup(file: Pick<FeishuMarkdownFile, 'keys' | 'body'>): boolean {
	return file.keys.feishu_comments !== undefined || /<span\s+data-feishu-comment-ids\s*=/u.test(file.body);
}

/** Replace fenced and inline code with placeholders, so link rewriting never touches code. */
function protectCode(text: string): { text: string; restore(value: string): string } {
	const parts: string[] = [];
	const hold = (value: string) => `\uE000${parts.push(value) - 1}\uE000`;
	const protectedText = text
		.replace(/(^|\n)( {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\2\3[ \t]*(?=\n|$)/gu, (match) => hold(match))
		.replace(/`+[^`\n]*(?:`[^`\n]*)*`+/gu, (match) => hold(match));
	return {
		text: protectedText,
		restore: (value) => value.replace(/\uE000(\d+)\uE000/gu, (_, index: string) => parts[Number(index)] ?? ''),
	};
}

/**
 * Rewrite relative links to local Markdown files, as wode-feishu-cli did before a push: `resolve(path)` gets the
 * link path (decoded, without its `#fragment`) and answers the target document's URL, or `undefined` to keep the
 * link. Images, anchors, absolute paths, external URLs and code are never touched; a fragment is carried over.
 */
export function rewriteFeishuMarkdownLinks(body: string, resolve: (path: string) => string | undefined): string {
	const code = protectCode(body);
	const target = (raw: string) => {
		const href = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw;
		if (/^(?:[a-z][a-z0-9+.-]*:|#|\/)/iu.test(href)) return undefined;
		const hash = href.indexOf('#');
		const path = hash < 0 ? href : href.slice(0, hash);
		if (!path) return undefined;
		let decoded: string;
		try {
			decoded = decodeURIComponent(path);
		} catch {
			return undefined;
		}
		const url = resolve(decoded);
		if (!url) return undefined;
		return hash >= 0 && !url.includes('#') ? `${url}${href.slice(hash)}` : url;
	};
	const inline = code.text.replace(
		/(^|[^!])\[([^\]\n]+)\]\((<[^>]+>|[^)\s]+)(\s+(?:"[^"]*"|'[^']*'|\([^)]+\)))?\)/gu,
		(match, prefix: string, label: string, href: string, title?: string) => {
			const url = target(href);
			return url ? `${prefix}[${label}](${url}${title ?? ''})` : match;
		},
	);
	const references = inline.replace(
		/^( {0,3}\[[^\]\n]+\]:[ \t]*)(<[^>]+>|\S+)(.*)$/gmu,
		(match, prefix: string, href: string, rest: string) => {
			const url = target(href);
			return url ? `${prefix}${url}${rest}` : match;
		},
	);
	return code.restore(references);
}

/**
 * The image links a pulled body already uses, by token: a relative link whose file name is `<TOKEN>.<image ext>`
 * (`attachments/<TOKEN>.png` as wode-feishu-cli and `docs pull --assets attachments` write them). A re-pull without
 * downloads reuses them, so the body does not change.
 */
export function feishuAttachmentLinks(body: string): Map<string, string> {
	const links = new Map<string, string>();
	for (const match of body.matchAll(/!\[[^\]\n]*\]\((<[^>]+>|[^)\s]+)/gu)) {
		const href = match[1]!.replace(/^<|>$/gu, '');
		const name = /(?:^|\/)([A-Za-z0-9_-]{10,80})\.(?:png|jpe?g|gif|webp|svg|bmp|tiff?)$/iu.exec(href);
		if (name && !links.has(name[1]!)) links.set(name[1]!, href);
	}
	return links;
}

/** At most this many lines a side, and this many cells in the table over the changed middle; beyond, a summary. */
const DIFF_LINES = 20_000;
const DIFF_CELLS = 4_000_000;

/**
 * A unified diff (3 lines of context) from `before` to `after`, or `''` when they are equal. Lines are compared by
 * a longest common subsequence after the common head and tail; inputs over 20,000 lines on a side, or with a changed
 * middle too large to compare, yield a one-line summary instead.
 */
export function feishuUnifiedDiff(before: string, after: string, labels: { from: string; to: string }): string {
	if (before === after) return '';
	const a = before.split('\n');
	const b = after.split('\n');
	if (a.at(-1) === '') a.pop();
	if (b.at(-1) === '') b.pop();
	const header = `--- ${labels.from}\n+++ ${labels.to}\n`;
	if (a.length > DIFF_LINES || b.length > DIFF_LINES)
		return `${header}@@ too large to diff: ${a.length} and ${b.length} lines @@\n`;
	// Trim the common head and tail, then an LCS table over what remains.
	let start = 0;
	while (start < a.length && start < b.length && a[start] === b[start]) start++;
	let endA = a.length;
	let endB = b.length;
	while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
		endA--;
		endB--;
	}
	const n = endA - start;
	const m = endB - start;
	if ((n + 1) * (m + 1) > DIFF_CELLS) return `${header}@@ too large to diff: ${n} and ${m} changed lines @@\n`;
	const table = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
	for (let i = n - 1; i >= 0; i--)
		for (let j = m - 1; j >= 0; j--)
			table[i]![j] =
				a[start + i] === b[start + j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
	type Op = { kind: ' ' | '-' | '+'; text: string; ai: number; bi: number };
	const ops: Op[] = [];
	for (let k = 0; k < start; k++) ops.push({ kind: ' ', text: a[k]!, ai: k, bi: k });
	let i = 0;
	let j = 0;
	while (i < n || j < m) {
		if (i < n && j < m && a[start + i] === b[start + j]) {
			ops.push({ kind: ' ', text: a[start + i]!, ai: start + i, bi: start + j });
			i++;
			j++;
		} else if (i < n && (j >= m || table[i + 1]![j]! >= table[i]![j + 1]!)) {
			// Deletions before insertions, as diff(1) prints them.
			ops.push({ kind: '-', text: a[start + i]!, ai: start + i, bi: start + j });
			i++;
		} else {
			ops.push({ kind: '+', text: b[start + j]!, ai: start + i, bi: start + j });
			j++;
		}
	}
	for (let k = 0; k < a.length - endA; k++) ops.push({ kind: ' ', text: a[endA + k]!, ai: endA + k, bi: endB + k });
	// Group changes with 3 lines of context into hunks.
	const hunks: string[] = [];
	let index = 0;
	while (index < ops.length) {
		while (index < ops.length && ops[index]!.kind === ' ') index++;
		if (index >= ops.length) break;
		const first = Math.max(0, index - 3);
		let last = index;
		for (let k = index; k < ops.length; k++) {
			if (ops[k]!.kind !== ' ') last = k;
			else if (k - last > 6) break;
		}
		const end = Math.min(ops.length, last + 4);
		const slice = ops.slice(first, end);
		const oldCount = slice.filter((op) => op.kind !== '+').length;
		const newCount = slice.filter((op) => op.kind !== '-').length;
		const oldStart = slice[0]!.ai + (oldCount ? 1 : 0);
		const newStart = slice[0]!.bi + (newCount ? 1 : 0);
		hunks.push(
			`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@\n${slice.map((op) => `${op.kind}${op.text}`).join('\n')}\n`,
		);
		index = end;
	}
	return `${header}${hunks.join('')}`;
}
