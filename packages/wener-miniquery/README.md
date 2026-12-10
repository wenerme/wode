SQL Where like **safe** filter expression for ORM.

- Impl 1% of SQL to support 99% of use cases.
- Reference
  - [MiniQuery](https://wener.me/notes/languages/miniquery)

**Structure**

- src/ast
  - AST based parse/format/eval
- src/eval and src/doc/eval
  - Compile MiniQuery and Doc Query to reusable in-memory predicates. See the [evaluation contract](src/eval/README.md).
- src/mikro-orm
  - MikroORM based query builder
  - SQL to MikroORM [Query Builder](https://mikro-orm.io/docs/query-builder)
- src/mysql
  - MySQL / Apache Doris statement parser (peggy) for audit, parsing and validation
  - `parseMysql(sql, { dialect: 'mysql' | 'doris' })`, `formatMysql`, `analyzeMysql`, `visitMysql`
  - independent AST under `src/mysql/ast`, following the package's plain-object node design pattern
  - includes structured DDL/data access for CREATE, ALTER, DROP INDEX, LOAD DATA, RENAME and LOCK TABLES
  - native SQL syntax only; Doris extensions require `dialect: 'doris'`
  - `parseMysqlScript` captures comment nodes, optimizer hints and executable version comments; see [MySQL API](src/mysql/README.md)
  - `@wener/miniquery/mysql/query` parses a single query without loading the statement parser
- src/postgres
  - PostgreSQL queries, common writes and schema DDL, with an independent AST targeting PostgreSQL 19 syntax
  - `@wener/miniquery/postgres` parses supported scripts; `@wener/miniquery/postgres/query` parses one query
  - [PostgreSQL API and supported syntax](src/postgres/README.md)
- src/promql
  - Prometheus expressions: `parsePromql`, `formatPromql`, and an independent AST with `visitPromql`
  - `@wener/miniquery/promql/ast` loads only the model and visitor; `@wener/miniquery/promql` parses one expression
  - [PromQL API and supported syntax](src/promql/README.md)
- src/sqlite
  - SQLite queries, writes and schema DDL, with an independent AST
  - [SQLite API and supported syntax](src/sqlite/README.md)
- src/doc
  - Document Query
  - MongoDB like query DSL
  - best for intermediate representation structured query
  - format to SQL/MiniQuery then processed by src/ast or src/mikro-orm

**In-memory evaluation**

```ts
import { parseQuery } from '@wener/miniquery/ast';
import { compilePredicate } from '@wener/miniquery/eval';
import { compileDocumentPredicate } from '@wener/miniquery/doc/eval';

const rows = [{ profile: { age: 21 } }, { profile: { age: 15 } }, {}];
rows.filter(compilePredicate(parseQuery('profile.age >= 18')));
rows.filter(compileDocumentPredicate({ 'profile.age': { $gte: 18 } }));
// Both keep only the first row.
```

Both entries compile the same expression AST without loading a parser. The new predicates use SQL-style null
logic, not the legacy `resolveQuery` behavior. Custom functions and regex matching are opt-in.

**SQL dialect entry points**

- `@wener/miniquery/{mysql,postgres,sqlite}/ast` exposes AST types, available constants, and a visitor. It loads no parser or formatter.
- `@wener/miniquery/{mysql,postgres,sqlite}/query` parses and formats one query using the same AST, without loading the statement parser.
- `@wener/miniquery/{mysql,postgres,sqlite}` provides the complete supported statement and script API for the dialect.
- `@wener/miniquery/{mysql,postgres,sqlite}/schema` collects SQL or DDL AST into dialect-specific, JSON-serializable catalogs. Each catalog keeps declarations and their ordered changes without executing them. See the [MySQL](src/mysql/schema/README.md) and [SQLite](src/sqlite/schema/README.md) schema guides.

Pass a script containing multiple statements to `parse*Schema`. For multiple files, parse them separately and pass their ASTs in order to one `build*Schema` call. This keeps cross-file context without asking the parser to hold one large script. The builders index only supported DDL, retain schema context, and skip ordinary queries and writes. MySQL can also retain opaque `Unknown` nodes without indexing them. Parsing still follows the dialect parser's syntax support. The catalog is in memory, not streamed.

Call `resolveMysqlSchema`, `resolvePostgresSchema`, or `resolveSqliteSchema` when you need links between declarations. This optional pass returns `{ links, diagnostics }` without changing the catalog. It matches foreign keys, indexes, and supported `LIKE` or `INHERITS` clauses against the supplied declarations, including declarations in later files. Diagnostics describe what could not be linked; they do not validate SQL or describe a live database.

**Shared schema view**

```ts
import { describeMysqlSchema, parseMysqlSchema } from '@wener/miniquery/mysql/schema';
import type { SchemaDescription } from '@wener/miniquery/schema';

const view: SchemaDescription = describeMysqlSchema(parseMysqlSchema('CREATE TABLE users (id INT PRIMARY KEY);'));
```

`describePostgresSchema` and `describeSqliteSchema` return the same display shape. Each adapter accepts an optional `{ resolution }` computed for its catalog. The view exposes `objects` and `diagnostics`, with declared `columns` and owned `children`. Cross-object links, original SQL details, and ordered changes stay in the dialect catalog and resolver. `@wener/miniquery/schema` exports only types and loads no parser.

`schema` and `catalog` are optional. MySQL databases and SQLite database aliases use `schema`. MySQL's initial lookup defaults and SQLite's implicit `main` do not supply display qualifiers; explicit SQL context such as `USE` or `TEMP` does. An explicitly known PostgreSQL database maps to `catalog`. This is a view of declarations: it does not infer columns from queries or replay migrations.

**Development**

- `pnpm generate` / `just generate`: regenerate all Peggy 5.1.1 parsers. `just generate-check` checks the generated files.
- `pnpm test:sql`: run the [SQL corpus and dialect checks](tests/README.md), including MySQL, Doris, PostgreSQL, SQLite and MiniQuery.
- `just promql-oracle`: compare the PromQL fixtures with a local `promtool`, without evaluating any queries.
- `pnpm test`: run all package tests, including the SQL corpus, PostgreSQL prepare checks and ORM integration tests.
