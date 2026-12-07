import type { QueryStatement } from '@wener/miniquery/mysql/ast';
import type { PostgresQuery } from '@wener/miniquery/postgres/ast';
import { expect, test, vi } from 'vitest';

const fullModules = [
	'../src/mysql/ast/parser',
	'../src/mysql/ast/formatStatement',
	'../src/mysql/analyzeMysql',
	'../src/postgres/parser',
	'../src/postgres/formatDataStatement',
	'../src/postgres/ddl/object',
	'../src/postgres/ddl/table',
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
			'../src/mysql/query/parser',
			'../src/mysql/ast/formatQuery',
			'../src/postgres/query/parser',
			'../src/postgres/formatQuery',
		],
		async () => {
			const mysql = await import('@wener/miniquery/mysql/ast');
			const postgres = await import('@wener/miniquery/postgres/ast');
			expect(mysql.StatementType.Select).toBe('Select');
			expect(mysql.visitMysql).toBeTypeOf('function');
			expect(Object.keys(mysql).filter((name) => /^(?:parse|format|analyze)/.test(name))).toEqual([]);
			expect(Object.keys(postgres)).toEqual(['visitPostgres']);
		},
	);
});

test('SQL query entries share the AST and work without full statement modules', async () => {
	await withoutRuntimeModules(fullModules, async () => {
		const mysql = await import('@wener/miniquery/mysql/query');
		const postgres = await import('@wener/miniquery/postgres/query');
		const mysqlAst = await import('@wener/miniquery/mysql/ast');
		const postgresAst = await import('@wener/miniquery/postgres/ast');
		const sql = 'WITH x AS (SELECT 1) SELECT * FROM x';
		const myQuery: QueryStatement = mysql.parseMysqlQuery(sql);
		const pgQuery: PostgresQuery = postgres.parsePostgresQuery(sql);
		expect(mysql.visitMysql).toBe(mysqlAst.visitMysql);
		expect(postgres.visitPostgres).toBe(postgresAst.visitPostgres);
		expect(mysql.parseMysqlQuery(mysql.formatMysqlQuery(myQuery))).toEqual(myQuery);
		expect(postgres.parsePostgresQuery(postgres.formatPostgresQuery(pgQuery))).toEqual(pgQuery);
	});
});
