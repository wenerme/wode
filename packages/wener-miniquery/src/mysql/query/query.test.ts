import { describe, expect, test } from 'vitest';
import { parseMysql } from '../index';
import { formatMysqlQuery, type ParamExpr, type ParseMysqlOptions, parseMysqlQuery, visitMysql } from './index';

describe('MySQL query entry', () => {
	test.each([
		' /* before */ SELECT /*+ QB_NAME(q) */ id FROM t; -- after',
		'(SELECT 1 UNION SELECT 2) ORDER BY 1 LIMIT 2',
		'SELECT x FROM t UNION SELECT y FROM u INTERSECT SELECT z FROM v',
		'WITH q AS (SELECT id FROM t) SELECT id FROM q WHERE EXISTS (SELECT 1 FROM u WHERE q.id = u.id)',
		"SELECT 'INTO @x; FOR UPDATE', `into`, `locking`, `FOR UPDATE` FROM `select`;",
		"SELECT '/*!80000 INTO @x */' AS `FOR SHARE` /* INTO @y */",
		"SELECT @session_value, ':=' AS text_value",
	])('shares the query AST with the full entry and formats it: %s', (sql) => {
		const query = parseMysqlQuery(sql);
		expect(parseMysql(sql)).toEqual([query]);
		expect(parseMysqlQuery(sql, { locations: true })).toEqual(parseMysql(sql, { locations: true })[0]);
		expect(parseMysqlQuery(formatMysqlQuery(query))).toEqual(query);
	});

	test.each([
		['SELECT x FROM t MINUS SELECT y FROM u', { type: 'SetOp', op: 'MINUS' }],
		[
			'SELECT x, ROW_NUMBER() OVER (ORDER BY x) AS rn FROM t QUALIFY rn = 1',
			{ type: 'Select', qualify: { type: 'Compare' } },
		],
	])('shares Doris syntax and keeps it dialect-gated: %s', (sql, shape) => {
		const options = { dialect: 'doris' } satisfies ParseMysqlOptions;
		const query = parseMysqlQuery(sql, options);
		expect(query).toMatchObject(shape);
		expect(parseMysql(sql, options)).toEqual([query]);
		expect(parseMysqlQuery(formatMysqlQuery(query), options)).toEqual(query);
		expect(() => parseMysqlQuery(sql)).toThrow();
	});

	test('preserves source parameter order and UTF-16 locations through executable expansion', () => {
		const sql = "/* start */ WITH q AS (SELECT (?)) SELECT '😀', ?,\r\n/*!80000 (SELECT ?),\r\n*/ 1 FROM q LIMIT ?, ?;";
		const options = { locations: true };
		const query = parseMysqlQuery(sql, options);
		expect(query).toEqual(parseMysql(sql, options)[0]);
		expect(query.loc).toEqual({ start: sql.indexOf('WITH'), end: sql.indexOf(';') });
		const params: ParamExpr[] = [];
		visitMysql(query, (node) => {
			if (node.type === 'Param') params.push(node);
		});
		expect(params.sort((a, b) => a.index - b.index)).toEqual(
			[...sql.matchAll(/\?/g)].map(({ index: start }, index) => ({
				type: 'Param',
				index,
				loc: { start, end: start + 1 },
			})),
		);
		const withoutLocations = parseMysqlQuery(sql);
		expect(parseMysqlQuery(formatMysqlQuery(withoutLocations))).toEqual(withoutLocations);
	});

	test.each([
		'',
		' /* only a comment */ ',
		';',
		';SELECT 1',
		'SELECT 1;;',
		'SELECT 1; SELECT 2',
		'SELECT 1; -- comment\n;',
		'EXPLAIN SELECT 1',
		'INSERT INTO t SELECT 1',
		'UPDATE t SET x = 1',
		'CREATE TABLE t (x INT)',
		'COMMIT',
	])('rejects inputs other than a single query: %j', (sql) => {
		expect(() => parseMysqlQuery(sql)).toThrow(expect.objectContaining({ name: 'SyntaxError' }));
	});

	test.each([
		['SELECT 1 INTO @value', /INTO/],
		["SELECT id INTO OUTFILE 'rows.csv' FROM t", /INTO/],
		["SELECT 1 INTO DUMPFILE 'out'", /INTO/],
		['(SELECT 1 UNION ALL SELECT 2 INTO @result)', /INTO/],
		['SELECT id FROM t FOR UPDATE', /Locking/],
		['SELECT id FROM t FOR SHARE', /Locking/],
		['SELECT id FROM t LOCK IN SHARE MODE', /Locking/],
		['WITH q AS (SELECT id FROM t FOR UPDATE) SELECT * FROM q', /Locking/],
		['SELECT * FROM (SELECT id FROM t FOR SHARE) AS q', /Locking/],
		['SELECT (SELECT id FROM t FOR UPDATE)', /Locking/],
		['SELECT 1 UNION ALL (SELECT id FROM t FOR UPDATE)', /Locking/],
	])('rejects destination and locking clauses at any depth: %s', (sql, message) => {
		expect(parseMysql(sql)).toHaveLength(1);
		expect(() => parseMysqlQuery(sql)).toThrow(message);
	});

	test.each([
		'WITH q AS (SELECT 1 INTO @value) SELECT * FROM q',
		'SELECT * FROM (SELECT 1 INTO @value) AS q',
		'SELECT (SELECT 1 INTO @value)',
	])('keeps the shared grammar rejection of INTO in nested query scopes: %s', (sql) => {
		expect(() => parseMysql(sql)).toThrow(/INTO/);
		expect(() => parseMysqlQuery(sql)).toThrow(/INTO/);
	});

	test.each([
		'SELECT @x := 1',
		'SELECT (SELECT @x := 1)',
		'WITH q AS (SELECT @x := 1 AS id) SELECT id FROM q',
		'SELECT /*!80000 @x := 1, */ 2',
	])('rejects variable assignments at any depth: %s', (sql) => {
		expect(parseMysql(sql)).toHaveLength(1);
		expect(() => parseMysqlQuery(sql)).toThrow(/Variable assignment/);
	});

	test('checks executable query contents with the same options as the full entry', () => {
		const base = 'SELECT id FROM t';
		for (const clause of ['INTO @id', 'FOR UPDATE', '; SELECT 2']) {
			const sql = `${base} /*!80000 ${clause} */`;
			expect(() => parseMysqlQuery(sql)).toThrow();
			expect(() => parseMysqlQuery(sql, { mysqlVersion: 80000 })).toThrow();
			for (const options of [{ mysqlVersion: 50700 }, { executableComments: false }]) {
				expect(parseMysqlQuery(sql, options)).toEqual(parseMysql(sql, options)[0]);
				expect(parseMysqlQuery(sql, options)).toEqual(parseMysqlQuery(base));
			}
		}
		expect(parseMysqlQuery('/*!80000 SELECT 1; */')).toEqual(parseMysqlQuery('SELECT 1'));
		expect(() => parseMysqlQuery('/*!80000 SELECT 1; */', { mysqlVersion: 50700 })).toThrow();
		expect(() => parseMysqlQuery('SELECT 1', { mysqlVersion: NaN })).toThrow(RangeError);
		expect(() => parseMysqlQuery('SELECT 1 /*!80000 + 2')).toThrow();
	});

	test('rejects Doris INTO OUTFILE clauses', () => {
		const sql = 'SELECT a FROM t INTO OUTFILE \'x\' FORMAT AS CSV PROPERTIES ("k"="v")';
		const options = { dialect: 'doris' } satisfies ParseMysqlOptions;
		expect(parseMysql(sql, options)).toHaveLength(1);
		expect(() => parseMysqlQuery(sql, options)).toThrow(/INTO/);
	});
});
