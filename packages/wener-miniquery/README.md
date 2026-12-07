SQL Where like **safe** filter expression for ORM.

- Impl 1% of SQL to support 99% of use cases.
- Reference
  - [MiniQuery](https://wener.me/notes/languages/miniquery)

**Structure**

- src/ast
  - AST based parse/format/eval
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
  - PostgreSQL 18 queries, common writes and schema DDL, with an independent AST
  - `@wener/miniquery/postgres` parses supported scripts; `@wener/miniquery/postgres/query` parses one query
  - [PostgreSQL API and supported syntax](src/postgres/README.md)
- src/doc
  - Document Query
  - MongoDB like query DSL
  - best for intermediate representation structured query
  - format to SQL/MiniQuery then processed by src/ast or src/mikro-orm

**SQL dialect entry points**

- `@wener/miniquery/{mysql,postgres}/ast` exposes AST types, available constants, and a visitor. It loads no parser or formatter.
- `@wener/miniquery/{mysql,postgres}/query` parses and formats one query using the same AST, without loading the statement parser.
- `@wener/miniquery/{mysql,postgres}` provides the complete supported statement and script API for the dialect.

**Development**

- `pnpm generate` / `just generate`: regenerate all Peggy 5.1.1 parsers. `just generate-check` checks the generated files.
- `pnpm test:sql`: run the [SQL corpus and dialect checks](tests/README.md), including MySQL, Doris, PostgreSQL and MiniQuery.
- `pnpm test`: run all package tests, including the SQL corpus, PostgreSQL prepare checks and ORM integration tests.
