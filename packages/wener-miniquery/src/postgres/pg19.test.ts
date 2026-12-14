import { expect, test } from 'vitest';
import { formatPostgres, parsePostgres } from './index';
import { parsePostgresQuery } from './query/index';

test.each([undefined, 'UPDATE', 'NO KEY UPDATE', 'SHARE', 'KEY SHARE'])(
	'PostgreSQL 19 ON CONFLICT DO SELECT preserves row locking: %s',
	(lock) => {
		const sql = `INSERT INTO t VALUES (1)
			ON CONFLICT (id) DO SELECT${lock ? ` FOR ${lock}` : ''} WHERE t.id = excluded.id RETURNING id;`;
		const statements = parsePostgres(sql);
		expect(statements[0]).toMatchObject({
			type: 'Insert',
			onConflict: {
				action: 'SELECT',
				target: { columns: ['id'] },
				...(lock ? { lock } : {}),
				where: { type: 'Binary', operator: '=' },
			},
			returning: [{ expr: { type: 'Column', name: ['id'] } }],
		});
		expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
		expect(parsePostgres(formatPostgres(statements, { layout: 'pretty' }))).toEqual(statements);
		expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
		expect(() => parsePostgresQuery(`WITH w AS (${sql.trim().slice(0, -1)}) SELECT * FROM w`)).toThrow(SyntaxError);
	},
);

test('the PG19 raw syntax can omit the conflict target and returning; those checks belong to the server', () => {
	const ast = parsePostgres('INSERT INTO t VALUES (1) ON CONFLICT DO SELECT');
	expect(ast[0]).toMatchObject({ type: 'Insert', onConflict: { action: 'SELECT' } });
	expect(parsePostgres(formatPostgres(ast))).toEqual(ast);
	expect(() => parsePostgres('INSERT INTO t VALUES (1) ON CONFLICT (id) DO SELECT FOR NO KEY SHARE')).toThrow(
		SyntaxError,
	);
});

test('PG19 permits IGNORE and RESPECT as column names and explicit aliases, but not bare target aliases', () => {
	const query = parsePostgresQuery('SELECT ignore, respect, wait, lsn, repack, id AS ignore, id AS respect FROM t');
	expect(query).toMatchObject({
		targets: [
			{ expr: { name: ['ignore'] } },
			{ expr: { name: ['respect'] } },
			{ expr: { name: ['wait'] } },
			{ expr: { name: ['lsn'] } },
			{ expr: { name: ['repack'] } },
			{ alias: 'ignore' },
			{ alias: 'respect' },
		],
	});
	expect(() => parsePostgresQuery('SELECT id ignore FROM t')).toThrow(SyntaxError);
	expect(() => parsePostgresQuery('SELECT id respect FROM t')).toThrow(SyntaxError);
});
