import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, test } from 'vitest';
import { formatSqlite, parseSqlite } from '../index';
import { formatSqliteDdl } from './format';
import type { SqliteDdlStatement } from './types';

test('preserves declared SQLite types, including type-affecting comments and GENERATED as a name', () => {
	const sql = `CREATE TABLE affinity(a FOO /*TEXT*/ BAR, b GENERATED AS (a));
		INSERT INTO affinity(a) VALUES ('007');`;
	const ast = parseSqlite(sql);
	const formatted = formatSqlite(ast);
	expect(parseSqlite(formatted)).toEqual(ast);
	for (const script of [sql, formatted]) {
		const db = new DatabaseSync(':memory:');
		try {
			db.exec(script);
			expect(db.prepare('SELECT a, b, typeof(a) AS ta, typeof(b) AS tb FROM affinity').get()).toEqual({
				a: '007',
				b: 7,
				ta: 'text',
				tb: 'integer',
			});
			const types = db
				.prepare('PRAGMA table_xinfo(affinity)')
				.all()
				.map(({ type }) => type);
			expect(types).toEqual(['FOO /*TEXT*/ BAR', 'GENERATED']);
		} finally {
			db.close();
		}
	}
});

test('keeps SQLite default names and parenthesized keys distinct from expressions and keywords', () => {
	const sql = `CREATE TABLE storage(a DEFAULT foo, b DEFAULT "TRUE", c DEFAULT TRUE, UNIQUE((a COLLATE nocase)));
		INSERT INTO storage DEFAULT VALUES;`;
	const ast = parseSqlite(sql);
	const formatted = formatSqlite(ast);
	expect(parseSqlite(formatted)).toEqual(ast);
	for (const script of [sql, formatted]) {
		const db = new DatabaseSync(':memory:');
		try {
			db.exec(script);
			expect(db.prepare('SELECT * FROM storage').get()).toEqual({ a: 'foo', b: 'TRUE', c: 1 });
			expect(() => db.exec(`INSERT INTO storage(a) VALUES ('FOO')`)).toThrow(/UNIQUE constraint failed/);
		} finally {
			db.close();
		}
	}
});
function ddl(sql: string): SqliteDdlStatement {
	const statements = parseSqlite(sql);
	expect(statements).toHaveLength(1);
	const statement = statements[0];
	switch (statement?.type) {
		case 'CreateTable':
		case 'CreateIndex':
		case 'CreateView':
		case 'AlterTable':
		case 'Drop':
			return statement;
		default:
			throw new Error('Expected a SQLite DDL statement');
	}
}

function withoutLocations(value: unknown): unknown {
	return JSON.parse(JSON.stringify(value, (key, child) => (key === 'loc' ? undefined : child)));
}

function roundTrip(sql: string): SqliteDdlStatement {
	const statement = ddl(sql);
	expect(withoutLocations(ddl(formatSqliteDdl(statement)))).toEqual(withoutLocations(statement));
	return statement;
}

describe('SQLite DDL', () => {
	it('preserves date keywords as object names and as defaults', () => {
		const sql = `CREATE TABLE CuRrEnT_DaTe(
			CuRrEnT_DaTe CURRENT_TIME DEFAULT current_date,
			CuRrEnT_TiMe DEFAULT current_time,
			CuRrEnT_TiMeStAmP DEFAULT (current_timestamp),
			literal DEFAULT "current_timestamp"
		);`;
		const statement = roundTrip(sql);
		expect(statement).toMatchObject({
			type: 'CreateTable',
			name: [{ name: 'CuRrEnT_DaTe' }],
			columns: [
				{
					name: { name: 'CuRrEnT_DaTe' },
					dataType: { names: [{ name: 'CURRENT_TIME' }] },
					constraints: [{ type: 'ColumnDefault', value: { kind: 'keyword', value: 'CURRENT_DATE' } }],
				},
				{
					name: { name: 'CuRrEnT_TiMe' },
					constraints: [{ type: 'ColumnDefault', value: { kind: 'keyword', value: 'CURRENT_TIME' } }],
				},
				{
					name: { name: 'CuRrEnT_TiMeStAmP' },
					constraints: [
						{
							type: 'ColumnDefault',
							value: { kind: 'expression', expr: { type: 'Keyword', name: 'CURRENT_TIMESTAMP' } },
						},
					],
				},
				{
					name: { name: 'literal' },
					constraints: [
						{ type: 'ColumnDefault', value: { kind: 'name', name: { name: 'current_timestamp', quote: '"' } } },
					],
				},
			],
		});
		for (const schema of [sql, formatSqliteDdl(statement)]) {
			const db = new DatabaseSync(':memory:');
			try {
				db.exec(schema);
				db.exec('INSERT INTO current_date DEFAULT VALUES');
				const query =
					'SELECT main.current_date.current_date AS d, t.current_time AS t, t.current_timestamp AS ts, t.literal FROM main.current_date, main.current_date AS t';
				const ast = parseSqlite(query);
				const formatted = formatSqlite(ast);
				expect(parseSqlite(formatted)).toEqual(ast);
				const row = db.prepare(query).get();
				expect(row).toEqual({
					d: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
					t: expect.stringMatching(/^\d{2}:\d{2}:\d{2}$/),
					ts: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
					literal: 'current_timestamp',
				});
				expect(db.prepare(formatted).get()).toEqual(row);
			} finally {
				db.close();
			}
		}
	});

	it('does not reinterpret a date expression in a table key as a column', () => {
		const db = new DatabaseSync(':memory:');
		try {
			const sql = 'CREATE TABLE t(current_date TEXT, UNIQUE(current_date))';
			const quoted = 'CREATE TABLE t(current_date TEXT, UNIQUE("current_date"))';
			expect(() => db.exec(sql)).toThrow(/non-deterministic functions prohibited/);
			expect(() => parseSqlite(sql)).toThrow();
			db.exec(formatSqliteDdl(roundTrip(quoted)));
		} finally {
			db.close();
		}
		const table = roundTrip('CREATE TABLE t(current_date TEXT DEFAULT "current_time", UNIQUE("current_date"))');
		if (table.type !== 'CreateTable' || !table.columns) throw new Error('expected a table definition');
		const constraint = table.constraints[0];
		const defaultValue = table.columns[0].constraints[0];
		if (
			constraint?.type !== 'TableUnique' ||
			defaultValue?.type !== 'ColumnDefault' ||
			defaultValue.value.kind !== 'name'
		) {
			throw new Error('expected a UNIQUE constraint and an identifier default');
		}
		const keyName = constraint.columns[0].name;
		constraint.columns[0].name = { name: keyName.name };
		expect(() => formatSqliteDdl(table)).toThrow(/must be quoted/);
		constraint.columns[0].name = keyName;
		defaultValue.value.name = { name: 'current_time' };
		expect(() => formatSqliteDdl(table)).toThrow(/must be quoted/);
	});

	it.each([
		['TrUe', 'TRUE'],
		['fAlSe', 'FALSE'],
	])('requires quoting %s as a default name but permits the keyword', (name, keyword) => {
		const table = roundTrip(`CREATE TABLE t (quoted DEFAULT "${name}", boolean DEFAULT ${name}, other DEFAULT falſe)`);
		if (table.type !== 'CreateTable' || !table.columns) throw new Error('expected a table definition');
		const [quoted, bare, other] = table.columns.map(({ constraints }) => constraints[0]);
		expect(quoted).toMatchObject({ type: 'ColumnDefault', value: { kind: 'name', name: { name, quote: '"' } } });
		expect(bare).toMatchObject({ type: 'ColumnDefault', value: { kind: 'keyword', value: keyword } });
		expect(other).toMatchObject({ type: 'ColumnDefault', value: { kind: 'name', name: { name: 'falſe' } } });
		if (quoted?.type !== 'ColumnDefault' || quoted.value.kind !== 'name') throw new Error('expected a name default');
		quoted.value.name = { name };
		expect(() => formatSqliteDdl(table)).toThrow(TypeError);
	});

	it('preserves table and column constraints, types, defaults, and identifier quoting', () => {
		const sql = `CREATE TEMPORARY TABLE IF NOT EXISTS temp.'sample'(
			id INTEGER CONSTRAINT [identity] PRIMARY KEY ASC ON CONFLICT REPLACE AUTOINCREMENT,
			active DEFAULT false NOT NULL ON CONFLICT FAIL,
			label text(255) COLLATE nocase CONSTRAINT "label uq" UNIQUE ON CONFLICT IGNORE,
			price double precision(-10, +2) DEFAULT (-2 * 3),
			payload BLOB DEFAULT x'00Ff',
			amount DEFAULT + /* sign */ 4.5e-2,
			note DEFAULT 'it''s fine' NULL,
			seen DEFAULT CURRENT_TIMESTAMP,
			total AS(length(label)) STORED,
			CONSTRAINT n CHECK(length(label) > 0) ON CONFLICT ABORT
		);`;
		const statement = roundTrip(sql);
		expect(statement).toMatchObject({
			type: 'CreateTable',
			temporary: true,
			ifNotExists: true,
			name: [{ name: 'temp' }, { name: 'sample', quote: "'" }],
			columns: [
				{
					name: { name: 'id' },
					dataType: { names: [{ name: 'INTEGER' }] },
					constraints: [
						{
							type: 'ColumnPrimaryKey',
							name: { name: 'identity', quote: '[' },
							direction: 'ASC',
							conflict: 'REPLACE',
							autoIncrement: true,
						},
					],
				},
				{
					name: { name: 'active' },
					constraints: [
						{ type: 'ColumnDefault', value: { kind: 'keyword', value: 'FALSE' } },
						{ type: 'ColumnNullability', notNull: true, conflict: 'FAIL' },
					],
				},
				{
					dataType: { names: [{ name: 'text' }], size: ['255'] },
					constraints: [
						{ type: 'ColumnCollate', collation: { name: 'nocase' } },
						{ type: 'ColumnUnique', name: { name: 'label uq', quote: '"' }, conflict: 'IGNORE' },
					],
				},
				{
					dataType: { names: [{ name: 'double' }, { name: 'precision' }], size: ['-10', '+2'] },
					constraints: [{ type: 'ColumnDefault', value: { kind: 'expression' } }],
				},
				{ constraints: [{ type: 'ColumnDefault', value: { kind: 'literal', expr: { kind: 'blob', value: '00Ff' } } }] },
				{ constraints: [{ type: 'ColumnDefault', value: { kind: 'number', value: '+4.5e-2' } }] },
				{
					constraints: [
						{ type: 'ColumnDefault', value: { kind: 'literal', expr: { kind: 'string', value: "it's fine" } } },
						{ type: 'ColumnNullability', notNull: false },
					],
				},
				{ constraints: [{ type: 'ColumnDefault', value: { kind: 'keyword', value: 'CURRENT_TIMESTAMP' } }] },
				{ constraints: [{ type: 'ColumnGenerated', storage: 'STORED' }] },
			],
			constraints: [{ type: 'TableCheck', name: { name: 'n' }, conflict: 'ABORT' }],
		});
		if (statement.type !== 'CreateTable' || !statement.columns) throw new Error('Expected a column definition list');
		expect(statement.columns[1]).not.toHaveProperty('dataType');
		expect(formatSqliteDdl(statement)).toContain('DEFAULT (-2 * 3)');
	});

	it('preserves composite key order, table options, and foreign key actions', () => {
		const statement = roundTrip(`CREATE TABLE main.t(
			k TEXT, n INT REFERENCES parent ON DELETE SET DEFAULT NOT NULL,
			CONSTRAINT u UNIQUE (k COLLATE nocase DESC, n ASC) ON CONFLICT FAIL
			PRIMARY KEY (n, k) ON CONFLICT ABORT,
			FOREIGN KEY (k, n) REFERENCES p (pk, pn) ON DELETE NO ACTION MATCH FULL
				ON UPDATE CASCADE ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE
		) WITHOUT ROWID, STRICT`);
		expect(statement).toMatchObject({
			type: 'CreateTable',
			columns: [
				{ name: { name: 'k' } },
				{
					constraints: [
						{ type: 'ColumnReferences', references: { clauses: [{ event: 'DELETE', action: 'SET DEFAULT' }] } },
						{ type: 'ColumnNullability', notNull: true },
					],
				},
			],
			constraints: [
				{
					type: 'TableUnique',
					columns: [
						{ name: { name: 'k' }, collation: { name: 'nocase' }, direction: 'DESC' },
						{ name: { name: 'n' }, direction: 'ASC' },
					],
				},
				{ type: 'TablePrimaryKey', columns: [{ name: { name: 'n' } }, { name: { name: 'k' } }] },
				{
					type: 'TableForeignKey',
					columns: [{ name: 'k' }, { name: 'n' }],
					references: {
						table: { name: 'p' },
						columns: [{ name: 'pk' }, { name: 'pn' }],
						clauses: [
							{ type: 'ForeignKeyOn', event: 'DELETE', action: 'NO ACTION' },
							{ type: 'ForeignKeyMatch', name: { name: 'FULL' } },
							{ type: 'ForeignKeyOn', event: 'UPDATE', action: 'CASCADE' },
							{ type: 'ForeignKeyOn', event: 'DELETE', action: 'SET NULL' },
						],
						deferral: { deferrable: false, initially: 'IMMEDIATE' },
					},
				},
			],
			options: ['WITHOUT ROWID', 'STRICT'],
		});
	});

	it.each([
		[
			'CREATE TABLE copied AS WITH seed AS (SELECT 1 AS id) SELECT id FROM seed',
			{ type: 'CreateTable', query: { type: 'Select' } },
		],
		[
			'CREATE TABLE counter (id INTEGER, PRIMARY KEY(id AUTOINCREMENT))',
			{ constraints: [{ type: 'TablePrimaryKey', autoIncrement: true }] },
		],
		[
			'CREATE UNIQUE INDEX IF NOT EXISTS main.ix ON t(lower(label) DESC, id ASC) WHERE id > 0',
			{
				type: 'CreateIndex',
				unique: true,
				ifNotExists: true,
				name: [{ name: 'main' }, { name: 'ix' }],
				table: { name: 't' },
				columns: [{ direction: 'DESC', expr: { type: 'Call' } }, { direction: 'ASC' }],
				where: { type: 'Binary' },
			},
		],
		[
			'CREATE TEMP VIEW IF NOT EXISTS visible([id]) AS SELECT 1',
			{ type: 'CreateView', temporary: true, columns: [{ name: 'id', quote: '[' }] },
		],
		['ALTER TABLE main.t RENAME TO t2', { action: { type: 'RenameTable', name: { name: 't2' } } }],
		['ALTER TABLE t RENAME a TO b', { action: { type: 'RenameColumn', column: { name: 'a' }, name: { name: 'b' } } }],
		['ALTER TABLE t ADD x DEFAULT NULL', { action: { type: 'AddColumn', column: { name: { name: 'x' } } } }],
		['ALTER TABLE t DROP COLUMN x', { action: { type: 'DropColumn', column: { name: 'x' } } }],
		['ALTER TABLE t ALTER x SET NOT NULL ON CONFLICT REPLACE', { action: { type: 'SetNotNull', conflict: 'REPLACE' } }],
		['ALTER TABLE t ALTER COLUMN x DROP NOT NULL', { action: { type: 'DropNotNull' } }],
		[
			'ALTER TABLE t ADD CONSTRAINT ck CHECK(x > 0) ON CONFLICT FAIL',
			{ action: { type: 'AddCheck', constraint: { type: 'TableCheck', conflict: 'FAIL' } } },
		],
		['ALTER TABLE t DROP CONSTRAINT ck', { action: { type: 'DropConstraint', name: { name: 'ck' } } }],
		...(['TABLE', 'INDEX', 'VIEW', 'TRIGGER'] as const).map(
			(object) =>
				[
					`DROP ${object} IF EXISTS main.q`,
					{ type: 'Drop', object, ifExists: true, name: [{ name: 'main' }, { name: 'q' }] },
				] as const,
		),
	] as const)('round-trips %s', (sql, expected) => {
		expect(roundTrip(sql)).toMatchObject(expected);
	});

	it.each([
		'CREATE TABLE t ()',
		'CREATE TABLE t (x INT,)',
		'CREATE TABLE t (x INT, UNIQUE (x), y INT)',
		'CREATE TABLE t (x INT, PRIMARY KEY (x + 1))',
		'CREATE TABLE t (x DEFAULT 1+2)',
		"CREATE TABLE t (x DEFAULT X'1')",
		'CREATE TABLE t (x DEFAULT CURRENT_TIMESTAMP())',
		'CREATE TABLE t (x REFERENCES p INITIALLY DEFERRED)',
		'CREATE TABLE t (x INT) WITHOUT ROWID STRICT',
		'CREATE INDEX i ON main.t (x)',
		'CREATE INDEX i ON t (x NULLS LAST)',
		'CREATE VIEW v () AS SELECT 1',
		'CREATE TRIGGER tr AFTER INSERT ON t BEGIN SELECT 1; END',
		'CREATE VIRTUAL TABLE v USING fts5(x)',
		'ALTER TABLE t MODIFY x TEXT',
		'DROP SEQUENCE q',
	])('rejects %s', (sql) => {
		expect(() => parseSqlite(sql)).toThrow();
	});

	it('preserves native defaults, generated values, foreign keys, and partial index metadata', () => {
		const schema = [
			'CREATE TABLE p (id INTEGER PRIMARY KEY)',
			`CREATE TABLE c (
				id INTEGER PRIMARY KEY, pid INTEGER REFERENCES p(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
				label TEXT NOT NULL, inactive DEFAULT FALSE NOT NULL, quantity INTEGER DEFAULT (2 + 3),
				bytes BLOB DEFAULT X'00ff', folded TEXT AS (lower(label)) VIRTUAL
			)`,
			'CREATE UNIQUE INDEX cx ON c (lower(label) DESC) WHERE NOT inactive',
			'CREATE TABLE wr (a TEXT, b INT, PRIMARY KEY (b, a)) STRICT, WITHOUT ROWID',
			'CREATE VIEW cv (key, value) AS SELECT id, folded FROM c',
			'CREATE TABLE snapshot AS SELECT id AS key, label AS value FROM c',
			'ALTER TABLE snapshot ADD COLUMN n INT DEFAULT +3',
		];
		function observe(statements: string[]) {
			const db = new DatabaseSync(':memory:');
			try {
				db.exec('PRAGMA foreign_keys = ON');
				for (const statement of statements) db.exec(statement);
				db.exec("BEGIN; INSERT INTO c(pid, label) VALUES (1, 'UP'); INSERT INTO p VALUES (1); COMMIT");
				const row = db.prepare('SELECT quantity, inactive, hex(bytes) AS bytes, folded FROM c').get();
				expect(row).toMatchObject({ quantity: 5, inactive: 0, bytes: '00FF', folded: 'up' });
				expect(() => db.exec("INSERT INTO c(pid, label) VALUES (1, 'up')")).toThrow(/UNIQUE constraint failed/);
				db.exec("INSERT INTO c(pid, label, inactive) VALUES (1, 'up', 1); DELETE FROM p WHERE id = 1");
				expect(db.prepare('SELECT count(*) AS n FROM cv').get()).toMatchObject({ n: 0 });
				return {
					columns: db.prepare("PRAGMA table_xinfo('wr')").all(),
					table: db.prepare("PRAGMA table_list('wr')").all(),
					index: db.prepare("PRAGMA index_list('c')").all(),
					foreignKey: db.prepare("PRAGMA foreign_key_list('c')").all(),
					view: db.prepare("PRAGMA table_info('cv')").all(),
					snapshot: db.prepare("SELECT name, type FROM pragma_table_info('snapshot')").all(),
				};
			} finally {
				db.close();
			}
		}
		expect(observe(schema.map((sql) => formatSqliteDdl(roundTrip(sql))))).toEqual(observe(schema));
	});
});
