import type { SqliteIdentifier, SqliteName, SqliteTypeName } from './ast/types';
import { asciiUpper, isSqliteBareIdentifier, isSqliteNumber } from './syntax';

/** Quote a SQLite string literal value. SQLite does not interpret backslash escapes in strings. */
export function quoteSqliteString(value: string): string {
	if (typeof value !== 'string' || value.includes('\0')) throw new TypeError('invalid SQLite string literal');
	return `'${value.replaceAll("'", "''")}'`;
}

/** Format an identifier without switching its quote style or folding its case. */
export function formatSqliteIdentifier({ name, quote }: SqliteIdentifier): string {
	if (typeof name !== 'string' || name.includes('\0')) throw new TypeError('invalid SQLite identifier');
	switch (quote) {
		case undefined:
			if (!isSqliteBareIdentifier(name)) throw new TypeError(`invalid bare SQLite identifier: ${name}`);
			return name;
		case '"':
		case '`':
			return quote + name.replaceAll(quote, quote + quote) + quote;
		case '[':
			if (name.includes(']')) throw new TypeError('SQLite bracket identifiers cannot contain ]');
			return `[${name}]`;
		case "'":
			return quoteSqliteString(name);
		default:
			throw new TypeError('invalid SQLite identifier quote');
	}
}

/** A bare date keyword is parsed as an expression in these contexts, not as a name. */
export function requireQuotedDateKeyword({ name, quote }: SqliteIdentifier): void {
	if (quote === undefined && /^(?:CURRENT_DATE|CURRENT_TIME|CURRENT_TIMESTAMP)$/.test(asciiUpper(name))) {
		throw new TypeError(`SQLite date keyword ${name} must be quoted in this position`);
	}
}

export function formatSqliteName(name: SqliteName): string {
	if (name.length < 1 || name.length > 3) throw new TypeError('invalid SQLite qualified name');
	return name.map(formatSqliteIdentifier).join('.');
}

export function formatSqliteTypeName({ names, size, source }: SqliteTypeName): string {
	if (!names.length) throw new TypeError('empty SQLite type name');
	const words = names.map(formatSqliteIdentifier);
	if (size && (size.length < 1 || size.length > 2 || size.some((n) => !isSqliteNumber(n.replace(/^[+-]/, ''))))) {
		throw new TypeError('invalid SQLite type size');
	}
	if (source !== undefined) {
		// Affinity detection scans the type text, including internal comments. Keep it
		// only when it encodes exactly the same tokens as the structured declaration.
		const tokens = [...words];
		if (size) {
			tokens.push('(');
			for (const [index, value] of size.entries()) {
				if (index > 0) tokens.push(',');
				if (/^[+-]/.test(value)) tokens.push(value[0]!, value.slice(1));
				else tokens.push(value);
			}
			tokens.push(')');
		}
		validateTypeSource(source, tokens, words.length);
		return source;
	}
	return words.join(' ') + (size ? `(${size.join(', ')})` : '');
}

function validateTypeSource(source: string, tokens: string[], words: number): void {
	const trivia = /(?:[ \t\n\f\r\uFEFF]|--[^\n\0]*\n|\/\*[^\0]*?\*\/)*/y;
	let end = 0;
	for (const [index, token] of tokens.entries()) {
		trivia.lastIndex = end;
		const start = index === 0 ? 0 : end + (trivia.exec(source)?.[0].length ?? 0);
		if ((index > 0 && index < words && start === end) || !source.startsWith(token, start)) {
			throw new TypeError('SQLite type source does not match its tokens');
		}
		end = start + token.length;
	}
	if (end !== source.length) throw new TypeError('SQLite type source does not match its tokens');
}
