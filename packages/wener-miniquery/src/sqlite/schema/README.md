# SQLite schema catalog

Use `@wener/miniquery/sqlite/schema` to inspect declarations in SQLite SQL or an existing SQLite AST.

```ts
import { buildSqliteSchema, parseSqliteSchema } from '@wener/miniquery/sqlite/schema';

const schema = parseSqliteSchema('CREATE TABLE users (id INTEGER PRIMARY KEY) STRICT;', { locations: true });
const table = schema.databases.main.tables.users;
const id = table.definitions[0].columns.id;

// Use buildSqliteSchema(statements) when you already have a SqliteStatement array.
```

`parseSqliteSchema` takes the same options as `parseSqlite` and accepts the same SQL syntax. `buildSqliteSchema` accepts a readonly statement array and has no build options currently. Both return a JSON-serializable catalog. AST nodes are shared with the supplied array when building from AST. Treat them as read-only if the caller also uses them.

`databases` always includes `main` and `temp`. Explicit schema qualifiers register their database name without opening any files. Database, table, view, index and column lookup dictionaries have null prototypes and lowercase only ASCII letters in their keys. Identifier values preserve the original spelling and quoting, including the first explicit spelling of each database name. A name such as `"a.b"` uses one key, while `a.b` uses a database key and an object key.

- Each table's `definitions` contains declaration entries in input order. An entry exposes the full `CreateTable` AST in `statement`, names in `columnOrder`, and the first native column AST for each name in `columns`. For `CREATE TABLE AS SELECT`, the entry retains its query, `columnsComplete` is false, and both column collections are empty.
- View and index `definitions` contain the native `CreateView` and `CreateIndex` ASTs. They retain explicit view columns, view queries, index expressions, ordering and partial predicates.
- Unqualified table and view declarations go in `main` unless marked `TEMP`. An index name's explicit database qualifier takes precedence. `ALTER TABLE` and indexes also appear on the table entry, even for a qualified table with no declaration in the input.
- For unqualified relation references, the catalog can use preceding declarations in `temp` and then `main`. It does not infer attachment order or replay drops, renames or rollbacks. Those changes can invalidate earlier lookup evidence; a later declaration can establish the name again. Qualify uncertain targets or inspect the original AST in `unresolved`.

`statements` retains DDL, PRAGMA and transaction or savepoint control in input order. Queries, DML and EXPLAIN are omitted. `unresolved` explains why a retained statement could not be placed or associated. A DROP stays in the ordered log. ALTER, DROP, changes to PRAGMA settings, and transaction control leave the declaration entries intact. The catalog therefore describes the supplied declarations even when running the same script would rename, remove or roll back objects. SQL execution and live schema inspection are outside this API's scope.

## Resolve references

```ts
import { parseSqliteSchema, resolveSqliteSchema } from '@wener/miniquery/sqlite/schema';

const schema = parseSqliteSchema(`
  CREATE TABLE orders (customer_id INTEGER REFERENCES customers);
  CREATE TABLE customers (id INTEGER PRIMARY KEY);
`);
const { links, diagnostics } = resolveSqliteSchema(schema);
```

This optional pass resolves foreign keys and `CREATE INDEX` targets and explicit columns, including SQLite's single-quoted index column names. A foreign key looks up its target in the source table's database. When the referenced columns are omitted, it uses the target declaration's primary key if it can identify one unambiguously. An index with an explicit database qualifier uses that database. Unqualified index and `ALTER` targets use declaration evidence without guessing attachment order. Where there is no earlier binding or conflicting evidence, a later declaration can supply a target. Even for a qualified lookup, an intervening drop, rename, or rollback can leave the particular declaration uncertain.

A link's target and resolved column use the catalog's ASCII-folded keys. The original requested column spelling remains in `requested`. Both links and diagnostics identify their source with `statementIndex` into `schema.statements` and a per-statement `referenceIndex`. A table link is still useful when column matching is incomplete, so those issues are returned separately in `diagnostics`. The resolver does not mutate the catalog, bind index expressions or views, or compute the effect of migrations.

`describeSqliteSchema(schema, { resolution })` projects to the common `SchemaDescription` from `@wener/miniquery/schema`. Omit the options to resolve automatically. The view includes explicit columns, primary and unique keys, and declared indexes. A written database qualifier or `TEMP` becomes `schema`; an unqualified declaration does not gain a `main` qualifier from the catalog. An index with no confirmed owner stays at the top level, even if it has a known database qualifier.
