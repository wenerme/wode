import { encodeBase64Lines, encodeBase64Url, hasNonAsciiBytes, utf8Encode } from './encoding';
import {
	encodeRfc2047,
	formatMailAddress,
	formatMailAddressList,
	type MailAddress,
	validateContentId,
	validateMailAddress,
	validateMailHeaderName,
	validateMailHeaderValue,
} from './headers';

/**
 * Browser-safe Lark/Feishu-compatible RFC 2822 EML builder.
 *
 * Follows Feishu Mail Draft API requirements (verified against lark-cli `shortcuts/mail/emlbuilder`):
 * - Line endings are LF (`\n`), not CRLF.
 * - Content-Type parameters are written on a single line (no header folding).
 * - Non-ASCII text/HTML bodies use `base64` (76-char lines); pure ASCII uses `7bit` (998-char lines).
 * - MIME hierarchy: `multipart/mixed` -> `multipart/related` -> `multipart/alternative` -> leaf parts.
 * - `buildEmlBase64Url()` produces the base64url string expected by `POST .../drafts` (`raw` field).
 */

/** Maximum total encoded EML size in bytes (25 MiB, leaving headroom under Feishu's 37.5 MB raw limit). */
export const FEISHU_MAIL_MAX_EML_BYTES = 25 * 1024 * 1024;
/** Maximum total raw bytes of all attachments and inline parts combined before base64 expansion (~18 MiB). */
export const FEISHU_MAIL_MAX_ATTACHMENTS_BYTES = 18 * 1024 * 1024;

export interface MailEmlAttachment {
	filename: string;
	contentType?: string;
	content: Uint8Array;
}

export interface MailEmlInlinePart extends MailEmlAttachment {
	contentId: string;
}

export interface MailEmlInput {
	from: string | MailAddress;
	to?: readonly (string | MailAddress)[];
	cc?: readonly (string | MailAddress)[];
	bcc?: readonly (string | MailAddress)[];
	replyTo?: readonly (string | MailAddress)[];
	subject?: string;
	date?: Date;
	messageId?: string;
	/** SMTP Message-ID of the message being replied to (with or without `<...>`). */
	inReplyTo?: string;
	/** Space-separated Message-IDs (with `<...>`) for threading. */
	references?: string;
	/** Feishu internal `message_id` written to `X-LMS-Reply-To-Message-Id` when `inReplyTo` is set. */
	lmsReplyToMessageId?: string;
	text?: string;
	html?: string;
	attachments?: readonly MailEmlAttachment[];
	inlines?: readonly MailEmlInlinePart[];
	extraHeaders?: readonly { name: string; value: string }[];
	/** Allow creating drafts with no To/Cc/Bcc recipients (default: false). */
	allowNoRecipients?: boolean;
	maxEmlBytes?: number;
	maxAttachmentBytes?: number;
	/** Optional deterministic boundary generator for tests. */
	boundaryGenerator?: () => string;
	/** Optional deterministic Message-ID generator for tests. */
	messageIdGenerator?: () => string;
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function pad2(n: number): string {
	return n < 10 ? `0${n}` : String(n);
}

/** Format a Date in RFC 2822 UTC form (`Tue, 10 Mar 2026 08:00:00 +0000`). */
export function formatRfc2822Date(date: Date): string {
	return (
		`${DAYS[date.getUTCDay()]}, ${pad2(date.getUTCDate())} ${MONTHS[date.getUTCMonth()]} ` +
		`${date.getUTCFullYear()} ${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())} +0000`
	);
}

function randomHex(byteCount: number): string {
	const bytes = new Uint8Array(byteCount);
	if (typeof globalThis.crypto?.getRandomValues === 'function') {
		globalThis.crypto.getRandomValues(bytes);
	} else {
		for (let i = 0; i < byteCount; i++) bytes[i] = Math.floor(Math.random() * 256);
	}
	let hex = '';
	for (let i = 0; i < bytes.length; i++) {
		hex += bytes[i]!.toString(16).padStart(2, '0');
	}
	return hex;
}

function defaultBoundary(): string {
	return `woctl-${randomHex(12)}`;
}

function defaultMessageId(date: Date): string {
	return `${date.getTime()}.${randomHex(8)}@woctl.feishu`;
}

function quoteParam(value: string): string {
	return `"${value.replace(/\\/gu, '\\\\').replace(/"/gu, '\\"')}"`;
}

function stripBrackets(value: string): string {
	const trimmed = value.trim();
	return trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1).trim() : trimmed;
}

function wrapLines(text: string, width: number): string {
	const lines = text.replace(/\r\n/gu, '\n').split('\n');
	const out: string[] = [];
	for (let line of lines) {
		while (line.length > width) {
			out.push(line.slice(0, width));
			line = line.slice(width);
		}
		out.push(line);
	}
	return out.join('\n');
}

function writeTextPart(mediaType: 'text/plain' | 'text/html', content: string): string {
	const bytes = utf8Encode(content);
	if (hasNonAsciiBytes(bytes)) {
		return (
			`Content-Type: ${mediaType}; charset=UTF-8\n` +
			`Content-Transfer-Encoding: base64\n\n` +
			`${encodeBase64Lines(bytes, 76)}\n`
		);
	}
	return (
		`Content-Type: ${mediaType}; charset=UTF-8\n` +
		`Content-Transfer-Encoding: 7bit\n\n` +
		`${wrapLines(content, 998)}\n`
	);
}

function writeAttachmentPart(att: MailEmlAttachment): string {
	const contentType = att.contentType?.trim() || 'application/octet-stream';
	validateMailHeaderValue(contentType, 'attachment content-type');
	validateMailHeaderValue(att.filename, 'attachment filename');
	const encodedName = encodeRfc2047(att.filename);
	return (
		`Content-Type: ${contentType}; name=${quoteParam(encodedName)}\n` +
		`Content-Disposition: attachment; filename=${quoteParam(encodedName)}\n` +
		`Content-Transfer-Encoding: base64\n\n` +
		`${encodeBase64Lines(att.content, 76)}\n`
	);
}

function writeInlinePart(part: MailEmlInlinePart): string {
	const contentType = part.contentType?.trim() || 'application/octet-stream';
	validateMailHeaderValue(contentType, 'inline content-type');
	validateMailHeaderValue(part.filename, 'inline filename');
	validateContentId(part.contentId);
	const rawCid = stripBrackets(part.contentId);
	const encodedName = encodeRfc2047(part.filename);
	return (
		`Content-Type: ${contentType}; name=${quoteParam(encodedName)}\n` +
		`Content-Id: <${rawCid}>\n` +
		`Content-Transfer-Encoding: base64\n` +
		`Content-Disposition: inline; filename=${quoteParam(encodedName)}\n` +
		`X-Attachment-Id: ${rawCid}\n` +
		`X-Image-Id: ${rawCid}\n\n` +
		`${encodeBase64Lines(part.content, 76)}\n`
	);
}

function writeAlternativeOrSingleBody(
	text: string | undefined,
	html: string | undefined,
	nextBoundary: () => string,
): string {
	const hasText = text !== undefined && text.length > 0;
	const hasHtml = html !== undefined && html.length > 0;
	if (hasText && hasHtml) {
		const b = nextBoundary();
		return (
			`Content-Type: multipart/alternative; boundary=${b}\n\n` +
			`--${b}\n` +
			`${writeTextPart('text/plain', text)}\n` +
			`--${b}\n` +
			`${writeTextPart('text/html', html)}\n` +
			`--${b}--\n`
		);
	}
	if (hasHtml) return writeTextPart('text/html', html);
	return writeTextPart('text/plain', text ?? '');
}

function writePrimaryBody(
	text: string | undefined,
	html: string | undefined,
	inlines: readonly MailEmlInlinePart[],
	nextBoundary: () => string,
): string {
	if (inlines.length === 0) {
		return writeAlternativeOrSingleBody(text, html, nextBoundary);
	}
	const b = nextBoundary();
	const parts: string[] = [
		`Content-Type: multipart/related; boundary=${b}\n\n`,
		`--${b}\n`,
		`${writeAlternativeOrSingleBody(text, html, nextBoundary)}\n`,
	];
	for (const il of inlines) {
		parts.push(`--${b}\n`, `${writeInlinePart(il)}\n`);
	}
	parts.push(`--${b}--\n`);
	return parts.join('');
}

/**
 * Build a Lark/Feishu-compatible RFC 2822 EML byte buffer with strict header, address and size validation.
 */
export function buildEml(input: MailEmlInput): Uint8Array {
	const maxEmlBytes = input.maxEmlBytes ?? FEISHU_MAIL_MAX_EML_BYTES;
	const maxAttachmentBytes = input.maxAttachmentBytes ?? FEISHU_MAIL_MAX_ATTACHMENTS_BYTES;
	const nextBoundary = input.boundaryGenerator ?? defaultBoundary;

	const fromHeader = formatMailAddress(input.from);
	const toList = (input.to ?? []).map((a) => (typeof a === 'string' ? a : validateMailAddress(a, 'To address')));
	const ccList = (input.cc ?? []).map((a) => (typeof a === 'string' ? a : validateMailAddress(a, 'Cc address')));
	const bccList = (input.bcc ?? []).map((a) => (typeof a === 'string' ? a : validateMailAddress(a, 'Bcc address')));
	const replyToList = (input.replyTo ?? []).map((a) =>
		typeof a === 'string' ? a : validateMailAddress(a, 'Reply-To address'),
	);

	// Validate all recipients upfront before doing any encoding work.
	const toHeader = toList.length ? formatMailAddressList(toList) : undefined;
	const ccHeader = ccList.length ? formatMailAddressList(ccList) : undefined;
	const bccHeader = bccList.length ? formatMailAddressList(bccList) : undefined;
	const replyToHeader = replyToList.length ? formatMailAddressList(replyToList) : undefined;

	if (!input.allowNoRecipients && toList.length + ccList.length + bccList.length === 0) {
		throw new RangeError('At least one recipient (to, cc or bcc) is required');
	}

	const subject = input.subject ?? '';
	validateMailHeaderValue(subject, 'Subject');

	const attachments = input.attachments ?? [];
	const inlines = input.inlines ?? [];
	let totalAttachmentBytes = 0;
	for (const att of attachments) totalAttachmentBytes += att.content.byteLength;
	for (const il of inlines) totalAttachmentBytes += il.content.byteLength;
	if (totalAttachmentBytes > maxAttachmentBytes) {
		throw new RangeError(
			`Total attachment size (${totalAttachmentBytes} bytes) exceeds maximum limit of ${maxAttachmentBytes} bytes`,
		);
	}

	const date = input.date ?? new Date();
	const rawMessageId = input.messageId
		? stripBrackets(input.messageId)
		: (input.messageIdGenerator ?? (() => defaultMessageId(date)))();
	validateMailHeaderValue(rawMessageId, 'Message-ID');

	const lines: string[] = [
		`Subject: ${encodeRfc2047(subject)}`,
		`From: ${fromHeader}`,
		'MIME-Version: 1.0',
		`Date: ${formatRfc2822Date(date)}`,
		`Message-ID: <${rawMessageId}>`,
	];

	if (toHeader) lines.push(`To: ${toHeader}`);
	if (ccHeader) lines.push(`Cc: ${ccHeader}`);
	if (bccHeader) lines.push(`Bcc: ${bccHeader}`);
	if (replyToHeader) lines.push(`Reply-To: ${replyToHeader}`);

	if (input.inReplyTo) {
		const rawInReplyTo = stripBrackets(input.inReplyTo);
		validateMailHeaderValue(rawInReplyTo, 'In-Reply-To');
		lines.push(`In-Reply-To: <${rawInReplyTo}>`);
		if (input.lmsReplyToMessageId) {
			validateMailHeaderValue(input.lmsReplyToMessageId, 'X-LMS-Reply-To-Message-Id');
			lines.push(`X-LMS-Reply-To-Message-Id: ${input.lmsReplyToMessageId}`);
		}
	}
	if (input.references) {
		validateMailHeaderValue(input.references, 'References');
		lines.push(`References: ${input.references}`);
	}
	for (const extra of input.extraHeaders ?? []) {
		validateMailHeaderName(extra.name);
		validateMailHeaderValue(extra.value, extra.name);
		lines.push(`${extra.name}: ${extra.value}`);
	}

	let bodyBlock: string;
	if (attachments.length > 0) {
		const outerB = nextBoundary();
		const parts: string[] = [
			`Content-Type: multipart/mixed; boundary=${outerB}\n\n`,
			`--${outerB}\n`,
			`${writePrimaryBody(input.text, input.html, inlines, nextBoundary)}\n`,
		];
		for (const att of attachments) {
			parts.push(`--${outerB}\n`, `${writeAttachmentPart(att)}\n`);
		}
		parts.push(`--${outerB}--\n`);
		bodyBlock = parts.join('');
	} else {
		bodyBlock = writePrimaryBody(input.text, input.html, inlines, nextBoundary);
	}

	const rawText = `${lines.join('\n')}\n${bodyBlock}`;
	const emlBytes = utf8Encode(rawText);
	if (emlBytes.byteLength > maxEmlBytes) {
		throw new RangeError(
			`Encoded EML size (${emlBytes.byteLength} bytes) exceeds maximum limit of ${maxEmlBytes} bytes`,
		);
	}
	return emlBytes;
}

/** Build the EML and return it as a base64url string ready for Feishu Draft API `raw`. */
export function buildEmlBase64Url(input: MailEmlInput): string {
	return encodeBase64Url(buildEml(input), true);
}
