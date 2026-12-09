// Words the grammar does not accept as names (see `KEYWORDS` in parser.peggy).
const KEYWORDS = new Set([
	'AND',
	'AS',
	'BETWEEN',
	'CASE',
	'ELSE',
	'END',
	'FALSE',
	'ILIKE',
	'IN',
	'IS',
	'LIKE',
	'NOT',
	'NULL',
	'OR',
	'RLIKE',
	'THEN',
	'TRUE',
	'WHEN',
]);

/** Whether a reference segment or function name can be written in MiniQuery. */
export function isQueryName(name: string): boolean {
	return /^[a-zA-Z][_a-zA-Z0-9]*$/.test(name) && !KEYWORDS.has(name.toUpperCase());
}

/** Find a usable delimiter without allocating the quoted string. */
export function queryStringQuote(value: string): '"' | "'" {
	if (!value.includes('"')) return '"';
	if (!value.includes("'")) return "'";
	throw new Error(`String can not be written in MiniQuery, it contains both quote characters: ${value}`);
}

/** Quote a MiniQuery string literal. Strings have no escapes. */
export function quoteQueryString(value: string): string {
	const quote = queryStringQuote(value);
	return `${quote}${value}${quote}`;
}
