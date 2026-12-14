import { describe, expect, test } from 'vitest';
import { formatPostgres, formatPostgresQuery, parsePostgres } from './index';
import { formatPostgresQuery as formatQueryProfile, parsePostgresQuery } from './query';
import type { PostgresExpr, PostgresQuery, PostgresRelation, PostgresStatement, PostgresWith } from './types';

const relation = (name: PostgresRelation['name'], alias?: string): PostgresRelation =>
	alias === undefined ? { type: 'Relation', name } : { type: 'Relation', name, alias: { name: alias } };
const column = (...name: [string, ...string[]]): PostgresExpr => ({ type: 'Column', name });
const number = (value: string): PostgresExpr => ({ type: 'Literal', kind: 'number', value });
const binary = (operator: string, left: PostgresExpr, right: PostgresExpr): PostgresExpr => ({
	type: 'Binary',
	operator,
	left,
	right,
});
const one: PostgresQuery = { type: 'Select', targets: [{ expr: number('1') }] };

function expectStatement(sql: string, statement: PostgresStatement) {
	const parsed = parsePostgres(sql);
	expect(parsed).toEqual([statement]);
	expect(parsePostgres(formatPostgres(parsed))).toEqual(parsed);
	expect(parsePostgres(formatPostgres(statement))).toEqual(parsed);
}

describe('PostgreSQL write statements', () => {
	test('separates the INSERT alias, column list, values and returning targets', () => {
		expectStatement(
			`INSERT INTO app.inventory AS "Select" (item, qty) VALUES ('a', $1), ('b', 2)
			 RETURNING "Select".*, qty AS "Count"`,
			{
				type: 'Insert',
				table: relation(['app', 'inventory'], 'Select'),
				columns: ['item', 'qty'],
				source: {
					type: 'Values',
					rows: [
						[
							{ type: 'Literal', kind: 'string', value: 'a' },
							{ type: 'Parameter', index: 1 },
						],
						[{ type: 'Literal', kind: 'string', value: 'b' }, number('2')],
					],
				},
				returning: [{ expr: { type: 'Star', qualifier: ['Select'] } }, { expr: column('qty'), alias: 'Count' }],
			},
		);
	});

	test('accepts a parenthesized INSERT source without a target column list', () => {
		expectStatement('INSERT INTO t (SELECT 1)', {
			type: 'Insert',
			table: relation(['t']),
			source: { type: 'QueryGroup', query: one },
		});
	});

	test('accepts DEFAULT VALUES and ON CONFLICT DO NOTHING without a target', () => {
		expectStatement('INSERT INTO t DEFAULT VALUES ON CONFLICT DO NOTHING RETURNING *', {
			type: 'Insert',
			table: relation(['t']),
			source: 'DEFAULT VALUES',
			onConflict: { action: 'NOTHING' },
			returning: [{ expr: { type: 'Star' } }],
		});
	});

	test('keeps DEFAULT cells specific to an INSERT source', () => {
		expectStatement('INSERT INTO t (id, qty) VALUES (1, DEFAULT), (2, 3)', {
			type: 'Insert',
			table: relation(['t']),
			columns: ['id', 'qty'],
			source: {
				type: 'InsertValues',
				rows: [
					[number('1'), 'DEFAULT'],
					[number('2'), number('3')],
				],
			},
		});
		expect(() => parsePostgres('VALUES (DEFAULT)')).toThrow(SyntaxError);
		expect(() => parsePostgresQuery('VALUES (DEFAULT)')).toThrow(SyntaxError);
	});

	test('accepts an ON CONSTRAINT target after an INSERT query', () => {
		expectStatement('INSERT INTO t (id) SELECT 1 ON CONFLICT ON CONSTRAINT "Key" DO NOTHING', {
			type: 'Insert',
			table: relation(['t']),
			columns: ['id'],
			source: one,
			onConflict: { action: 'NOTHING', target: { constraint: 'Key' } },
		});
	});

	test('keeps the conflict target predicate separate from the DO UPDATE filter', () => {
		expectStatement(
			`INSERT INTO t AS dst (id, qty) VALUES (1, 2)
			 ON CONFLICT (id) WHERE active DO UPDATE SET qty = excluded.qty, tax = DEFAULT
			 WHERE dst.qty < excluded.qty RETURNING id`,
			{
				type: 'Insert',
				table: relation(['t'], 'dst'),
				columns: ['id', 'qty'],
				source: { type: 'Values', rows: [[number('1'), number('2')]] },
				onConflict: {
					action: 'UPDATE',
					target: { columns: ['id'], where: column('active') },
					assignments: [
						{ column: 'qty', value: column('excluded', 'qty') },
						{ column: 'tax', value: 'DEFAULT' },
					],
					where: binary('<', column('dst', 'qty'), column('excluded', 'qty')),
				},
				returning: [{ expr: column('id') }],
			},
		);
	});

	test('does not consume SET as a bare UPDATE alias', () => {
		expectStatement('UPDATE t /* assignments */ SET qty = DEFAULT WHERE active', {
			type: 'Update',
			table: relation(['t']),
			assignments: [{ column: 'qty', value: 'DEFAULT' }],
			where: column('active'),
		});
		expectStatement('UPDATE t AS set SET qty = 1', {
			type: 'Update',
			table: relation(['t'], 'set'),
			assignments: [{ column: 'qty', value: number('1') }],
		});
	});

	test('parses UPDATE FROM and DELETE USING with aliases and returning targets', () => {
		const table = relation(['app', 'inventory'], 'setback');
		const origin = [relation(['incoming'], 'src'), relation(['warehouse'])];
		const where = binary('=', column('setback', 'id'), column('src', 'id'));
		const returning = [{ expr: column('setback', 'id') }];
		expectStatement(
			'UPDATE app.inventory setback SET qty = src.qty FROM incoming AS src, warehouse ' +
				'WHERE setback.id = src.id RETURNING setback.id',
			{
				type: 'Update',
				table,
				assignments: [{ column: 'qty', value: column('src', 'qty') }],
				from: origin,
				where,
				returning,
			},
		);
		expectStatement(
			'DELETE FROM app.inventory setback USING incoming AS src, warehouse WHERE setback.id = src.id RETURNING setback.id',
			{ type: 'Delete', table, using: origin, where, returning },
		);
		expectStatement('DELETE FROM t RETURNING id', {
			type: 'Delete',
			table: relation(['t']),
			returning: [{ expr: column('id') }],
		});
	});

	test('attaches a leading WITH to the write statement and includes it in the location', () => {
		const sql = '/*😀*/ WITH input AS (SELECT 1) UPDATE t SET qty = 2 FROM input RETURNING t.qty; -- end';
		expectStatement(sql, {
			type: 'Update',
			with: { type: 'With', items: [{ type: 'Cte', name: 'input', statement: one }] },
			table: relation(['t']),
			assignments: [{ column: 'qty', value: number('2') }],
			from: [relation(['input'])],
			returning: [{ expr: column('t', 'qty') }],
		});
		expect(parsePostgres(sql, { locations: true })[0]?.loc).toEqual({
			start: sql.indexOf('WITH'),
			end: sql.indexOf(';'),
		});
	});

	test('parses mixed scripts and skips empty statements', () => {
		const sql = ';; INSERT INTO t DEFAULT VALUES; /* gap */ ; SELECT 1; DELETE FROM t; ;';
		const statements = [
			{ type: 'Insert', table: relation(['t']), source: 'DEFAULT VALUES' },
			one,
			{ type: 'Delete', table: relation(['t']) },
		] as const satisfies readonly PostgresStatement[];
		expect(parsePostgres(sql)).toEqual(statements);
		expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
		expect(parsePostgres('; /* empty */ ; -- more empty')).toEqual([]);
		expect(parsePostgres(formatPostgres([]))).toEqual([]);
	});

	test('allows write CTEs through the default entry and rejects them through the query entry', () => {
		const sql =
			'WITH removed AS (DELETE FROM t WHERE id = $1 RETURNING id) INSERT INTO archive SELECT id FROM removed RETURNING id';
		const withClause = {
			type: 'With',
			items: [
				{
					type: 'Cte',
					name: 'removed',
					statement: {
						type: 'Delete',
						table: relation(['t']),
						where: binary('=', column('id'), { type: 'Parameter', index: 1 }),
						returning: [{ expr: column('id') }],
					},
				},
			],
		} satisfies PostgresWith;
		const select: PostgresQuery = {
			type: 'Select',
			targets: [{ expr: column('id') }],
			from: [relation(['removed'])],
		};
		expectStatement(sql, {
			type: 'Insert',
			with: withClause,
			table: relation(['archive']),
			source: select,
			returning: [{ expr: column('id') }],
		});
		const read = 'WITH removed AS (DELETE FROM t WHERE id = $1 RETURNING id) SELECT id FROM removed';
		expectStatement(read, { ...select, with: withClause });
		const query = { ...select, with: withClause };
		expect(parsePostgres(formatPostgresQuery(query))).toEqual([query]);
		expect(() => formatQueryProfile(query)).toThrow(/data-modifying CTE/);
		for (const query of [sql, read, 'UPDATE t SET qty = 1', 'INSERT INTO t DEFAULT VALUES', 'DELETE FROM t']) {
			expect(() => parsePostgresQuery(query)).toThrow(SyntaxError);
		}
	});

	test.each([
		'INSERT INTO t alias VALUES (1)',
		'INSERT INTO t () VALUES (1)',
		'INSERT INTO t DEFAULT VALUES RETURNING',
		'INSERT INTO t DEFAULT VALUES ON CONFLICT DO UPDATE SET qty = 1',
		'INSERT INTO t DEFAULT VALUES ON CONFLICT (id,) DO NOTHING',
		'INSERT INTO t DEFAULT VALUES ON CONFLICT (lower(id)) DO NOTHING',
		'INSERT INTO t DEFAULT VALUES ON CONFLICT ON CONSTRAINT t_key WHERE active DO NOTHING',
		'INSERT INTO t DEFAULT VALUES ON CONFLICT (id) DO UPDATE SET',
		'UPDATE t SET qty = 1, RETURNING id',
		'UPDATE t AS u (id) SET qty = 1',
		'UPDATE t SET (qty, tax) = (1, 2)',
		'DELETE FROM t USING',
		'DELETE FROM t RETURNING id,',
		'DELETE FROM t UPDATE u SET qty = 1',
		'MERGE INTO t USING u ON t.id = u.id WHEN MATCHED THEN DELETE',
	])('rejects invalid or unsupported statements: %s', (sql) => {
		expect(() => parsePostgres(sql)).toThrow(SyntaxError);
	});
});
