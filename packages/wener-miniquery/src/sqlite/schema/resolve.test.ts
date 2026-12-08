import { expect, test } from 'vitest';
import { parseSqliteSchema, resolveSqliteSchema, type SqliteSchema } from './index';

test('links column and table foreign keys in declaration order within each source database', () => {
	const schema = parseSqliteSchema(`SELECT 1;
		CREATE TABLE Parent (id PRIMARY KEY);
		CREATE TEMP TABLE Parent (TempId PRIMARY KEY);
		CREATE TABLE [Aux.DB].Parent (First, Second, PRIMARY KEY (SECOND, First));
		CREATE TABLE [Aux.DB].[Child.Table] (
			A CONSTRAINT [column fk] REFERENCES PaReNt(FIRST),
			B REFERENCES [Missing.Parent](id),
			CONSTRAINT [table fk] FOREIGN KEY (B, A) REFERENCES Parent
		);
		CREATE TEMP TABLE TempChild (x REFERENCES Parent);
		CREATE TABLE main.Child (x REFERENCES Parent);
		CREATE TABLE [Self.Table] (ID PRIMARY KEY, ParentID REFERENCES [Self.Table]);`);
	const { links, diagnostics } = resolveSqliteSchema(schema);
	expect(links).toEqual([
		{
			kind: 'foreign-key',
			statementIndex: 3,
			referenceIndex: 0,
			name: 'column fk',
			sourceTable: { database: 'aux.db', name: 'child.table' },
			sourceColumns: ['A'],
			target: { database: 'aux.db', name: 'parent' },
			columns: [{ requested: 'FIRST', column: 'first' }],
		},
		{
			kind: 'foreign-key',
			statementIndex: 3,
			referenceIndex: 2,
			name: 'table fk',
			sourceTable: { database: 'aux.db', name: 'child.table' },
			sourceColumns: ['B', 'A'],
			target: { database: 'aux.db', name: 'parent' },
			columns: [
				{ requested: 'SECOND', column: 'second' },
				{ requested: 'First', column: 'first' },
			],
		},
		{
			kind: 'foreign-key',
			statementIndex: 4,
			referenceIndex: 0,
			sourceTable: { database: 'temp', name: 'tempchild' },
			sourceColumns: ['x'],
			target: { database: 'temp', name: 'parent' },
			columns: [{ requested: 'TempId', column: 'tempid' }],
		},
		{
			kind: 'foreign-key',
			statementIndex: 5,
			referenceIndex: 0,
			sourceTable: { database: 'main', name: 'child' },
			sourceColumns: ['x'],
			target: { database: 'main', name: 'parent' },
			columns: [{ requested: 'id', column: 'id' }],
		},
		{
			kind: 'foreign-key',
			statementIndex: 6,
			referenceIndex: 0,
			sourceTable: { database: 'main', name: 'self.table' },
			sourceColumns: ['ParentID'],
			target: { database: 'main', name: 'self.table' },
			columns: [{ requested: 'ID', column: 'id' }],
		},
	]);
	expect(diagnostics).toEqual([
		{
			kind: 'foreign-key',
			statementIndex: 3,
			referenceIndex: 1,
			code: 'missing-table',
			message: expect.any(String),
			target: [{ name: 'Missing.Parent', quote: '[' }],
		},
	]);
	const statement = schema.statements[3];
	if (statement.type !== 'CreateTable' || !statement.columns) throw new Error('Expected a column declaration');
	const constraint = statement.columns[1].constraints[0];
	if (constraint.type !== 'ColumnReferences') throw new Error('Expected a column reference');
	expect(diagnostics[0].target?.[0]).not.toBe(constraint.references.table);
});

test('uses declarations visible at an index or ALTER, and honors explicit database qualifiers', () => {
	const schema = parseSqliteSchema(`CREATE TABLE Records (MainId);
		CREATE TABLE Parent (MainKey PRIMARY KEY);
		CREATE INDEX [old.index] ON Records (MainId COLLATE NOCASE DESC, abs(Unknown), Unlisted, MainId) WHERE ignored;
		ALTER TABLE Records ADD COLUMN Early REFERENCES Parent;
		CREATE TEMP TABLE Records (TempId);
		CREATE TEMP TABLE Parent (TempKey PRIMARY KEY);
		CREATE INDEX Later ON Records (TempId);
		ALTER TABLE Records ADD COLUMN Late REFERENCES Parent;
		CREATE INDEX main.Explicit ON Records (MainId);
		CREATE TABLE [Aux.DB].Parent (AuxKey PRIMARY KEY);
		CREATE TABLE [Aux.DB].Records (AuxId);
		ALTER TABLE [Aux.DB].Records ADD COLUMN Aux REFERENCES Parent;
		CREATE INDEX [Aux.DB].Explicit ON Records (AuxId);
		CREATE INDEX expr_only ON Records (TempId + 1);`);
	const { links, diagnostics } = resolveSqliteSchema(schema);
	expect(links.map(({ statementIndex, name, target }) => [statementIndex, name, target.database, target.name])).toEqual(
		[
			[2, 'old.index', 'main', 'records'],
			[3, undefined, 'main', 'parent'],
			[6, 'Later', 'temp', 'records'],
			[7, undefined, 'temp', 'parent'],
			[8, 'Explicit', 'main', 'records'],
			[11, undefined, 'aux.db', 'parent'],
			[12, 'Explicit', 'aux.db', 'records'],
			[13, 'expr_only', 'temp', 'records'],
		],
	);
	expect(links[0].columns).toEqual([
		{ requested: 'MainId', column: 'mainid' },
		{ requested: 'Unlisted' },
		{ requested: 'MainId', column: 'mainid' },
	]);
	expect(links[1]).toMatchObject({
		sourceTable: { database: 'main', name: 'records' },
		sourceColumns: ['Early'],
		columns: [{ requested: 'MainKey', column: 'mainkey' }],
	});
	expect(links[3]).toMatchObject({
		sourceTable: { database: 'temp', name: 'records' },
		sourceColumns: ['Late'],
		columns: [{ requested: 'TempKey', column: 'tempkey' }],
	});
	expect(links[5]).toMatchObject({
		sourceTable: { database: 'aux.db', name: 'records' },
		columns: [{ requested: 'AuxKey', column: 'auxkey' }],
	});
	expect(links[7].columns).toEqual([]);
	expect(diagnostics).toEqual([
		{
			kind: 'index',
			statementIndex: 2,
			referenceIndex: 0,
			code: 'missing-column',
			message: expect.any(String),
			target: [{ name: 'Records' }],
			column: 'Unlisted',
		},
	]);
});

test('uses a unique forward built-in namespace and blocks inference across shadowing or invalidation', () => {
	const schema = parseSqliteSchema(`CREATE INDEX before_main ON FutureMain (id);
		ALTER TABLE FutureTemp ADD COLUMN parent REFERENCES FutureTemp;
		CREATE INDEX before_both ON InBoth (id);
		CREATE INDEX before_rename ON Renamed (id);
		CREATE INDEX before_view ON Shadowed (id);
		CREATE INDEX before_drop ON Dropped (id);
		CREATE INDEX before_rollback ON Rolled (id);
		CREATE INDEX before_attached ON AttachedOnly (id);
		CREATE TABLE FutureMain (id);
		CREATE TEMP TABLE FutureTemp (id PRIMARY KEY);
		CREATE TABLE InBoth (id);
		CREATE TEMP TABLE InBoth (id);
		CREATE TEMP TABLE Old (id);
		ALTER TABLE Old RENAME TO Renamed;
		CREATE TABLE Renamed (id);
		CREATE TEMP VIEW Shadowed AS SELECT 1 AS id;
		CREATE TABLE Shadowed (id);
		DROP TABLE temp.Dropped;
		CREATE INDEX after_drop ON Dropped (id);
		CREATE TABLE Dropped (id);
		CREATE TABLE [aux].AttachedOnly (id);
		CREATE TABLE aux.AttachedParent (id PRIMARY KEY);
		ALTER TABLE AttachedOnly ADD COLUMN parent REFERENCES AttachedParent;
		ROLLBACK;
		CREATE INDEX after_rollback ON Rolled (id);
		CREATE INDEX after_rollback_old ON FutureMain (id);
		CREATE TABLE Rolled (id);
		CREATE INDEX after_restore ON Rolled (id);
		CREATE INDEX main.explicit ON FutureMain (id);
		ALTER TABLE Shadowed ADD COLUMN parent REFERENCES FutureMain;`);
	const { links, diagnostics } = resolveSqliteSchema(schema);
	expect(links.map(({ statementIndex, target }) => [statementIndex, target])).toEqual([
		[0, { database: 'main', name: 'futuremain' }],
		[1, { database: 'temp', name: 'futuretemp' }],
		[24, { database: 'main', name: 'rolled' }],
		[27, { database: 'main', name: 'rolled' }],
	]);
	expect(links[1]).toMatchObject({ sourceTable: { database: 'temp', name: 'futuretemp' }, sourceColumns: ['parent'] });
	expect(diagnostics.map(({ statementIndex, code }) => [statementIndex, code])).toEqual(
		[2, 3, 4, 5, 6, 7, 18, 22, 25, 28, 29].map((index) => [
			index,
			index === 28 ? 'ambiguous-table' : 'unresolved-namespace',
		]),
	);
});

test('a rollback before both a reference and its forward declaration does not block their association', () => {
	const { links, diagnostics } = resolveSqliteSchema(
		parseSqliteSchema(`BEGIN;
			ROLLBACK;
			CREATE TABLE c (x REFERENCES p);
			CREATE INDEX main.explicit ON p(id);
			CREATE INDEX implicit ON p(id);
			CREATE TABLE p (id PRIMARY KEY);`),
	);
	expect(links.map(({ statementIndex, target, columns }) => [statementIndex, target, columns])).toEqual(
		[2, 3, 4].map((index) => [index, { database: 'main', name: 'p' }, [{ requested: 'id', column: 'id' }]]),
	);
	expect(diagnostics).toEqual([]);
});

test('a qualified index or foreign-key target does not bypass a same-database rename boundary', () => {
	const { links, diagnostics } = resolveSqliteSchema(
		parseSqliteSchema(`
			CREATE TABLE a(old PRIMARY KEY);
			ALTER TABLE a RENAME TO t;
			CREATE INDEX main.i ON t(old);
			CREATE TABLE main.child (parent_id REFERENCES t);
			ALTER TABLE t RENAME TO moved;
			CREATE TABLE t(new);
			CREATE TEMP TABLE t(other);
			DROP TABLE temp.t;
			CREATE INDEX main.correct ON t(new);
		`),
	);
	expect(links).toMatchObject([
		{ name: 'correct', statementIndex: 8, target: { database: 'main', name: 't' }, columns: [{ column: 'new' }] },
	]);
	expect(diagnostics).toMatchObject([
		{ kind: 'index', statementIndex: 2, code: 'ambiguous-table' },
		{ kind: 'foreign-key', statementIndex: 3, code: 'ambiguous-table' },
	]);
});

test('recognizes SQLite single-quoted column names at the top level of index terms', () => {
	const { links, diagnostics } = resolveSqliteSchema(
		parseSqliteSchema(
			"CREATE TABLE t (Id); CREATE INDEX i ON t ('ID' COLLATE NOCASE, ('Id'), lower('id'), 'missing');",
		),
	);
	expect(links[0]?.columns).toEqual([
		{ requested: 'ID', column: 'id' },
		{ requested: 'Id', column: 'id' },
		{ requested: 'missing' },
	]);
	expect(diagnostics).toMatchObject([{ statementIndex: 1, code: 'missing-column', column: 'missing' }]);
});

test('retains links and requested column positions when declarations are incomplete or ambiguous', () => {
	const schema = parseSqliteSchema(`CREATE TABLE Parent (ID, id, ok);
		ALTER TABLE main.Parent ADD COLUMN Later;
		CREATE TABLE Duplicate (id);
		CREATE TABLE IF NOT EXISTS DUPLICATE (id);
		CREATE TABLE Computed AS SELECT 1 AS Answer;
		CREATE TABLE NoKey (id UNIQUE);
		CREATE TABLE MultiKey (id PRIMARY KEY, other PRIMARY KEY);
		CREATE TABLE BrokenKey (id, PRIMARY KEY (id, Bad));
		CREATE VIEW JustAView AS SELECT 1 AS id;
		CREATE TABLE Child (
			a REFERENCES Duplicate(id), b REFERENCES Computed(Answer), c REFERENCES NoKey, d REFERENCES MultiKey,
			e REFERENCES BrokenKey, f REFERENCES JustAView(id), g REFERENCES Computed,
			FOREIGN KEY (a, b, c) REFERENCES Parent (ID, Later, OK)
		);
		CREATE INDEX main.alter_only ON NoDeclaration (id);
		CREATE INDEX main.all_expr ON Computed (abs(Answer));`);
	const { links, diagnostics } = resolveSqliteSchema(schema);
	expect(links.map(({ referenceIndex, columns }) => [referenceIndex, columns])).toEqual([
		[1, [{ requested: 'Answer' }]],
		[2, undefined],
		[3, undefined],
		[4, [{ requested: 'id', column: 'id' }, { requested: 'Bad' }]],
		[6, undefined],
		[7, [{ requested: 'ID' }, { requested: 'Later' }, { requested: 'OK', column: 'ok' }]],
		[0, []],
	]);
	expect(
		diagnostics.map(({ statementIndex, referenceIndex, code, column }) => [
			statementIndex,
			referenceIndex,
			code,
			column,
		]),
	).toEqual([
		[9, 0, 'ambiguous-table', undefined],
		[9, 1, 'incomplete-columns', undefined],
		[9, 2, 'implicit-primary-key', undefined],
		[9, 3, 'implicit-primary-key', undefined],
		[9, 4, 'missing-column', 'Bad'],
		[9, 5, 'missing-table', undefined],
		[9, 6, 'incomplete-columns', undefined],
		[9, 7, 'ambiguous-column', 'ID'],
		[9, 7, 'missing-column', 'Later'],
		[10, 0, 'missing-table', undefined],
	]);
});

test('does not infer a later built-in table over a preceding attached declaration', () => {
	const schema = parseSqliteSchema(`CREATE TABLE aux.Target (id);
		CREATE INDEX uncertain ON Target (id);
		CREATE INDEX main.explicit ON Target (id);
		CREATE TABLE main.Target (id);
		CREATE INDEX later ON Target (id);`);
	const { links, diagnostics } = resolveSqliteSchema(schema);
	expect(links.map(({ statementIndex, target }) => [statementIndex, target.database])).toEqual([
		[2, 'main'],
		[4, 'main'],
	]);
	expect(diagnostics).toMatchObject([{ statementIndex: 1, code: 'unresolved-namespace' }]);
});

test('matches ASCII-folded own keys after JSON round-trip and leaves frozen input intact', () => {
	const schema =
		parseSqliteSchema(`CREATE INDEX [__proto__].[Ix] ON [__proto__] ([Constructor], [__proto__], [toString]);
		CREATE TABLE [__proto__].[__proto__] ([constructor], [__proto__]);
		CREATE TABLE [__proto__].[Child] (a REFERENCES [__PROTO__]([CONSTRUCTOR]), b REFERENCES constructor(id));
		CREATE INDEX constructor.Absent ON toString(id);
		CREATE TABLE [A.B] ([Ä], [ä]);
		CREATE TABLE a.b (id);
		CREATE TABLE child (x, y, FOREIGN KEY (x,y) REFERENCES [a.B] ([Ä], [ä]));
		CREATE INDEX missing_inherited ON [a.B] (constructor, [__proto__]);`);
	const serialized = JSON.stringify(schema);
	const roundTrip: SqliteSchema = JSON.parse(serialized);
	function deepFreeze(value: unknown): void {
		if (!value || typeof value !== 'object') return;
		Object.freeze(value);
		for (const child of Object.values(value)) deepFreeze(child);
	}
	deepFreeze(roundTrip);
	const result = resolveSqliteSchema(roundTrip);
	expect(result).toEqual(resolveSqliteSchema(schema));
	expect(result).toEqual(resolveSqliteSchema(roundTrip));
	expect(JSON.stringify(roundTrip)).toBe(serialized);
	expect(result.links.map(({ target, columns }) => [target, columns])).toEqual([
		[
			{ database: '__proto__', name: '__proto__' },
			[
				{ requested: 'Constructor', column: 'constructor' },
				{ requested: '__proto__', column: '__proto__' },
				{ requested: 'toString' },
			],
		],
		[{ database: '__proto__', name: '__proto__' }, [{ requested: 'CONSTRUCTOR', column: 'constructor' }]],
		[
			{ database: 'main', name: 'a.b' },
			[
				{ requested: 'Ä', column: 'Ä' },
				{ requested: 'ä', column: 'ä' },
			],
		],
		[{ database: 'main', name: 'a.b' }, [{ requested: 'constructor' }, { requested: '__proto__' }]],
	]);
	expect(
		result.diagnostics.map(({ statementIndex, referenceIndex, code }) => [statementIndex, referenceIndex, code]),
	).toEqual([
		[0, 0, 'missing-column'],
		[2, 1, 'missing-table'],
		[3, 0, 'missing-table'],
		[7, 0, 'missing-column'],
		[7, 0, 'missing-column'],
	]);
});
