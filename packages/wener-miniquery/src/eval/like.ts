/** Case-sensitive LIKE with no escape character, using Unicode code points for `_`. */
export function compileLike(pattern: string): (value: string) => boolean {
	if (!pattern.includes('_')) {
		if (!pattern.includes('%')) return (value) => value === pattern;
		// Well-formed literal runs can be searched in UTF-16 without matching half a code point.
		if (!/[\uD800-\uDFFF]/u.test(pattern)) return compileLiteralRuns(pattern);
	}

	const percent = 37;
	const underscore = 95;
	const codes: number[] = [];
	for (const char of pattern) {
		const code = char.codePointAt(0)!;
		if (code !== percent || codes.at(-1) !== percent) codes.push(code);
	}
	// On a mismatch, extend only the last `%`. There is no stack of regex backtracking states.
	return (value) => {
		let offset = 0;
		let token = 0;
		let wildcard = -1;
		let retry = 0;
		// Allow linear scans plus a bounded amount of retrying, even when `_` prevents literal searching.
		let remaining = 65_536 + 4 * (value.length + codes.length);
		while (offset < value.length) {
			if (--remaining === 0) throw new RangeError('MiniQuery LIKE match exceeds the work limit');
			const code = value.codePointAt(offset)!;
			if (codes[token] === percent) {
				wildcard = token++;
				retry = offset;
			} else if (codes[token] === underscore || codes[token] === code) {
				token++;
				offset += code > 0xffff ? 2 : 1;
			} else if (wildcard >= 0) {
				retry += value.codePointAt(retry)! > 0xffff ? 2 : 1;
				offset = retry;
				token = wildcard + 1;
			} else {
				return false;
			}
		}
		if (codes[token] === percent) token++;
		return token === codes.length;
	};
}

function compileLiteralRuns(pattern: string): (value: string) => boolean {
	const runs = pattern.split('%').filter(Boolean);
	if (!runs.length) return () => true;
	const prefix = pattern.startsWith('%') ? '' : runs.shift()!;
	const suffix = pattern.endsWith('%') ? '' : runs.pop()!;
	const search = runs.map(compileSubstring);
	return (value) => {
		const end = value.length - suffix.length;
		if (prefix.length > end || !value.startsWith(prefix) || !value.endsWith(suffix)) return false;
		let offset = prefix.length;
		for (const find of search) {
			offset = find(value, offset, end);
			if (offset < 0) return false;
		}
		return true;
	};
}

/** Find one literal run and return its end offset. Long runs use KMP to avoid rescanning prefixes. */
function compileSubstring(needle: string): (value: string, from: number, end: number) => number {
	const size = needle.length;
	if (size <= 32) {
		return (value, from, end) => {
			if (from + size > end) return -1;
			const found = value.indexOf(needle, from);
			return found >= 0 && found + size <= end ? found + size : -1;
		};
	}

	const prefixes = new Uint32Array(size);
	for (let i = 1, length = 0; i < size; i++) {
		const code = needle.charCodeAt(i);
		while (length > 0 && needle.charCodeAt(length) !== code) length = prefixes[length - 1];
		if (needle.charCodeAt(length) === code) length++;
		prefixes[i] = length;
	}
	return (value, from, end) => {
		let length = 0;
		for (let i = from; i < end; i++) {
			const code = value.charCodeAt(i);
			while (length > 0 && needle.charCodeAt(length) !== code) length = prefixes[length - 1];
			if (needle.charCodeAt(length) === code) {
				length++;
				if (length === size) return i + 1;
			}
		}
		return -1;
	};
}
