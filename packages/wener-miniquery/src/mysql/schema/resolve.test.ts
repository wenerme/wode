import { expect, test } from 'vitest';
import { parseMysql } from '../index';
import { buildMysqlSchema, type MysqlSchema, parseMysqlSchema, resolveMysqlSchema } from './index';

test('resolves forward foreign keys in the owner database and LIKE in the active database', () => {
	const schema = parseMysqlSchema(
		`CREATE TABLE p (id INT);
		CREATE TABLE pre_copy LIKE p;
		USE active;
		CREATE TABLE owner.child (
			x INT, y INT REFERENCES p (CODE),
			CONSTRAINT fk FOREIGN KEY (x, y) REFERENCES p (ID, CODE)
		);
		CREATE TABLE owner.copy (LIKE p);
		ALTER TABLE owner.child ADD FOREIGN KEY (x) REFERENCES initial.p (id);
		CREATE TABLE owner.p (id INT, code INT);
		CREATE TABLE p (active_id INT);`,
		{ defaultDatabase: 'initial' },
	);
	const before = JSON.stringify(schema);
	const result = resolveMysqlSchema(schema);
	expect(result.diagnostics).toEqual([]);
	expect(result.links).toEqual([
		{
			kind: 'like',
			statementIndex: 1,
			referenceIndex: 0,
			sourceTable: { database: 'initial', name: 'pre_copy' },
			target: { database: 'initial', name: 'p', definitionIndex: 0 },
		},
		{
			kind: 'foreign-key',
			statementIndex: 3,
			referenceIndex: 0,
			inline: true,
			sourceTable: { database: 'owner', name: 'child' },
			sourceColumns: ['y'],
			target: { database: 'owner', name: 'p', definitionIndex: 0 },
			columns: [{ requested: 'CODE', column: 'code' }],
		},
		{
			kind: 'foreign-key',
			statementIndex: 3,
			referenceIndex: 1,
			name: 'fk',
			sourceTable: { database: 'owner', name: 'child' },
			sourceColumns: ['x', 'y'],
			target: { database: 'owner', name: 'p', definitionIndex: 0 },
			columns: [
				{ requested: 'ID', column: 'id' },
				{ requested: 'CODE', column: 'code' },
			],
		},
		{
			kind: 'like',
			statementIndex: 4,
			referenceIndex: 0,
			sourceTable: { database: 'owner', name: 'copy' },
			target: { database: 'active', name: 'p', definitionIndex: 0 },
		},
		{
			kind: 'foreign-key',
			statementIndex: 5,
			referenceIndex: 0,
			sourceTable: { database: 'owner', name: 'child' },
			sourceColumns: ['x'],
			target: { database: 'initial', name: 'p', definitionIndex: 0 },
			columns: [{ requested: 'id', column: 'id' }],
		},
	]);
	expect(resolveMysqlSchema(JSON.parse(before) as MysqlSchema)).toEqual(result);
	expect(JSON.stringify(schema)).toBe(before);
});

test('resolves explicit parts of inline, standalone and ALTER indexes, skipping expressions', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(`
		CREATE INDEX standalone ON t ((lower(label)), label(4), id DESC);
		CREATE TABLE t (ID INT PRIMARY KEY, label VARCHAR(30), UNIQUE KEY label_key (label));
		ALTER TABLE t ADD INDEX added (label, id);
	`),
	);
	expect(diagnostics).toEqual([]);
	expect(links.map(({ kind, statementIndex, name, columns }) => [kind, statementIndex, name, columns])).toEqual([
		[
			'index',
			0,
			'standalone',
			[
				{ requested: 'label', column: 'label' },
				{ requested: 'id', column: 'ID' },
			],
		],
		['index', 1, undefined, [{ requested: 'ID', column: 'ID' }]],
		['index', 1, 'label_key', [{ requested: 'label', column: 'label' }]],
		[
			'index',
			2,
			'added',
			[
				{ requested: 'label', column: 'label' },
				{ requested: 'id', column: 'ID' },
			],
		],
	]);
	expect(links.every(({ target }) => target.name === 't' && target.definitionIndex === 0)).toBe(true);
});

test('keeps partial links positional and collects missing, ambiguous, incomplete and opaque diagnostics', () => {
	const schema = parseMysqlSchema(`
		CREATE TABLE p (a INT, A INT, c INT);
		CREATE TABLE c (x INT, y INT, z INT, FOREIGN KEY (x,y,z) REFERENCES p(a,b,c));
		CREATE TABLE copied LIKE p;
		CREATE INDEX unavailable ON copied (a);
		CREATE INDEX orphan ON missing (id);
		CREATE TABLE IF NOT EXISTS copied (other INT);
		CREATE INDEX still_usable ON p (c, 1e3);
		CREATE TABLE opaque (x INT, FOREIGN KEY (x) REFERENCES p (0xFF));
		CREATE TABLE dupe (id INT);
		CREATE TABLE IF NOT EXISTS dupe (other INT);
		CREATE INDEX ambiguous ON dupe (id);
		CREATE TABLE copy_from_query AS SELECT 1 AS n;
		CREATE INDEX from_query ON copy_from_query (n);
	`);
	const { links, diagnostics } = resolveMysqlSchema(schema);
	expect(links.map(({ statementIndex, columns }) => [statementIndex, columns])).toEqual([
		[1, [{ requested: 'a' }, { requested: 'b' }, { requested: 'c', column: 'c' }]],
		[2, undefined],
		[6, [{ requested: 'c', column: 'c' }]],
		[7, undefined],
		[12, [{ requested: 'n' }]],
	]);
	expect(diagnostics.map(({ statementIndex, code, column }) => [statementIndex, code, column])).toEqual([
		[1, 'ambiguous-column', 'a'],
		[1, 'missing-column', 'b'],
		[3, 'ambiguous-table', undefined],
		[4, 'missing-table', undefined],
		[6, 'opaque-reference', undefined],
		[7, 'opaque-reference', undefined],
		[10, 'ambiguous-table', undefined],
		[12, 'incomplete-columns', 'n'],
	]);
	expect(diagnostics[3]?.target).toMatchObject({ name: 'missing' });
});

test('isolates Doris catalogs and preserves literal identifier boundaries after JSON round-trip', () => {
	const schema = parseMysqlSchema(
		`CREATE TABLE \`a.b\` (\`constructor\` INT);
		USE analytics.app;
		CREATE TABLE \`__proto__\`.app.child (x INT, FOREIGN KEY (x) REFERENCES \`a.b\` (\`constructor\`));
		CREATE TABLE \`__proto__\`.app.\`a.b\` (\`constructor\` INT);
		CREATE TABLE \`__proto__\`.a.b (wrong INT);
		CREATE INDEX missing ON constructor (id);
		CREATE TABLE clone LIKE \`a.b\`;`,
		{ dialect: 'doris', defaultDatabase: 'app', defaultCatalog: 'initial' },
	);
	const { links, diagnostics } = resolveMysqlSchema(JSON.parse(JSON.stringify(schema)) as MysqlSchema);
	expect(links).toMatchObject([
		{
			kind: 'foreign-key',
			sourceTable: { catalog: '__proto__', database: 'app', name: 'child' },
			target: { catalog: '__proto__', database: 'app', name: 'a.b' },
			columns: [{ requested: 'constructor', column: 'constructor' }],
		},
	]);
	expect(diagnostics.map(({ kind, code }) => [kind, code])).toEqual([
		['index', 'missing-table'],
		['like', 'missing-table'],
	]);
});

test('known inline keys identify their own declaration even when the same AST occurs twice', () => {
	const [create] = parseMysql('CREATE TABLE t (id INT PRIMARY KEY);');
	const { links, diagnostics } = resolveMysqlSchema(buildMysqlSchema([create!, create!]));
	expect(links.map(({ statementIndex, target }) => [statementIndex, target.definitionIndex])).toEqual([
		[0, 0],
		[1, 1],
	]);
	expect(diagnostics).toEqual([]);
});

test('table-level MySQL foreign keys neither target nor originate on temporary tables', () => {
	const schema = parseMysqlSchema(`
		CREATE TEMPORARY TABLE unbacked (id INT PRIMARY KEY);
		CREATE TEMPORARY TABLE shadow (id INT PRIMARY KEY);
		CREATE TABLE shadow (permanent_id INT PRIMARY KEY);
		CREATE TABLE absent (x INT, FOREIGN KEY (x) REFERENCES unbacked(id));
		CREATE TABLE child (x INT, FOREIGN KEY (x) REFERENCES shadow(permanent_id));
		CREATE TEMPORARY TABLE illegal (x INT, FOREIGN KEY (x) REFERENCES shadow(permanent_id));
	`);
	const { links, diagnostics } = resolveMysqlSchema(schema);
	expect(links.filter(({ kind }) => kind === 'foreign-key')).toMatchObject([
		{ statementIndex: 4, target: { name: 'shadow', definitionIndex: 1 }, columns: [{ column: 'permanent_id' }] },
	]);
	expect(diagnostics.map(({ code, statementIndex }) => [code, statementIndex])).toEqual([
		['missing-table', 3],
		['unsupported-reference', 5],
	]);
});

test('MySQL folds non-ASCII column case without stripping accents or normalizing', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(`
		CREATE TABLE parent (\`É\` INT, \`İ\` INT);
		CREATE INDEX folded ON parent (\`é\`, i);
		CREATE INDEX not_folded ON parent (e, \`E\u0301\`);
		CREATE TABLE child (x INT, FOREIGN KEY (x) REFERENCES parent(\`é\`));
		CREATE TABLE duplicate_case (\`É\` INT, \`é\` INT);
		CREATE INDEX dupe ON duplicate_case (\`É\`);
	`),
	);
	expect(links.map(({ columns }) => columns)).toEqual([
		[
			{ requested: 'é', column: 'É' },
			{ requested: 'i', column: 'İ' },
		],
		[{ requested: 'e' }, { requested: 'E\u0301' }],
		[{ requested: 'é', column: 'É' }],
		[{ requested: 'É' }],
	]);
	expect(diagnostics.map(({ code }) => code)).toEqual(['missing-column', 'missing-column', 'ambiguous-column']);
});

test('MySQL column matching uses the system charset rather than modern Unicode lowercase', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(`CREATE TABLE parent (\`ẞ\` INT, \`Σ\` INT, \`K\` INT);
			CREATE TABLE child (a INT, b INT, c INT, d INT, FOREIGN KEY (a,b,c,d) REFERENCES parent (\`ß\`, \`ς\`, \`σ\`, k));`),
	);
	expect(links[0]?.columns).toEqual([
		{ requested: 'ß' },
		{ requested: 'ς' },
		{ requested: 'σ', column: 'Σ' },
		{ requested: 'k', column: 'K' },
	]);
	expect(diagnostics.map(({ column, code }) => [column, code])).toEqual([
		['ß', 'missing-column'],
		['ς', 'missing-column'],
	]);
});

test('Doris column KEY belongs to the table model, not a MySQL primary-key index', () => {
	const sql = `CREATE TABLE t (key_1 INT);
		ALTER TABLE t ADD COLUMN new_col INT KEY DEFAULT "0" AFTER key_1;`;
	const schema = parseMysqlSchema(sql, { dialect: 'doris' });
	expect(schema.unqualified.tables.t?.alterations[0]?.actions[0]?.items).toMatchObject([
		{ kind: 'Column', attributes: [{ kind: 'KeyColumn' }, { kind: 'Default' }] },
	]);
	expect(resolveMysqlSchema(schema)).toEqual({ links: [], diagnostics: [] });
	expect(buildMysqlSchema(parseMysql(sql, { dialect: 'doris' }), { dialect: 'doris' })).toEqual(schema);
});

test('omitting referenced columns does not discard the known target table or infer a key', () => {
	const schema = parseMysqlSchema(`
		CREATE TABLE p (id INT PRIMARY KEY);
		CREATE TABLE inline_ref (x INT REFERENCES p);
		CREATE TABLE table_ref (x INT, FOREIGN KEY (x) REFERENCES p ON DELETE CASCADE);
	`);
	const { links, diagnostics } = resolveMysqlSchema(schema);
	const references = links.filter(({ kind }) => kind === 'foreign-key');
	expect(references).toMatchObject([
		{ statementIndex: 1, inline: true, target: { name: 'p' } },
		{ statementIndex: 2, target: { name: 'p' } },
	]);
	expect(references.map(({ columns }) => columns)).toEqual([undefined, undefined]);
	expect(diagnostics).toMatchObject([{ statementIndex: 2, target: { name: 'p' }, code: 'missing-referenced-columns' }]);
});

test('limits changes to their USE scope and keeps earlier index ownership', () => {
	const schema = parseMysqlSchema(`
		USE app;
		CREATE TABLE original.t (id INT);
		CREATE INDEX before_move ON original.t (id);
		ALTER TABLE original.t RENAME TO moved;
		CREATE INDEX referenced_then ON moved (id);
		DROP TABLE moved;
		CREATE TABLE moved (id INT);
		CREATE INDEX after_recreate ON moved (id);
		CREATE INDEX after_move ON original.t (id);
		USE independent;
		CREATE INDEX untampered ON moved (id);
		CREATE TABLE moved (id INT);
	`);
	const result = resolveMysqlSchema(schema);
	expect(result.links.map(({ name, target }) => [name, target.database])).toEqual([
		['before_move', 'original'],
		['after_recreate', 'app'],
		['untampered', 'independent'],
	]);
	expect(result.diagnostics.map(({ code, statementIndex }) => [code, statementIndex])).toEqual([
		['ambiguous-table', 4],
		['ambiguous-table', 8],
	]);
});

test.each(['mysql', 'doris'] as const)(
	'blocks a reused unqualified table name across qualified renames (%s)',
	(dialect) => {
		const schema = parseMysqlSchema(
			`CREATE TABLE app.a (id INT);
		RENAME TABLE app.a TO app.b;
		CREATE INDEX old_ix ON b (id);
		RENAME TABLE app.b TO app.c;
		CREATE TABLE b (id INT);
		CREATE INDEX new_ix ON b (id);`,
			{ dialect },
		);
		const result = resolveMysqlSchema(schema);
		expect(result.links.map(({ name, target }) => [name, target])).toEqual([
			['new_ix', { name: 'b', definitionIndex: 0 }],
		]);
		expect(result.diagnostics).toMatchObject([
			{ kind: 'index', code: 'ambiguous-table', statementIndex: 2, target: { name: 'b' } },
		]);
		expect(resolveMysqlSchema(JSON.parse(JSON.stringify(schema)) as MysqlSchema)).toStrictEqual(result);
	},
);

test('a missing Doris catalog does not hide changes in the known database or cross into a different database', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(
			`CREATE TABLE src.app.t (id INT);
			CREATE INDEX old_ix ON app.t (id);
			DROP TABLE src.app.t;
			CREATE INDEX forward_other ON other.t (id);
			CREATE TABLE other.t (id INT);
			CREATE TABLE app.t (id INT);
			CREATE INDEX new_ix ON app.t (id);`,
			{ dialect: 'doris' },
		),
	);
	expect(links.map(({ name, target }) => [name, target.database])).toEqual([
		['forward_other', 'other'],
		['new_ix', 'app'],
	]);
	expect(diagnostics).toMatchObject([{ code: 'ambiguous-table', statementIndex: 1, target: { db: 'app', name: 't' } }]);
});

test('a missing Doris database does not hide changes in the known catalog or cross into a different catalog', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(
			`CREATE TABLE current.app.t (id INT);
			CREATE INDEX old_ix ON t (id);
			DROP TABLE current.app.t;
			DROP TABLE elsewhere.app.spare;
			CREATE INDEX forward_other ON spare (id);
			CREATE TABLE spare (id INT);
			CREATE TABLE t (id INT);
			CREATE INDEX new_ix ON t (id);`,
			{ dialect: 'doris', defaultCatalog: 'current' },
		),
	);
	expect(links.map(({ name, target }) => [name, target.catalog])).toEqual([
		['forward_other', 'current'],
		['new_ix', 'current'],
	]);
	expect(diagnostics).toMatchObject([{ code: 'ambiguous-table', statementIndex: 1, target: { name: 't' } }]);
});

test('a qualified temporary drop may affect an unqualified index, but not a permanent-only foreign key', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(`
			CREATE INDEX old_ix ON t (id);
			CREATE TABLE child (p INT, FOREIGN KEY (p) REFERENCES t (id));
			DROP TEMPORARY TABLE app.t;
			CREATE TABLE t (id INT);
			CREATE INDEX new_ix ON t (id);
		`),
	);
	expect(links.map(({ kind, name, statementIndex }) => [kind, name, statementIndex])).toEqual([
		['foreign-key', undefined, 1],
		['index', 'new_ix', 4],
	]);
	expect(diagnostics).toMatchObject([
		{ kind: 'index', code: 'ambiguous-table', statementIndex: 0, target: { name: 't' } },
	]);
});

test('temporary drops do not invalidate the permanent target of a MySQL foreign key', () => {
	const { links, diagnostics } = resolveMysqlSchema(
		parseMysqlSchema(`
			CREATE TABLE t_permanent (id INT PRIMARY KEY);
			CREATE TEMPORARY TABLE t_permanent (id INT);
			DROP TEMPORARY TABLE t_permanent;
			CREATE TABLE child (p INT, FOREIGN KEY (p) REFERENCES t_permanent (id));
		`),
	);
	expect(links.at(-1)).toMatchObject({ kind: 'foreign-key', target: { name: 't_permanent', definitionIndex: 0 } });
	expect(diagnostics).toEqual([]);
});
