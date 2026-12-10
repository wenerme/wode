import { PGlite } from '@electric-sql/pglite';
import { formatPostgres, parsePostgres } from '@wener/miniquery/postgres';
import { expect, test } from 'vitest';

test('formatting preserves where a column DEFAULT binds COLLATE', async () => {
	const sql = `CREATE TEMP TABLE defaults_before (
	  collation_on_column text DEFAULT 'x' || 'y' COLLATE "C",
	  collation_on_value text DEFAULT ('x' COLLATE "C")
	)`;
	const [table] = parsePostgres(sql);
	expect(table).toMatchObject({
		type: 'CreateTable',
		kind: 'Definition',
		elements: [
			{ collation: ['C'], constraints: [{ kind: 'Default', expr: { type: 'Binary', operator: '||' } }] },
			{ constraints: [{ kind: 'Default', expr: { type: 'Collate', collation: ['C'] } }] },
		],
	});
	if (table.type !== 'CreateTable' || table.kind !== 'Definition') throw new Error('Expected CREATE TABLE');
	expect(table.elements[1]).not.toHaveProperty('collation');
	const formatted = formatPostgres({ ...table, name: ['defaults_after'] });
	const db = new PGlite();
	try {
		await db.exec(`${sql};\n${formatted};`);
		for (const name of ['defaults_before', 'defaults_after']) {
			const { rows } = await db.query(
				'SELECT attcollation::regcollation::text AS collation FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 ORDER BY attnum',
				[name],
			);
			expect(rows).toEqual([{ collation: '"C"' }, { collation: '"default"' }]);
		}
	} finally {
		await db.close();
	}
});

test.each(['TRUE AND FALSE', 'NOT FALSE', '1 IS NULL', '1 BETWEEN 0 AND 2'])(
	'requires parentheses for DEFAULT %s',
	(expr) => {
		expect(() => parsePostgres(`CREATE TABLE t (x boolean DEFAULT ${expr})`)).toThrow(SyntaxError);
		const ast = parsePostgres(`CREATE TABLE t (x boolean DEFAULT (${expr}))`);
		expect(parsePostgres(formatPostgres(ast))).toEqual(ast);
	},
);
