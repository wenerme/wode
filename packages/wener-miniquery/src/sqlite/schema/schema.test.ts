import { expect, test } from 'vitest';
import { parseSqlite } from '../index';
import { buildSqliteSchema, parseSqliteSchema } from './index';

test('keeps native table flags, column constraints and declaration order', () => {
	const sql = `CREATE TABLE IF NOT EXISTS "Main".[Samples] (
		[ID] INTEGER PRIMARY KEY,
		parent INTEGER REFERENCES samples(id) ON DELETE SET NULL DEFERRABLE INITIALLY DEFERRED,
		label TEXT NOT NULL,
		size INTEGER GENERATED ALWAYS AS (length(label)) STORED,
		CONSTRAINT [label check] CHECK (size > 0),
		FOREIGN KEY (parent) REFERENCES samples(id)
	) WITHOUT ROWID, STRICT;
	CREATE TABLE main.samples (other TEXT);
	CREATE TABLE computed AS SELECT 42 AS "Answer";`;
	const schema = parseSqliteSchema(sql, { locations: true });
	const { main } = schema.databases;
	const table = main.tables.samples;
	const [definition, second] = table.definitions;
	expect(main.name).toEqual({ name: 'Main', quote: '"' });
	expect(table.name).toEqual({ name: 'Samples', quote: '[' });
	expect(definition.statement.ifNotExists).toBe(true);
	expect(definition.statement.temporary).toBeUndefined();
	expect(definition.statement.options).toEqual(['WITHOUT ROWID', 'STRICT']);
	expect(definition.statement.loc).toEqual({ start: 0, end: sql.indexOf(';') });
	expect(definition.statement).toBe(schema.statements[0]);
	expect(definition.columnOrder).toEqual(['ID', 'parent', 'label', 'size']);
	expect(definition.columnsComplete).toBe(true);
	expect(definition.columns.id).toBe(definition.statement.columns?.[0]);
	expect(definition.columns.parent.constraints[0]).toMatchObject({
		type: 'ColumnReferences',
		references: {
			clauses: [{ type: 'ForeignKeyOn', event: 'DELETE', action: 'SET NULL' }],
			deferral: { deferrable: true, initially: 'DEFERRED' },
		},
	});
	expect(definition.columns.size.constraints[0]).toMatchObject({ type: 'ColumnGenerated', storage: 'STORED' });
	expect(definition.statement.constraints?.map(({ type }) => type)).toEqual(['TableCheck', 'TableForeignKey']);
	expect(second.statement.ifNotExists).toBeUndefined();
	expect(second.statement.options).toBeUndefined();
	expect(Object.keys(second.columns)).toEqual(['other']);
	const computed = main.tables.computed.definitions[0];
	expect(Object.keys(computed.columns)).toEqual([]);
	expect(computed.columnOrder).toEqual([]);
	expect(computed.statement.query).toMatchObject({
		type: 'Select',
		targets: [{ alias: { name: 'Answer', quote: '"' } }],
	});
});

test('stores view aliases, index expressions and partial predicates in the owning database', () => {
	const schema = parseSqliteSchema(`CREATE TABLE main.logs (id INTEGER, label TEXT);
		CREATE TEMPORARY TABLE temp.LOGS (id INTEGER, label TEXT);
		CREATE TABLE [other.db].logs (id INTEGER, label TEXT);
		CREATE TEMP VIEW IF NOT EXISTS [Recent Logs] ([Display]) AS SELECT label AS "Displayed" FROM logs;
		CREATE VIEW temp.[Recent Logs] AS SELECT 1;
		CREATE UNIQUE INDEX IF NOT EXISTS by_label ON logs (lower(label) DESC, id ASC) WHERE label IS NOT NULL;
		CREATE INDEX main.by_label ON logs (label);
		CREATE INDEX [other.db].by_label ON logs (label);
		CREATE INDEX unknown_target ON absent (id);
		CREATE TABLE [other.db].external_only (id);
		CREATE INDEX unqualified_target ON external_only (id);`);
	const { main, temp } = schema.databases;
	expect(temp.tables.logs.definitions[0].statement.temporary).toBe(true);
	const view = temp.views['recent logs'];
	expect(view.definitions).toHaveLength(2);
	expect(view.definitions[0]).toMatchObject({
		temporary: true,
		ifNotExists: true,
		columns: [{ name: 'Display', quote: '[' }],
		query: { type: 'Select', targets: [{ alias: { name: 'Displayed', quote: '"' } }] },
	});
	expect(view.definitions[1].temporary).toBeUndefined();
	const index = temp.indexes.by_label.definitions[0];
	expect(index).toMatchObject({
		unique: true,
		ifNotExists: true,
		table: { name: 'logs' },
		columns: [{ direction: 'DESC' }, { direction: 'ASC' }],
	});
	expect(index.where).toBeDefined();
	expect(index).toBe(schema.statements[5]);
	expect(main.indexes.by_label.definitions[0].unique).toBeUndefined();
	expect(schema.databases['other.db'].indexes.by_label.definitions).toHaveLength(1);
	expect(main.tables.logs.indexes).toEqual([main.indexes.by_label.definitions[0]]);
	expect(temp.tables.logs.indexes).toEqual([index]);
	expect(main.indexes.unknown_target).toBeUndefined();
	expect(main.indexes.unqualified_target).toBeUndefined();
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual([schema.statements[8], schema.statements[10]]);
});

test('does not guess the database of an index after a drop changes name resolution', () => {
	const schema = parseSqliteSchema(`CREATE TABLE main.logs (id);
		CREATE TEMP TABLE logs (id);
		DROP TABLE temp.logs;
		CREATE INDEX ambiguous ON logs(id);
		CREATE INDEX main.explicit ON logs(id);`);
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual([schema.statements[3]]);
	expect(schema.databases.temp.indexes.ambiguous).toBeUndefined();
	expect(schema.databases.main.tables.logs.indexes).toEqual([schema.statements[4]]);
	expect(schema.databases.temp.tables.logs.definitions).toHaveLength(1);
});

test('a new declaration restores lookup evidence after rollback or drop', () => {
	const schema = parseSqliteSchema(`BEGIN;
		ROLLBACK;
		CREATE TEMP TABLE fresh(id);
		CREATE INDEX fresh_ix ON fresh(id);
		ALTER TABLE fresh ADD COLUMN extra;
		DROP TABLE temp.fresh;
		CREATE TEMP TABLE fresh(other);
		CREATE INDEX other_ix ON fresh(other);`);
	const { fresh } = schema.databases.temp.tables;
	expect(fresh.definitions.map(({ columnOrder }) => columnOrder)).toEqual([['id'], ['other']]);
	expect(fresh.indexes).toEqual([schema.statements[3], schema.statements[7]]);
	expect(fresh.alterations).toEqual([schema.statements[4]]);
	expect(schema.unresolved).toEqual([]);
});

test('a temporary rename destination can shadow a later main declaration', () => {
	const schema = parseSqliteSchema(`CREATE TEMP TABLE old(id);
		ALTER TABLE temp.old RENAME TO fresh;
		CREATE TABLE main.fresh(id);
		ALTER TABLE fresh ADD COLUMN extra;
		CREATE INDEX by_id ON fresh(id);
		ALTER TABLE main.fresh ADD COLUMN explicit;`);
	expect(schema.databases.temp.tables.fresh).toBeUndefined();
	expect(schema.databases.main.tables.fresh.alterations).toEqual([schema.statements[5]]);
	expect(schema.databases.main.indexes.by_id).toBeUndefined();
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual(schema.statements.slice(3, 5));
});

test('keeps dot components distinct and uses null-prototype dictionaries with ASCII-only keys', () => {
	const schema = parseSqliteSchema(`CREATE TABLE "a.b" ("__proto__", "constructor", "Ä", "ä", "ID", "id");
		CREATE TABLE a.b (x);
		CREATE TABLE "__proto__"."__proto__" (x);`);
	const { main } = schema.databases;
	const { columns, columnOrder } = main.tables['a.b'].definitions[0];
	expect(schema.databases.a.tables.b.name).toEqual({ name: 'b' });
	expect(schema.databases.__proto__.tables.__proto__.name).toEqual({ name: '__proto__', quote: '"' });
	for (const dictionary of [schema.databases, main.tables, main.views, main.indexes, columns]) {
		expect(Object.getPrototypeOf(dictionary)).toBeNull();
	}
	expect(Object.keys(columns)).toEqual(['__proto__', 'constructor', 'Ä', 'ä', 'id']);
	expect(columns.id.name).toEqual({ name: 'ID', quote: '"' });
	expect(columnOrder[5]).toBe('id');
	expect(JSON.parse(JSON.stringify(schema)).databases.main.tables['a.b'].definitions[0].columns.__proto__.type).toBe(
		'ColumnDefinition',
	);
});

test('logs DDL and context statements in order without replaying or mutating ASTs', () => {
	const statements = parseSqlite(`PRAGMA main.foreign_keys = ON;
		BEGIN;
		CREATE TABLE log (id);
		CREATE TEMP TABLE log (id);
		SAVEPOINT step;
		ALTER TABLE log ADD COLUMN label TEXT;
		ALTER TABLE main.log RENAME TO renamed;
		ALTER TABLE renamed DROP COLUMN id;
		ALTER TABLE [external].unknown ADD COLUMN another;
		DROP TABLE IF EXISTS temp.log;
		SELECT * FROM log;
		VALUES (1);
		SELECT 1 UNION SELECT 2;
		INSERT INTO log VALUES (1);
		UPDATE log SET id = 2;
		DELETE FROM log;
		EXPLAIN CREATE TABLE hidden(id);
		ROLLBACK TO step;
		RELEASE step;
		COMMIT;`);
	function deepFreeze(value: unknown): void {
		if (value && typeof value === 'object') {
			Object.freeze(value);
			for (const child of Object.values(value)) deepFreeze(child);
		}
	}
	deepFreeze(statements);
	const schema = buildSqliteSchema(statements);
	const { main, temp, external } = schema.databases;
	expect(schema.statements).toEqual([...statements.slice(0, 10), ...statements.slice(17)]);
	expect(temp.tables.log.alterations).toEqual([statements[5]]);
	expect(main.tables.log.alterations).toEqual([statements[6]]);
	expect(main.tables.renamed).toBeUndefined();
	expect(main.tables.hidden).toBeUndefined();
	expect(external.name).toEqual({ name: 'external', quote: '[' });
	expect(Object.keys(temp.tables.log.definitions[0].columns)).toEqual(['id']);
	expect(external.tables.unknown.alterations).toEqual([statements[8]]);
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual([statements[7]]);
	expect(schema.unresolved.every(({ reason }) => reason.length > 0)).toBe(true);
});

test('retains declarations that have an unusable catalog address in the statement log', () => {
	const statements = parseSqlite('CREATE TEMP TABLE main.invalid (id); DROP TABLE log;');
	const drop = statements[1];
	if (drop.type !== 'Drop') throw new Error('Expected DROP');
	drop.name = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
	const schema = buildSqliteSchema(statements);
	expect(Object.keys(schema.databases.main.tables)).toEqual([]);
	expect(Object.keys(schema.databases.temp.tables)).toEqual([]);
	expect(schema.statements).toEqual(statements);
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual(statements);
});

test('does not bypass a temp view or infer an attached database for unqualified ALTER', () => {
	const schema = parseSqliteSchema(`CREATE TABLE sample (id);
		CREATE TEMP VIEW sample AS SELECT 1 AS id;
		CREATE INDEX unqualified ON sample(id);
		CREATE INDEX main.qualified ON sample(id);
		ALTER TABLE sample ADD COLUMN x;
		CREATE TABLE other.external (id);
		ALTER TABLE external ADD COLUMN x;
		ALTER TABLE other.external ADD COLUMN y;`);
	const { main, other, temp } = schema.databases;
	expect(Object.keys(main.indexes)).toEqual(['qualified']);
	expect(Object.keys(temp.indexes)).toEqual([]);
	expect(main.tables.sample.alterations).toEqual([]);
	expect(other.tables.external.alterations).toEqual([schema.statements[7]]);
	expect(schema.unresolved.map(({ statement }) => statement)).toEqual([
		schema.statements[2],
		schema.statements[4],
		schema.statements[6],
	]);
});
