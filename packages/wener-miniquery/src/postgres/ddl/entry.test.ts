import { formatPostgres, parsePostgres, visitPostgres } from '@wener/miniquery/postgres';
import { parsePostgresQuery } from '@wener/miniquery/postgres/query';
import { expect, test } from 'vitest';

test('parses DDL and queries together in the default profile', () => {
	const sql = `CREATE TABLE example (id integer DEFAULT 7); CREATE INDEX example_id ON example (id); SELECT id FROM example;`;
	const statements = parsePostgres(sql);
	expect(statements.map((statement) => statement.type)).toEqual(['CreateTable', 'CreateIndex', 'Select']);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
	const numbers: string[] = [];
	visitPostgres(statements, (node) => {
		if (node.type === 'Literal' && node.kind === 'number') numbers.push(node.value);
	});
	expect(numbers).toEqual(['7']);
	expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
	expect(parsePostgresQuery('SELECT id FROM example')).toEqual(statements[2]);
});

test('retains template options, built-in types and script transaction boundaries', () => {
	const sql = `BEGIN; CREATE TABLE t (LIKE s.template INCLUDING ALL EXCLUDING INDEXES, payload JSON,
	  created_at timestamptz DEFAULT CURRENT_TIMESTAMP(6), schema_name text DEFAULT CURRENT_SCHEMA); COMMIT AND NO CHAIN;`;
	const statements = parsePostgres(sql);
	expect(statements).toMatchObject([
		{ type: 'Transaction', command: 'BEGIN' },
		{
			type: 'CreateTable',
			elements: [
				{
					kind: 'Like',
					table: ['s', 'template'],
					options: [
						{ include: true, option: 'ALL' },
						{ include: false, option: 'INDEXES' },
					],
				},
				{ kind: 'Column', dataType: { name: 'JSON' } },
				{
					kind: 'Column',
					constraints: [{ kind: 'Default', expr: { type: 'Keyword', name: 'CURRENT_TIMESTAMP', precision: '6' } }],
				},
				{ kind: 'Column', constraints: [{ kind: 'Default', expr: { type: 'Keyword', name: 'CURRENT_SCHEMA' } }] },
			],
		},
		{ type: 'Transaction', command: 'COMMIT', chain: false },
	]);
	expect(parsePostgres(formatPostgres(statements))).toEqual(statements);
	expect(() => parsePostgresQuery('BEGIN')).toThrow(SyntaxError);
});

test('distinguishes PUBLIC from a quoted role in table grants', () => {
	const sql = 'GRANT SELECT ON a, b TO PUBLIC, "public"';
	const parsed = parsePostgres(sql);
	expect(parsed).toEqual([
		{
			type: 'GrantTable',
			privileges: ['SELECT'],
			tables: [['a'], ['b']],
			grantees: [
				{ kind: 'keyword', value: 'PUBLIC' },
				{ kind: 'identifier', value: 'public' },
			],
		},
	]);
	expect(parsePostgres(formatPostgres(parsed))).toEqual(parsed);
	expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
});

test.each([
	'CREATE TABLE t (n integer)',
	'ALTER TABLE t ADD COLUMN v text',
	'DROP TABLE t',
	'CREATE VIEW v AS SELECT 1',
])('does not admit DDL in CTE bodies: %s', (ddl) => {
	const sql = `WITH v AS (${ddl}) SELECT * FROM v`;
	expect(() => parsePostgres(sql)).toThrow(SyntaxError);
	expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
});
