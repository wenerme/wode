import { definitionTokens, groupEnd, keyword, type MysqlDefinitionToken, symbol } from './definitionTokens';

const escapes: Record<string, string> = {
	'0': '\0',
	b: '\b',
	n: '\n',
	r: '\r',
	t: '\t',
	Z: '\x1a',
	'%': '\\%',
	_: '\\_',
};

/** Decode adjacent literal parts with the same string mode as the SQL parser. */
function readStrings(tokens: readonly MysqlDefinitionToken[], start: number) {
	let end = start;
	let value = '';
	while (tokens[end]?.kind === 'string') {
		const raw = tokens[end++]!.value;
		const quote = raw[0];
		const last = raw.length - 1;
		if ((quote !== "'" && quote !== '"') || last < 1 || raw[last] !== quote) return undefined;
		for (let i = 1; i < last; i++) {
			const ch = raw[i]!;
			if (ch === '\\') {
				if (++i >= last) return undefined;
				const escaped = raw[i]!;
				value += escapes[escaped] ?? escaped;
			} else if (ch === quote) {
				if (++i >= last || raw[i] !== quote) return undefined;
				value += quote;
			} else value += ch;
		}
	}
	return end === start ? undefined : { end, value };
}

export function readDdlCommentValue(sql: string | undefined): { comment?: string } {
	if (sql === undefined) return {};
	const tokens = definitionTokens(sql);
	const literal = readStrings(tokens, 0);
	return literal?.end === tokens.length ? { comment: literal.value } : {};
}

/** COMMENT inside an expression or a partition definition is not a table or index comment. */
export function readDdlOptionComment(sql: string | undefined): { comment?: string } {
	if (sql === undefined) return {};
	const tokens = definitionTokens(sql);
	let comment: string | undefined;
	for (let i = 0; i < tokens.length; i++) {
		if (symbol(tokens[i], '(')) {
			i = groupEnd(tokens, i);
			if (i < 0) break;
		} else if (keyword(tokens[i]) === 'COMMENT' && !symbol(tokens[i - 1], '=')) {
			const literal = readStrings(tokens, i + (symbol(tokens[i + 1], '=') ? 2 : 1));
			if (literal) {
				comment = literal.value;
				i = literal.end - 1;
			}
		}
	}
	return comment === undefined ? {} : { comment };
}
