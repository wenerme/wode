/** Tokens in an already parsed MySQL DDL fragment, with offsets into that fragment. */
export type MysqlDefinitionToken = {
	kind: 'word' | 'identifier' | 'string' | 'symbol';
	value: string;
	start: number;
	end: number;
};

const wordChar = /[A-Za-z0-9_$\u0080-\uFFFF]/;
const white = /[\t\n\r ]/;

/** Lex only token boundaries. Do not evaluate expressions or invent a second SQL dialect. */
export function definitionTokens(sql: string): MysqlDefinitionToken[] {
	const tokens: MysqlDefinitionToken[] = [];
	let end = 0;
	while (end < sql.length) {
		const start = end;
		const c = sql[end++]!;
		if (white.test(c)) continue;
		if (c === '/' && sql[end] === '*') {
			const close = sql.indexOf('*/', end + 1);
			end = close === -1 ? sql.length : close + 2;
			continue;
		}
		if (c === '#' || (c === '-' && sql[end] === '-' && (end + 1 === sql.length || sql.charCodeAt(end + 1) <= 32))) {
			while (end < sql.length && sql[end] !== '\n' && sql[end] !== '\r') end++;
			continue;
		}
		if (c === '`' || c === "'" || c === '"') {
			let closed = false;
			while (end < sql.length) {
				const char = sql[end++]!;
				if (char === '\\' && c !== '`') {
					if (end < sql.length) end++;
				} else if (char === c) {
					if (sql[end] === c) end++;
					else {
						closed = true;
						break;
					}
				}
			}
			const value = sql.slice(start, end);
			tokens.push(
				closed && c === '`'
					? { kind: 'identifier', value: value.slice(1, -1).replaceAll('``', '`'), start, end }
					: { kind: 'string', value, start, end },
			);
			continue;
		}
		if (wordChar.test(c)) {
			while (end < sql.length && wordChar.test(sql[end]!)) end++;
			tokens.push({ kind: 'word', value: sql.slice(start, end), start, end });
		} else {
			tokens.push({ kind: 'symbol', value: c, start, end });
		}
	}
	return tokens;
}

export function keyword(token: MysqlDefinitionToken | undefined): string | undefined {
	return token?.kind === 'word' && /^[A-Za-z_]+$/.test(token.value) ? token.value.toUpperCase() : undefined;
}

export function identifier(token: MysqlDefinitionToken | undefined): string | undefined {
	if (token?.kind === 'identifier') return token.value;
	if (token?.kind === 'word' && !/^(?:\d+$|\d+[eE]\d|0x[0-9a-fA-F]+$|0b[01]+$)/.test(token.value)) {
		return token.value;
	}
	return undefined;
}

export function symbol(token: MysqlDefinitionToken | undefined, text: string): boolean {
	return token?.kind === 'symbol' && token.value === text;
}

export function tokenText(sql: string, tokens: readonly MysqlDefinitionToken[]): string {
	return tokens.length ? sql.slice(tokens[0]!.start, tokens[tokens.length - 1]!.end) : '';
}

/** Offset of the matching closing parenthesis, or -1 if this is not a group. */
export function groupEnd(tokens: readonly MysqlDefinitionToken[], start: number): number {
	if (!symbol(tokens[start], '(')) return -1;
	let depth = 1;
	for (let i = start + 1; i < tokens.length; i++) {
		if (symbol(tokens[i], '(')) depth++;
		else if (symbol(tokens[i], ')') && --depth === 0) return i;
	}
	return -1;
}

/** Split a definition on commas outside expressions, quotes, comments and Doris type arguments. */
export function splitDefinitionList(tokens: readonly MysqlDefinitionToken[]): MysqlDefinitionToken[][] {
	const items: MysqlDefinitionToken[][] = [];
	let start = 0;
	let depth = 0;
	let angles = 0;
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (symbol(token, '(')) depth++;
		else if (symbol(token, ')')) depth--;
		else if (depth === 0) {
			if (symbol(token, '<') && (angles || ['ARRAY', 'MAP', 'STRUCT'].includes(keyword(tokens[i - 1]) ?? ''))) {
				angles++;
			} else if (symbol(token, '>') && angles) {
				angles--;
			} else if (!angles && symbol(token, ',')) {
				items.push(tokens.slice(start, i));
				start = i + 1;
			}
		}
	}
	if (tokens.length) items.push(tokens.slice(start));
	return items;
}
