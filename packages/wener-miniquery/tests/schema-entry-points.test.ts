import { parseMysql } from '@wener/miniquery/mysql';
import {
	buildMysqlSchema,
	describeMysqlSchema,
	type MysqlSchema,
	parseMysqlSchema,
	resolveMysqlSchema,
} from '@wener/miniquery/mysql/schema';
import { parsePostgres } from '@wener/miniquery/postgres';
import {
	buildPostgresSchema,
	describePostgresSchema,
	type PostgresSchema,
	parsePostgresSchema,
	resolvePostgresSchema,
} from '@wener/miniquery/postgres/schema';
import type { SchemaDescription } from '@wener/miniquery/schema';
import { parseSqlite } from '@wener/miniquery/sqlite';
import {
	buildSqliteSchema,
	describeSqliteSchema,
	parseSqliteSchema,
	resolveSqliteSchema,
	type SqliteSchema,
} from '@wener/miniquery/sqlite/schema';
import { expect, test } from 'vitest';

test('each dialect projects declarations through the shared schema contract', async () => {
	const sql = 'CREATE TABLE users (id INT PRIMARY KEY); CREATE INDEX users_by_id ON users(id);';
	const descriptions: SchemaDescription[] = [
		describeMysqlSchema(parseMysqlSchema(sql)),
		describePostgresSchema(parsePostgresSchema(sql)),
		describeSqliteSchema(parseSqliteSchema(sql)),
	];
	for (const description of descriptions) {
		expect(description).toStrictEqual({
			objects: [
				{
					type: 'table',
					name: 'users',
					columns: [{ name: 'id', dataType: 'INT' }],
					columnsComplete: true,
					children: [
						{ type: 'primary-key', columns: ['id'] },
						{ type: 'index', name: 'users_by_id', terms: [{ column: 'id' }] },
					],
				},
			],
			diagnostics: [],
		});
	}
	expect(Object.keys(await import('@wener/miniquery/schema'))).toEqual([]);
});

test('each schema entry accepts text and native AST, without a shared catalog type', () => {
	const sql = 'CREATE TABLE app.users (id INTEGER PRIMARY KEY);';
	const mysql: MysqlSchema = parseMysqlSchema(sql);
	const postgres: PostgresSchema = parsePostgresSchema(sql);
	const sqlite: SqliteSchema = parseSqliteSchema(sql);
	expect(buildMysqlSchema(parseMysql(sql))).toEqual(mysql);
	expect(buildPostgresSchema(parsePostgres(sql))).toEqual(postgres);
	expect(buildSqliteSchema(parseSqlite(sql))).toEqual(sqlite);
	expect(mysql.databases.app?.tables.users?.definitions[0]?.columns.id?.kind).toBe('Column');
	expect(postgres.schemas.app?.tables.users?.definitions[0]?.columns.id?.dataType.type).toBe('TypeName');
	expect(sqlite.databases.app?.tables.users?.definitions[0]?.columns.id?.type).toBe('ColumnDefinition');
});

test('schema builders collect and resolvers link many DDL statements across separately parsed batches', () => {
	const tableCount = 512;
	const names = Array.from({ length: tableCount }, (_, i) => `t_${i}`);
	const batches = [
		names.map((name) => `CREATE TABLE ${name} (id INTEGER PRIMARY KEY);`).join('\n'),
		names.map((name) => `CREATE INDEX ix_${name} ON ${name} (id); INSERT INTO ${name} (id) VALUES (1);`).join('\n'),
		names.map((name) => `SELECT id FROM ${name}; ALTER TABLE ${name} ADD COLUMN extra INT;`).join('\n'),
	];
	const mysqlAst = batches.flatMap((sql) => parseMysql(sql));
	const postgresAst = batches.flatMap((sql) => parsePostgres(sql));
	const sqliteAst = batches.flatMap((sql) => parseSqlite(sql));
	const mysql = buildMysqlSchema(mysqlAst);
	const postgres = buildPostgresSchema(postgresAst);
	const sqlite = buildSqliteSchema(sqliteAst);

	for (const { ast, catalog, tables } of [
		{ ast: mysqlAst, catalog: mysql, tables: mysql.unqualified.tables },
		{ ast: postgresAst, catalog: postgres, tables: postgres.unqualified.tables },
		{ ast: sqliteAst, catalog: sqlite, tables: sqlite.databases.main.tables },
	]) {
		expect(ast).toHaveLength(tableCount * 5);
		expect(catalog.statements).toEqual(ast.filter(({ type }) => type !== 'Select' && type !== 'Insert'));
		expect(catalog.unresolved).toEqual([]);
		expect(Object.keys(tables)).toHaveLength(tableCount);
		const last = tables[names[tableCount - 1]!]!;
		expect(last.definitions[0]?.statement).toBe(ast[tableCount - 1]);
		expect(last.alterations).toHaveLength(1);
		expect(Object.keys(last.indexes)).toHaveLength(1);
	}
	for (const { links, diagnostics } of [
		resolveMysqlSchema(mysql),
		resolvePostgresSchema(postgres),
		resolveSqliteSchema(sqlite),
	]) {
		expect(diagnostics).toEqual([]);
		const indexes = links.filter((link) => link.kind === 'index' && link.name?.startsWith('ix_'));
		expect(indexes).toHaveLength(tableCount);
		expect(indexes.at(-1)).toMatchObject({
			statementIndex: tableCount * 2 - 1,
			target: { name: names.at(-1) },
			columns: [{ requested: 'id', column: 'id' }],
		});
	}
});

test('optional resolution keeps successful cross-batch links when other references cannot be matched', () => {
	const batches = [
		'CREATE TABLE child (pid INT, CONSTRAINT child_parent FOREIGN KEY (pid) REFERENCES parent (id));',
		'CREATE INDEX bad_column ON child (unknown_column); CREATE INDEX good_column ON child (pid);',
		'CREATE TABLE parent (id INT PRIMARY KEY);',
	];
	const mysql = buildMysqlSchema(batches.flatMap((sql) => parseMysql(sql)));
	const postgres = buildPostgresSchema(batches.flatMap((sql) => parsePostgres(sql)));
	const sqlite = buildSqliteSchema(batches.flatMap((sql) => parseSqlite(sql)));
	const originals = [mysql, postgres, sqlite].map((schema) => JSON.stringify(schema));
	for (const { links, diagnostics } of [
		resolveMysqlSchema(mysql),
		resolvePostgresSchema(postgres),
		resolveSqliteSchema(sqlite),
	]) {
		expect(links[0]).toMatchObject({
			kind: 'foreign-key',
			statementIndex: 0,
			referenceIndex: 0,
			sourceTable: { name: 'child' },
			sourceColumns: ['pid'],
			target: { name: 'parent' },
			columns: [{ requested: 'id', column: 'id' }],
		});
		expect(links[1]).toMatchObject({ name: 'bad_column', columns: [{ requested: 'unknown_column' }] });
		expect(links[1]?.columns?.[0]?.column).toBeUndefined();
		expect(links[2]).toMatchObject({ name: 'good_column', columns: [{ requested: 'pid', column: 'pid' }] });
		expect(diagnostics).toMatchObject([{ code: 'missing-column', statementIndex: 1, referenceIndex: 0 }]);
		expect(JSON.parse(JSON.stringify({ links, diagnostics }))).toEqual({ links, diagnostics });
	}
	expect([mysql, postgres, sqlite].map((schema) => JSON.stringify(schema))).toEqual(originals);
});
