# PostgreSQL SQL

This module handles a subset of [PostgreSQL 19](https://www.postgresql.org/docs/19/release-19.html) syntax, with a dialect-specific
AST. Use the default entry for supported queries, data changes and schema DDL,
and `/query` when you only need one query. `@wener/miniquery/postgres/ast`
exposes the shared AST types and `visitPostgres` without loading any parser
or formatter. A type-only import adds no runtime code.

```ts
import { formatPostgres, parsePostgres } from '@wener/miniquery/postgres';
import { formatPostgresQuery, parsePostgresQuery, visitPostgres } from '@wener/miniquery/postgres/query';

const script = parsePostgres('CREATE TABLE log (id int PRIMARY KEY); INSERT INTO log (id) VALUES ($1) RETURNING id');
const query = parsePostgresQuery('SELECT DISTINCT ON (user_id) user_id, id FROM log ORDER BY user_id, id DESC');

const statements = formatPostgres(script, { layout: 'pretty', trailingSemicolon: true });
const sql = formatPostgresQuery(query);
visitPostgres(query, (node) => {
	/* inspect a semantic node */
});
```

- `parsePostgres` returns a `PostgresStatement[]`. Comments and empty statements
  are ignored; truly unsupported syntax throws `SyntaxError`.
- `parsePostgresQuery` returns one `PostgresQuery`, with at most one trailing
  semicolon. It rejects DDL and writes, including writes inside a CTE, and does
  not load the statement parser. A successful parse is **not** a guarantee of read-only execution or an
  authorization check. SQL functions, operators and other server objects may
  have side effects.
- `/query` also formats without loading the write formatter. For an AST with a
  data-modifying CTE, use `formatPostgresQuery` or `formatPostgres` from the
  default entry; the query-only formatter rejects such ASTs.
- Pass `{ locations: true }` to include UTF-16 `{ start, end }` offsets on AST
  nodes. `visitPostgres` visits nodes depth first; return `true` to skip children.
- Formatting normalizes aliases, identifiers, whitespace and parentheses without
  retaining comments. Re-parsing the result produces the same semantic AST
  (source offsets excluded). Parameter nodes retain the explicit 1-based `$n`
  index and numeric literals retain the original token, including large values.

## Formatting

The default `compact` layout keeps statements short and separates them with `;\n`.
Use `{ layout: 'pretty' }` with `formatPostgres`, `formatPostgresQuery`, or
`formatPostgresExpr` to break at clauses and indent nested queries and DDL lists.
Pretty mode aligns column names, types, and clauses in `CREATE TABLE` and uses
operator precedence to omit redundant parentheses. It keeps parentheses where
required, such as a CHECK constraint's delimiters or a grouped right operand.
`CREATE INDEX` keeps the key list and clauses inline, even in pretty mode.
Set `indent` to a string of spaces or tabs (default: two spaces). Script and
query formatters accept `trailingSemicolon: true`; expressions never get a
terminator. Neither layout re-indents function bodies, multiline strings, or
other literal content. There is no line-width override.

Both layouts now default to `quoteIdentifiers: 'minimal'`: ordinary lowercase
names such as `subject_id`, `text`, and `jsonb` are emitted unquoted. Names that
need quoting to preserve their case, boundaries, or meaning stay quoted.
Set `quoteIdentifiers: 'always'` for the former all-quoted spelling. The exported
`quotePostgresIdent` helper still always quotes its input.

Consecutive subscripts keep their dimension list: `a[1][2]` is different from
`(a[1])[2]`. When constructing an AST by hand, set `groupedBase: true` on the
outer `Subscript` to request the latter form.

## Supported syntax

| Area                              | Supported forms                                                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Query                             | `SELECT`, `DISTINCT ON`, `VALUES`, `WITH [RECURSIVE]`, materialized CTEs, subqueries, `UNION`, `INTERSECT`, `EXCEPT`                                                                                                           |
| Clauses                           | `FROM`, `WHERE`, `GROUP BY`, `HAVING`, `ORDER BY` with `NULLS FIRST/LAST`, `LIMIT`, `OFFSET`                                                                                                                                   |
| Relations                         | Qualified tables, derived tables, functions with `LATERAL` and `WITH ORDINALITY`, `ON` / `USING` / `NATURAL` / `CROSS` joins                                                                                                   |
| Expressions                       | `$n`, `::` / `CAST`, comparisons, boolean logic and predicates, `CASE`, calls (including named arguments), aggregate `FILTER`, arrays, common infix operators, `COLLATE`, `EXTRACT`, and simple interval literals              |
| Writes (default only)             | `INSERT` from `VALUES` (including `DEFAULT` cells), `DEFAULT VALUES` or a query, `ON CONFLICT` with column or named-constraint targets (including PostgreSQL 19 `DO SELECT` with optional locking), `UPDATE … FROM`, `DELETE … USING`, `RETURNING`, and writes in CTEs |
| Tables and indexes (default only) | `CREATE TABLE` (including `LIKE` and `AS`), column and table constraints, generated and identity columns, `CREATE INDEX` (including expression and partial indexes), common `ALTER TABLE` actions, `DROP TABLE` / `DROP INDEX` |
| Schema objects (default only)     | Common `CREATE FUNCTION`, `VIEW`, `TRIGGER`, `SEQUENCE`, `SCHEMA`, `EXTENSION` and `TYPE … AS ENUM`, plus `COMMENT ON` and supported `DROP` forms                                                                              |
| Schema scripts (default only)     | Simple `BEGIN` / `COMMIT` / `ROLLBACK`, `SET`, `DO`, and table `GRANT`                                                                                                                                                         |

The lexer assumes the default `standard_conforming_strings = on`. It handles
quoted identifiers, standard and dollar-quoted strings, decimal/exponent number
tokens, line comments, and nested block comments. Escape strings (`E'…'`), other
string modes, and non-decimal number tokens are not yet supported.

This is not full PostgreSQL validation. It does not resolve names, types,
operators, permissions or schema-dependent restrictions. Routine bodies are
decoded SQL strings, not parsed PL/pgSQL. Advanced DDL (such as partitions
and exclusion constraints), `MERGE`, `SELECT INTO`, locking
clauses, `FETCH`, `OVER`/`WINDOW`, and other unmodeled syntax are rejected
instead of returning an unknown-statement node.

PostgreSQL 19 `DO SELECT` is parsed as an `Insert` with `onConflict.action: 'SELECT'`.
The parser retains its optional locking clause and predicate. As in the server's
raw grammar, it can produce an AST before the server has checked that a conflict
target and `RETURNING` are present. Other PG19 additions such as window null
treatment, `WAIT FOR LSN`, `REPACK`, and publication options are not yet modeled.
`IGNORE` and `RESPECT` work as column names; use explicit `AS` when using them
as SELECT aliases, as required by PostgreSQL 19.

## Grammar and tests

`grammar/query.peggy`, `expressions.peggy`, and `tokens.peggy` are compiled together
for both entries. `statements.peggy` supplies the script and write rules and
includes the two DDL grammar files only in the default build. Its `CteBody`
accepts queries and supported data modifications, not DDL. `query-entry.peggy`
binds `CteBody` to a query. Peggy omits unreachable rules in each generated parser. Keeping
expressions and subqueries in one compilation lets them reference one another
and share locations, parser options and memoization.

Run `make -C src/postgres gen` with Peggy 5.1.1 or `just generate`. Focused tests
assert AST shape and profile boundaries. `tests/postgres.test.ts` compares both
original and formatted SQL against an in-memory PostgreSQL engine with `PREPARE`;
it never executes the fixture statements.
