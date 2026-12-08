import type { SqliteBinaryOperator } from './ast/types';

// SQLite falls back to an identifier for many keyword tokens (parse.y, `%fallback ID`).
// JOIN_KW tokens are also accepted as identifiers by `idj`. The clauses that can be
// mistaken for an implicit alias are handled where the alias is parsed.
const reserved = new Set(
	`ADD ALL ALTER AND AS AUTOINCREMENT BETWEEN CASE CHECK COLLATE COMMIT CONSTRAINT CREATE
	CURRENT_DATE CURRENT_TIME CURRENT_TIMESTAMP DEFAULT DELETE DISTINCT DROP ELSE ESCAPE EXCEPT EXISTS
	FOREIGN FROM GROUP HAVING IN INDEX INSERT INTERSECT INTO IS ISNULL JOIN LIMIT NOT NOTHING NOTNULL
	NULL ON OR ORDER PRIMARY REFERENCES RETURNING SELECT SET TABLE THEN TO TRANSACTION UNION UNIQUE
	UPDATE USING VALUES WHEN WHERE`.split(/\s+/),
);

export function isSqliteBareIdentifier(name: string): boolean {
	return (
		typeof name === 'string' &&
		/^[A-Za-z_\u0080-\uFFFF][A-Za-z_0-9$\u0080-\uFFFF]*$/.test(name) &&
		!name.startsWith('\uFEFF') &&
		!reserved.has(asciiUpper(name))
	);
}

export function asciiUpper(text: string): string {
	return text.replace(/[a-z]/g, (c) => c.toUpperCase());
}

const decimal = /^(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[Ee][+-]?\d(?:_?\d)*)?$/;
const hex = /^0x[0-9a-f](?:_?[0-9a-f])*$/i;

export function isSqliteNumber(token: string): boolean {
	return decimal.test(token) || (hex.test(token) && token.slice(2).replaceAll('_', '').replace(/^0+/, '').length <= 16);
}

export const sqlitePrecedence = {
	or: 1,
	and: 2,
	not: 3,
	compare: 4,
	relational: 5,
	bit: 6,
	add: 7,
	multiply: 8,
	concat: 9,
	collate: 10,
	unary: 11,
} as const;

const p = sqlitePrecedence;
export const sqliteBinaryPrecedence: Record<SqliteBinaryOperator, number> = {
	OR: p.or,
	AND: p.and,
	'=': p.compare,
	'==': p.compare,
	'<>': p.compare,
	'!=': p.compare,
	IS: p.compare,
	'IS NOT': p.compare,
	'IS DISTINCT FROM': p.compare,
	'IS NOT DISTINCT FROM': p.compare,
	'<': p.relational,
	'>': p.relational,
	'<=': p.relational,
	'>=': p.relational,
	'&': p.bit,
	'|': p.bit,
	'<<': p.bit,
	'>>': p.bit,
	'+': p.add,
	'-': p.add,
	'*': p.multiply,
	'/': p.multiply,
	'%': p.multiply,
	'||': p.concat,
	'->': p.concat,
	'->>': p.concat,
};
