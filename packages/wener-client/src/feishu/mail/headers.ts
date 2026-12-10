import {
	decodeBase64,
	decodeQuotedPrintable,
	decodeTextBytes,
	encodeBase64,
	hasNonAsciiString,
	normalizeCharset,
	utf8Encode,
} from './encoding';

/**
 * RFC 2822 / RFC 2047 / RFC 2231 header parsing, validation and encoding utilities.
 * Browser-safe and dependency-free.
 */

export interface MailAddress {
	name?: string;
	address: string;
}

export interface MailHeader {
	name: string;
	value: string;
}

export interface ParsedMimeParams {
	value: string;
	params: Record<string, string>;
}

/** C1 controls (including U+0085 NEL), Bidi overrides/marks/isolates, zero-width and line/paragraph separators unsafe in mail headers. */
export function isDangerousHeaderCodePoint(cp: number): boolean {
	return (
		(cp >= 0x80 && cp <= 0x9f) ||
		cp === 0x061c ||
		(cp >= 0x200b && cp <= 0x200f) ||
		cp === 0xfeff ||
		(cp >= 0x2028 && cp <= 0x202e) ||
		(cp >= 0x2066 && cp <= 0x2069)
	);
}

/** Reject C0 controls (except TAB), DEL, C1 controls (U+0080..009F) and Bidi/zero-width spoofing characters in header values. */
export function validateMailHeaderValue(value: string, label = 'header value'): void {
	for (const ch of value) {
		const cp = ch.codePointAt(0)!;
		if (cp !== 0x09 && (cp < 0x20 || cp === 0x7f)) {
			throw new RangeError(`Invalid mail ${label}: control character is not allowed`);
		}
		if (isDangerousHeaderCodePoint(cp)) {
			throw new RangeError(`Invalid mail ${label}: unsafe Unicode or control character is not allowed`);
		}
	}
}

/** RFC 5322 field-name syntax: printable US-ASCII excluding `:`. */
export function validateMailHeaderName(name: string): void {
	if (!name.length) throw new RangeError('Mail header name must not be empty');
	for (let i = 0; i < name.length; i++) {
		const cp = name.charCodeAt(i);
		if (cp < 0x21 || cp > 0x7e || cp === 0x3a) {
			throw new RangeError(`Invalid mail header name: "${name}"`);
		}
	}
}

/** Reject ASCII/C1 controls, whitespace, angle brackets and Bidi/zero-width characters inside a Content-ID. */
export function validateContentId(cid: string): void {
	const cleaned = cid.trim().replace(/^</u, '').replace(/>$/u, '');
	if (!cleaned) throw new RangeError('Content-ID must not be empty');
	for (const ch of cleaned) {
		const cp = ch.codePointAt(0)!;
		if (cp <= 0x20 || cp === 0x7f || cp === 0x3c || cp === 0x3e || isDangerousHeaderCodePoint(cp)) {
			throw new RangeError('Invalid Content-ID');
		}
	}
}

/** Practical RFC 5322 addr-spec validation (single email address, no whitespace or header injection). */
const EMAIL_RE =
	/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/u;

export function isValidMailAddress(address: string): boolean {
	const trimmed = address.trim();
	return trimmed.length >= 3 && trimmed.length <= 254 && EMAIL_RE.test(trimmed);
}

export function validateMailAddress(addr: MailAddress, label = 'email address'): MailAddress {
	const address = addr.address.trim();
	validateMailHeaderValue(address, label);
	if (!isValidMailAddress(address)) {
		throw new RangeError(`Invalid ${label}: "${address}"`);
	}
	if (addr.name !== undefined && addr.name !== '') {
		validateMailHeaderValue(addr.name, `${label} display name`);
		return { name: addr.name, address };
	}
	return { address };
}

const ENCODED_WORD_RE = /=\?([^?*\s]+)(?:\*[^?\s]*)?\?([BbQq])\?([^?\s]*)\?=/gu;

/**
 * Decode RFC 2047 encoded-words (`=?charset?B?...?=` and `=?charset?Q?...?=`).
 * Adjacent encoded-words separated only by linear whitespace have that whitespace removed, and
 * consecutive words sharing a charset are concatenated at the byte level before decoding so
 * multi-byte UTF-8 sequences split across encoded-words decode cleanly.
 */
export function decodeRfc2047(input: string): string {
	if (!input.includes('=?')) return input;

	type Token = { kind: 'text'; text: string } | { kind: 'word'; charset: string; bytes: Uint8Array };

	const tokens: Token[] = [];
	let lastIndex = 0;

	for (const match of input.matchAll(ENCODED_WORD_RE)) {
		const index = match.index!;
		if (index > lastIndex) {
			tokens.push({ kind: 'text', text: input.slice(lastIndex, index) });
		}
		const charset = normalizeCharset(match[1]!);
		const enc = match[2]!.toUpperCase();
		const payload = match[3]!;
		const bytes = enc === 'B' ? decodeBase64(payload) : decodeQuotedPrintable(payload, true);
		tokens.push({ kind: 'word', charset, bytes });
		lastIndex = index + match[0].length;
	}
	if (lastIndex < input.length) {
		tokens.push({ kind: 'text', text: input.slice(lastIndex) });
	}

	// RFC 2047 §6.2: linear whitespace between two encoded-words is ignored.
	const collapsed: Token[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const cur = tokens[i]!;
		if (
			cur.kind === 'text' &&
			/^[ \t\r\n]+$/u.test(cur.text) &&
			collapsed.length > 0 &&
			collapsed[collapsed.length - 1]!.kind === 'word' &&
			i + 1 < tokens.length &&
			tokens[i + 1]!.kind === 'word'
		) {
			continue;
		}
		collapsed.push(cur);
	}

	// Merge adjacent encoded-words with the same charset so split multi-byte UTF-8 sequences stay intact.
	let out = '';
	let i = 0;
	while (i < collapsed.length) {
		const tok = collapsed[i]!;
		if (tok.kind === 'text') {
			out += tok.text;
			i++;
			continue;
		}
		const charset = tok.charset;
		const chunks: Uint8Array[] = [tok.bytes];
		let total = tok.bytes.length;
		let j = i + 1;
		while (
			j < collapsed.length &&
			collapsed[j]!.kind === 'word' &&
			(collapsed[j] as { charset: string }).charset === charset
		) {
			const nextBytes = (collapsed[j] as { bytes: Uint8Array }).bytes;
			chunks.push(nextBytes);
			total += nextBytes.length;
			j++;
		}
		if (chunks.length === 1) {
			out += decodeTextBytes(chunks[0]!, charset);
		} else {
			const merged = new Uint8Array(total);
			let offset = 0;
			for (const c of chunks) {
				merged.set(c, offset);
				offset += c.length;
			}
			out += decodeTextBytes(merged, charset);
		}
		i = j;
	}
	return out;
}

/**
 * RFC 2047 B-encode a header value if it contains non-ASCII characters.
 * Pure ASCII strings pass through unchanged.
 * Uses a single line (no folding) because Feishu's MIME parser does not handle folded headers reliably.
 */
export function encodeRfc2047(value: string): string {
	if (!hasNonAsciiString(value)) return value;
	const bytes = utf8Encode(value);
	return `=?UTF-8?B?${encodeBase64(bytes)}?=`;
}

/** Parse a single mailbox string such as `"Alice" <alice@example.com>` or `alice@example.com`. */
export function parseMailAddress(raw: string): MailAddress {
	const trimmed = raw.trim();
	if (!trimmed) throw new RangeError('Email address must not be empty');
	const lt = trimmed.lastIndexOf('<');
	const gt = trimmed.lastIndexOf('>');
	if (lt >= 0 && gt > lt && gt === trimmed.length - 1) {
		const addr = trimmed.slice(lt + 1, gt).trim();
		let name = trimmed.slice(0, lt).trim();
		if (name.startsWith('"') && name.endsWith('"') && name.length >= 2) {
			name = name.slice(1, -1).replace(/\\(["\\])/gu, '$1');
		}
		const decodedName = name ? decodeRfc2047(name).trim() : undefined;
		return validateMailAddress({ ...(decodedName ? { name: decodedName } : {}), address: addr });
	}
	return validateMailAddress({ address: trimmed });
}

/** Split and parse a comma-separated RFC 2822 address list, respecting quoted strings and angle brackets. */
export function parseMailAddressList(raw: string): MailAddress[] {
	const items: string[] = [];
	let current = '';
	let inQuote = false;
	let escaped = false;
	let angleDepth = 0;

	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i]!;
		if (escaped) {
			current += ch;
			escaped = false;
			continue;
		}
		if (inQuote) {
			if (ch === '\\') {
				current += ch;
				escaped = true;
			} else if (ch === '"') {
				current += ch;
				inQuote = false;
			} else {
				current += ch;
			}
			continue;
		}
		if (ch === '"') {
			inQuote = true;
			current += ch;
		} else if (ch === '<') {
			angleDepth++;
			current += ch;
		} else if (ch === '>') {
			if (angleDepth > 0) angleDepth--;
			current += ch;
		} else if (ch === ',' && angleDepth === 0) {
			if (current.trim()) items.push(current.trim());
			current = '';
		} else {
			current += ch;
		}
	}
	if (current.trim()) items.push(current.trim());
	return items.map((entry) => parseMailAddress(entry));
}

/** Format a validated address for RFC 2822 headers, encoding non-ASCII display names with RFC 2047. */
export function formatMailAddress(input: string | MailAddress): string {
	const addr = typeof input === 'string' ? parseMailAddress(input) : validateMailAddress(input);
	if (!addr.name) return `<${addr.address}>`;
	if (hasNonAsciiString(addr.name)) {
		return `${encodeRfc2047(addr.name)} <${addr.address}>`;
	}
	const escaped = addr.name.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"');
	return `"${escaped}" <${addr.address}>`;
}

export function formatMailAddressList(inputs: readonly (string | MailAddress)[]): string {
	return inputs.map((item) => formatMailAddress(item)).join(', ');
}

/** Unfold and parse an RFC 2822 header block into ordered `{ name, value }` entries. */
export function parseMailHeaders(rawHeaderBlock: string): MailHeader[] {
	const normalized = rawHeaderBlock.replace(/\r\n/gu, '\n');
	const rawLines = normalized.split('\n');
	const unfolded: string[] = [];

	for (const line of rawLines) {
		if ((line.startsWith(' ') || line.startsWith('\t')) && unfolded.length > 0) {
			unfolded[unfolded.length - 1] += ` ${line.trim()}`;
		} else if (line.length > 0) {
			unfolded.push(line);
		}
	}

	const headers: MailHeader[] = [];
	for (const line of unfolded) {
		const colon = line.indexOf(':');
		if (colon <= 0) continue;
		const name = line.slice(0, colon).trim();
		const value = line.slice(colon + 1).trim();
		headers.push({ name, value });
	}
	return headers;
}

export function getMailHeader(headers: readonly MailHeader[], name: string): string | undefined {
	const target = name.toLowerCase();
	for (const h of headers) {
		if (h.name.toLowerCase() === target) return h.value;
	}
	return undefined;
}

export function getAllMailHeaders(headers: readonly MailHeader[], name: string): string[] {
	const target = name.toLowerCase();
	return headers.filter((h) => h.name.toLowerCase() === target).map((h) => h.value);
}

/** Decode RFC 2231 extended parameter value (`charset'lang'percent-encoded`). */
function decodeRfc2231Value(raw: string): string {
	const first = raw.indexOf("'");
	const second = first >= 0 ? raw.indexOf("'", first + 1) : -1;
	const charset = first >= 0 ? raw.slice(0, first) : 'utf-8';
	const encoded = second >= 0 ? raw.slice(second + 1) : raw;
	const bytes: number[] = [];
	for (let i = 0; i < encoded.length; i++) {
		if (encoded[i] === '%' && i + 2 < encoded.length) {
			const hex = Number.parseInt(encoded.slice(i + 1, i + 3), 16);
			if (!Number.isNaN(hex)) {
				bytes.push(hex);
				i += 2;
				continue;
			}
		}
		bytes.push(encoded.charCodeAt(i) & 0xff);
	}
	return decodeTextBytes(new Uint8Array(bytes), charset);
}

/** Parse structured header values like `Content-Type` and `Content-Disposition` with RFC 2047 / RFC 2231 params. */
export function parseMimeHeaderParams(raw: string): ParsedMimeParams {
	const segments: string[] = [];
	let current = '';
	let inQuote = false;
	let escaped = false;

	for (let i = 0; i < raw.length; i++) {
		const ch = raw[i]!;
		if (escaped) {
			current += ch;
			escaped = false;
			continue;
		}
		if (inQuote) {
			if (ch === '\\') {
				current += ch;
				escaped = true;
			} else if (ch === '"') {
				inQuote = false;
				current += ch;
			} else {
				current += ch;
			}
			continue;
		}
		if (ch === '"') {
			inQuote = true;
			current += ch;
		} else if (ch === ';') {
			segments.push(current.trim());
			current = '';
		} else {
			current += ch;
		}
	}
	if (current.trim()) segments.push(current.trim());

	const value = (segments[0] ?? '').trim().toLowerCase();
	const params: Record<string, string> = {};
	const continuations = new Map<string, { parts: Map<number, string>; extended: boolean }>();

	for (let i = 1; i < segments.length; i++) {
		const seg = segments[i]!;
		const eq = seg.indexOf('=');
		if (eq <= 0) continue;
		const keyRaw = seg.slice(0, eq).trim().toLowerCase();
		let valRaw = seg.slice(eq + 1).trim();
		if (valRaw.startsWith('"') && valRaw.endsWith('"') && valRaw.length >= 2) {
			valRaw = valRaw.slice(1, -1).replace(/\\(["\\])/gu, '$1');
		}

		// RFC 2231 continuation: `filename*0*=...` or `filename*1=...`
		const contMatch = /^([a-z0-9_-]+)\*(\d+)(\*)?$/u.exec(keyRaw);
		if (contMatch) {
			const base = contMatch[1]!;
			const idx = Number(contMatch[2]!);
			const ext = contMatch[3] === '*';
			let bucket = continuations.get(base);
			if (!bucket) {
				bucket = { parts: new Map(), extended: ext };
				continuations.set(base, bucket);
			}
			if (ext) bucket.extended = true;
			bucket.parts.set(idx, valRaw);
			continue;
		}
		if (keyRaw.endsWith('*')) {
			const base = keyRaw.slice(0, -1);
			params[base] = decodeRfc2231Value(valRaw);
		} else if (params[keyRaw] === undefined) {
			params[keyRaw] = decodeRfc2047(valRaw);
		}
	}

	for (const [base, { parts, extended }] of continuations) {
		const joined = [...parts.entries()]
			.sort((a, b) => a[0] - b[0])
			.map(([, v]) => v)
			.join('');
		params[base] = extended ? decodeRfc2231Value(joined) : decodeRfc2047(joined);
	}

	return { value, params };
}
