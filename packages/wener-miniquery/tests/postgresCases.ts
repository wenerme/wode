// Shared oracle corpus: all valid SQL is prepared, never executed.
export const postgresOracleSchema = `
CREATE TEMP TABLE account (id int PRIMARY KEY, team int, label text, active boolean, payload jsonb);
CREATE TEMP TABLE incoming (id int PRIMARY KEY, label text);
CREATE TEMP TABLE archive (id int PRIMARY KEY);
`;

export const postgresValidQueries = [
	`SELECT 'it''s' AS "Mixed Case", $tag$one;/*two*/'three$tag$, 'back\\slash'`,
	'SELECT /* for /* nested */ update */ id FROM account -- remaining comment',
	'SELECT (ARRAY[1, 2])[1], (1, 2), CAST($1 AS numeric(10, 2)), $2::timestamp(3) with time zone, $1::numeric',
	'SELECT -2^3 + 2*-3, 12. + .1e+2, 123456789012345678901234567890',
	"SELECT id FROM account WHERE NOT active OR id NOT BETWEEN SYMMETRIC 2 AND 3 AND label NOT ILIKE 'x%'",
	"SELECT payload -> 'item' ->> 'id', CASE WHEN label IS NOT DISTINCT FROM 'z' THEN label ELSE 'q' END FROM account",
	'SELECT id FROM account WHERE id IN (SELECT id FROM incoming) AND active IS NOT UNKNOWN',
	"SELECT row_number FROM (SELECT 1 AS row_number) AS s WHERE NOT EXISTS (SELECT 1 FROM account WHERE label = 'n')",
	'SELECT DISTINCT ON (team) team, id FROM account ORDER BY team, id DESC NULLS LAST OFFSET 0 ROWS LIMIT 3',
	'WITH RECURSIVE n(i) AS (VALUES (1) UNION ALL SELECT i + 1 FROM n WHERE i < 3) SELECT * FROM n ORDER BY i',
	'WITH v AS NOT MATERIALIZED (SELECT id FROM incoming) SELECT id FROM v',
	'WITH v AS MATERIALIZED (VALUES (1)) SELECT * FROM v',
	'SELECT 1 EXCEPT SELECT 2 UNION ALL SELECT 3 INTERSECT SELECT 3 ORDER BY 1 LIMIT ALL',
	'(SELECT id FROM account ORDER BY id LIMIT 2) UNION ALL SELECT id FROM incoming',
	'SELECT q.id FROM (account AS a JOIN incoming AS i USING (id)) AS q',
	'SELECT id FROM account LEFT OUTER JOIN incoming USING (id)',
	'SELECT account.* AS id FROM account',
	'SELECT a.id, s.x, s.n FROM account AS a CROSS JOIN LATERAL generate_series(1, a.id) WITH ORDINALITY AS s(x, n)',
	'SELECT * FROM (SELECT 1 AS i)',
	'SELECT team, count(*) FILTER (WHERE active), array_agg(DISTINCT id ORDER BY id) FROM account GROUP BY team HAVING count(*) > 0',
	"SELECT CURRENT_DATE, COALESCE(label, 'x'), NULLIF(id, 0), GREATEST(id, team), left(label, 1) FROM account",
	'SELECT FROM account',
	'SELECT 1 OFFSET (1+2) ROWS',
	'SELECT 1 ISNULL, id NOTNULL FROM account',
	`SELECT EXTRACT(EPOCH FROM INTERVAL '1 min'), label COLLATE "C" ~ '^[a-z]' FROM account`,
	`SELECT INTERVAL (3) '1.234 seconds', CAST('1 second' AS INTERVAL(4))`,
	`SELECT make_interval(secs => 60), CURRENT_TIMESTAMP(6), CURRENT_SCHEMA, CAST('[]' AS JSON)`,
	'SELECT TRUE IS TRUE = FALSE, FALSE = TRUE IS FALSE, TRUE IS TRUE IS FALSE, TRUE IS TRUE IN (TRUE)',
	'SELECT TRUE IS DISTINCT FROM FALSE = TRUE',
	'SELECT a, b FROM (VALUES (1,2)) AS t(a,b) GROUP BY (a,b)',
	'SELECT 1 left, 2 select FROM account',
	"SELECT 'a' -- standard string continuation\n 'b' AS v",
] as const;

export const postgresValidWrites = [
	'INSERT INTO archive (id) SELECT id FROM incoming ON CONFLICT DO NOTHING RETURNING id',
	'INSERT INTO account (id, label) VALUES (1, $$x;y$$) ON CONFLICT ON CONSTRAINT account_pkey DO UPDATE SET label = excluded.label RETURNING id',
	'INSERT INTO account DEFAULT VALUES RETURNING *',
	'INSERT INTO account (id, active) VALUES (1, DEFAULT), (2, false) RETURNING id',
	'UPDATE account AS a SET label = i.label FROM incoming AS i WHERE a.id = i.id RETURNING a.id',
	'DELETE FROM account AS a USING incoming AS i WHERE a.id = i.id RETURNING a.id',
	'WITH gone AS (DELETE FROM account WHERE id = $1 RETURNING id) INSERT INTO archive SELECT id FROM gone RETURNING id',
	'WITH gone AS (DELETE FROM account WHERE id = $1 RETURNING id) SELECT id FROM gone',
] as const;

export const postgresInvalidSyntax = [
	'SELECT 1 +',
	'SELECT 1 = 2 = 3',
	'SELECT 1 WHERE 2 IN ()',
	'SELECT id FROM account LEFT JOIN incoming',
	'SELECT * FROM (account)',
	'SELECT * AS id FROM account',
	'SELECT DISTINCT FROM account',
	'SELECT 1 OFFSET 1+2 ROWS',
	'SELECT EXTRACT(SELECT FROM CURRENT_DATE)',
	'SELECT TRUE IS DISTINCT FROM FALSE IS TRUE',
	"SELECT 'a' 'b'",
	"SELECT 'a' /* nested /* block */\n comment */ 'b'",
	'SELECT 1 LIMIT 2, 3',
	'VALUES (1,)',
	'VALUES (DEFAULT)',
	'INSERT INTO account (id) VALUES (1) ON CONFLICT DO UPDATE SET id = 1',
	'UPDATE account SET id = 1, RETURNING id',
	'DELETE FROM account WHERE RETURNING id',
] as const;
