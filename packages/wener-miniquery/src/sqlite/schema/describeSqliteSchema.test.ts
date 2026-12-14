import { describeSqliteSchema, parseSqliteSchema, resolveSqliteSchema } from '@wener/miniquery/sqlite/schema';
import { expect, test } from 'vitest';

test('uses SQLite source qualifiers without labeling unqualified declarations as main', () => {
	const catalog = parseSqliteSchema(`
		CREATE TABLE inferred (id INT);
		CREATE INDEX inferred_ix ON inferred (id);
		CREATE TABLE "Main".explicit (id INT);
		CREATE INDEX main.explicit_ix ON explicit (id);
		CREATE TEMP TABLE scratch (id INT);
		CREATE TEMP VIEW summary (alias) AS SELECT id FROM inferred;
		CREATE TABLE "file.db"."a.b" ("__proto__" INTEGER);
		CREATE INDEX "file.db"."on.a.b" ON "a.b" ("__proto__");
		CREATE TABLE "file.db.a".b (id);
	`);
	const { objects, diagnostics } = describeSqliteSchema(catalog);
	expect(diagnostics).toEqual([]);
	expect(objects).toMatchObject([
		{ name: 'inferred', children: [{ type: 'index', name: 'inferred_ix' }] },
		{ name: 'explicit', schema: 'Main', children: [{ type: 'index', name: 'explicit_ix', schema: 'main' }] },
		{ type: 'table', name: 'scratch', schema: 'temp' },
		{ type: 'view', name: 'summary', schema: 'temp', columns: [{ name: 'alias' }], columnsComplete: false },
		{
			name: 'a.b',
			schema: 'file.db',
			columns: [{ name: '__proto__', dataType: 'INTEGER' }],
			children: [{ type: 'index', name: 'on.a.b', schema: 'file.db' }],
		},
		{ name: 'b', schema: 'file.db.a', columns: [{ name: 'id' }], columnsComplete: true },
	]);
	expect(objects[0]).not.toHaveProperty('schema');
	expect(objects[0]).not.toHaveProperty(['children', 0, 'schema']);
	expect(objects.every((object) => !Object.hasOwn(object, 'catalog'))).toBe(true);
	expect(objects[5]).not.toHaveProperty(['columns', 0, 'dataType']);
});

test('uses resolved SQLite index ownership and keeps index expressions, partial keys and missing-column diagnostics', () => {
	const catalog = parseSqliteSchema(`
		CREATE INDEX early_ix ON people (id);
		CREATE TABLE people (
			id INTEGER CONSTRAINT pk PRIMARY KEY,
			label,
			email VARCHAR(80) UNIQUE,
			CONSTRAINT pair UNIQUE (id, label COLLATE nocase DESC)
		);
		CREATE UNIQUE INDEX derived ON people (lower(email), 'label' COLLATE NOCASE DESC) WHERE email IS NOT NULL;
		CREATE INDEX bad_term ON people (missing);
		CREATE TABLE output AS SELECT 1 AS result;
		ALTER TABLE people ADD COLUMN not_declared INT;
	`);
	const resolution = resolveSqliteSchema(catalog);
	const description = describeSqliteSchema(catalog, { resolution });
	expect(catalog.unresolved[0]?.statement.type).toBe('CreateIndex'); // Resolver can still establish a forward owner.
	expect(description.objects).toStrictEqual([
		{
			type: 'table',
			name: 'people',
			columns: [{ name: 'id', dataType: 'INTEGER' }, { name: 'label' }, { name: 'email', dataType: 'VARCHAR(80)' }],
			columnsComplete: true,
			children: [
				{ type: 'primary-key', name: 'pk', columns: ['id'] },
				{ type: 'unique', columns: ['email'] },
				{
					type: 'unique',
					name: 'pair',
					columns: ['id', 'label'],
					terms: [{ column: 'id' }, { column: 'label', collation: 'nocase', direction: 'DESC' }],
				},
				{ type: 'index', name: 'early_ix', terms: [{ column: 'id' }] },
				{
					type: 'index',
					name: 'derived',
					unique: true,
					partial: true,
					terms: [{ expression: 'lower(email)' }, { column: 'label', collation: 'NOCASE', direction: 'DESC' }],
				},
				{ type: 'index', name: 'bad_term', terms: [{ column: 'missing' }] },
			],
		},
		{ type: 'table', name: 'output', columns: [], columnsComplete: false },
	]);
	expect(description.diagnostics).toEqual(resolution.diagnostics);
	expect(description.diagnostics).toMatchObject([{ kind: 'index', code: 'missing-column', statementIndex: 3 }]);
	expect(description.diagnostics[0]?.target?.[0]).not.toBe(resolution.diagnostics[0]?.target?.[0]);
	expect(
		describeSqliteSchema(catalog, { resolution: { ...resolution, links: [] } }).objects.find(
			({ name }) => name === 'early_ix',
		),
	).toMatchObject({ type: 'index', relation: 'people' });
	expect(
		describeSqliteSchema(JSON.parse(JSON.stringify(catalog)), { resolution: JSON.parse(JSON.stringify(resolution)) }),
	).toStrictEqual(description);
});

test('describes a column index term with chained COLLATE using only the outermost collation', () => {
	const catalog = parseSqliteSchema(`
		CREATE TABLE t (label TEXT);
		CREATE INDEX ix ON t ((label COLLATE NOCASE) COLLATE RTRIM DESC);
	`);
	const { objects, diagnostics } = describeSqliteSchema(catalog);
	expect(diagnostics).toEqual([]);
	expect(objects).toStrictEqual([
		{
			type: 'table',
			name: 't',
			columns: [{ name: 'label', dataType: 'TEXT' }],
			columnsComplete: true,
			children: [{ type: 'index', name: 'ix', terms: [{ column: 'label', collation: 'RTRIM', direction: 'DESC' }] }],
		},
	]);
});

test('preserves unresolved SQLite indexes and repeated declarations without guessing an owner', () => {
	const catalog = parseSqliteSchema(`
		CREATE TABLE "__proto__" (id INT);
		CREATE INDEX dup ON "__proto__" (id);
		CREATE INDEX MAIN.DUP ON "__proto__" (id);
		CREATE TEMP VIEW "__proto__" AS SELECT 1;
		CREATE INDEX shadowed ON "__proto__" (id);
		CREATE INDEX "other.db".external_ix ON external (id);
		BEGIN;
		CREATE TABLE undone (id INT);
		ROLLBACK;
		CREATE INDEX after_rollback ON undone (id);
		CREATE TABLE repeat (first);
		CREATE TABLE main.repeat (second);
		CREATE TABLE duplicate_columns (Id INT, ID TEXT);
	`);
	const { objects, diagnostics } = describeSqliteSchema(catalog);
	const standalone = objects.filter(({ type }) => type === 'index');
	expect(standalone).toStrictEqual([
		{ type: 'index', name: 'dup', definitionCount: 2 },
		{ type: 'index', name: 'shadowed', relation: '__proto__', terms: [{ column: 'id' }] },
		{ type: 'index', name: 'external_ix', schema: 'other.db', relation: 'external', terms: [{ column: 'id' }] },
		{ type: 'index', name: 'after_rollback', relation: 'undone', terms: [{ column: 'id' }] },
	]);
	expect(objects.every((object) => object.type !== 'table' || !object.children)).toBe(true);
	expect(objects.find(({ name }) => name === 'repeat')).toStrictEqual({
		type: 'table',
		name: 'repeat',
		definitionCount: 2,
		columns: [],
		columnsComplete: false,
	});
	expect(objects.find(({ name }) => name === 'duplicate_columns')).toMatchObject({
		columns: [{ name: 'Id' }],
		columnsComplete: false,
	});
	expect(diagnostics.map(({ code }) => code)).toEqual([
		'unresolved-namespace',
		'missing-table',
		'unresolved-namespace',
	]);
});

test('groups SQLite indexes placed in the same database even when neither owner was linked', () => {
	const catalog = parseSqliteSchema(`
		CREATE TABLE t (id INT);
		CREATE INDEX ix ON t (id);
		DROP TABLE t;
		CREATE TABLE t (id INT);
		CREATE INDEX main.IX ON t (id DESC);
		CREATE TABLE "aux".t (id INT);
		CREATE INDEX "aux".ix ON t (id);
	`);
	const description = describeSqliteSchema(JSON.parse(JSON.stringify(catalog)));
	expect(description.objects).toStrictEqual([
		{ type: 'table', name: 't', definitionCount: 2, columns: [], columnsComplete: false },
		{
			type: 'table',
			name: 't',
			schema: 'aux',
			columns: [{ name: 'id', dataType: 'INT' }],
			columnsComplete: true,
			children: [{ type: 'index', name: 'ix', schema: 'aux', terms: [{ column: 'id' }] }],
		},
		{ type: 'index', name: 'ix', definitionCount: 2 },
	]);
	expect(description.diagnostics.map(({ code }) => code)).toEqual(['ambiguous-table', 'ambiguous-table']);
});
