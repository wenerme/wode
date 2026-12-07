import { formatPostgres, parsePostgres } from '@wener/miniquery/postgres';
import {
	formatPostgresQuery,
	type PostgresExpr,
	parsePostgresQuery,
	visitPostgres,
} from '@wener/miniquery/postgres/query';
import { expect, test } from 'vitest';

test('keeps set precedence and query-local tails in the AST', () => {
	const query = parsePostgresQuery('(SELECT 1 ORDER BY 1 LIMIT 1) UNION ALL SELECT 2 INTERSECT SELECT 3 ORDER BY 1');
	expect(query).toMatchObject({
		type: 'SetOperation',
		operator: 'UNION',
		all: true,
		left: { type: 'QueryGroup', query: { type: 'Select', orderBy: [{ expr: { value: '1' } }], limit: { value: '1' } } },
		right: { type: 'SetOperation', operator: 'INTERSECT', left: { type: 'Select' }, right: { type: 'Select' } },
		orderBy: [{ expr: { type: 'Literal', kind: 'number', value: '1' } }],
	});
	expect(parsePostgresQuery(formatPostgresQuery(query))).toEqual(query);
});

test('keeps PostgreSQL expression precedence, parameter identity and casts', () => {
	const query = parsePostgresQuery("SELECT NOT $2::int + 3 * -$1 = 2 OR data -> 'x' ->> 'y' IS NULL, $2");
	const n = (value: string): PostgresExpr => ({ type: 'Literal', kind: 'number', value });
	const param = (index: number): PostgresExpr => ({ type: 'Parameter', index });
	const s = (value: string): PostgresExpr => ({ type: 'Literal', kind: 'string', value });
	const b = (operator: string, left: PostgresExpr, right: PostgresExpr): PostgresExpr => ({
		type: 'Binary',
		operator,
		left,
		right,
	});
	const cast = { type: 'Cast', expr: param(2), target: { type: 'TypeName', name: 'INT' } } satisfies PostgresExpr;
	expect(query).toEqual({
		type: 'Select',
		targets: [
			{
				expr: b(
					'OR',
					{
						type: 'Unary',
						operator: 'NOT',
						expr: b('=', b('+', cast, b('*', n('3'), { type: 'Unary', operator: '-', expr: param(1) })), n('2')),
					},
					{
						type: 'Is',
						test: 'NULL',
						expr: b('->>', b('->', { type: 'Column', name: ['data'] }, s('x')), s('y')),
					},
				),
			},
			{ expr: param(2) },
		],
	});
	expect(parsePostgresQuery(formatPostgresQuery(query))).toEqual(query);
});

test('preserves UTF-16 spans and visits expressions inside CTEs and other children', () => {
	const sql = '/*😀*/ WITH X AS NOT MATERIALIZED (SELECT $02 AS "i") SELECT p.i, $1 FROM X AS p;';
	const query = parsePostgresQuery(sql, { locations: true });
	expect(query.loc).toEqual({ start: sql.indexOf('WITH'), end: sql.indexOf(';') });
	expect(query.with?.items[0]).toMatchObject({ name: 'x', materialized: false });
	const params: [number, string, string | undefined][] = [];
	visitPostgres(query, (node, parent) => {
		if (node.type === 'Parameter') params.push([node.index, sql.slice(node.loc?.start, node.loc?.end), parent?.type]);
	});
	expect(params.sort((a, b) => a[0] - b[0])).toEqual([
		[1, '$1', 'Select'],
		[2, '$02', 'Select'],
	]);
	visitPostgres(query, (node) => {
		if (node.type === 'With') return true;
		if (node.type === 'Parameter') expect(node.index).toBe(1);
		return false;
	});
});

test('handles nested comments and semicolons in dollar and standard strings', () => {
	const sql = '-- start\nSELECT $tag$😀; -- literal$tag$ AS "Double""Name", \';\' /* outer /* inner */ */; -- end';
	const query = parsePostgresQuery(sql);
	expect(query).toEqual({
		type: 'Select',
		targets: [
			{ expr: { type: 'Literal', kind: 'string', value: '😀; -- literal' }, alias: 'Double"Name' },
			{ expr: { type: 'Literal', kind: 'string', value: ';' } },
		],
	});
	expect(parsePostgres(formatPostgres(parsePostgres(`${sql}\nVALUES (1);`)))).toEqual([
		query,
		{ type: 'Values', rows: [[{ type: 'Literal', kind: 'number', value: '1' }]] },
	]);
});

test.each([
	['SELECT TRUE IS TRUE = FALSE', { type: 'Binary', operator: '=', left: { type: 'Is' } }],
	['SELECT FALSE = TRUE IS FALSE', { type: 'Is', expr: { type: 'Binary', operator: '=' } }],
	['SELECT TRUE IS DISTINCT FROM FALSE = TRUE', { type: 'DistinctFrom', right: { type: 'Binary', operator: '=' } }],
])('retains the PostgreSQL IS/comparison tree: %s', (sql, expr) => {
	const query = parsePostgresQuery(sql);
	expect(query).toMatchObject({ targets: [{ expr }] });
	expect(parsePostgresQuery(formatPostgresQuery(query))).toEqual(query);
});

test('keeps a GROUP BY list distinct from an explicit row constructor', () => {
	const list = parsePostgresQuery('SELECT count(*) FROM t GROUP BY (a,b)');
	const row = parsePostgresQuery('SELECT count(*) FROM t GROUP BY ROW(a,b)');
	expect(list).toMatchObject({ groupBy: [{ type: 'Row', implicit: true }] });
	expect(row).not.toEqual(list);
	expect(formatPostgresQuery(list)).toContain('GROUP BY ("a", "b")');
	expect(formatPostgresQuery(row)).toContain('GROUP BY ROW("a", "b")');
});

test('models extract and collation inside expressions used by schema constraints', () => {
	const sql = `SELECT EXTRACT(EPOCH FROM INTERVAL '1 minute'), label COLLATE pg_catalog."C" ~ '^x' FROM t`;
	const query = parsePostgresQuery(sql);
	expect(query).toMatchObject({
		targets: [
			{ expr: { type: 'Extract', field: 'epoch', expr: { type: 'Cast', target: { name: 'INTERVAL' } } } },
			{ expr: { type: 'Binary', operator: '~', left: { type: 'Collate', collation: ['pg_catalog', 'C'] } } },
		],
	});
	expect(parsePostgresQuery(formatPostgresQuery(query))).toEqual(query);
});

test('keeps named function arguments distinct from positional arguments', () => {
	const query = parsePostgresQuery(`SELECT f('x', strict => true, depth := 3)`);
	expect(query).toMatchObject({
		targets: [
			{
				expr: {
					type: 'Call',
					args: [
						{ type: 'Literal', value: 'x' },
						{ type: 'NamedArgument', name: 'strict', value: { type: 'Literal', value: true } },
						{ type: 'NamedArgument', name: 'depth', value: { type: 'Literal', value: '3' } },
					],
				},
			},
		],
	});
	expect(parsePostgresQuery(formatPostgresQuery(query))).toEqual(query);
	expect(() => parsePostgresQuery('SELECT f(x => 1, 2)')).toThrow(SyntaxError);
});

test.each([
	'',
	';',
	';SELECT 1',
	'SELECT 1;;',
	'SELECT 1; SELECT 2',
	'SELECT 1; DELETE FROM t',
	'EXPLAIN SELECT 1',
	'CREATE TABLE t (id int)',
	'SELECT id INTO t FROM x',
	'SELECT * FROM t FOR UPDATE',
	'WITH x AS (SELECT * FROM t FOR SHARE) SELECT * FROM x',
	'SELECT (WITH x AS (DELETE FROM t RETURNING id) SELECT id FROM x)',
	'SELECT `id` FROM t',
	'SELECT ?',
	'SELECT $0',
	'SELect 10abc',
	'SELECT $$open',
	'SELECT 1 /* unclosed',
])('query profile rejects unsupported or malformed SQL: %j', (sql) => {
	expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
});
