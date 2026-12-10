import { PGlite } from '@electric-sql/pglite';
import { formatPostgres, parsePostgres } from '@wener/miniquery/postgres';
import { formatPostgresQuery, parsePostgresQuery } from '@wener/miniquery/postgres/query';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import {
	postgresInvalidSyntax,
	postgresOracleSchema,
	postgresValidQueries,
	postgresValidWrites,
} from './postgresCases';

describe('PostgreSQL syntax and formatting against the PGlite server', () => {
	let db: PGlite;
	beforeAll(async () => {
		db = new PGlite();
		await db.exec(postgresOracleSchema);
	});
	afterAll(async () => {
		await db?.close();
	});

	async function prepare(sql: string) {
		// A newline keeps the terminator outside any end-of-input line comment.
		await db.exec(`PREPARE miniquery_case AS ${sql}\n; DEALLOCATE miniquery_case`);
	}

	test.each(postgresValidQueries)('queries round-trip in both profiles: %s', async (sql) => {
		const query = parsePostgresQuery(sql);
		expect(parsePostgres(sql)).toEqual([query]);
		expect(parsePostgres(sql, { locations: true })[0]).toEqual(parsePostgresQuery(sql, { locations: true }));
		await prepare(sql);
		for (const layout of ['compact', 'pretty'] as const) {
			const formatted = formatPostgresQuery(query, { layout });
			expect(parsePostgresQuery(formatted)).toEqual(query);
			await prepare(formatted);
		}
	});

	test.each(postgresValidWrites)('writes round-trip only in the default profile: %s', async (sql) => {
		const statements = parsePostgres(sql);
		expect(statements).toHaveLength(1);
		expect(() => parsePostgresQuery(sql)).toThrow(SyntaxError);
		await prepare(sql);
		for (const layout of ['compact', 'pretty'] as const) {
			const formatted = formatPostgres(statements, { layout });
			expect(parsePostgres(formatted)).toEqual(statements);
			await prepare(formatted);
		}
	});

	test.each(postgresInvalidSyntax)('rejects SQL the server rejects: %s', async (sql) => {
		expect(() => parsePostgres(sql)).toThrow(SyntaxError);
		await expect(prepare(sql)).rejects.toMatchObject({ code: '42601' });
	});

	test('preserves PostgreSQL subscript dimensions when formatting', async () => {
		for (const base of ['(ARRAY[ARRAY[7]])', '(SELECT ARRAY[ARRAY[7]])']) {
			const multidimensional = `SELECT ${base}[1][1] AS n`;
			const separatelyGrouped = `SELECT (${base}[1])[1] AS n`;
			for (const layout of ['compact', 'pretty'] as const) {
				const formatted = formatPostgresQuery(parsePostgresQuery(multidimensional), { layout });
				const grouped = formatPostgresQuery(parsePostgresQuery(separatelyGrouped), { layout });
				await expect(db.query(formatted)).resolves.toMatchObject({ rows: [{ n: 7 }] });
				await expect(db.query(grouped)).rejects.toMatchObject({ code: '42804' });
			}
		}
	});
});
