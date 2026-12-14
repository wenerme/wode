/**
 * Browser-safe MIME byte/text encoding helpers (Base64, Base64URL, Quoted-Printable, charset decoding).
 * Uses only standard Web APIs (`Uint8Array`, `TextEncoder`, `TextDecoder`) with zero `node:*` imports.
 * All decoders write directly into pre-sized `Uint8Array` buffers to avoid JS `number[]` memory amplification.
 */

const B64_STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

const B64_LOOKUP = new Int16Array(128).fill(-1);
for (let i = 0; i < B64_STD.length; i++) {
	B64_LOOKUP[B64_STD.charCodeAt(i)] = i;
}
B64_LOOKUP['-'.charCodeAt(0)] = 62;
B64_LOOKUP['_'.charCodeAt(0)] = 63;

const utf8Encoder = new TextEncoder();

export function utf8Encode(text: string): Uint8Array {
	return utf8Encoder.encode(text);
}

/** Encode raw bytes using standard Base64 (RFC 4648 §4) or Base64URL (RFC 4648 §5). */
function encodeBase64Internal(bytes: Uint8Array, alphabet: string, pad: boolean): string {
	const len = bytes.length;
	if (len === 0) return '';
	const parts: string[] = [];
	const chunkLimit = 16_384;
	let chunk = '';

	for (let i = 0; i < len; i += 3) {
		const b0 = bytes[i]!;
		const has1 = i + 1 < len;
		const has2 = i + 2 < len;
		const b1 = has1 ? bytes[i + 1]! : 0;
		const b2 = has2 ? bytes[i + 2]! : 0;

		const n = (b0 << 16) | (b1 << 8) | b2;
		chunk += alphabet[(n >>> 18) & 63]!;
		chunk += alphabet[(n >>> 12) & 63]!;
		chunk += has1 ? alphabet[(n >>> 6) & 63]! : pad ? '=' : '';
		chunk += has2 ? alphabet[n & 63]! : pad ? '=' : '';

		if (chunk.length >= chunkLimit) {
			parts.push(chunk);
			chunk = '';
		}
	}
	if (chunk.length > 0) parts.push(chunk);
	return parts.join('');
}

export function encodeBase64(bytes: Uint8Array): string {
	return encodeBase64Internal(bytes, B64_STD, true);
}

export function encodeBase64Url(bytes: Uint8Array, pad = true): string {
	return encodeBase64Internal(bytes, B64_URL, pad);
}

/** Encode bytes as standard Base64 wrapped at `width` (RFC 2045 default: 76) with LF line endings. */
export function encodeBase64Lines(bytes: Uint8Array, width = 76): string {
	const encoded = encodeBase64(bytes);
	if (encoded.length <= width) return encoded;
	const lines: string[] = [];
	for (let i = 0; i < encoded.length; i += width) {
		lines.push(encoded.slice(i, i + width));
	}
	return lines.join('\n');
}

export interface DecodeBase64Options {
	strict?: boolean;
	/** Optional upper bound on decoded byte length, checked before allocating large buffers. */
	maxBytes?: number;
}

/**
 * Decode standard Base64 or Base64URL directly from ASCII bytes into a pre-sized `Uint8Array`.
 */
export function decodeBase64Bytes(input: Uint8Array, options?: DecodeBase64Options): Uint8Array {
	const strict = options?.strict ?? false;
	const maxBytes = options?.maxBytes;
	const len = input.byteLength;
	if (len === 0) return new Uint8Array(0);

	// Upper bound on decoded bytes; bounded by maxBytes if provided.
	const estimated = Math.floor((len * 3) / 4) + 3;
	const cap = maxBytes !== undefined ? Math.min(estimated, maxBytes) : estimated;
	const out = new Uint8Array(cap);

	let oi = 0;
	let q0 = 0;
	let q1 = 0;
	let q2 = 0;
	let qLen = 0;

	const writeByte = (b: number) => {
		if (maxBytes !== undefined && oi >= maxBytes) {
			throw new RangeError(`Decoded base64 size exceeds maximum limit of ${maxBytes} bytes`);
		}
		out[oi++] = b;
	};

	for (let i = 0; i < len; i++) {
		const ch = input[i]!;
		if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d || ch === 0x3d) continue;
		const val = ch < 128 ? B64_LOOKUP[ch]! : -1;
		if (val < 0) {
			if (strict) throw new RangeError('Invalid base64 character');
			continue;
		}
		if (qLen === 0) {
			q0 = val;
			qLen = 1;
		} else if (qLen === 1) {
			q1 = val;
			qLen = 2;
		} else if (qLen === 2) {
			q2 = val;
			qLen = 3;
		} else {
			writeByte((q0 << 2) | (q1 >>> 4));
			writeByte(((q1 & 0x0f) << 4) | (q2 >>> 2));
			writeByte(((q2 & 0x03) << 6) | val);
			qLen = 0;
		}
	}

	if (qLen === 1) {
		if (strict) throw new RangeError('Invalid base64 length');
	} else if (qLen === 2) {
		writeByte((q0 << 2) | (q1 >>> 4));
	} else if (qLen === 3) {
		writeByte((q0 << 2) | (q1 >>> 4));
		writeByte(((q1 & 0x0f) << 4) | (q2 >>> 2));
	}

	return oi === out.byteLength ? out : out.subarray(0, oi);
}

/**
 * Decode standard Base64 or Base64URL (padded or unpadded, ignoring ASCII whitespace) directly into
 * a pre-sized `Uint8Array` without intermediate `number[]` allocation.
 */
export function decodeBase64(input: string, options?: DecodeBase64Options): Uint8Array {
	const strict = options?.strict ?? false;
	const maxBytes = options?.maxBytes;
	const len = input.length;
	if (len === 0) return new Uint8Array(0);

	// Estimate output bytes upfront; bound allocation to maxBytes when set.
	const estimated = Math.floor((len * 3) / 4) + 3;
	const cap = maxBytes !== undefined ? Math.min(estimated, maxBytes) : estimated;
	const out = new Uint8Array(cap);

	let oi = 0;
	let q0 = 0;
	let q1 = 0;
	let q2 = 0;
	let qLen = 0;

	const writeByte = (b: number) => {
		if (maxBytes !== undefined && oi >= maxBytes) {
			throw new RangeError(`Decoded base64 size exceeds maximum limit of ${maxBytes} bytes`);
		}
		out[oi++] = b;
	};

	for (let i = 0; i < len; i++) {
		const ch = input.charCodeAt(i);
		if (ch === 0x20 || ch === 0x09 || ch === 0x0a || ch === 0x0d || ch === 0x3d) continue;
		const val = ch < 128 ? B64_LOOKUP[ch]! : -1;
		if (val < 0) {
			if (strict) throw new RangeError('Invalid base64 character');
			continue;
		}
		if (qLen === 0) {
			q0 = val;
			qLen = 1;
		} else if (qLen === 1) {
			q1 = val;
			qLen = 2;
		} else if (qLen === 2) {
			q2 = val;
			qLen = 3;
		} else {
			writeByte((q0 << 2) | (q1 >>> 4));
			writeByte(((q1 & 0x0f) << 4) | (q2 >>> 2));
			writeByte(((q2 & 0x03) << 6) | val);
			qLen = 0;
		}
	}

	if (qLen === 1) {
		if (strict) throw new RangeError('Invalid base64 length');
	} else if (qLen === 2) {
		writeByte((q0 << 2) | (q1 >>> 4));
	} else if (qLen === 3) {
		writeByte((q0 << 2) | (q1 >>> 4));
		writeByte(((q1 & 0x0f) << 4) | (q2 >>> 2));
	}

	return oi === out.byteLength ? out : out.subarray(0, oi);
}

export function decodeBase64Url(input: string, options?: DecodeBase64Options): Uint8Array {
	return decodeBase64(input, options);
}

function hexNibble(code: number): number {
	if (code >= 0x30 && code <= 0x39) return code - 0x30;
	if (code >= 0x41 && code <= 0x46) return code - 0x41 + 10;
	if (code >= 0x61 && code <= 0x66) return code - 0x61 + 10;
	return -1;
}

/**
 * Decode Quoted-Printable (RFC 2045 §6.7) or RFC 2047 Q-encoding directly from raw bytes into a
 * pre-sized `Uint8Array` (decoded output is never larger than the input byte length).
 */
export function decodeQuotedPrintableBytes(input: Uint8Array, isHeaderQ = false): Uint8Array {
	const len = input.byteLength;
	if (len === 0) return new Uint8Array(0);
	const out = new Uint8Array(len);
	let oi = 0;

	for (let i = 0; i < len; i++) {
		const ch = input[i]!;
		if (isHeaderQ && ch === 0x5f) {
			out[oi++] = 0x20;
			continue;
		}
		if (ch === 0x3d) {
			// Soft line break: `=\r\n` or `=\n` (with optional trailing spaces/tabs before newline)
			if (!isHeaderQ) {
				let j = i + 1;
				while (j < len && (input[j] === 0x20 || input[j] === 0x09)) j++;
				if (j < len && input[j] === 0x0d && j + 1 < len && input[j + 1] === 0x0a) {
					i = j + 1;
					continue;
				}
				if (j < len && input[j] === 0x0a) {
					i = j;
					continue;
				}
			}
			if (i + 2 < len) {
				const hi = hexNibble(input[i + 1]!);
				const lo = hexNibble(input[i + 2]!);
				if (hi >= 0 && lo >= 0) {
					out[oi++] = (hi << 4) | lo;
					i += 2;
					continue;
				}
			}
			out[oi++] = 0x3d;
			continue;
		}
		out[oi++] = ch;
	}
	return oi === out.byteLength ? out : out.subarray(0, oi);
}

/**
 * Decode Quoted-Printable (RFC 2045 §6.7) or RFC 2047 Q-encoding (`isHeaderQ = true`, where `_` means space).
 */
export function decodeQuotedPrintable(input: string, isHeaderQ = false, maxBytes?: number): Uint8Array {
	if (maxBytes !== undefined && input.length > maxBytes) {
		throw new RangeError(`Quoted-printable input exceeds maximum limit of ${maxBytes} characters`);
	}
	return decodeQuotedPrintableBytes(utf8Encode(input), isHeaderQ);
}

const CHARSET_ALIASES: Record<string, string> = {
	utf8: 'utf-8',
	'utf-8': 'utf-8',
	'us-ascii': 'utf-8',
	ascii: 'utf-8',
	latin1: 'iso-8859-1',
	'iso_8859-1': 'iso-8859-1',
	'iso-8859-1': 'iso-8859-1',
	gb2312: 'gb18030',
	gbk: 'gb18030',
	gb18030: 'gb18030',
	big5: 'big5',
	shift_jis: 'shift_jis',
	sjis: 'shift_jis',
	'euc-jp': 'euc-jp',
	'euc-kr': 'euc-kr',
	'windows-1252': 'windows-1252',
};

export function normalizeCharset(charset?: string): string {
	if (!charset) return 'utf-8';
	const key = charset
		.trim()
		.toLowerCase()
		.replace(/^["']|["']$/gu, '');
	return CHARSET_ALIASES[key] ?? (key || 'utf-8');
}

/** Decode bytes using the specified MIME charset; falls back to UTF-8 when the runtime lacks the codec. */
export function decodeTextBytes(bytes: Uint8Array, charset?: string): string {
	const normalized = normalizeCharset(charset);
	try {
		return new TextDecoder(normalized, { fatal: false }).decode(bytes);
	} catch {
		return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
	}
}

export function hasNonAsciiBytes(bytes: Uint8Array): boolean {
	for (let i = 0; i < bytes.length; i++) {
		if (bytes[i]! > 0x7f) return true;
	}
	return false;
}

export function hasNonAsciiString(value: string): boolean {
	for (let i = 0; i < value.length; i++) {
		if (value.charCodeAt(i) > 0x7f) return true;
	}
	return false;
}
