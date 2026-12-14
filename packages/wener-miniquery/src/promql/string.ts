const escapes: Readonly<Record<string, string>> = {
	a: '\x07',
	b: '\b',
	f: '\f',
	n: '\n',
	r: '\r',
	t: '\t',
	v: '\v',
	'\\': '\\',
};

const loneSurrogate = /[\uD800-\uDFFF]/u;

/** Decode a lexed PromQL string. Byte escapes must combine to valid UTF-8. */
export function unquoteString(token: string): string | undefined {
	const quote = token[0]!;
	const body = token.slice(1, -1);
	if (loneSurrogate.test(body) || body.includes('\uFFFD')) return undefined;
	if (quote === '`' || !body.includes('\\')) return body;

	// Octal and hex byte escapes are not Unicode escapes: `\xc3\xa9` encodes one character.
	const encoder = new TextEncoder();
	const bytes = new Uint8Array(body.length * 3);
	let length = 0;
	function append(str: string) {
		length += encoder.encodeInto(str, bytes.subarray(length)).written;
	}

	let cursor = 0;
	for (let index = body.indexOf('\\'); index !== -1; index = body.indexOf('\\', cursor)) {
		append(body.slice(cursor, index));
		const code = body[index + 1]!;
		cursor = index + 2;
		if (code === quote || Object.hasOwn(escapes, code)) {
			append(code === quote ? quote : escapes[code]!);
		} else if (/[0-7]/.test(code)) {
			const octal = body.slice(index + 1, index + 4);
			if (!/^[0-3][0-7]{2}$/.test(octal)) return undefined;
			bytes[length++] = Number.parseInt(octal, 8);
			cursor = index + 4;
		} else if (code === 'x' || code === 'u' || code === 'U') {
			const width = code === 'x' ? 2 : code === 'u' ? 4 : 8;
			const hex = body.slice(cursor, cursor + width);
			if (hex.length !== width || !/^[\da-f]+$/i.test(hex)) return undefined;
			const value = Number.parseInt(hex, 16);
			if (code === 'x') {
				bytes[length++] = value;
			} else {
				if (value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return undefined;
				append(String.fromCodePoint(value));
			}
			cursor += width;
		} else {
			return undefined;
		}
	}
	append(body.slice(cursor));
	try {
		return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length));
	} catch {
		return undefined;
	}
}

/** Quote a Unicode string as a PromQL literal, escaping quotes, backslashes and control characters. */
export function quotePromqlString(value: string): string {
	if (typeof value !== 'string' || loneSurrogate.test(value)) throw new TypeError('expected a valid Unicode string');
	// Prometheus distinguishes an escaped replacement character from a lexer error on the raw rune.
	return JSON.stringify(value).replaceAll('\uFFFD', '\\ufffd');
}
