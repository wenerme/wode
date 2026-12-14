import { parse } from './parser';
import type { SearchExpr } from './types';

/**
 * Parse a search query. Never throws for any input: text that is not valid syntax becomes keywords.
 * Empty or blank input gives `[]`.
 */
export function parseSearch(s: string | undefined | null): SearchExpr {
	if (s !== undefined && s !== null) {
		let start = 0;
		let end = s.length;
		while (start < end && isSearchWhitespace(s.charCodeAt(start))) start++;
		while (end > start && isSearchWhitespace(s.charCodeAt(end - 1))) end--;
		s = s.slice(start, end);
	}
	if (!s) {
		return [];
	}

	// fast path: plain words without operators, qualifiers, quotes, groups or comments
	if (!/AND|OR|NOT|[-"():@]|\/\*/.test(s)) {
		return s.split(/[ \t\r\n]+/).map((value) => ({ type: 'keyword', value }));
	}

	try {
		return parse(s) as SearchExpr;
	} catch (e) {
		// the grammar accepts any text; only extreme nesting (thousands of `(`) can exhaust the stack
		if (e instanceof RangeError) return s.split(/[ \t\r\n]+/).map((value) => ({ type: 'keyword', value }));
		throw e;
	}
}

function isSearchWhitespace(code: number): boolean {
	return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d;
}
