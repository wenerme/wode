# SQLite

SQLite parser, formatter and AST for browser and server use. The grammar follows the official [SQLite SQL reference](https://sqlite.org/lang.html) and [syntax diagrams](https://sqlite.org/syntaxdiagrams.html). Tests use native SQLite for behavior that a parse/format round trip alone cannot verify.

- `@wener/miniquery/sqlite`: `parseSqlite` and `formatSqlite` for supported statements and scripts, plus the AST API.
- `@wener/miniquery/sqlite/query`: `parseSqliteQuery` and `formatSqliteQuery` for one SELECT or VALUES query, including CTEs. It does not load the script parser or the write and DDL formatters.
- `@wener/miniquery/sqlite/ast`: AST types and `visitSqlite` only; no parser or formatter is loaded.

```ts
import { formatSqliteQuery, parseSqliteQuery } from '@wener/miniquery/sqlite/query';

const ast = parseSqliteQuery('select id from items where json_extract(data, ?) = ? limit ?, ?', {
	locations: true,
});
console.log(formatSqliteQuery(ast));
// SELECT id FROM items WHERE json_extract(data, ?) = ? LIMIT ?, ?
```

## Supported syntax

- [SELECT](https://sqlite.org/lang_select.html), VALUES and WITH, compound queries, common joins, nested queries, table-valued functions, grouping, sorting, windows, and index hints. The join and set-operation trees follow SQLite's left-to-right rules.
- [Expressions](https://sqlite.org/lang_expr.html), including JSON `->` and `->>`, COLLATE, pattern and NULL predicates, rows, named and numbered parameters, blob and numeric literals, CASE and CAST.
- INSERT/REPLACE, [UPSERT](https://sqlite.org/lang_upsert.html), UPDATE with FROM, DELETE and [RETURNING](https://sqlite.org/lang_returning.html). For `INSERT ... SELECT ... FROM ... ON CONFLICT`, use `WHERE true` to disambiguate the UPSERT as SQLite recommends.
- [CREATE TABLE](https://sqlite.org/lang_createtable.html), including foreign keys, generated columns, STRICT and WITHOUT ROWID; CREATE INDEX and VIEW; supported ALTER TABLE operations and DROP. Some ALTER operations require a recent SQLite release.
- PRAGMA, transactions and savepoints, and EXPLAIN for supported statements.

The parser retains identifier spelling and quote style (`"..."`, `` `...` ``, `[...]` and single quotes in name contexts). It retains parameter tokens and does not rewrite the order of arguments in `LIMIT offset, count`. The formatter keeps the spelling of type declarations, including comments within them, because SQLite scans that text to determine type affinity. It normalizes other spacing and drops other comments. SQLite can derive unaliased result column names from expression text; use explicit aliases for computed columns whose names callers or outer queries depend on. `locations: true` returns node ranges as UTF-16 offsets into the original input.

`CURRENT_DATE`, `CURRENT_TIME` and `CURRENT_TIMESTAMP` remain date expressions when used on their own in an expression. SQLite also accepts them as unquoted identifiers in name contexts such as `AS current_date` and `t.current_date`.

When editing a `SqliteTypeName` AST node, omit its optional `source` field to format it from the edited tokens.

This is a syntax parser, not an engine or a read-only guarantee. It does not resolve names or verify functions, affinities or schema constraints. Trigger definitions and virtual table definitions, administrative statements such as ATTACH and VACUUM, and optional UPDATE/DELETE LIMIT syntax are not implemented.

Run `pnpm test:sql` for synthetic AST and native SQLite checks. Run `make -C src/sqlite gen` to regenerate the two Peggy parsers, or `just generate-check` to verify them.
