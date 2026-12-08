import { DatabaseSync } from 'node:sqlite';
import { formatSqlite, parseSqlite, visitSqlite } from '@wener/miniquery/sqlite';
import { formatSqliteExpr, formatSqliteQuery, parseSqliteQuery } from '@wener/miniquery/sqlite/query';
import { expect, test } from 'vitest';

const positive = [
	`SELECT 'it''s SQLite' AS text, X'00FF' AS bytes, 0xAB_CD + 1_000 AS quantity, .25e+1 AS fraction`,
	`SELECT json('[1,2]') ->> 0 AS head, 2 * 3 || 4 AS capacity, 1 + NOT 0 = 2 AS prefix`,
	`SELECT CASE x WHEN 1 THEN CAST(x AS DOUBLE PRECISION) ELSE NULL END AS n FROM (SELECT 1 AS x)`,
	`SELECT 2 BETWEEN 0 = 2 AND 3 = 1 AS ok, 2 NOT IN () AS absent, (1,2) IN (VALUES (1,2)) AS pair`,
	`SELECT 'a' LIKE 'a' ESCAPE 'x' < 0 AS matched, (2 NOT NULL) + 1 AS n, 2 IS NOT DISTINCT FROM 2 AS same`,
	`SELECT current_date AS d, current_time AS t, TRUE AS yes, FALSE AS no WHERE EXISTS (SELECT 1)`,
	`SELECT 1 AS ſet, 2 AS ındex`,
	`SELECT CAST('1.5' AS DOUBLE /* INT */ PRECISION) AS first, CAST('1.5' AS DOUBLE(2 /* INT */)) AS second`,
	`SELECT (SELECT max(x) FROM t) AS m, 2 IN t AS present`,
	`WITH RECURSIVE q(n) AS (VALUES (1) UNION ALL SELECT n + 1 FROM q WHERE n < 4) SELECT sum(n) AS total FROM q`,
	`WITH q AS NOT MATERIALIZED (SELECT 1 AS x) SELECT q.* FROM q WHERE x IS NOT NULL`,
	`SELECT 1 AS n UNION SELECT 2 INTERSECT SELECT 2 ORDER BY n`,
	`SELECT t.x AS x, u.y AS y FROM t, u FULL OUTER JOIN (SELECT 1 AS x) AS v ON t.x = v.x ORDER BY 1, 2`,
	`SELECT t.x AS x, u.y AS y FROM (t RIGHT JOIN u USING (x)) AS j LEFT JOIN t AS again USING (x) ORDER BY 1, 2`,
	`WITH a(x) AS (VALUES (1)), b(x) AS (VALUES (2)) SELECT a.x AS ax, b.x AS bx FROM a LEFT RIGHT JOIN b ON 0 ORDER BY ax`,
	`SELECT key AS k, value AS v FROM json_each('[10,20]') AS j ORDER BY k DESC NULLS LAST`,
	`SELECT x, sum(x) FILTER (WHERE x > 1) OVER w AS total FROM main.t INDEXED BY tx WINDOW w AS (ORDER BY x ROWS BETWEEN 1 PRECEDING AND CURRENT ROW EXCLUDE NO OTHERS)`,
	`SELECT DISTINCT y COLLATE NOCASE AS folded FROM u NOT INDEXED ORDER BY 1`,
	`SELECT group_concat(y ORDER BY x DESC) AS labels FROM u`,
	'SELECT t.[x] AS [value], t.`x` AS `key` FROM t ORDER BY x',
	`SELECT :named AS a, @named AS b, $area::part(suffix) AS c, ?4 AS d`,
];

test.each(positive)('round trips and prepares in native SQLite: %s', (sql) => {
	const db = new DatabaseSync(':memory:');
	try {
		db.exec(`CREATE TABLE t(x); INSERT INTO t VALUES (1),(2),(3); CREATE INDEX tx ON t(x);
			CREATE TABLE u(x,y); INSERT INTO u VALUES (1,'z'),(3,'a'),(4,'b');`);
		const ast = parseSqliteQuery(sql);
		const formatted = formatSqliteQuery(ast);
		expect(parseSqliteQuery(formatted)).toEqual(ast);
		expect(parseSqlite(sql)).toEqual([ast]);
		const before = db.prepare(sql);
		const after = db.prepare(formatted);
		if (!sql.includes(':named')) expect(after.all()).toEqual(before.all());
	} finally {
		db.close();
	}
});

test.each([
	['CuRrEnT_DaTe', 'date'],
	['CuRrEnT_TiMe', 'time'],
	['CuRrEnT_TiMeStAmP', 'datetime'],
])('handles %s according to its expression and identifier contexts', (name, clock) => {
	const sql = `SELECT 1 AS ${name}, d.${name} AS qualified, ${name} = ${clock}('now') AS is_current
		FROM (SELECT 2 "${name}") d`;
	const ast = parseSqliteQuery(sql);
	expect(ast).toMatchObject({
		type: 'Select',
		targets: [
			{ expr: { type: 'Literal', kind: 'number', value: '1' }, alias: { name } },
			{ expr: { type: 'Column', name: [{ name: 'd' }, { name }] }, alias: { name: 'qualified' } },
			{ expr: { type: 'Binary', left: { type: 'Keyword', name: name.toUpperCase() } } },
		],
	});
	expect(parseSqlite(sql)).toEqual([ast]);
	const db = new DatabaseSync(':memory:');
	try {
		for (const query of [sql, formatSqliteQuery(ast), formatSqlite([ast])]) {
			expect(parseSqliteQuery(query)).toEqual(ast);
			expect(parseSqlite(query)).toEqual([ast]);
			expect(db.prepare(query).get()).toEqual({ [name]: 1, qualified: 2, is_current: 1 });
		}
	} finally {
		db.close();
	}
});

test.each([
	['SELECT 1 current_date', { current_date: 1 }],
	['SELECT "current_time".* FROM (SELECT 1 AS x) current_time', { x: 1 }],
	['SELECT current_timestamp_extra.x FROM (SELECT 1 AS x) current_timestamp_extra', { x: 1 }],
])('preserves SQLite date keyword boundaries in %s', (sql, row) => {
	const db = new DatabaseSync(':memory:');
	try {
		const ast = parseSqliteQuery(sql);
		const formatted = formatSqliteQuery(ast);
		expect(parseSqliteQuery(formatted)).toEqual(ast);
		expect(db.prepare(sql).get()).toEqual(row);
		expect(db.prepare(formatted).get()).toEqual(row);
	} finally {
		db.close();
	}
});

test.each([
	'SELECT current_date /* comment */ .x FROM (SELECT 1 AS x) AS current_date',
	'SELECT current_time.* FROM (SELECT 1 AS x) AS current_time',
	'SELECT current_timestamp()',
	'CALL current_date()',
])('rejects the same date keyword syntax as SQLite in %s', (sql) => {
	const db = new DatabaseSync(':memory:');
	try {
		expect(() => db.prepare(sql)).toThrow(/syntax error/);
		expect(() => parseSqliteQuery(sql)).toThrow();
		expect(() => parseSqlite(sql)).toThrow();
	} finally {
		db.close();
	}
});

test('does not format a constructed bare date identifier as a different expression', () => {
	const name = { name: 'current_date' };
	expect(() => formatSqliteExpr({ type: 'Column', name: [name] })).toThrow(/must be quoted/);
	expect(() => formatSqliteExpr({ type: 'Column', name: [name, { name: 'x' }] })).toThrow(/must be quoted/);
	expect(() => formatSqliteExpr({ type: 'Call', name, args: [] })).toThrow(/must be quoted/);
	expect(() => formatSqliteQuery({ type: 'Select', targets: [{ expr: { type: 'Star', qualifier: name } }] })).toThrow(
		/must be quoted/,
	);
});

test('models SQLite precedence instead of using PostgreSQL or MySQL rules', () => {
	const ast = parseSqliteQuery('SELECT 2 * 3 || 4, 0 = 2 NOTNULL, 2 BETWEEN 0 = 2 AND 3 = 1, 1 + NOT 0 = 2');
	if (ast.type !== 'Select') throw new Error('expected SELECT');
	const number = (value: string) => ({ type: 'Literal', kind: 'number', value });
	const binary = (operator: string, left: unknown, right: unknown) => ({ type: 'Binary', operator, left, right });
	expect(ast.targets.map(({ expr }) => expr)).toEqual([
		binary('*', number('2'), binary('||', number('3'), number('4'))),
		{ type: 'IsNull', operator: 'NOTNULL', expr: binary('=', number('0'), number('2')) },
		binary(
			'=',
			{ type: 'Between', expr: number('2'), lower: binary('=', number('0'), number('2')), upper: number('3') },
			number('1'),
		),
		binary('+', number('1'), { type: 'Unary', operator: 'NOT', expr: binary('=', number('0'), number('2')) }),
	]);
});

test('rejects a stored type spelling that does not match the structured type', () => {
	expect(() =>
		formatSqliteExpr({
			type: 'Cast',
			expr: { type: 'Literal', kind: 'string', value: '1.5' },
			typeName: { names: [{ name: 'TEXT' }], source: 'TEXT COLLATE binary' },
		}),
	).toThrow(/type source does not match its tokens/);
});

test('chains all join operators and compounds left to right', () => {
	expect(parseSqliteQuery('SELECT a.x FROM a, b LEFT JOIN c USING(x)')).toMatchObject({
		type: 'Select',
		from: { type: 'Join', kind: 'LEFT', left: { type: 'Join', kind: ',', left: { type: 'Relation' } } },
	});
	expect(parseSqliteQuery('SELECT 1 UNION SELECT 2 INTERSECT SELECT 2')).toMatchObject({
		type: 'SetOperation',
		operator: 'INTERSECT',
		left: { type: 'SetOperation', operator: 'UNION' },
	});
	expect(parseSqliteQuery('SELECT a.x FROM a LEFT RIGHT JOIN b ON 0')).toMatchObject({
		from: { type: 'Join', kind: 'FULL', left: { type: 'Relation', name: [{ name: 'a' }] } },
	});
});

test('preserves SQLite quote kinds and the textual order of anonymous LIMIT parameters', () => {
	const db = new DatabaseSync(':memory:', { enableDoubleQuotedStringLiterals: true });
	try {
		const sql = `WITH q(x) AS (VALUES (1),(2),(3),(4)) SELECT "no such column" AS [label], x FROM q ORDER BY x LIMIT ?, ?`;
		const ast = parseSqliteQuery(sql);
		expect(ast).toMatchObject({
			type: 'Select',
			limitComma: true,
			targets: [
				{
					expr: { type: 'Column', name: [{ name: 'no such column', quote: '"' }] },
					alias: { name: 'label', quote: '[' },
				},
				{ expr: { type: 'Column', name: [{ name: 'x' }] } },
			],
		});
		const formatted = formatSqliteQuery(ast);
		expect(formatted).toContain('LIMIT ?, ?');
		expect(db.prepare(formatted).all(1, 2)).toEqual([
			{ label: 'no such column', x: 2 },
			{ label: 'no such column', x: 3 },
		]);
	} finally {
		db.close();
	}
});

test('keeps parameter order around nested expressions, windows and comma LIMIT', () => {
	const db = new DatabaseSync(':memory:');
	try {
		const sql = `WITH q(x) AS (VALUES (?),(?),(?)) SELECT x, sum(x + ?) OVER (ORDER BY x ROWS ?) AS n FROM q LIMIT ?, ?`;
		const valid = sql.replace('ROWS ?', 'ROWS ? PRECEDING');
		expect(() => parseSqliteQuery(sql)).toThrow();
		const formatted = formatSqliteQuery(parseSqliteQuery(valid));
		expect(db.prepare(formatted).all(1, 2, 3, 5, 1, 1, 2)).toEqual(db.prepare(valid).all(1, 2, 3, 5, 1, 1, 2));
	} finally {
		db.close();
	}
});

test('reports UTF-16 spans and traverses CTEs and nested expressions', () => {
	const sql = `-- 😀\nWITH q(s) AS (VALUES ('😀')) SELECT (s || 'x') AS value FROM q;`;
	const expr = parseSqliteQuery(sql, { locations: true });
	const visits: string[] = [];
	visitSqlite(expr, (node, parent) => {
		if (node.type === 'Binary' || node.type === 'Cte') {
			visits.push(`${parent?.type}:${sql.slice(node.loc?.start, node.loc?.end)}`);
		}
	});
	expect(visits).toEqual([`Select:(s || 'x')`, `With:q(s) AS (VALUES ('😀'))`]);
	expect(formatSqlite(parseSqlite(sql))).not.toContain('--');
});

test.each([
	'PRAGMA user_version',
	'BEGIN',
	'CREATE TABLE t (x)',
	'EXPLAIN SELECT 1',
	'WITH q AS (SELECT 1) DELETE FROM t',
	'WITH q AS (DELETE FROM t RETURNING x) SELECT * FROM q',
	'SELECT 1; SELECT 2',
	'SELECT 1;;',
	'; SELECT 1',
	'SELECT 1 FOR UPDATE',
	'SELECT DISTINCT ON (x) x FROM t',
	'SELECT 1 INTERSECT ALL SELECT 2',
	'SELECT 1 UNION (SELECT 2)',
	'SELECT 1 UNION ALL VALUES (2) LIMIT 1',
	'VALUES (1) ORDER BY 1',
	'SELECT x FROM t NATURAL JOIN u USING(x)',
	'SELECT x FROM (SELECT 1) AS t(x)',
	`SELECT x'0'`,
	`SELECT 1 /*`,
	'SELECT 1\v',
	'SELECT 1 LEFT',
	'SELECT 1 INDEXED',
	'SELECT * FROM t LEFT',
	'SELECT * FROM t INDEXED',
	'SELECT * FROM t OUTER JOIN u',
	'SELECT * FROM t FULL CROSS JOIN u',
	'SELECT 2 ESCAPE 0',
	'SELECT 0x',
])('rejects outside the single-query profile or unsupported syntax: %s', (sql) => {
	expect(() => parseSqliteQuery(sql)).toThrow(expect.objectContaining({ name: 'SyntaxError' }));
});
