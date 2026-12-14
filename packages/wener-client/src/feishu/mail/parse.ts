import {
	decodeBase64Bytes,
	decodeBase64Url,
	decodeQuotedPrintableBytes,
	decodeTextBytes,
	utf8Encode,
} from './encoding';
import {
	decodeRfc2047,
	getMailHeader,
	type MailAddress,
	type MailHeader,
	parseMailAddressList,
	parseMailHeaders,
	parseMimeHeaderParams,
} from './headers';

/**
 * Browser-safe RFC 2822 / MIME parser operating directly on raw `Uint8Array` byte boundaries so
 * 8bit UTF-8 bodies and binary attachments containing `0x80..0x9F` bytes are never corrupted by
 * latin1/windows-1252 round-trips.
 */

export const FEISHU_MAIL_MAX_PARSE_BYTES = 37.5 * 1024 * 1024;
export const FEISHU_MAIL_MAX_MIME_DEPTH = 16;
export const FEISHU_MAIL_MAX_MIME_PARTS = 256;

export interface ParsedMailAttachment {
	filename: string;
	contentType: string;
	contentId?: string;
	inline: boolean;
	size: number;
	content: Uint8Array;
}

export interface ParsedMimeMessage {
	headers: MailHeader[];
	subject?: string;
	from: MailAddress[];
	to: MailAddress[];
	cc: MailAddress[];
	bcc: MailAddress[];
	replyTo: MailAddress[];
	date?: string;
	messageId?: string;
	inReplyTo?: string;
	references?: string;
	text?: string;
	html?: string;
	attachments: ParsedMailAttachment[];
}

export interface ParseMimeOptions {
	maxBytes?: number;
	maxDepth?: number;
	maxParts?: number;
}

const utf8HeaderDecoder = new TextDecoder('utf-8', { fatal: false });

/** Split a raw MIME entity into header bytes and body bytes at the first blank line (`\r\n\r\n` or `\n\n`). */
function splitHeaderAndBodyBytes(raw: Uint8Array): { headerBytes: Uint8Array; bodyBytes: Uint8Array } {
	const len = raw.byteLength;
	// Empty header block (starts immediately with a blank line)
	if (len >= 2 && raw[0] === 0x0d && raw[1] === 0x0a) {
		return { headerBytes: raw.subarray(0, 0), bodyBytes: raw.subarray(2) };
	}
	if (len >= 1 && raw[0] === 0x0a) {
		return { headerBytes: raw.subarray(0, 0), bodyBytes: raw.subarray(1) };
	}

	for (let i = 0; i < len; i++) {
		if (raw[i] === 0x0d && i + 1 < len && raw[i + 1] === 0x0a) {
			if (i + 3 < len && raw[i + 2] === 0x0d && raw[i + 3] === 0x0a) {
				return { headerBytes: raw.subarray(0, i), bodyBytes: raw.subarray(i + 4) };
			}
			if (i + 2 < len && raw[i + 2] === 0x0a) {
				return { headerBytes: raw.subarray(0, i), bodyBytes: raw.subarray(i + 3) };
			}
		} else if (raw[i] === 0x0a) {
			if (i + 1 < len && raw[i + 1] === 0x0a) {
				return { headerBytes: raw.subarray(0, i), bodyBytes: raw.subarray(i + 2) };
			}
			if (i + 2 < len && raw[i + 1] === 0x0d && raw[i + 2] === 0x0a) {
				return { headerBytes: raw.subarray(0, i), bodyBytes: raw.subarray(i + 3) };
			}
		}
	}
	return { headerBytes: raw, bodyBytes: raw.subarray(len) };
}

function bytesEqual(haystack: Uint8Array, offset: number, needle: Uint8Array): boolean {
	if (offset + needle.byteLength > haystack.byteLength) return false;
	for (let i = 0; i < needle.byteLength; i++) {
		if (haystack[offset + i] !== needle[i]) return false;
	}
	return true;
}

/**
 * Split a multipart body along `--<boundary>` and `--<boundary>--` lines directly on raw `Uint8Array`
 * slices (zero copy, preserving exact part octets including 8bit UTF-8 and binary `0x80..0x9F`).
 */
function splitMultipartBytes(body: Uint8Array, boundary: string): Uint8Array[] {
	const delim = utf8Encode(`--${boundary}`);
	const delimLen = delim.byteLength;
	const len = body.byteLength;
	const parts: Uint8Array[] = [];

	let partStart = -1;
	let pos = 0;

	while (pos <= len) {
		// Find end of current line (`\r\n` or `\n` or EOF)
		let lineEnd = pos;
		while (lineEnd < len && body[lineEnd] !== 0x0a && body[lineEnd] !== 0x0d) {
			lineEnd++;
		}
		let nextPos = lineEnd;
		if (nextPos < len && body[nextPos] === 0x0d) nextPos++;
		if (nextPos < len && body[nextPos] === 0x0a) nextPos++;

		// Trim trailing spaces/tabs when matching a boundary line (RFC 2046 §5.1.1)
		let trimmedEnd = lineEnd;
		while (trimmedEnd > pos && (body[trimmedEnd - 1] === 0x20 || body[trimmedEnd - 1] === 0x09)) {
			trimmedEnd--;
		}
		const lineLen = trimmedEnd - pos;

		const isClosing =
			lineLen === delimLen + 2 &&
			bytesEqual(body, pos, delim) &&
			body[pos + delimLen] === 0x2d &&
			body[pos + delimLen + 1] === 0x2d;
		const isOpening = lineLen === delimLen && bytesEqual(body, pos, delim);

		if (isOpening || isClosing) {
			if (partStart >= 0) {
				// Strip the single CRLF or LF that belongs to the boundary delimiter line itself (RFC 2046 §5.1.1).
				let partEnd = pos;
				if (partEnd > partStart && body[partEnd - 1] === 0x0a) partEnd--;
				if (partEnd > partStart && body[partEnd - 1] === 0x0d) partEnd--;
				parts.push(body.subarray(partStart, partEnd));
			}
			if (isClosing) {
				partStart = -1;
				break;
			}
			partStart = nextPos;
		}

		if (pos === len) break;
		pos = nextPos;
	}

	if (partStart >= 0 && partStart < len) {
		parts.push(body.subarray(partStart, len));
	}
	return parts;
}

function decodePartBodyBytes(rawBody: Uint8Array, transferEncoding: string | undefined): Uint8Array {
	const cte = (transferEncoding ?? '7bit').trim().toLowerCase();
	if (cte === 'base64') return decodeBase64Bytes(rawBody);
	if (cte === 'quoted-printable') return decodeQuotedPrintableBytes(rawBody, false);
	return rawBody;
}

function safeParseAddresses(raw: string | undefined): MailAddress[] {
	if (!raw?.trim()) return [];
	try {
		return parseMailAddressList(raw);
	} catch {
		return [];
	}
}

function stripAngleBrackets(value: string | undefined): string | undefined {
	if (!value) return undefined;
	const trimmed = value.trim();
	if (!trimmed) return undefined;
	return trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1).trim() : trimmed;
}

/**
 * Parse an RFC 2822 / MIME EML message (raw string or `Uint8Array`) into structured headers,
 * decoded text/HTML bodies and extracted attachments / inline CID parts.
 */
export function parseMimeMessage(raw: string | Uint8Array, options: ParseMimeOptions = {}): ParsedMimeMessage {
	const maxBytes = options.maxBytes ?? FEISHU_MAIL_MAX_PARSE_BYTES;
	const maxDepth = options.maxDepth ?? FEISHU_MAIL_MAX_MIME_DEPTH;
	const maxParts = options.maxParts ?? FEISHU_MAIL_MAX_MIME_PARTS;

	if (typeof raw === 'string') {
		// Check string length before encoding to UTF-8 (UTF-8 byte length is always >= JS string length for valid UTF-16).
		if (raw.length > maxBytes) {
			throw new RangeError(`EML size exceeds maximum limit of ${maxBytes} bytes`);
		}
	}
	const rawBytes = typeof raw === 'string' ? utf8Encode(raw) : raw;
	if (rawBytes.byteLength > maxBytes) {
		throw new RangeError(`EML size ${rawBytes.byteLength} bytes exceeds maximum limit of ${maxBytes} bytes`);
	}

	const { headerBytes, bodyBytes } = splitHeaderAndBodyBytes(rawBytes);
	const headers = parseMailHeaders(utf8HeaderDecoder.decode(headerBytes));

	const textParts: string[] = [];
	const htmlParts: string[] = [];
	const attachments: ParsedMailAttachment[] = [];
	let partCount = 0;

	const walkPart = (partHeaders: MailHeader[], partBody: Uint8Array, depth: number) => {
		if (depth > maxDepth) {
			throw new RangeError(`MIME nesting depth exceeds maximum of ${maxDepth}`);
		}
		partCount++;
		if (partCount > maxParts) {
			throw new RangeError(`MIME part count exceeds maximum of ${maxParts}`);
		}

		const ctHeader = getMailHeader(partHeaders, 'content-type') ?? 'text/plain; charset=utf-8';
		const ct = parseMimeHeaderParams(ctHeader);
		const mediaType = ct.value || 'text/plain';

		if (mediaType.startsWith('multipart/')) {
			const boundary = ct.params.boundary;
			if (!boundary) return;
			const subParts = splitMultipartBytes(partBody, boundary);
			for (const sub of subParts) {
				const split = splitHeaderAndBodyBytes(sub);
				const subHeaders = parseMailHeaders(utf8HeaderDecoder.decode(split.headerBytes));
				walkPart(subHeaders, split.bodyBytes, depth + 1);
			}
			return;
		}

		const cte = getMailHeader(partHeaders, 'content-transfer-encoding');
		const dispHeader = getMailHeader(partHeaders, 'content-disposition');
		const disp = dispHeader ? parseMimeHeaderParams(dispHeader) : undefined;
		const contentId = stripAngleBrackets(getMailHeader(partHeaders, 'content-id'));
		const filename = disp?.params.filename ?? ct.params.name;
		const isAttachmentDisp = disp?.value === 'attachment';
		const isInlineDisp = disp?.value === 'inline';

		const decodedBytes = decodePartBodyBytes(partBody, cte);

		const isBodyText =
			(mediaType === 'text/plain' || mediaType === 'text/html') && !isAttachmentDisp && !filename && !contentId;
		if (isBodyText) {
			const text = decodeTextBytes(decodedBytes, ct.params.charset);
			if (mediaType === 'text/plain') textParts.push(text);
			else htmlParts.push(text);
			return;
		}

		const isInline = isInlineDisp || (Boolean(contentId) && !isAttachmentDisp);
		attachments.push({
			filename: filename || (contentId ? contentId : `part-${attachments.length + 1}`),
			contentType: mediaType,
			...(contentId ? { contentId } : {}),
			inline: isInline,
			size: decodedBytes.byteLength,
			content: decodedBytes,
		});
	};

	walkPart(headers, bodyBytes, 0);

	const rawSubject = getMailHeader(headers, 'subject');
	const subject = rawSubject !== undefined ? decodeRfc2047(rawSubject) : undefined;

	return {
		headers,
		...(subject !== undefined ? { subject } : {}),
		from: safeParseAddresses(getMailHeader(headers, 'from')),
		to: safeParseAddresses(getMailHeader(headers, 'to')),
		cc: safeParseAddresses(getMailHeader(headers, 'cc')),
		bcc: safeParseAddresses(getMailHeader(headers, 'bcc')),
		replyTo: safeParseAddresses(getMailHeader(headers, 'reply-to')),
		...(getMailHeader(headers, 'date') ? { date: getMailHeader(headers, 'date') } : {}),
		...(stripAngleBrackets(getMailHeader(headers, 'message-id'))
			? { messageId: stripAngleBrackets(getMailHeader(headers, 'message-id')) }
			: {}),
		...(stripAngleBrackets(getMailHeader(headers, 'in-reply-to'))
			? { inReplyTo: stripAngleBrackets(getMailHeader(headers, 'in-reply-to')) }
			: {}),
		...(getMailHeader(headers, 'references') ? { references: getMailHeader(headers, 'references') } : {}),
		...(textParts.length ? { text: textParts.join('\n') } : {}),
		...(htmlParts.length ? { html: htmlParts.join('\n') } : {}),
		attachments,
	};
}

/** Decode Feishu Mail API's base64url-encoded `body_html` or `body_plain_text` field to UTF-8 text. */
export function decodeFeishuMailBody(encoded: string): string {
	if (!encoded) return '';
	return decodeTextBytes(decodeBase64Url(encoded), 'utf-8');
}

const NAMED_ENTITIES: Record<string, string> = {
	amp: '&',
	lt: '<',
	gt: '>',
	quot: '"',
	apos: "'",
	nbsp: ' ',
};

function decodeHtmlEntities(text: string): string {
	return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/gu, (full, entity: string) => {
		if (entity.startsWith('#x') || entity.startsWith('#X')) {
			const cp = Number.parseInt(entity.slice(2), 16);
			return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
		}
		if (entity.startsWith('#')) {
			const cp = Number.parseInt(entity.slice(1), 10);
			return Number.isFinite(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : full;
		}
		return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
	});
}

/** Lightweight, dependency-free HTML-to-plain-text converter for email body summaries. */
export function htmlToPlainText(html: string): string {
	if (!html) return '';
	const stripped = html
		.replace(/<script\b[^>]*>[\s\S]*?<\/script>/giu, '')
		.replace(/<style\b[^>]*>[\s\S]*?<\/style>/giu, '')
		.replace(/<br\s*\/?>/giu, '\n')
		.replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/giu, '\n')
		.replace(/<[^>]+>/gu, '');
	return decodeHtmlEntities(stripped)
		.replace(/\r\n/gu, '\n')
		.replace(/[ \t]+\n/gu, '\n')
		.replace(/\n{3,}/gu, '\n\n')
		.trim();
}
