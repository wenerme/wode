import { DatabaseSync } from 'node:sqlite';
import { formatSqlite, parseSqlite } from '@wener/miniquery/sqlite';
import { expect, test } from 'vitest';

function fixture() {
	const db = new DatabaseSync(':memory:');
	db.exec(`CREATE TABLE t(id INTEGER PRIMARY KEY, k TEXT UNIQUE DEFAULT 'new', score INT DEFAULT 0);
		CREATE TABLE incoming(id INT, k TEXT, score INT);
		INSERT INTO t VALUES (1,'a',10),(2,'b',20);
		INSERT INTO incoming VALUES (2,'b',21),(4,'d',40);`);
	return db;
}

const writes = [
	`INSERT INTO t DEFAULT VALUES RETURNING id, k AS key`,
	`REPLACE INTO t(id, k, score) VALUES (2, 'b', 31) RETURNING *`,
	`WITH q AS (SELECT id, k, score FROM incoming) INSERT INTO t SELECT * FROM q WHERE true
	 ON CONFLICT(id) DO UPDATE SET score = excluded.score WHERE t.score <> excluded.score
	 ON CONFLICT(k COLLATE BINARY) DO NOTHING ON CONFLICT DO NOTHING RETURNING id`,
	`INSERT INTO t SELECT incoming.* FROM incoming JOIN t AS old ON old.id = incoming.id
	 ON CONFLICT(id) DO UPDATE SET score = excluded.score RETURNING id, score`,
	`INSERT INTO t SELECT * FROM incoming ORDER BY id ON CONFLICT DO NOTHING RETURNING id`,
	`WITH q(x) AS (SELECT max(score) FROM incoming) UPDATE OR FAIL t NOT INDEXED
	 SET (k,score) = ('z',(SELECT x FROM q)) WHERE t.id = 2 RETURNING id, score`,
	`UPDATE t AS dst SET score = i.score FROM incoming AS i WHERE dst.id = i.id RETURNING id, score`,
	`WITH q(x) AS (VALUES (1)) DELETE FROM t WHERE id IN q RETURNING id AS removed`,
];

test.each(writes)('formats a write statement with equivalent native behavior: %s', (sql) => {
	const original = fixture();
	const formatted = fixture();
	try {
		const ast = parseSqlite(sql);
		const text = formatSqlite(ast);
		expect(parseSqlite(text)).toEqual(ast);
		expect(formatted.prepare(text).all()).toEqual(original.prepare(sql).all());
		expect(formatted.prepare('SELECT * FROM t ORDER BY id').all()).toEqual(
			original.prepare('SELECT * FROM t ORDER BY id').all(),
		);
	} finally {
		original.close();
		formatted.close();
	}
});

test('preserves structured UPSERT targets, actions and RETURNING', () => {
	const [statement] = parseSqlite(`INSERT INTO t VALUES (2, 'b', 2)
	 ON CONFLICT(id DESC) WHERE id > 0 DO UPDATE SET (score, k) = (excluded.score, excluded.k)
	 ON CONFLICT DO NOTHING RETURNING *`);
	expect(statement).toMatchObject({
		type: 'Insert',
		source: { type: 'Values' },
		upsert: [
			{
				type: 'Upsert',
				target: { type: 'ConflictTarget', terms: [{ direction: 'DESC' }], where: { type: 'Binary' } },
				action: { kind: 'update', set: [{ columns: [{ name: 'score' }, { name: 'k' }], value: { type: 'Row' } }] },
			},
			{ type: 'Upsert', action: { kind: 'nothing' } },
		],
		returning: [{ expr: { type: 'Star' } }],
	});
});

test('formats script controls and preserves PRAGMA argument form', () => {
	const sql = `;; BEGIN IMMEDIATE TRANSACTION; SAVEPOINT [empty]; ROLLBACK TO [empty];
	 RELEASE [empty]; END TRANSACTION; PRAGMA main.user_version = 3; PRAGMA main.table_info('t');`;
	const ast = parseSqlite(sql);
	expect(ast.map(({ type }) => type)).toEqual([
		'Begin',
		'Savepoint',
		'Rollback',
		'Release',
		'Commit',
		'Pragma',
		'Pragma',
	]);
	expect(ast[5]).toMatchObject({ type: 'Pragma', style: '=', value: { type: 'PragmaNumber', value: '3' } });
	expect(ast[6]).toMatchObject({
		type: 'Pragma',
		style: '()',
		value: { type: 'PragmaName', name: { name: 't', quote: "'" } },
	});
	const text = formatSqlite(ast);
	expect(parseSqlite(text)).toEqual(ast);
	const db = fixture();
	try {
		db.exec(text);
		expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 });
	} finally {
		db.close();
	}
});

test('accepts signed and hexadecimal PRAGMA values without numeric separators', () => {
	const sql = 'PRAGMA cache_size = -2; PRAGMA user_version = +0xA;';
	const ast = parseSqlite(sql);
	const formatted = formatSqlite(ast);
	expect(parseSqlite(formatted)).toEqual(ast);
	const db = fixture();
	try {
		db.exec(formatted);
		expect(db.prepare('PRAGMA cache_size').get()).toEqual({ cache_size: -2 });
		expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 10 });
	} finally {
		db.close();
	}
});

test.each([
	`INSERT INTO t SELECT * FROM incoming ON CONFLICT DO NOTHING`,
	`INSERT INTO t DEFAULT VALUES ON CONFLICT DO NOTHING`,
	`INSERT INTO t VALUES (1, 'a', 2) ON CONFLICT DO NOTHING ON CONFLICT(id) DO NOTHING`,
	`INSERT INTO t VALUES (1, 'a', 2) RETURNING t.*`,
	`UPDATE t SET score=1 LIMIT 2`,
	`DELETE FROM t USING incoming`,
	`PRAGMA foreign_keys(ON, OFF)`,
	`PRAGMA user_version = 1_000`,
	`PRAGMA user_version = 0xF_F`,
])('rejects ambiguous, invalid or unsupported write syntax: %s', (sql) => {
	expect(() => parseSqlite(sql)).toThrow(expect.objectContaining({ name: 'SyntaxError' }));
});
