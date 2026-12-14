import { describe, expect, it } from 'vitest';
import { parsePostgres } from '../index';
import { buildPostgresSchema, parsePostgresSchema, resolvePostgresSchema } from './index';

describe('PostgreSQL schema metadata', () => {
	it('resolves explicit COMMENT ON history and member addresses across forward declarations', () => {
		const schema = parsePostgresSchema(
			`
			-- Ordinary lexer comment
			COMMENT ON TABLE thing IS 'first';
			COMMENT ON TABLE thing IS NULL;
			COMMENT ON COLUMN thing.id IS 'explicit column';
			COMMENT ON COLUMN derived.title IS 'CTAS alias';
			COMMENT ON COLUMN app.display.title IS 'view alias';
			COMMENT ON COLUMN thing.extra IS 'altered column';
			COMMENT ON CONSTRAINT id_pk ON thing IS 'column constraint';
			COMMENT ON CONSTRAINT amount_ck ON thing IS 'table constraint';
			COMMENT ON CONSTRAINT extra_ck ON thing IS 'added constraint';
			COMMENT ON CONSTRAINT extra_uk ON thing IS 'added column constraint';
			COMMENT ON VIEW display IS 'view';
			COMMENT ON INDEX ix IS 'index';
			CREATE TABLE thing (id int CONSTRAINT id_pk PRIMARY KEY, CONSTRAINT amount_ck CHECK (id > 0));
			CREATE TABLE derived (title) AS SELECT 1 AS original;
			CREATE VIEW display (title) AS SELECT 1 AS original;
			ALTER TABLE thing ADD COLUMN extra int CONSTRAINT extra_uk UNIQUE, ADD CONSTRAINT extra_ck CHECK (extra > 0);
			CREATE INDEX ix ON thing (id);
		`,
			{ defaultSchema: 'app' },
		);
		const result = resolvePostgresSchema(schema);
		const table = { schema: 'app', name: 'thing', kind: 'table' };
		const view = { schema: 'app', name: 'display', kind: 'view' };
		expect(result.comments).toStrictEqual(
			[
				['first', table],
				[null, table],
				['explicit column', { ...table, member: { kind: 'column', name: 'id' } }],
				['CTAS alias', { ...table, name: 'derived', member: { kind: 'column', name: 'title', aliasIndex: 0 } }],
				['view alias', { ...view, member: { kind: 'column', name: 'title', aliasIndex: 0 } }],
				[
					'altered column',
					{ ...table, member: { kind: 'column', name: 'extra', alter: { statementIndex: 15, actionIndex: 0 } } },
				],
				['column constraint', { ...table, member: { kind: 'constraint', name: 'id_pk' } }],
				['table constraint', { ...table, member: { kind: 'constraint', name: 'amount_ck' } }],
				[
					'added constraint',
					{ ...table, member: { kind: 'constraint', name: 'extra_ck', alter: { statementIndex: 15, actionIndex: 1 } } },
				],
				[
					'added column constraint',
					{ ...table, member: { kind: 'constraint', name: 'extra_uk', alter: { statementIndex: 15, actionIndex: 0 } } },
				],
				['view', view],
				['index', { schema: 'app', name: 'ix', kind: 'index' }],
			].map(([value, target], statementIndex) => ({ value, target, statementIndex, referenceIndex: 0 })),
		);
		expect(result.diagnostics).toEqual([]);
		expect(JSON.parse(JSON.stringify(result))).toStrictEqual(result);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(result);
	});

	it('preserves key origins, term and INCLUDE order, explicit nulls policy and partial indexes', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(`
			CREATE UNIQUE INDEX special ON t (a, (a + b), b) INCLUDE (payload) NULLS NOT DISTINCT WHERE a > 10;
			CREATE TABLE t (
				a int CONSTRAINT pk PRIMARY KEY,
				b int UNIQUE NULLS DISTINCT,
				payload int,
				CONSTRAINT pair UNIQUE NULLS NOT DISTINCT (b, a) INCLUDE (payload)
			);
			ALTER TABLE t ADD COLUMN later int UNIQUE, ADD CONSTRAINT more UNIQUE (b, later) INCLUDE (a);
			CREATE UNIQUE INDEX ON t (later, a);
			CREATE TABLE derived (x) AS SELECT 1;
			CREATE UNIQUE INDEX ON derived (x);
		`),
		);
		const target = { kind: 'table', name: 't' };
		const ref = (requested: string) => ({ requested, column: requested });
		const term = (requested: string) => ({ ...ref(requested), kind: 'column' });
		const later = { ...term('later'), alter: { statementIndex: 2, actionIndex: 0 } };
		expect(result.keys).toStrictEqual([
			{
				kind: 'unique',
				statementIndex: 0,
				referenceIndex: 0,
				target,
				origin: { kind: 'unique-index' },
				name: 'special',
				terms: [term('a'), { kind: 'expression', index: 1 }, term('b')],
				include: [ref('payload')],
				nulls: 'NOT DISTINCT',
				partial: true,
			},
			{
				kind: 'primary-key',
				statementIndex: 1,
				referenceIndex: 0,
				target,
				origin: { kind: 'create-table-column', elementIndex: 0, constraintIndex: 0 },
				name: 'pk',
				terms: [term('a')],
			},
			{
				kind: 'unique',
				statementIndex: 1,
				referenceIndex: 0,
				target,
				origin: { kind: 'create-table-column', elementIndex: 1, constraintIndex: 0 },
				terms: [term('b')],
				nulls: 'DISTINCT',
			},
			{
				kind: 'unique',
				statementIndex: 1,
				referenceIndex: 1,
				target,
				origin: { kind: 'create-table-constraint', elementIndex: 3 },
				name: 'pair',
				terms: [term('b'), term('a')],
				include: [ref('payload')],
				nulls: 'NOT DISTINCT',
			},
			{
				kind: 'unique',
				statementIndex: 2,
				referenceIndex: 0,
				target,
				origin: { kind: 'alter-table-column', actionIndex: 0, constraintIndex: 0 },
				terms: [later],
			},
			{
				kind: 'unique',
				statementIndex: 2,
				referenceIndex: 1,
				target,
				origin: { kind: 'alter-table-constraint', actionIndex: 1 },
				name: 'more',
				terms: [term('b'), later],
				include: [ref('a')],
			},
			{
				kind: 'unique',
				statementIndex: 3,
				referenceIndex: 0,
				target,
				origin: { kind: 'unique-index' },
				terms: [later, term('a')],
			},
			{
				kind: 'unique',
				statementIndex: 5,
				referenceIndex: 0,
				target: { kind: 'table', name: 'derived' },
				origin: { kind: 'unique-index' },
				terms: [{ ...term('x'), aliasIndex: 0 }],
			},
		]);
		expect(result.links[1]?.columns).toEqual([{ requested: 'later' }, ref('a')]);
		expect(result.diagnostics.map(({ kind, code, statementIndex }) => [kind, code, statementIndex])).toEqual([
			['index', 'missing-column', 3],
		]);
	});

	it('reports incomplete or ambiguous targets in source order and preserves confirmed key terms', () => {
		const schema = parsePostgresSchema(`
			COMMENT ON TABLE display IS 'wrong object kind';
			COMMENT ON VIEW repeated IS 'wrong object kind';
			COMMENT ON TABLE repeated IS 'ambiguous table';
			COMMENT ON COLUMN shape.dup IS 'ambiguous column';
			COMMENT ON COLUMN derived.inferred IS 'unknown CTAS column';
			COMMENT ON COLUMN display.inferred IS 'unknown view column';
			COMMENT ON CONSTRAINT repeat ON shape IS 'ambiguous constraint';
			COMMENT ON CONSTRAINT shape_id_key ON shape IS 'generated name not resolved';
			COMMENT ON CONSTRAINT missing ON display IS 'wrong object kind';
			CREATE TABLE repeated (id int UNIQUE);
			CREATE TABLE repeated (name int, PRIMARY KEY (id, name));
			CREATE VIEW display AS SELECT 1 AS inferred;
			CREATE TABLE derived AS SELECT 1 AS inferred;
			CREATE TABLE shape (id int UNIQUE, dup int, CONSTRAINT repeat CHECK (id > 0), other int REFERENCES missing);
			ALTER TABLE shape ADD COLUMN dup int, ADD CONSTRAINT repeat CHECK (id < 100);
			CREATE UNIQUE INDEX ON shape (id, dup) INCLUDE (missing);
			ALTER TABLE repeated ADD UNIQUE (missing);
			ALTER TABLE shape ADD COLUMN late int REFERENCES missing UNIQUE, ADD PRIMARY KEY (absent);
		`);
		const result = resolvePostgresSchema(schema);
		expect(result.comments).toEqual([]);
		expect(result.keys.map(({ statementIndex, target, terms }) => [statementIndex, target, terms])).toStrictEqual([
			[9, { kind: 'table', name: 'repeated', definitionIndex: 0 }, [{ kind: 'column', requested: 'id', column: 'id' }]],
			[
				10,
				{ kind: 'table', name: 'repeated', definitionIndex: 1 },
				[
					{ kind: 'column', requested: 'id' },
					{ kind: 'column', requested: 'name', column: 'name' },
				],
			],
			[13, { kind: 'table', name: 'shape' }, [{ kind: 'column', requested: 'id', column: 'id' }]],
			[
				15,
				{ kind: 'table', name: 'shape' },
				[
					{ kind: 'column', requested: 'id', column: 'id' },
					{ kind: 'column', requested: 'dup' },
				],
			],
			[
				17,
				{ kind: 'table', name: 'shape' },
				[{ kind: 'column', requested: 'late', column: 'late', alter: { statementIndex: 17, actionIndex: 0 } }],
			],
			[17, { kind: 'table', name: 'shape' }, [{ kind: 'column', requested: 'absent' }]],
		]);
		expect(result.keys[3]?.include).toStrictEqual([{ requested: 'missing' }]);
		expect(
			result.diagnostics.map(({ kind, code, statementIndex, referenceIndex }) => [
				kind,
				code,
				statementIndex,
				referenceIndex,
			]),
		).toEqual([
			['comment', 'missing-table', 0, 0],
			['comment', 'ambiguous-object', 1, 0],
			['comment', 'ambiguous-table', 2, 0],
			['comment', 'ambiguous-column', 3, 0],
			['comment', 'incomplete-columns', 4, 0],
			['comment', 'incomplete-columns', 5, 0],
			['comment', 'ambiguous-constraint', 6, 0],
			['comment', 'incomplete-constraints', 7, 0],
			['comment', 'missing-table', 8, 0],
			['primary-key', 'missing-column', 10, 0],
			['foreign-key', 'missing-table', 13, 0],
			['index', 'missing-column', 15, 0],
			['unique', 'ambiguous-column', 15, 0],
			['unique', 'missing-column', 15, 0],
			['unique', 'ambiguous-table', 16, 0],
			['foreign-key', 'missing-table', 17, 0],
			['primary-key', 'missing-column', 17, 0],
		]);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(result);
	});

	it('resolves other explicitly declared object kinds and reports contextual namespace limits', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(
				`
			COMMENT ON SCHEMA app IS 'namespace';
			COMMENT ON EXTENSION hstore IS 'extension';
			COMMENT ON TYPE db.app.color IS 'type';
			COMMENT ON SEQUENCE app.counter IS 'sequence';
			COMMENT ON TRIGGER watch ON app.thing IS 'trigger';
			COMMENT ON FUNCTION app.f(text) IS 'unsupported';
			COMMENT ON COLUMN foreign_db.app.thing.id IS 'wrong database';
			COMMENT ON TABLE thing IS 'potential temp table';
			COMMENT ON INDEX ix IS 'potential temp index';
			COMMENT ON SEQUENCE counter IS 'potential temp sequence';
			COMMENT ON COLUMN pg_temp.thing.id IS 'explicit temp target';
			COMMENT ON INDEX pg_temp.ix IS 'explicit temp index';
			CREATE SCHEMA app;
			CREATE EXTENSION hstore;
			CREATE TYPE app.color AS ENUM ('red');
			CREATE SEQUENCE app.counter;
			CREATE TEMP SEQUENCE counter;
			CREATE TABLE app.thing (id int);
			CREATE TEMP TABLE thing (id int);
			CREATE INDEX ix ON app.thing (id);
			CREATE INDEX ix ON pg_temp.thing (id);
			CREATE TRIGGER watch BEFORE INSERT ON app.thing FOR EACH ROW EXECUTE FUNCTION f();
		`,
				{ database: 'db', defaultSchema: 'app' },
			),
		);
		expect(result.comments.map(({ statementIndex, target }) => [statementIndex, target])).toStrictEqual([
			[0, { kind: 'schema', name: 'app' }],
			[1, { kind: 'extension', name: 'hstore' }],
			[2, { kind: 'type', schema: 'app', name: 'color' }],
			[3, { kind: 'sequence', schema: 'app', name: 'counter' }],
			[4, { kind: 'table', schema: 'app', name: 'thing', member: { kind: 'trigger', name: 'watch' } }],
			[10, { kind: 'table', schema: 'pg_temp', name: 'thing', member: { kind: 'column', name: 'id' } }],
			[11, { kind: 'index', schema: 'pg_temp', name: 'ix' }],
		]);
		expect(result.diagnostics.map(({ code, statementIndex }) => [code, statementIndex])).toEqual([
			['unsupported-comment-target', 5],
			['unresolved-namespace', 6],
			['unresolved-namespace', 7],
			['unresolved-namespace', 8],
			['unresolved-namespace', 9],
		]);
	});

	it.each([
		['sequence', 'CREATE TEMP SEQUENCE t;'],
		['index', 'CREATE TEMP TABLE temp_owner (id int); CREATE INDEX t ON pg_temp.temp_owner (id);'],
	])('does not bind comments to declarations left unplaced by a temporary %s', (_kind, temporaryDdl) => {
		const schema = parsePostgresSchema(
			`
			COMMENT ON INDEX app.ix IS 'unqualified index owner';
			COMMENT ON TRIGGER tr ON app.t IS 'unqualified trigger owner';
			COMMENT ON INDEX app.qualified_ix IS 'qualified index owner';
			COMMENT ON TRIGGER qualified_tr ON app.t IS 'qualified trigger owner';
			COMMENT ON INDEX app.external_ix IS 'owner outside the script';
			CREATE TABLE app.t (id int);
			CREATE INDEX ix ON t (id);
			CREATE TRIGGER tr BEFORE INSERT ON t FOR EACH ROW EXECUTE FUNCTION f();
			CREATE INDEX qualified_ix ON app.t (id);
			CREATE TRIGGER qualified_tr BEFORE INSERT ON app.t FOR EACH ROW EXECUTE FUNCTION f();
			CREATE INDEX external_ix ON app.external_table (id);
			${temporaryDdl}
			`,
			{ defaultSchema: 'app' },
		);
		expect(schema.unresolved.map(({ statement, reason }) => [statement.type, reason])).toEqual([
			['CreateIndex', expect.stringMatching(/temporary declaration/)],
			['CreateTrigger', expect.stringMatching(/temporary declaration/)],
		]);
		const result = resolvePostgresSchema(schema);
		expect(result.comments.map(({ statementIndex, target }) => [statementIndex, target])).toStrictEqual([
			[2, { kind: 'index', schema: 'app', name: 'qualified_ix' }],
			[3, { kind: 'table', schema: 'app', name: 't', member: { kind: 'trigger', name: 'qualified_tr' } }],
			[4, { kind: 'index', schema: 'app', name: 'external_ix' }],
		]);
		expect(
			result.diagnostics.map(({ kind, code, statementIndex, target }) => [kind, code, statementIndex, target]),
		).toEqual([
			['comment', 'missing-object', 0, ['app', 'ix']],
			['comment', 'missing-object', 1, ['app', 't', 'tr']],
			['index', 'unresolved-namespace', 6, ['t']],
			['index', 'missing-table', 10, ['app', 'external_table']],
		]);
		expect(resolvePostgresSchema(JSON.parse(JSON.stringify(schema)))).toStrictEqual(result);
	});

	it('accounts for row types when binding enum comments', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(
				`
				COMMENT ON TYPE table_row IS 'shadowed by temporary table';
				COMMENT ON TYPE view_row IS 'shadowed by temporary view';
				COMMENT ON TYPE app.table_row IS 'qualified enum';
				COMMENT ON TYPE app.view_row IS 'qualified enum';
				COMMENT ON TYPE app.collision IS 'enum and row type';
				COMMENT ON TYPE pg_temp.table_row IS 'implicit row type';
				COMMENT ON TYPE sequence_name IS 'enum alongside temporary sequence';
				CREATE TYPE app.table_row AS ENUM ('a');
				CREATE TYPE app.view_row AS ENUM ('a');
				CREATE TYPE app.collision AS ENUM ('a');
				CREATE TYPE app.sequence_name AS ENUM ('a');
				CREATE TEMP TABLE table_row (id int);
				CREATE TEMP VIEW view_row AS SELECT 1;
				CREATE VIEW app.collision AS SELECT 1;
				CREATE TEMP SEQUENCE sequence_name;
				`,
				{ defaultSchema: 'app' },
			),
		);
		expect(result.comments.map(({ statementIndex, target }) => [statementIndex, target])).toStrictEqual([
			[2, { kind: 'type', schema: 'app', name: 'table_row' }],
			[3, { kind: 'type', schema: 'app', name: 'view_row' }],
			[6, { kind: 'type', schema: 'app', name: 'sequence_name' }],
		]);
		expect(
			result.diagnostics.map(({ statementIndex, referenceIndex, code }) => [statementIndex, referenceIndex, code]),
		).toEqual([
			[0, 0, 'unresolved-namespace'],
			[1, 0, 'unresolved-namespace'],
			[4, 0, 'ambiguous-object'],
			[5, 0, 'missing-object'],
		]);
	});

	it('preserves source occurrences and own properties after JSON round trips', () => {
		const [table] = parsePostgres('CREATE TABLE "__proto__".repeated ("__proto__" int PRIMARY KEY)');
		const schema = buildPostgresSchema([
			table!,
			table!,
			...parsePostgres(`
				COMMENT ON COLUMN "__proto__"."constructor"."__proto__" IS NULL;
				COMMENT ON COLUMN "__proto__"."constructor"."toString" IS 'not declared';
				COMMENT ON TABLE "toString"."__proto__" IS 'not declared';
				CREATE TABLE "__proto__"."constructor" ("__proto__" int, UNIQUE ("__proto__", "toString"));
			`),
		]);
		const before = JSON.stringify(schema);
		const result = resolvePostgresSchema(Object.freeze(schema));
		expect(JSON.stringify(schema)).toBe(before);
		expect(resolvePostgresSchema(JSON.parse(before))).toStrictEqual(result);
		expect(result.keys.map(({ target }) => target.definitionIndex)).toEqual([0, 1, undefined]);
		expect(result.comments[0]?.target).toStrictEqual({
			kind: 'table',
			schema: '__proto__',
			name: 'constructor',
			member: { kind: 'column', name: '__proto__' },
		});
		expect(result.keys[2]?.terms).toStrictEqual([
			{ kind: 'column', requested: '__proto__', column: '__proto__' },
			{ kind: 'column', requested: 'toString' },
		]);
		expect(result.diagnostics.map(({ kind, code, statementIndex }) => [kind, code, statementIndex])).toEqual([
			['comment', 'missing-column', 3],
			['comment', 'missing-table', 4],
			['unique', 'missing-column', 5],
		]);
	});

	it('diagnoses conflicting index names and declines contextual key references', () => {
		const result = resolvePostgresSchema(
			parsePostgresSchema(
				`
				COMMENT ON INDEX app.ix IS 'two declarations';
				COMMENT ON CONSTRAINT absent ON app.t IS 'undeclared constraint';
				CREATE UNIQUE INDEX ON t (id);
				ALTER TABLE foreign_db.app.t ADD UNIQUE (id);
				CREATE UNIQUE INDEX ON app.child (own, inherited);
				CREATE TABLE app.t (id int);
				CREATE TEMP TABLE t (temp_id int);
				CREATE INDEX ix ON app.t (id);
				CREATE INDEX ix ON app.child (own);
				CREATE TABLE app.child (own int) INHERITS (app.t);
				`,
				{ defaultSchema: 'app', database: 'db' },
			),
		);
		expect(result.comments).toEqual([]);
		expect(result.keys.map(({ statementIndex, terms }) => [statementIndex, terms])).toStrictEqual([
			[
				4,
				[
					{ kind: 'column', requested: 'own', column: 'own' },
					{ kind: 'column', requested: 'inherited' },
				],
			],
		]);
		expect(result.diagnostics.map(({ kind, code, statementIndex }) => [kind, code, statementIndex])).toEqual([
			['comment', 'ambiguous-object', 0],
			['comment', 'missing-constraint', 1],
			['index', 'unresolved-namespace', 2],
			['unique', 'unresolved-namespace', 2],
			['unique', 'unresolved-namespace', 3],
			['index', 'incomplete-columns', 4],
			['unique', 'incomplete-columns', 4],
		]);
	});
});
