import { expect, test } from 'vitest';
import { analyzeMysql, formatMysql, parseMysql } from './index';
import { parseMysqlQuery } from './query';

test('preserves MySQL schema alterations and their table access', () => {
	const sql = `DROP INDEX i ON shop.t LOCK=SHARED ALGORITHM=COPY;
	ALTER ALGORITHM=MERGE VIEW shop.v (alias) AS SELECT id FROM shop.t WITH CHECK OPTION;
	ALTER DATABASE shop DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin ENCRYPTION='Y' READ ONLY=0;`;
	const ast = parseMysql(sql);
	expect(ast).toMatchObject([
		{
			type: 'DropIndex',
			index: 'i',
			table: { type: 'Table', db: 'shop', name: 't' },
			algorithm: 'COPY',
			lock: 'SHARED',
		},
		{ type: 'Alter', object: 'VIEW', name: { db: 'shop', name: 'v' }, columns: ['alias'], query: { type: 'Select' } },
		{
			type: 'Alter',
			object: 'DATABASE',
			name: 'shop',
			options: [
				{ kind: 'charset', value: 'utf8mb4' },
				{ kind: 'collation', value: 'utf8mb4_bin' },
				{ kind: 'encryption', value: true },
				{ kind: 'readOnly', value: 0 },
			],
		},
	]);
	expect(parseMysql(formatMysql(ast))).toEqual(ast);
	expect(analyzeMysql(ast).map(({ tables, risks }) => ({ tables, risks }))).toEqual([
		{ tables: [{ db: 'shop', name: 't', access: 'write' }], risks: ['drop'] },
		{
			tables: [
				{ db: 'shop', name: 'v', access: 'write' },
				{ db: 'shop', name: 't', access: 'read' },
			],
			risks: ['ddl'],
		},
		{ tables: [], risks: ['ddl'] },
	]);
	expect(() => parseMysqlQuery(sql)).toThrow(SyntaxError);
	for (const statement of ast)
		expect(() => parseMysql(formatMysql(statement), { dialect: 'doris' })).toThrow(SyntaxError);
});

test('SET NAMES remains in assignment order and supports DEFAULT without COLLATE', () => {
	const ast = parseMysql("SET @v = 1, NAMES 'utf8mb4' COLLATE utf8mb4_bin, @v = 2; SET NAMES DEFAULT");
	expect(ast).toMatchObject([
		{
			type: 'Set',
			assignments: [
				{ target: { name: 'v' }, value: { value: 1 } },
				{ names: { charset: 'utf8mb4', collation: 'utf8mb4_bin' } },
				{ target: { name: 'v' }, value: { value: 2 } },
			],
		},
		{ type: 'Set', assignments: [{ names: { default: true } }] },
	]);
	expect(parseMysql(formatMysql(ast))).toEqual(ast);
});

test.each([
	'DROP INDEX i ON t LOCK=NONE LOCK=SHARED',
	'DROP INDEX i ON t ALGORITHM=COPY ALGORITHM=INPLACE',
	"SET NAMES = 'utf8mb4'",
	'SET NAMES DEFAULT COLLATE utf8mb4_bin',
	'SET NAMES utf8mb4 COLLATE DEFAULT',
	'ALTER VIEW v AS SELECT id FROM t WITH LOCALCHECK OPTION',
	'CREATE VIEW v AS SELECT id FROM t WITH CASCADEDCHECK OPTION',
])('rejects malformed schema and session statements: %s', (sql) => {
	expect(() => parseMysql(sql)).toThrow(SyntaxError);
});

test('does not drop an explicit collation name when formatting a SET NAMES item', () => {
	const ast = parseMysql("SET NAMES utf8mb4 COLLATE ''");
	expect(ast).toMatchObject([{ type: 'Set', assignments: [{ names: { charset: 'utf8mb4', collation: '' } }] }]);
	expect(parseMysql(formatMysql(ast))).toEqual(ast);
});

test.each([
	'ALTER ALGORITHM=MERGE # algorithm\nVIEW v AS SELECT 1',
	'CREATE ALGORITHM=MERGE -- algorithm\r\nVIEW v AS SELECT 1',
	'ALTER VIEW v AS SELECT id FROM t WITH # scope\nLOCAL CHECK OPTION',
	'ALTER TABLE t ADD COLUMN id INT # column\n, ADD COLUMN label TEXT',
])('does not let a line comment swallow SQL during formatting: %j', (sql) => {
	const ast = parseMysql(sql);
	expect(ast).toHaveLength(1);
	expect(parseMysql(formatMysql(ast))).toEqual(ast);
});

test('keeps a quoted dotted name separate from a qualified relation in audit results', () => {
	const [result] = analyzeMysql('ALTER VIEW `a.b` AS SELECT * FROM a.b');
	expect(result.tables).toEqual([
		{ name: 'a.b', access: 'write' },
		{ db: 'a', name: 'b', access: 'read' },
	]);
});
