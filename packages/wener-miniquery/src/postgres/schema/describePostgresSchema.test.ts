import { describePostgresSchema, parsePostgresSchema, resolvePostgresSchema } from '@wener/miniquery/postgres/schema';
import { expect, test } from 'vitest';

test('projects resolved comments and owned objects into a simple table description', () => {
	const schema = parsePostgresSchema(`
		CREATE SCHEMA app;
		CREATE TABLE app.users (
			id bigint CONSTRAINT users_pk PRIMARY KEY,
			tenant int,
			email text,
			CONSTRAINT users_email_key UNIQUE NULLS NOT DISTINCT (tenant, email)
		);
		COMMENT ON TABLE app.users IS 'User accounts';
		COMMENT ON COLUMN app.users.email IS 'Old comment';
		COMMENT ON COLUMN app.users.email IS NULL;
		COMMENT ON CONSTRAINT users_email_key ON app.users IS 'Scoped to a tenant';
		CREATE UNIQUE INDEX users_active_idx ON app.users (lower(email)) INCLUDE (id) WHERE email IS NOT NULL;
		COMMENT ON INDEX app.users_active_idx IS 'Active users';
		CREATE INDEX ON app.users (tenant);
		CREATE TRIGGER changed AFTER UPDATE ON app.users EXECUTE FUNCTION app.notify();
		COMMENT ON TRIGGER changed ON app.users IS 'Notify changes';
	`);
	const description = describePostgresSchema(schema);
	expect(description).toEqual({
		objects: [
			{ type: 'schema', name: 'app' },
			{
				type: 'table',
				schema: 'app',
				name: 'users',
				comment: 'User accounts',
				columnsComplete: true,
				columns: [
					{ name: 'id', dataType: 'BIGINT' },
					{ name: 'tenant', dataType: 'INT' },
					{ name: 'email', dataType: '"text"', comment: null },
				],
				children: [
					{ type: 'primary-key', name: 'users_pk', columns: ['id'] },
					{
						type: 'unique',
						name: 'users_email_key',
						columns: ['tenant', 'email'],
						nulls: 'NOT DISTINCT',
						comment: 'Scoped to a tenant',
					},
					{
						type: 'index',
						schema: 'app',
						name: 'users_active_idx',
						comment: 'Active users',
						terms: [{ expression: '"lower"("email")' }],
						include: ['id'],
						unique: true,
						partial: true,
					},
					{ type: 'index', terms: [{ column: 'tenant' }] },
					{ type: 'trigger', schema: 'app', name: 'changed', relation: 'users', comment: 'Notify changes' },
				],
			},
		],
		diagnostics: [],
	});
});

test('keeps index collation components and directions in the shared view', () => {
	const description = describePostgresSchema(
		parsePostgresSchema(`
			CREATE TABLE t (label text);
			CREATE INDEX ix ON t (label COLLATE "a.b" DESC, lower(label) COLLATE a.b ASC);
		`),
	);
	expect(description.objects[0]).toMatchObject({
		children: [
			{
				type: 'index',
				name: 'ix',
				terms: [
					{ column: 'label', collation: '"a.b"', direction: 'DESC' },
					{ expression: '"lower"("label")', collation: '"a"."b"', direction: 'ASC' },
				],
			},
		],
	});
});

test('does not attach an index, trigger, key or comment to a replacement with the same name', () => {
	const schema = parsePostgresSchema(`
		CREATE TABLE app.a (id INT);
		ALTER TABLE app.a RENAME TO b;
		CREATE UNIQUE INDEX old_ix ON app.b (id);
		CREATE TRIGGER old_tr AFTER UPDATE ON app.b EXECUTE FUNCTION f();
		COMMENT ON COLUMN app.b.id IS 'old value';
		ALTER TABLE app.b ADD CONSTRAINT old_key UNIQUE (id);
		ALTER TABLE app.b RENAME TO c;
		CREATE TABLE app.b (id INT);
		CREATE INDEX new_ix ON app.b (id);
	`);
	const resolution = resolvePostgresSchema(schema);
	const description = describePostgresSchema(schema, { resolution });
	expect(resolution.links.map(({ name }) => name)).toEqual(['new_ix']);
	expect(resolution.keys).toEqual([]);
	expect(resolution.comments).toEqual([]);
	expect(resolution.diagnostics.map(({ kind, code, statementIndex }) => [kind, code, statementIndex])).toEqual([
		['index', 'ambiguous-table', 2],
		['unique', 'ambiguous-table', 2],
		['comment', 'ambiguous-object', 4],
		['unique', 'ambiguous-table', 5],
	]);
	expect(description.objects).toMatchObject([
		{ type: 'table', name: 'a' },
		{ type: 'table', name: 'b', columns: [{ name: 'id' }], children: [{ type: 'index', name: 'new_ix' }] },
		{ type: 'trigger', name: 'old_tr', relation: 'b' },
		{ type: 'index', name: 'old_ix', unique: true, terms: [{ column: 'id' }] },
	]);
	expect(description.objects[1]).not.toHaveProperty(['columns', 0, 'comment']);
	expect(describePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(description);
});

test('preserves identifier boundaries, explicit context, and reused resolutions across JSON', () => {
	const schema = parsePostgresSchema(
		`
		CREATE TABLE "a.b".c ("id" int);
		CREATE TABLE a."b.c" ("id" int);
		CREATE TABLE "__proto__".constructor ("__proto__" int);
		COMMENT ON TABLE "a.b".c IS 'one';
		COMMENT ON TABLE a."b.c" IS 'two';
		COMMENT ON COLUMN "__proto__".constructor."__proto__" IS 'three';
		COMMENT ON TABLE absent IS 'unknown';
		CREATE TABLE local_only (id int);
	`,
		{ database: 'example' },
	);
	const resolution = resolvePostgresSchema(schema);
	const text = JSON.stringify(schema);
	const resolvedText = JSON.stringify(resolution);
	const description = describePostgresSchema(schema, { resolution });
	expect(description.database).toBe('example');
	expect(description.objects).toMatchObject([
		{ type: 'table', name: 'local_only', catalog: 'example' },
		{ type: 'table', schema: 'a.b', catalog: 'example', name: 'c', comment: 'one' },
		{ type: 'table', schema: 'a', catalog: 'example', name: 'b.c', comment: 'two' },
		{
			type: 'table',
			schema: '__proto__',
			catalog: 'example',
			name: 'constructor',
			columns: [{ name: '__proto__', comment: 'three' }],
		},
	]);
	expect(description.objects[0]?.schema).toBeUndefined();
	expect(description.diagnostics).toEqual(resolution.diagnostics);
	expect(description.diagnostics[0]?.target).not.toBe(resolution.diagnostics[0]?.target);
	expect(describePostgresSchema(JSON.parse(text), { resolution: JSON.parse(resolvedText) })).toEqual(description);
	expect(JSON.stringify(description)).toBe(JSON.stringify(JSON.parse(JSON.stringify(description))));
	expect(JSON.stringify(schema)).toBe(text);
	expect(JSON.stringify(resolution)).toBe(resolvedText);
	// The provided resolution is used, not silently recomputed.
	expect(
		describePostgresSchema(schema, { resolution: { ...resolution, comments: [] } }).objects[1]?.comment,
	).toBeUndefined();
});

test('does not invent columns from repeated, derived or changed declarations', () => {
	const description = describePostgresSchema(
		parsePostgresSchema(`
		CREATE TABLE parent (id INT);
		CREATE TABLE child (known INT, LIKE parent);
		CREATE TABLE copy (explicit) AS SELECT 1 AS computed, 2 AS hidden;
		CREATE TABLE repeat (old INT PRIMARY KEY);
		CREATE TABLE IF NOT EXISTS repeat (fresh INT UNIQUE);
		CREATE TABLE changed (declared INT);
		ALTER TABLE changed ADD COLUMN extra INT UNIQUE;
		ALTER TABLE changed DROP COLUMN declared;
		CREATE VIEW report (label) AS SELECT 1 AS a, 2 AS b;
		COMMENT ON COLUMN report.label IS 'Explicit name';
	`),
	);
	expect(description.objects).toMatchObject([
		{ type: 'table', name: 'parent', columnsComplete: true, columns: [{ name: 'id' }] },
		{ type: 'table', name: 'child', columnsComplete: false, columns: [{ name: 'known' }] },
		{ type: 'table', name: 'copy', columnsComplete: false, columns: [{ name: 'explicit' }] },
		{ type: 'table', name: 'repeat', columnsComplete: false, columns: [], definitionCount: 2 },
		{
			type: 'table',
			name: 'changed',
			columnsComplete: true,
			columns: [{ name: 'declared' }],
			children: [{ type: 'unique', columns: ['extra'] }],
		},
		{ type: 'view', name: 'report', columnsComplete: false, columns: [{ name: 'label', comment: 'Explicit name' }] },
	]);
	expect(description.objects[3]).not.toHaveProperty('children');
});

test('keeps standalone declarations but does not invent parents or follow foreign keys', () => {
	const description = describePostgresSchema(
		parsePostgresSchema(`
		CREATE TABLE a (id INT PRIMARY KEY, b_id INT REFERENCES b(id));
		CREATE TABLE b (id INT PRIMARY KEY, a_id INT REFERENCES a(id));
		CREATE INDEX ix ON elsewhere (id);
		CREATE UNIQUE INDEX ON elsewhere ((id + 1)) WHERE id > 0;
		CREATE TRIGGER tr AFTER UPDATE ON elsewhere EXECUTE FUNCTION notify();
		COMMENT ON TABLE uncreated IS 'no declaration';
		CREATE TYPE active AS ENUM ('open', 'closed');
		CREATE SEQUENCE ids;
		CREATE EXTENSION example;
		CREATE FUNCTION f() RETURNS int LANGUAGE sql AS $$ SELECT 1 $$;
	`),
	);
	expect(description.objects).toMatchObject([
		{ type: 'extension', name: 'example' },
		{ type: 'table', name: 'a', children: [{ type: 'primary-key', columns: ['id'] }] },
		{ type: 'table', name: 'b', children: [{ type: 'primary-key', columns: ['id'] }] },
		{ type: 'enum', name: 'active', values: ['open', 'closed'] },
		{ type: 'sequence', name: 'ids' },
		{ type: 'function', name: 'f' },
		{ type: 'trigger', name: 'tr', relation: 'elsewhere' },
		{ type: 'index', name: 'ix', terms: [{ column: 'id' }] },
		{ type: 'index', relation: 'elsewhere', unique: true, partial: true, terms: [{ expression: '("id" + 1)' }] },
	]);
	expect(description.objects.at(-1)).not.toHaveProperty('name');
	expect(description.diagnostics.map(({ code }) => code)).toEqual([
		'missing-table',
		'missing-table',
		'missing-table',
		'missing-table',
	]);
});

test('shows each unplaced index or trigger once, including after JSON serialization', () => {
	const schema = parsePostgresSchema(
		`
		CREATE TABLE app.shadow (id int);
		CREATE TEMP TABLE shadow (id int);
		CREATE INDEX unplaced_ix ON shadow (id);
		CREATE TRIGGER unplaced_tr AFTER UPDATE ON shadow EXECUTE FUNCTION f();
		CREATE TABLE app.collision (id int);
		CREATE VIEW app.collision AS SELECT 1 AS id;
		CREATE TRIGGER placed_tr AFTER UPDATE ON app.collision EXECUTE FUNCTION f();
	`,
		{ defaultSchema: 'app' },
	);
	const { objects, diagnostics } = describePostgresSchema(schema);
	const standalone = objects.filter(({ type }) => type === 'trigger' || type === 'index');
	expect(standalone).toHaveLength(3);
	expect(standalone).toEqual(
		expect.arrayContaining([
			{ type: 'index', name: 'unplaced_ix', terms: [{ column: 'id' }] },
			{ type: 'trigger', name: 'unplaced_tr', relation: 'shadow' },
			{ type: 'trigger', schema: 'app', name: 'placed_tr', relation: 'collision' },
		]),
	);
	expect(objects.every((object) => !('children' in object))).toBe(true);
	expect(diagnostics).toMatchObject([{ kind: 'index', code: 'unresolved-namespace', statementIndex: 2 }]);
	expect(describePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual({ objects, diagnostics });
});

test.each([
	['index', 'CREATE TEMP TABLE tmp (id int); CREATE INDEX data ON tmp (id);'],
	['sequence', 'CREATE TEMP SEQUENCE data;'],
	['column primary key', 'CREATE TEMP TABLE tmp (id int CONSTRAINT data PRIMARY KEY);'],
	['table unique key', 'CREATE TEMP TABLE tmp (id int, CONSTRAINT data UNIQUE (id));'],
	['altered table key', 'CREATE TEMP TABLE tmp (id int); ALTER TABLE pg_temp.tmp ADD CONSTRAINT data UNIQUE (id);'],
	['altered column key', 'CREATE TEMP TABLE tmp (id int); ALTER TABLE tmp ADD COLUMN n int CONSTRAINT data UNIQUE;'],
])('leaves ownership and comments unbound when a temporary %s can shadow a table', (_kind, ddl) => {
	const description = describePostgresSchema(
		parsePostgresSchema(
			`
		CREATE TABLE app.data (id INT);
		CREATE INDEX uncertain_ix ON data (id);
		CREATE TRIGGER uncertain_tr AFTER UPDATE ON data EXECUTE FUNCTION f();
		CREATE INDEX explicit_ix ON app.data (id);
		COMMENT ON TABLE app.data IS 'certain';
		COMMENT ON TABLE data IS 'not bound to app.data';
		${ddl}
	`,
			{ defaultSchema: 'app' },
		),
	);
	const table = description.objects.find((object) => object.type === 'table' && object.name === 'data');
	expect(table).toMatchObject({
		type: 'table',
		schema: 'app',
		comment: 'certain',
		children: [{ type: 'index', name: 'explicit_ix' }],
	});
	expect(description.objects).toEqual(
		expect.arrayContaining([
			{ type: 'index', name: 'uncertain_ix', terms: [{ column: 'id' }] },
			{ type: 'trigger', name: 'uncertain_tr', relation: 'data' },
		]),
	);
	expect(description.diagnostics.filter(({ target }) => target?.[0] === 'data')).toMatchObject([
		{ kind: 'index', code: 'unresolved-namespace', statementIndex: 1 },
		{ kind: 'comment', code: 'unresolved-namespace', statementIndex: 5 },
	]);
});
