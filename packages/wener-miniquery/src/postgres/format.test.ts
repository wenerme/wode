import { expect, test } from 'vitest';
import { formatPostgres, type PostgresFormatOptions, parsePostgres } from './index';
import { formatPostgresQuery, parsePostgresQuery } from './query/index';

const pretty: PostgresFormatOptions = { layout: 'pretty' };

test('pretty breaks at clause boundaries while default layout and identifier quoting stay unchanged', () => {
	const sql = `SELECT "A"."x""y", 'FROM,WHERE;' AS literal FROM "A" LEFT JOIN b ON "A".id = b.id WHERE b.id = $1`;
	const query = parsePostgresQuery(sql);
	const compact = `SELECT "A"."x""y", 'FROM,WHERE;' AS "literal" FROM "A" LEFT JOIN "b" ON ("A"."id" = "b"."id") WHERE ("b"."id" = $1)`;
	expect(formatPostgresQuery(query)).toBe(compact);
	expect(formatPostgresQuery(query, { layout: 'compact' })).toBe(compact);
	const formatted = formatPostgresQuery(query, { ...pretty, indent: '\t', trailingSemicolon: true });
	expect(formatted).toBe(`SELECT
	"A"."x""y",
	'FROM,WHERE;' AS "literal"
FROM "A"
LEFT JOIN "b" ON ("A"."id" = "b"."id")
WHERE ("b"."id" = $1);`);
	expect(parsePostgresQuery(formatted)).toEqual(query);
	expect(formatPostgresQuery(query)).toBe(compact);
	expect(() => formatPostgresQuery(query, { ...pretty, indent: '  \n' })).toThrow(/indentation/);
});

test('formats scripts, write CTEs, CTAS, and ALTER with the same layout context', () => {
	const schema = parsePostgres(`CREATE TABLE log (id int PRIMARY KEY, note text DEFAULT 'x,y');
		WITH added AS (INSERT INTO log (id, note) VALUES ($1, DEFAULT), ($2, DEFAULT) RETURNING id, note)
		SELECT id, note FROM added;
		CREATE TABLE copied AS SELECT id FROM log WITH NO DATA;
		ALTER TABLE log ADD COLUMN label text, ADD CONSTRAINT label_key UNIQUE (label, id);`);
	const before = JSON.stringify(schema);
	const formatted = formatPostgres(schema, { ...pretty, trailingSemicolon: true });
	expect(formatted).toContain(`CREATE TABLE "log" (\n  "id" INT PRIMARY KEY,\n  "note" "text" DEFAULT ('x,y')\n);\n\n`);
	expect(formatted).toContain('WITH "added" AS (\n  INSERT INTO "log" ("id", "note")\n  VALUES\n    ($1, DEFAULT),');
	expect(formatted).toContain('  RETURNING\n    "id",\n    "note"\n)\nSELECT\n  "id",\n  "note"');
	expect(formatted).toContain('CREATE TABLE "copied" AS\nSELECT "id"\nFROM "log"\nWITH NO DATA;');
	expect(formatted).toContain('ALTER TABLE "log"\n  ADD COLUMN "label" "text",\n  ADD CONSTRAINT "label_key" UNIQUE');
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
	expect(formatted).toContain(`'one\n two, FROM' AS "txt",\n  "a\nb"`);
	expect(parsePostgres(formatted)).toEqual(parsed);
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
	expect(formatPostgresQuery(collected)).toBe('SELECT ("arr")[1][2]');
	expect(formatPostgresQuery(grouped)).toBe('SELECT (("arr")[1])[2]');
});
