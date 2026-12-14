import { describe, expect, it } from 'vitest';
import { parsePostgres } from '../index';
import { buildPostgresSchema, type PostgresSchema, parsePostgresSchema, resolvePostgresSchema } from './index';

describe('resolvePostgresSchema', () => {
	it('links forward declarations and numbers references in statement order', () => {
		const schema = parsePostgresSchema(`
			SELECT 1;
			CREATE TABLE app.child (
				own_id int CONSTRAINT child_single REFERENCES app.single,
				LIKE app.shape,
				a int, b int,
				CONSTRAINT child_pair FOREIGN KEY (a, b) REFERENCES app.pair
			) INHERITS (app.parent);
			ALTER TABLE app.child ADD COLUMN added int REFERENCES app.missing,
				ADD CONSTRAINT added_pair FOREIGN KEY (a, b) REFERENCES app.pair (first, second);
			CREATE INDEX child_ix ON app.child (own_id, (a + b), a) INCLUDE (b) WHERE own_id > 0;
			CREATE TABLE app.single (id int PRIMARY KEY);
			CREATE TABLE app.pair (first int, second int, PRIMARY KEY (second, first));
			CREATE TABLE app.parent (parent_id int);
			CREATE VIEW app.shape AS SELECT 1 AS id;
		`);
		const sourceTable = { schema: 'app', name: 'child' };
		const table = (name: string) => ({ schema: 'app', name, kind: 'table' });
		const columns = (...names: string[]) => names.map((name) => ({ requested: name, column: name }));
		const snapshot = JSON.stringify(schema);
		const { links, diagnostics } = resolvePostgresSchema(Object.freeze(schema));
		expect({ links, diagnostics }).toStrictEqual({
			links: [
				{
					kind: 'foreign-key',
					statementIndex: 0,
					referenceIndex: 0,
					name: 'child_single',
					sourceTable,
					sourceColumns: ['own_id'],
					target: table('single'),
					columns: columns('id'),
				},
				{
					kind: 'like',
					statementIndex: 0,
					referenceIndex: 1,
					sourceTable,
					target: { schema: 'app', name: 'shape', kind: 'view' },
				},
				{
					kind: 'foreign-key',
					statementIndex: 0,
					referenceIndex: 2,
					name: 'child_pair',
					sourceTable,
					sourceColumns: ['a', 'b'],
					target: table('pair'),
					columns: columns('second', 'first'),
				},
				{ kind: 'inherits', statementIndex: 0, referenceIndex: 3, sourceTable, target: table('parent') },
				{
					kind: 'foreign-key',
					statementIndex: 1,
					referenceIndex: 1,
					name: 'added_pair',
					sourceTable,
					sourceColumns: ['a', 'b'],
					target: table('pair'),
					columns: columns('first', 'second'),
				},
				{
					kind: 'index',
					statementIndex: 2,
					referenceIndex: 0,
					name: 'child_ix',
					target: table('child'),
					columns: columns('own_id', 'a', 'b'),
				},
			],
			diagnostics: [
				{
					kind: 'foreign-key',
					statementIndex: 1,
					referenceIndex: 0,
					code: 'missing-table',
					target: ['app', 'missing'],
					message: expect.any(String),
				},
			],
		});
		expect(JSON.stringify(schema)).toBe(snapshot);
	});

	it('keeps matched links and requested column slots when a column cannot be resolved', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(`
				CREATE TABLE target (id int, dup int, dup int, last int);
				CREATE TABLE child (x int, y int, z int, w int, FOREIGN KEY (x, y, z, w) REFERENCES target (id, missing, dup, last));
				CREATE TABLE partial (LIKE target, id int) INHERITS (target);
				CREATE INDEX ON partial (id, dup) INCLUDE (late);
				ALTER TABLE partial ADD COLUMN late int;
				CREATE TABLE derived (alias) AS SELECT 1 AS original, 2 AS another;
				CREATE INDEX derived_ix ON derived (alias) INCLUDE (another);
			`),
		);
		expect(result.links.map(({ columns }) => columns)).toStrictEqual([
			[
				{ requested: 'id', column: 'id' },
				{ requested: 'missing' },
				{ requested: 'dup' },
				{ requested: 'last', column: 'last' },
			],
			undefined,
			undefined,
			[{ requested: 'id', column: 'id' }, { requested: 'dup' }, { requested: 'late' }],
			[{ requested: 'alias', column: 'alias', aliasIndex: 0 }, { requested: 'another' }],
		]);
		expect(
			result.diagnostics.map(({ kind, code, statementIndex, referenceIndex, column }) => [
				kind,
				code,
				statementIndex,
				referenceIndex,
				column,
			]),
		).toEqual([
			['foreign-key', 'missing-column', 1, 0, 'missing'],
			['foreign-key', 'ambiguous-column', 1, 0, 'dup'],
			['index', 'incomplete-columns', 3, 0, 'dup'],
			['index', 'incomplete-columns', 3, 0, 'late'],
			['index', 'incomplete-columns', 6, 0, 'another'],
		]);
	});

	it('uses explicit CREATE TABLE AS alias positions and diagnoses duplicate aliases', () => {
		const schema = parsePostgresSchema(`
			CREATE TABLE derived (dup, dup, "__proto__") AS SELECT 1, 2, 3;
			CREATE INDEX ON derived (dup, "__proto__");
		`);
		const result = resolvePostgresSchema(schema);
		expect(result.links[0]?.columns).toStrictEqual([
			{ requested: 'dup' },
			{ requested: '__proto__', column: '__proto__', aliasIndex: 2 },
		]);
		expect(result.diagnostics).toStrictEqual([
			{
				kind: 'index',
				statementIndex: 1,
				referenceIndex: 0,
				code: 'ambiguous-column',
				target: ['derived'],
				column: 'dup',
				message: expect.any(String),
			},
		]);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(result);
	});

	it('requires a unique CREATE declaration and a unique explicit primary key', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(`
				CREATE TABLE repeated (id int PRIMARY KEY);
				CREATE TABLE IF NOT EXISTS repeated (id int PRIMARY KEY);
				CREATE TABLE no_key (id int UNIQUE);
				ALTER TABLE no_key ADD PRIMARY KEY (id);
				CREATE TABLE multiple_keys (id int PRIMARY KEY, other int, PRIMARY KEY (other));
				CREATE TABLE partial_key (LIKE no_key, PRIMARY KEY (id));
				ALTER TABLE child ADD COLUMN r int REFERENCES repeated,
					ADD COLUMN n int REFERENCES no_key,
					ADD COLUMN m int REFERENCES multiple_keys,
					ADD COLUMN p int CONSTRAINT partial_ref REFERENCES partial_key;
			`),
		);
		expect(
			result.links.map(({ referenceIndex, sourceTable, sourceColumns, target, columns }) => [
				referenceIndex,
				sourceTable,
				sourceColumns,
				target,
				columns,
			]),
		).toEqual([
			[0, { name: 'partial_key' }, undefined, { name: 'no_key', kind: 'table' }, undefined],
			[1, { name: 'child' }, ['n'], { name: 'no_key', kind: 'table' }, undefined],
			[2, { name: 'child' }, ['m'], { name: 'multiple_keys', kind: 'table' }, undefined],
			[3, { name: 'child' }, ['p'], { name: 'partial_key', kind: 'table' }, [{ requested: 'id' }]],
		]);
		expect(result.links[3]?.name).toBe('partial_ref');
		expect(
			result.diagnostics
				.filter(({ kind }) => kind === 'foreign-key')
				.map(({ code, referenceIndex }) => [code, referenceIndex]),
		).toEqual([
			['ambiguous-table', 0],
			['implicit-primary-key', 1],
			['implicit-primary-key', 2],
			['incomplete-columns', 3],
		]);
	});

	it('uses the recorded namespace without inferring it from source or contextual SQL', () => {
		const sql = `
			SET search_path TO app;
			CREATE TABLE app.target (id int PRIMARY KEY);
			CREATE TABLE app.child (a int REFERENCES target, b int REFERENCES db.app.target, c int REFERENCES other.app.target);
			CREATE INDEX ON absent (id);
		`;
		const noDefault = parsePostgresSchema(sql, { database: 'db' });
		expect(Object.hasOwn(noDefault, 'defaultSchema')).toBe(false);
		expect(resolvePostgresSchema(noDefault).links.map(({ referenceIndex }) => referenceIndex)).toEqual([1]);
		const schema: PostgresSchema = JSON.parse(
			JSON.stringify(parsePostgresSchema(sql, { database: 'db', defaultSchema: 'app' })),
		);
		expect(schema.defaultSchema).toBe('app');
		const { links, diagnostics } = resolvePostgresSchema(schema);
		expect(links.map(({ referenceIndex, target }) => [referenceIndex, target])).toEqual([
			[0, { schema: 'app', name: 'target', kind: 'table' }],
			[1, { schema: 'app', name: 'target', kind: 'table' }],
		]);
		expect(diagnostics.map(({ code, target }) => [code, target])).toEqual([
			['unresolved-namespace', ['other', 'app', 'target']],
			['missing-table', ['absent']],
		]);
	});

	it('diagnoses potential temporary shadowing while allowing explicit lookup', () => {
		const sql = `
			CREATE TABLE t (id int PRIMARY KEY);
			CREATE TEMP TABLE t (temp_id int PRIMARY KEY);
			CREATE TEMP VIEW hidden AS SELECT 1;
			CREATE TEMP TABLE child (id int REFERENCES pg_temp.t, LIKE hidden);
			ALTER TABLE t ADD COLUMN ref int REFERENCES app.t;
			CREATE INDEX ON t (id);
			CREATE INDEX ON pg_temp.t (temp_id);
		`;
		const { links, diagnostics } = resolvePostgresSchema(parsePostgresSchema(sql, { defaultSchema: 'app' }));
		expect(links).toMatchObject([
			{ statementIndex: 3, sourceTable: { schema: 'pg_temp', name: 'child' }, columns: [{ column: 'temp_id' }] },
			{ statementIndex: 4, target: { schema: 'app', name: 't', kind: 'table' }, columns: [{ column: 'id' }] },
			{ statementIndex: 6, target: { schema: 'pg_temp', name: 't', kind: 'table' } },
		]);
		expect(links[1]).not.toHaveProperty('sourceTable');
		expect(
			diagnostics.map(({ code, statementIndex, referenceIndex }) => [code, statementIndex, referenceIndex]),
		).toEqual([
			['unresolved-namespace', 3, 1],
			['unresolved-namespace', 4, 0],
			['unresolved-namespace', 5, 0],
		]);
	});

	it('reports the original source name for each FK even if its target is missing', () => {
		const { links, diagnostics } = resolvePostgresSchema(
			parsePostgresSchema(
				`CREATE TABLE known (id int PRIMARY KEY);
				ALTER TABLE other.app.child ADD COLUMN x int REFERENCES known, ADD COLUMN y int REFERENCES absent;`,
				{ database: 'db' },
			),
		);
		const location = { kind: 'foreign-key', statementIndex: 1 };
		expect(links).toStrictEqual([
			{
				...location,
				referenceIndex: 0,
				sourceColumns: ['x'],
				target: { name: 'known', kind: 'table' },
				columns: [{ requested: 'id', column: 'id' }],
			},
		]);
		const sourceDiagnostic = {
			...location,
			code: 'unresolved-namespace',
			source: ['other', 'app', 'child'],
			message: expect.stringMatching(/Source table/),
		};
		expect(diagnostics).toStrictEqual([
			{ ...sourceDiagnostic, referenceIndex: 0 },
			{ ...sourceDiagnostic, referenceIndex: 1 },
			{ ...location, referenceIndex: 1, code: 'missing-table', target: ['absent'], message: expect.any(String) },
		]);
	});

	it('selects views only for LIKE and leaves ambiguous names unresolved', () => {
		const { links, diagnostics } = resolvePostgresSchema(
			parsePostgresSchema(`
				CREATE TABLE child (LIKE v, LIKE dup_view, LIKE same_name, id int REFERENCES v (id)) INHERITS (v);
				CREATE INDEX ON v (id);
				CREATE VIEW v AS SELECT 1 AS id;
				CREATE VIEW dup_view AS SELECT 1 AS id;
				CREATE OR REPLACE VIEW dup_view AS SELECT 2 AS id;
				CREATE TABLE same_name (id int);
				CREATE VIEW same_name AS SELECT 1 AS id;
			`),
		);
		expect(links).toStrictEqual([
			{
				statementIndex: 0,
				referenceIndex: 0,
				kind: 'like',
				sourceTable: { name: 'child' },
				target: { name: 'v', kind: 'view' },
			},
		]);
		expect(diagnostics.map(({ kind, code }) => [kind, code])).toEqual([
			['like', 'ambiguous-table'],
			['like', 'ambiguous-table'],
			['foreign-key', 'missing-table'],
			['inherits', 'missing-table'],
			['index', 'missing-table'],
		]);
	});

	it('keeps occurrence indices and looks up only own properties after JSON serialization', () => {
		const [index] = parsePostgres('CREATE INDEX ON "__proto__"."constructor" ("__proto__", "toString")');
		const schema = buildPostgresSchema([
			index!,
			...parsePostgres(`
				CREATE TABLE "__proto__"."constructor" ("__proto__" int);
				CREATE TABLE plain (id int REFERENCES "constructor"."toString" (id));
				CREATE TABLE other (id int REFERENCES "__proto__"."toString" (id));
				CREATE INDEX ON "__proto__"."constructor" (("__proto__" + 1));
			`),
			index!,
		]);
		const result = resolvePostgresSchema(schema);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(result);
		expect(result.links.map(({ statementIndex, columns }) => [statementIndex, columns])).toStrictEqual([
			[0, [{ requested: '__proto__', column: '__proto__' }, { requested: 'toString' }]],
			[4, []],
			[5, [{ requested: '__proto__', column: '__proto__' }, { requested: 'toString' }]],
		]);
		expect(result.diagnostics.map(({ statementIndex, code }) => [statementIndex, code])).toEqual([
			[0, 'missing-column'],
			[2, 'missing-table'],
			[3, 'missing-table'],
			[5, 'missing-column'],
		]);
	});

	it('uses schema moves and drops as uncertainty, without invalidating earlier or unrelated bindings', () => {
		const { links, diagnostics } = resolvePostgresSchema(
			parsePostgresSchema(`
				CREATE TABLE src.t (id INT);
				CREATE INDEX before_move ON src.t (id);
				ALTER TABLE src.t SET SCHEMA archive;
				CREATE INDEX before_recreation ON archive.t (id);
				DROP TABLE archive.t;
				CREATE TABLE archive.t (id INT);
				CREATE INDEX after_recreation ON archive.t (id);
				CREATE INDEX after_move ON src.t (id);
				CREATE INDEX forward_index ON other.t (id);
				CREATE TABLE other.t (id INT);
			`),
		);
		expect(links.map(({ name }) => name)).toEqual(['before_move', 'after_recreation', 'forward_index']);
		expect(diagnostics.map(({ code, statementIndex }) => [code, statementIndex])).toEqual([
			['ambiguous-table', 3],
			['ambiguous-table', 7],
		]);
	});

	it('does not guess past a possible temporary rename or an unscoped name change', () => {
		const temp = resolvePostgresSchema(
			parsePostgresSchema(
				`
				CREATE TEMP TABLE shadow (id INT);
				ALTER TABLE pg_temp.shadow RENAME TO t;
				CREATE TABLE app.t (id INT);
				CREATE INDEX uncertain ON t (id);
				CREATE INDEX known ON app.t (id);
			`,
				{ defaultSchema: 'app' },
			),
		);
		expect(temp.links.map(({ name }) => name)).toEqual(['known']);
		expect(temp.diagnostics).toMatchObject([{ code: 'ambiguous-table', target: ['t'] }]);
		const unscoped = resolvePostgresSchema(
			parsePostgresSchema(`
				CREATE TABLE app.t (id INT);
				ALTER TABLE t RENAME TO elsewhere;
				CREATE INDEX uncertain ON app.t (id);
			`),
		);
		expect(unscoped.links).toEqual([]);
		expect(unscoped.diagnostics).toMatchObject([{ code: 'ambiguous-table', target: ['app', 't'] }]);
	});

	it('does not link old indexes to unqualified declarations across qualified DDL', () => {
		const schema = parsePostgresSchema(`
			CREATE TABLE app.a (id INT);
			ALTER TABLE app.a RENAME TO b;
			CREATE INDEX old_ix ON b (id);
			ALTER TABLE app.b RENAME TO c;
			CREATE TABLE b (id INT);
			CREATE INDEX new_ix ON b (id);
			CREATE TABLE app.dropped (id INT);
			CREATE INDEX before_drop ON dropped (id);
			DROP TABLE app.dropped;
			CREATE INDEX known_scope ON other.dropped (id);
			CREATE TABLE other.dropped (id INT);
			CREATE TABLE dropped (id INT);
			CREATE INDEX after_drop ON dropped (id);
		`);
		const result = resolvePostgresSchema(schema);
		expect(result.links.map(({ name, target }) => [name, target])).toEqual([
			['new_ix', { name: 'b', kind: 'table' }],
			['known_scope', { schema: 'other', name: 'dropped', kind: 'table' }],
			['after_drop', { name: 'dropped', kind: 'table' }],
		]);
		expect(result.diagnostics).toMatchObject([
			{ kind: 'index', statementIndex: 2, code: 'ambiguous-table', target: ['b'] },
			{ kind: 'index', statementIndex: 7, code: 'ambiguous-table', target: ['dropped'] },
		]);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)) as PostgresSchema)).toStrictEqual(result);
	});

	it('does not treat removing a possible temporary name as introducing a shadow', () => {
		const { links, diagnostics } = resolvePostgresSchema(
			parsePostgresSchema(
				`
				CREATE TABLE public.t (id INT);
				CREATE TEMP TABLE unrelated (id INT);
				DROP TABLE IF EXISTS pg_temp.t;
				CREATE INDEX ix ON t (id);
				CREATE INDEX ix_qualified ON public.t (id);
				ALTER TABLE t RENAME TO moved;
				ALTER TABLE moved RENAME TO retired;
				CREATE TABLE public.moved (id INT);
				CREATE INDEX new_ix ON moved (id);
			`,
				{ defaultSchema: 'public' },
			),
		);
		expect(links.map(({ name }) => name)).toEqual(['ix', 'ix_qualified', 'new_ix']);
		expect(diagnostics).toEqual([]);
	});
});
