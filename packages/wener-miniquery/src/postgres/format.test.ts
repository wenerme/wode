import { expect, test } from 'vitest';
import {
	formatPostgres,
	formatPostgresExpr,
	type PostgresFormatOptions,
	parsePostgres,
	quotePostgresIdent,
} from './index';
import { formatPostgresQuery, formatPostgresExpr as formatQueryExpr, parsePostgresQuery } from './query/index';

const pretty: PostgresFormatOptions = { layout: 'pretty' };

test('defaults to minimal identifier quoting and preserves the qualified name boundaries in both layouts', () => {
	const sql = `SELECT "A"."x""y", 'FROM,WHERE;' AS literal FROM "A" LEFT JOIN b ON "A".id = b.id WHERE b.id = $1`;
	const query = parsePostgresQuery(sql);
	const compact = `SELECT "A"."x""y", 'FROM,WHERE;' AS literal FROM "A" LEFT JOIN b ON ("A".id = b.id) WHERE (b.id = $1)`;
	expect(formatPostgresQuery(query)).toBe(compact);
	expect(formatPostgresQuery(query, { layout: 'compact' })).toBe(compact);
	expect(formatPostgresQuery(query, { quoteIdentifiers: 'always' })).toBe(
		`SELECT "A"."x""y", 'FROM,WHERE;' AS "literal" FROM "A" LEFT JOIN "b" ON ("A"."id" = "b"."id") WHERE ("b"."id" = $1)`,
	);
	const formatted = formatPostgresQuery(query, { ...pretty, indent: '\t', trailingSemicolon: true });
	expect(formatted).toBe(`SELECT
	"A"."x""y",
	'FROM,WHERE;' AS literal
FROM "A"
LEFT JOIN b ON "A".id = b.id
WHERE b.id = $1;`);
	expect(parsePostgresQuery(formatted)).toEqual(query);
	expect(formatPostgresQuery(query)).toBe(compact);
	expect(() => formatPostgresQuery(query, { ...pretty, indent: '  \n' })).toThrow(/indentation/);
});

test('keeps keyword name, type and function forms distinct when dropping unnecessary identifier quotes', () => {
	const sql = `SELECT "value", "MixedCase", "a.b", "select", "current_schema", "coalesce"(1), "row"(1), "operator"(1),
		CAST(NULL AS "json"), CAST(NULL AS json), CAST(NULL AS text), CAST(NULL AS timestamptz) FROM public.sample;
		GRANT SELECT ON sample TO PUBLIC, "public";
		SET "local" TO "off"; SET search_path TO public, "MixedCase";
		CREATE FUNCTION f("out" INT) RETURNS text LANGUAGE sql AS $$SELECT 'ok'$$;`;
	const ast = parsePostgres(sql);
	for (const options of [undefined, pretty, { ...pretty, quoteIdentifiers: 'always' } as const]) {
		expect(parsePostgres(formatPostgres(ast, options))).toEqual(ast);
	}
	const formatted = formatPostgres(ast);
	expect(formatted).toContain(
		'SELECT value, "MixedCase", "a.b", "select", "current_schema", "coalesce"(1), "row"(1), "operator"(1)',
	);
	expect(formatted).toContain(
		'CAST(NULL AS "json"), CAST(NULL AS JSON), CAST(NULL AS text), CAST(NULL AS timestamptz) FROM public.sample',
	);
	expect(formatted).toContain('GRANT SELECT ON TABLE sample TO PUBLIC, "public"');
	expect(formatted).toContain('SET "local" TO off');
	expect(formatted).toContain('CREATE FUNCTION f("out" INT) RETURNS text');
	expect(quotePostgresIdent('value')).toBe('"value"');
});

test('both public expression formatters accept the identifier policy without changing pretty precedence', () => {
	const query = parsePostgresQuery('SELECT a + (b + c)');
	if (query.type !== 'Select' || query.targets[0].expr.type === 'Star') throw new Error('expected an expression');
	for (const format of [formatPostgresExpr, formatQueryExpr]) {
		const expr = query.targets[0].expr;
		expect(format(expr, pretty)).toBe('a + (b + c)');
		expect(format(expr, { ...pretty, quoteIdentifiers: 'always' })).toBe('"a" + ("b" + "c")');
		expect(format(expr, { quoteIdentifiers: 'always' })).toBe('("a" + ("b" + "c"))');
	}
});

test.each(['cube', 'rollup'])('does not render an ordinary %s function as GROUPING SET syntax', (fn) => {
	const sql = `SELECT count(*) FROM sample GROUP BY "${fn}"(a), app.${fn}(a)`;
	const query = parsePostgresQuery(sql);
	for (const options of [undefined, pretty]) {
		const result = formatPostgresQuery(query, options);
		expect(result).toContain(`GROUP BY "${fn}"(a), app.${fn}(a)`);
		expect(parsePostgresQuery(result)).toEqual(query);
	}
});

test('formats scripts, write CTEs, CTAS, and ALTER with the same layout context', () => {
	const schema = parsePostgres(`CREATE TABLE log (id int PRIMARY KEY, note text DEFAULT 'x,y');
		WITH added AS (INSERT INTO log (id, note) VALUES ($1, DEFAULT), ($2, DEFAULT) RETURNING id, note)
		SELECT id, note FROM added;
		CREATE TABLE copied AS SELECT id FROM log WITH NO DATA;
		ALTER TABLE log ADD COLUMN label text, ADD CONSTRAINT label_key UNIQUE (label, id);`);
	const before = JSON.stringify(schema);
	const formatted = formatPostgres(schema, { ...pretty, trailingSemicolon: true });
	expect(formatted).toContain(`CREATE TABLE log (\n  id   INT  PRIMARY KEY,\n  note text DEFAULT 'x,y'\n);\n\n`);
	expect(formatted).toContain('WITH added AS (\n  INSERT INTO log (id, note)\n  VALUES\n    ($1, DEFAULT),');
	expect(formatted).toContain('  RETURNING\n    id,\n    note\n)\nSELECT\n  id,\n  note');
	expect(formatted).toContain('CREATE TABLE copied AS\nSELECT id\nFROM log\nWITH NO DATA;');
	expect(formatted).toContain('ALTER TABLE log\n  ADD COLUMN label text,\n  ADD CONSTRAINT label_key UNIQUE');
	expect(formatted.endsWith(';')).toBe(true);
	expect(parsePostgres(formatted)).toEqual(schema);
	expect(formatPostgres(parsePostgres(formatted), { ...pretty, trailingSemicolon: true })).toBe(formatted);
	expect(JSON.stringify(schema)).toBe(before);
	expect(formatPostgres([], { ...pretty, trailingSemicolon: true })).toBe('');
});

test('pretty never inserts indentation into an opaque function body or multiline literal', () => {
	const body = `\nSELECT '$$; FROM'; -- keep, '\n\t\n`;
	const sql = `CREATE FUNCTION f() RETURNS text LANGUAGE sql AS $fn$${body}$fn$;
		SELECT 'one\n two, FROM' AS txt, "a\nb" FROM t;`;
	const parsed = parsePostgres(sql);
	const formatted = formatPostgres(parsed, pretty);
	expect(formatted).toContain(`\nAS $body1$${body}$body1$`);
	expect(formatted).toContain(`'one\n two, FROM' AS txt,\n  "a\nb"`);
	expect(parsePostgres(formatted)).toEqual(parsed);
});

test.each([
	[
		"((length(subject_id) BETWEEN 1 AND 256) AND (subject_id !~ '[^!-~]'))",
		"length(subject_id) BETWEEN 1 AND 256 AND subject_id !~ '[^!-~]'",
	],
	['a AND (b AND c)', 'a AND (b AND c)'],
	['(a + b) * (c - d)', '(a + b) * (c - d)'],
	['(a * b) + (c * d)', 'a * b + c * d'],
	['2 ^ 3 ^ 2', '2 ^ 3 ^ 2'],
	['2 ^ (3 ^ 2)', '2 ^ (3 ^ 2)'],
	['NOT (- (- 2) ^ 2 = 3)', 'NOT - - 2 ^ 2 = 3'],
	['(NOT TRUE) IS FALSE', '(NOT TRUE) IS FALSE'],
	['(TRUE = FALSE) = TRUE', '(TRUE = FALSE) = TRUE'],
	['TRUE IS TRUE = FALSE', '(TRUE IS TRUE) = FALSE'],
	['TRUE IS DISTINCT FROM FALSE = TRUE', 'TRUE IS DISTINCT FROM FALSE = TRUE'],
	["('a' || 'b') ~ '^ab$'", "'a' || 'b' ~ '^ab$'"],
	["'a' || ('b' ~ '^ab$')", "'a' || ('b' ~ '^ab$')"],
	['TRUE BETWEEN (FALSE AND FALSE) AND (TRUE OR FALSE)', 'TRUE BETWEEN (FALSE AND FALSE) AND (TRUE OR FALSE)'],
	[`'m' BETWEEN ('a' COLLATE "C") AND 'z'`, `'m' BETWEEN ('a' COLLATE "C") AND 'z'`],
	[`s BETWEEN ('a' || ('b' COLLATE "C")) AND 'z'`, `s BETWEEN 'a' || ('b' COLLATE "C") AND 'z'`],
	['(1 NOT IN (2, 3)) IN (TRUE)', '(1 NOT IN (2, 3)) IN (TRUE)'],
	["(a || b) NOT LIKE (c || d) ESCAPE ('!')", "a || b NOT LIKE c || d ESCAPE '!'"],
])('pretty preserves expression grouping: %s', (original, rendered) => {
	const query = parsePostgresQuery(`SELECT ${original}`);
	const formatted = formatPostgresQuery(query, pretty);
	expect(formatted).toBe(`SELECT ${rendered}`);
	expect(parsePostgresQuery(formatted)).toEqual(query);
});

test('pretty uses only the required CHECK wrapper', () => {
	const ast = parsePostgres(`CREATE TABLE t (subject_id text, CONSTRAINT ck CHECK (
		(length(subject_id) BETWEEN 1 AND 256) AND (subject_id !~ '[^!-~]')
	))`);
	const formatted = formatPostgres(ast, pretty);
	expect(formatted).toContain("CONSTRAINT ck CHECK (length(subject_id) BETWEEN 1 AND 256 AND subject_id !~ '[^!-~]')");
	expect(parsePostgres(formatted)).toEqual(ast);
});

test('mixed precedence round-trips through pretty without re-associating operands', () => {
	const leaves = ['a', 'b', '1', 'NULL', 'TRUE', "'x'", 'CAST(1 AS INT)', 'arr[1]'];
	const binary = ['+', '-', '*', '/', '%', '^', '||', '!~', '=', '<>', 'AND', 'OR'];
	let seed = 0x4a70f1ae;
	function pick(length: number) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 16) % length;
	}
	function expression(depth: number): string {
		if (!depth) return leaves[pick(leaves.length)];
		const child = () => `(${expression(depth - 1)})`;
		switch (pick(8)) {
			case 0:
				return `NOT ${child()}`;
			case 1:
				return `- ${child()}`;
			case 2:
				return `${child()} IS DISTINCT FROM ${child()}`;
			case 3:
				return `${child()} NOT BETWEEN ${child()} AND ${child()}`;
			case 4:
				return `${child()} LIKE ${child()} ESCAPE ${child()}`;
			case 5:
				return `${child()} COLLATE "C"`;
			default:
				return `${child()} ${binary[pick(binary.length)]} ${child()}`;
		}
	}
	for (let i = 0; i < 250; i++) {
		const original = `SELECT ${expression(3)}`;
		const ast = parsePostgresQuery(original);
		const formatted = formatPostgresQuery(ast, pretty);
		const parsed = parsePostgresQuery(formatted);
		expect(parsed, original).toEqual(ast);
		expect(formatPostgresQuery(parsed, pretty)).toBe(formatted);
	}
});

test.each([
	'(SELECT ARRAY[7])[1]',
	'((SELECT ARRAY[7]))[1]',
	'(ARRAY[ARRAY[7]])[1][1]',
	'((ARRAY[ARRAY[7]])[1])[1]',
	'(a + b)[1]',
	'CAST(a AS int[])[1]',
])('subscript formatting preserves its operand tree and is idempotent: %s', (expression) => {
	const sql = `SELECT ${expression} AS n`;
	const query = parsePostgresQuery(sql);
	if (expression === '(SELECT ARRAY[7])[1]') {
		expect(query).toMatchObject({
			targets: [{ expr: { type: 'Subscript', expr: { type: 'Subquery', query: { type: 'Select' } } } }],
		});
	}
	for (const options of [undefined, pretty]) {
		const formatted = formatPostgresQuery(query, options);
		expect(parsePostgresQuery(formatted)).toEqual(query);
		expect(formatPostgresQuery(parsePostgresQuery(formatted), options)).toBe(formatted);
		const script = parsePostgres(`CREATE VIEW v AS ${sql}; CREATE TABLE copy AS ${sql} WITH NO DATA;`);
		expect(parsePostgres(formatPostgres(script, options))).toEqual(script);
	}
});

test('keeps explicit grouping of an already subscripted expression', () => {
	const collected = parsePostgresQuery('SELECT arr[1][2]');
	const grouped = parsePostgresQuery('SELECT (arr[1])[2]');
	expect(collected).toMatchObject({ targets: [{ expr: { type: 'Subscript', expr: { type: 'Subscript' } } }] });
	expect(grouped).toMatchObject({ targets: [{ expr: { type: 'Subscript', groupedBase: true } }] });
	expect(collected).not.toEqual(grouped);
	expect(formatPostgresQuery(collected)).toBe('SELECT (arr)[1][2]');
	expect(formatPostgresQuery(grouped)).toBe('SELECT ((arr)[1])[2]');
	expect(formatPostgresQuery(collected, pretty)).toBe('SELECT arr[1][2]');
	expect(formatPostgresQuery(grouped, pretty)).toBe('SELECT (arr[1])[2]');
});
