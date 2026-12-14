import { describe, expect, test } from 'vitest';
import { formatMysql, parseMysql } from '../index';
import { buildMysqlSchema, parseMysqlSchema } from './index';

describe('MySQL schema declarations', () => {
	test('preserves table options and indexes columns, attributes, key parts and foreign keys', () => {
		const sql = `CREATE DATABASE app DEFAULT CHARACTER SET utf8mb4;
			USE app;
			CREATE TABLE users (
				id bigint unsigned NOT NULL AUTO_INCREMENT, /* ignored punctuation: ), , ( */
				label varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin DEFAULT 'a,b' COMMENT 'stored',
				flags enum('one,two', 'three') DEFAULT NULL,
				aka varchar(160) GENERATED ALWAYS AS (concat(label, ',suffix')) STORED,
				PRIMARY KEY (id), UNIQUE KEY uq_label (label(8) DESC),
				CONSTRAINT fk_owner FOREIGN KEY (id) REFERENCES auth.members (id) ON DELETE CASCADE ON UPDATE SET NULL,
				CONSTRAINT chk_id CHECK (id > 0) NOT ENFORCED
			) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
			CREATE INDEX expr_label ON users ((lower(label)), id DESC) INVISIBLE;`;
		const parsed = parseMysql(sql, { locations: true });
		const before = JSON.stringify(parsed);
		const schema = buildMysqlSchema(parsed);
		expect(JSON.stringify(parsed)).toBe(before);
		expect(parseMysqlSchema(sql, { locations: true })).toEqual(schema);
		expect(schema.unresolved).toEqual([]);
		const db = schema.databases.app!;
		const table = db.tables.users!;
		const def = table.definitions[0]!;
		expect(db.definitions[0]?.options).toBe('DEFAULT CHARACTER SET utf8mb4');
		expect(def.statement.options).toBe('ENGINE=InnoDB DEFAULT CHARSET=utf8mb4');
		expect(def.columnsComplete).toBe(true);
		expect(def.columnOrder).toEqual(['id', 'label', 'flags', 'aka']);
		expect(def.columns.id).toMatchObject({
			dataType: 'bigint unsigned',
			attributes: [
				{ kind: 'NotNull', sql: 'NOT NULL' },
				{ kind: 'AutoIncrement', sql: 'AUTO_INCREMENT' },
			],
		});
		expect(def.columns.label?.attributes.map((item) => [item.kind, item.value])).toEqual([
			['CharacterSet', 'utf8mb4'],
			['Collation', 'utf8mb4_bin'],
			['Default', "'a,b'"],
			['Comment', "'stored'"],
		]);
		expect(def.columns.flags).toMatchObject({
			dataType: "enum('one,two', 'three')",
			attributes: [{ kind: 'Default', value: 'NULL' }],
		});
		expect(def.columns.aka?.attributes).toMatchObject([
			{ kind: 'Generated', value: "(concat(label, ',suffix')) STORED" },
		]);
		expect(def.items.slice(-4)).toMatchObject([
			{ kind: 'PrimaryKey', parts: [{ kind: 'Column', name: 'id' }] },
			{ kind: 'Unique', name: 'uq_label', parts: [{ name: 'label', prefixLength: '8', direction: 'DESC' }] },
			{
				kind: 'ForeignKey',
				constraintName: 'fk_owner',
				reference: {
					table: { db: 'auth', name: 'members' },
					columns: ['id'],
					onDelete: 'CASCADE',
					onUpdate: 'SET NULL',
				},
			},
			{ kind: 'Check', constraintName: 'chk_id', expression: 'id > 0', options: 'NOT ENFORCED' },
		]);
		expect(table.indexes.expr_label?.[0]).toMatchObject({
			statement: { options: 'INVISIBLE' },
			parts: [
				{ kind: 'Expression', expression: '(lower(label))' },
				{ kind: 'Column', name: 'id', direction: 'DESC' },
			],
		});
		expect(JSON.parse(JSON.stringify(schema)).databases.app.tables.users.definitions[0].columns.id.dataType).toBe(
			'bigint unsigned',
		);
	});

	test('preserves statement order and does not replay declarations or destructive actions', () => {
		const schema = parseMysqlSchema(`USE home;
			CREATE TABLE t (id int);
			CREATE TABLE IF NOT EXISTS t (other_id bigint);
			ALTER TABLE t ADD COLUMN note text DEFAULT (concat('a,b','c')), MODIFY COLUMN id bigint, DROP INDEX missing;
			ALTER DATABASE DEFAULT COLLATE utf8mb4_bin;
			RENAME TABLE t TO other;
			DROP TABLE other;
			SELECT * FROM t;
			SHOW TABLES;`);
		const home = schema.databases.home!;
		expect(Object.keys(home.tables)).toEqual(['t']);
		expect(home.tables.t?.definitions.map(({ columnOrder }) => columnOrder)).toEqual([['id'], ['other_id']]);
		expect(home.tables.t?.alterations[0]?.actions).toMatchObject([
			{ items: [{ name: 'note', dataType: 'text', attributes: [{ kind: 'Default', value: "(concat('a,b','c'))" }] }] },
			{ items: [{ name: 'id', dataType: 'bigint' }] },
			{ action: { action: 'DROP INDEX missing' } },
		]);
		expect(home.alterations[0]?.options).toEqual([{ kind: 'collation', value: 'utf8mb4_bin' }]);
		expect(schema.statements.map(({ type }) => type)).toEqual([
			'Use',
			'Create',
			'Create',
			'AlterTable',
			'Alter',
			'Rename',
			'Drop',
			'Unknown',
		]);
		expect(schema.unresolved).toMatchObject([{ statement: { type: 'Unknown', keyword: 'SHOW' } }]);
	});

	test('uses name parts, not dot joining or implicit JavaScript prototype keys', () => {
		const schema = parseMysqlSchema(`CREATE TABLE \`a.b\` (\`__proto__\` int);
			CREATE TABLE a.b (\`constructor\` int);
			CREATE TABLE \`__proto__\`.views (id int);`);
		expect(schema.unqualified.tables['a.b']?.definitions[0]?.columns.__proto__?.name).toBe('__proto__');
		expect(schema.databases.a?.tables.b?.definitions[0]?.columns.constructor?.name).toBe('constructor');
		expect(schema.databases.__proto__?.tables.views?.name).toBe('views');
		expect(Object.getPrototypeOf(schema.databases)).toBeNull();
		expect(Object.getPrototypeOf(schema.unqualified.tables)).toBeNull();

		const doris = parseMysqlSchema(
			'CREATE DATABASE ctl.app; USE ctl.app; CREATE TABLE t (id INT); CREATE TABLE alt.app.t (other INT)',
			{ dialect: 'doris' },
		);
		expect(doris.catalogs.ctl?.databases.app?.tables.t?.definitions[0]?.columnOrder).toEqual(['id']);
		expect(doris.catalogs.alt?.databases.app?.tables.t?.definitions[0]?.columnOrder).toEqual(['other']);
	});

	test('knows when declared columns are incomplete and keeps pending table alterations', () => {
		const schema = parseMysqlSchema(`CREATE TABLE a LIKE source; CREATE TABLE b AS SELECT 1 AS n;
			ALTER TABLE elsewhere.missing ADD COLUMN note varchar(64);
			ALTER DATABASE DEFAULT CHARACTER SET utf8mb4;`);
		expect(schema.unqualified.tables.a?.definitions[0]).toMatchObject({
			columnsComplete: false,
			columnOrder: [],
			statement: { like: { name: 'source' } },
		});
		expect(schema.unqualified.tables.b?.definitions[0]?.columnsComplete).toBe(false);
		expect(schema.databases.elsewhere?.tables.missing).toMatchObject({
			definitions: [],
			alterations: [{ statement: { type: 'AlterTable' } }],
		});
		expect(schema.unresolved[0]?.statement.type).toBe('Alter');
	});

	test('keeps MySQL view column boundaries through formatting and schema collection', () => {
		const sql = 'CREATE VIEW v (`a.b`, `x,y`, `q``t`) AS SELECT 1, 2, 3; ALTER VIEW v (`new column`) AS SELECT 1';
		const ast = parseMysql(sql);
		expect(parseMysql(formatMysql(ast))).toEqual(ast);
		const v = buildMysqlSchema(ast, { defaultDatabase: 'app' }).databases.app!.views.v!;
		expect(v.definitions[0]?.columns).toEqual(['a.b', 'x,y', 'q`t']);
		expect(v.alterations[0]?.columns).toEqual(['new column']);
	});

	test('records both LIKE forms without inventing a column', () => {
		const schema = parseMysqlSchema('CREATE TABLE a LIKE source.t; CREATE TABLE b (LIKE source.t)');
		for (const name of ['a', 'b']) {
			expect(schema.unqualified.tables[name]?.definitions[0]).toMatchObject({
				like: { db: 'source', name: 't' },
				columnOrder: [],
				columnsComplete: false,
			});
		}
	});

	test('keeps digit-leading identifiers distinct from numeric literals and extracts column-level keys', () => {
		const schema = parseMysqlSchema(`CREATE TABLE t (1abc INT, id BIGINT SERIAL DEFAULT VALUE, v INT KEY,
			KEY by_first (1abc), FOREIGN KEY (1abc) REFERENCES app.parent(1abc));
			CREATE INDEX ix ON t (1abc);
			CREATE INDEX unsupported_key ON t (1e3);
			CREATE TABLE opaque (id INT, FOREIGN KEY (id) REFERENCES p (0xFF));`);
		const table = schema.unqualified.tables.t!;
		const definition = table.definitions[0]!;
		expect(definition.columnOrder).toEqual(['1abc', 'id', 'v']);
		expect(definition.columns.id).toMatchObject({ dataType: 'BIGINT', attributes: [{ kind: 'SerialDefaultValue' }] });
		expect(definition.columns.v).toMatchObject({ dataType: 'INT', attributes: [{ kind: 'PrimaryKey' }] });
		expect(definition.items.slice(3)).toMatchObject([
			{ kind: 'Index', name: 'by_first', parts: [{ kind: 'Column', name: '1abc' }] },
			{ kind: 'ForeignKey', reference: { table: { db: 'app', name: 'parent' }, columns: ['1abc'] } },
		]);
		expect(table.indexes.ix?.[0]?.parts).toMatchObject([{ kind: 'Column', name: '1abc' }]);
		expect(table.indexes.unsupported_key?.[0]?.parts).toEqual([{ kind: 'Raw', sql: '1e3' }]);
		expect(schema.unresolved.map(({ statement }) => statement)).toEqual(schema.statements.slice(2));
	});

	test('keeps ALTER placements outside column definitions and partition operations opaque', () => {
		const schema = parseMysqlSchema(`ALTER TABLE t ADD PARTITION PARTITIONS 1;
			ALTER TABLE t ADD COLUMN x INT DEFAULT 0 AFTER id, MODIFY id BIGINT NOT NULL FIRST,
				CHANGE id new_id BIGINT AFTER x`);
		const [partition, columns] = schema.unqualified.tables.t!.alterations;
		expect(partition?.actions[0]?.items).toBeUndefined();
		expect(columns?.actions).toMatchObject([
			{
				items: [{ name: 'x', attributes: [{ kind: 'Default', value: '0' }] }],
				position: { kind: 'After', column: 'id' },
			},
			{
				items: [{ name: 'id', dataType: 'BIGINT', attributes: [{ kind: 'NotNull', sql: 'NOT NULL' }] }],
				position: { kind: 'First' },
			},
			{
				previousColumn: 'id',
				items: [{ name: 'new_id', dataType: 'BIGINT' }],
				position: { kind: 'After', column: 'x' },
			},
		]);
	});
});
