import type { QueryStatement } from '@wener/miniquery/mysql/ast';
import type { PostgresQuery } from '@wener/miniquery/postgres/ast';
import type { SqliteQuery } from '@wener/miniquery/sqlite/ast';
import { expect, test, vi } from 'vitest';

const fullModules = [
	'../src/mysql/ast/parser',
	'../src/mysql/ast/formatStatement',
	'../src/mysql/analyzeMysql',
	'../src/postgres/parsePostgres',
	'../src/postgres/parser',
	'../src/postgres/formatDataStatement',
	'../src/postgres/ddl/object',
	'../src/postgres/ddl/table',
	'../src/sqlite/parseSqlite',
	'../src/sqlite/formatSqlite',
	'../src/sqlite/parser',
	'../src/sqlite/ddl/format',
	'../src/sqlite/write/format',
];

async function withoutRuntimeModules(modules: string[], check: () => Promise<void>) {
	// These modules must not be evaluated, even without any bundler tree shaking.
	vi.resetModules();
	for (const file of modules) {
		vi.doMock(file, () => {
			throw new Error(`Unexpected SQL module: ${file}`);
		});
	}
	try {
		await check();
	} finally {
		for (const file of modules) vi.doUnmock(file);
		vi.resetModules();
	}
}

test('SQL AST entries load neither parsers nor formatters', async () => {
	await withoutRuntimeModules(
		[
			...fullModules,
			'../src/mysql/query/parseMysqlQuery',
			'../src/mysql/query/parser',
			'../src/mysql/ast/formatQuery',
			'../src/postgres/query/parsePostgresQuery',
			'../src/postgres/query/parser',
			'../src/postgres/formatQuery',
			'../src/sqlite/query/parseSqliteQuery',
			'../src/sqlite/query/parser',
			'../src/sqlite/formatQuery',
		],
		async () => {
			const mysql = await import('@wener/miniquery/mysql/ast');
			const postgres = await import('@wener/miniquery/postgres/ast');
			const sqlite = await import('@wener/miniquery/sqlite/ast');
			expect(mysql.StatementType.Select).toBe('Select');
			expect(mysql.visitMysql).toBeTypeOf('function');
			expect(Object.keys(mysql).filter((name) => /^(?:parse|format|analyze)/.test(name))).toEqual([]);
			expect(Object.keys(postgres)).toEqual(['visitPostgres']);
			expect(Object.keys(sqlite)).toEqual(['visitSqlite']);
		},
	);
});

test('SQL query entries share the AST and work without full statement modules', async () => {
	await withoutRuntimeModules(fullModules, async () => {
		const mysql = await import('@wener/miniquery/mysql/query');
		const postgres = await import('@wener/miniquery/postgres/query');
		const sqlite = await import('@wener/miniquery/sqlite/query');
		const mysqlAst = await import('@wener/miniquery/mysql/ast');
		const postgresAst = await import('@wener/miniquery/postgres/ast');
		const sqliteAst = await import('@wener/miniquery/sqlite/ast');
		const sql = 'WITH x AS (SELECT 1) SELECT * FROM x';
		const myQuery: QueryStatement = mysql.parseMysqlQuery(sql);
		const pgQuery: PostgresQuery = postgres.parsePostgresQuery(sql);
		const sqliteQuery: SqliteQuery = sqlite.parseSqliteQuery(sql);
		expect(mysql.visitMysql).toBe(mysqlAst.visitMysql);
		expect(postgres.visitPostgres).toBe(postgresAst.visitPostgres);
		expect(sqlite.visitSqlite).toBe(sqliteAst.visitSqlite);
		expect(mysql.parseMysqlQuery(mysql.formatMysqlQuery(myQuery))).toEqual(myQuery);
		expect(postgres.parsePostgresQuery(postgres.formatPostgresQuery(pgQuery))).toEqual(pgQuery);
		const prettyPgSql = postgres.formatPostgresQuery(pgQuery, { layout: 'pretty' });
		expect(prettyPgSql).toContain('AS (\n  SELECT 1\n)\nSELECT');
		expect(postgres.parsePostgresQuery(prettyPgSql)).toEqual(pgQuery);
		expect(sqlite.parseSqliteQuery(sqlite.formatSqliteQuery(sqliteQuery))).toEqual(sqliteQuery);
	});
});

test('DDL catalog builders do not load SQL parsers', async () => {
	await withoutRuntimeModules(
		[...fullModules, '../src/mysql/query/parser', '../src/postgres/query/parser', '../src/sqlite/query/parser'],
		async () => {
			const { buildMysqlSchema } = await import('../src/mysql/schema/buildMysqlSchema');
			const { buildPostgresSchema } = await import('../src/postgres/schema/buildPostgresSchema');
			const { buildSqliteSchema } = await import('../src/sqlite/schema/buildSqliteSchema');
			expect(buildMysqlSchema([]).statements).toEqual([]);
			expect(buildPostgresSchema([]).statements).toEqual([]);
			expect(buildSqliteSchema([]).statements).toEqual([]);
		},
	);
});
