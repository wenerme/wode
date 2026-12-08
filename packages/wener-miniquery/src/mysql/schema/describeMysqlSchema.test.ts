import { describeMysqlSchema, parseMysqlSchema, resolveMysqlSchema } from '@wener/miniquery/mysql/schema';
import { expect, test } from 'vitest';

test('shows MySQL CREATE columns, semantic comments and ordered key terms', () => {
	const catalog = parseMysqlSchema(String.raw`
		CREATE DATABASE app;
		USE app;
		CREATE TABLE users (
			id bigint unsigned PRIMARY KEY,
			email varchar(80) COMMENT 'First\n' 'line',
			label varchar(16) COMMENT '',
			UNIQUE KEY prefix_key (label(8) DESC, id),
			KEY expr_idx ((lower(email)))
		) ENGINE=InnoDB COMMENT='Users'' accounts';
		CREATE UNIQUE INDEX by_email ON users (email) COMMENT 'By email';
		CREATE VIEW public_users (alias) AS SELECT email FROM users;
	`);
	expect(describeMysqlSchema(catalog)).toStrictEqual({
		objects: [
			{ type: 'schema', name: 'app' },
			{
				type: 'table',
				name: 'users',
				schema: 'app',
				comment: "Users' accounts",
				columns: [
					{ name: 'id', dataType: 'bigint unsigned' },
					{ name: 'email', dataType: 'varchar(80)', comment: 'First\nline' },
					{ name: 'label', dataType: 'varchar(16)', comment: '' },
				],
				columnsComplete: true,
				children: [
					{ type: 'primary-key', columns: ['id'] },
					{
						type: 'unique',
						name: 'prefix_key',
						columns: ['label', 'id'],
						terms: [{ column: 'label', prefixLength: '8', direction: 'DESC' }, { column: 'id' }],
					},
					{ type: 'index', name: 'expr_idx', terms: [{ expression: '(lower(email))' }] },
					{
						type: 'index',
						name: 'by_email',
						schema: 'app',
						terms: [{ column: 'email' }],
						unique: true,
						comment: 'By email',
					},
				],
			},
			{ type: 'view', name: 'public_users', schema: 'app', columns: [{ name: 'alias' }], columnsComplete: false },
		],
		diagnostics: [],
	});
});

test('takes namespace labels from source declarations, not the caller’s default database or catalog', () => {
	const catalog = parseMysqlSchema(
		`
		CREATE TABLE no_qualifiers (id INT);
		CREATE INDEX no_label ON no_qualifiers (id);
		CREATE TABLE explicit_db.with_db (id INT);
		CREATE TABLE repeated (first INT);
		CREATE TABLE fallback.repeated (second INT);
		CREATE DATABASE \`lake.fun\`.app;
		USE \`lake.fun\`.app;
		CREATE TABLE via_use (id INT KEY);
		CREATE TABLE \`cat.x\`.\`db.x\`.\`__proto__\` (\`constructor\` VARCHAR(32));
	`,
		{ dialect: 'doris', defaultDatabase: 'fallback', defaultCatalog: 'local' },
	);
	const objects = describeMysqlSchema(catalog).objects;
	const byName = new Map(objects.map((object) => [object.name, object]));
	expect(byName.get('no_qualifiers')).toStrictEqual({
		type: 'table',
		name: 'no_qualifiers',
		columns: [{ name: 'id', dataType: 'INT' }],
		columnsComplete: true,
		children: [{ type: 'index', name: 'no_label', terms: [{ column: 'id' }] }],
	});
	expect(byName.get('with_db')).toMatchObject({ schema: 'explicit_db' });
	expect(byName.get('with_db')).not.toHaveProperty('catalog');
	expect(byName.get('repeated')).toStrictEqual({
		type: 'table',
		name: 'repeated',
		definitionCount: 2,
		columns: [],
		columnsComplete: false,
	});
	expect(byName.get('app')).toStrictEqual({ type: 'schema', name: 'app', catalog: 'lake.fun' });
	expect(byName.get('via_use')).toMatchObject({ schema: 'app', catalog: 'lake.fun' });
	expect(byName.get('via_use')).not.toHaveProperty('children'); // Doris KEY is not an inline primary key.
	expect(byName.get('__proto__')).toMatchObject({
		schema: 'db.x',
		catalog: 'cat.x',
		columns: [{ name: 'constructor', dataType: 'VARCHAR(32)' }],
	});
});

test('does not replay changes, infer LIKE columns, or attach an unresolved or duplicate index', () => {
	const catalog = parseMysqlSchema(`
		CREATE TABLE original (id INT PRIMARY KEY);
		CREATE TABLE copied LIKE original;
		ALTER TABLE original ADD COLUMN later INT UNIQUE;
		CREATE INDEX missing_owner ON absent (id);
		CREATE INDEX repeated ON original (id);
		DROP INDEX repeated ON original;
		CREATE INDEX REPEATED ON original (id DESC);
		CREATE INDEX opaque_key ON original (id, 1e3);
		DROP TABLE original;
		CREATE TABLE ambiguous (Id INT COMMENT 'a', ID BIGINT COMMENT 'b');
	`);
	const resolution = resolveMysqlSchema(catalog);
	const description = describeMysqlSchema(catalog, { resolution });
	const byName = new Map(description.objects.map((object) => [object.name, object]));
	expect(byName.get('original')).toMatchObject({
		columns: [{ name: 'id' }],
		children: [
			{ type: 'primary-key', columns: ['id'] },
			{ type: 'index', name: 'opaque_key' },
		],
	});
	expect(byName.get('original')).not.toHaveProperty(['children', 1, 'terms']);
	expect(byName.get('copied')).toMatchObject({ columns: [], columnsComplete: false });
	expect(byName.get('ambiguous')).toMatchObject({ columns: [{ name: 'Id' }], columnsComplete: false });
	expect(byName.get('ambiguous')).not.toHaveProperty(['columns', 0, 'dataType']);
	expect(byName.get('repeated')).toStrictEqual({
		type: 'index',
		name: 'repeated',
		definitionCount: 2,
		relation: 'original',
	});
	expect(byName.has('REPEATED')).toBe(false);
	expect(byName.get('missing_owner')).toMatchObject({ type: 'index', relation: 'absent' });
	expect(description.diagnostics).toEqual(resolution.diagnostics);
	expect(description.diagnostics.map(({ code }) => code)).toEqual([
		'missing-column',
		'missing-table',
		'opaque-reference',
	]);
	expect(description.diagnostics[0]?.target).not.toBe(resolution.diagnostics[0]?.target);
	const schemaJson = JSON.stringify(catalog);
	const resolutionJson = JSON.stringify(resolution);
	expect(describeMysqlSchema(JSON.parse(schemaJson), { resolution: JSON.parse(resolutionJson) })).toStrictEqual(
		description,
	);
	expect(
		describeMysqlSchema(catalog, { resolution: { ...resolution, links: [] } }).objects.find(
			({ name }) => name === 'opaque_key',
		),
	).toMatchObject({ type: 'index', relation: 'original' });
	expect(JSON.stringify(catalog)).toBe(schemaJson);
	expect(JSON.stringify(resolution)).toBe(resolutionJson);
});

test('keeps the old index detached when a new table reuses the indexed name', () => {
	const catalog = parseMysqlSchema(`
		CREATE TABLE original.a (id INT);
		USE app;
		RENAME TABLE original.a TO b;
		CREATE INDEX old_ix ON b (id);
		ALTER TABLE b RENAME TO c;
		CREATE TABLE b (id INT);
		CREATE INDEX new_ix ON b (id);
	`);
	const description = describeMysqlSchema(catalog);
	expect(description.objects).toMatchObject([
		{ type: 'table', schema: 'original', name: 'a' },
		{ type: 'index', name: 'old_ix', schema: 'app', relation: 'b', terms: [{ column: 'id' }] },
		{ type: 'table', name: 'b', schema: 'app', children: [{ name: 'new_ix' }] },
	]);
	expect(description.diagnostics).toMatchObject([{ kind: 'index', code: 'ambiguous-table', statementIndex: 3 }]);
	expect(describeMysqlSchema(JSON.parse(JSON.stringify(catalog)))).toStrictEqual(description);
});
