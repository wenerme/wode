# MySQL schema catalog

Use `@wener/miniquery/mysql/schema` to inspect declarations in MySQL SQL or an existing MySQL AST.

```ts
import { buildMysqlSchema, parseMysqlSchema } from '@wener/miniquery/mysql/schema';

const schema = parseMysqlSchema('CREATE TABLE app.users (id bigint unsigned PRIMARY KEY, name varchar(80))');
const declaredId = schema.databases.app.tables.users.definitions[0].columns.id;
// declaredId.dataType is 'bigint unsigned'; declaredId.attributes includes the inline primary key.

// Use buildMysqlSchema(statements, options) to collect already parsed statements.
```

- MySQL databases are keyed under `databases`. A `USE` statement changes the context for following names. Set `defaultDatabase` for an initial database, or use explicit qualification. If neither is known, objects go in `unqualified`. Doris catalog-qualified names have a separate `catalogs[catalog].databases[db]` hierarchy. Names are not joined with dots or case-folded.
- Table declarations retain the original CREATE AST, including table options, compression, partitioning, LIKE and AS SELECT. Each declaration has an ordered `items` list, a `columns` lookup, and `columnOrder`. Column types and attribute values retain their SQL spelling; values and generated expressions are not evaluated. Index parts distinguish column names, prefix lengths, ordering, and expressions. Constraints retain key parts, check expressions and recognized foreign-key details. Unrecognized fragments stay as raw SQL.
- Views retain their query AST and explicit column lists. Standalone indexes and table alterations are grouped with the named table, including references to tables not declared in the input. Structured column alterations keep `FIRST` and `AFTER` placement separate from the column definition. No definitions are inferred from the current server, from a query, or from the table referenced by `LIKE`.
- `definitions` preserves repeated declarations. `statements` retains the original schema and context AST, including DROP, RENAME and SET, in input order. It omits ordinary queries and data writes. `unresolved` identifies entries that could not be fully indexed. Neither a DROP nor an ALTER rewrites prior declarations.

`parseMysqlSchema` accepts the same parser options as `parseMysql`, including `mysqlVersion` for executable comments and `dialect: 'doris'`. Also pass `dialect: 'doris'` to `buildMysqlSchema` when collecting Doris AST. The catalog covers the DDL accepted by the parser; it does not add support for stored-routine or trigger definitions. It is JSON-serializable, uses null-prototype lookup records, and shares the caller's AST nodes when built from AST. It does not execute any SQL or approximate a live server catalog.

## Resolve references

```ts
import { parseMysqlSchema, resolveMysqlSchema } from '@wener/miniquery/mysql/schema';

const schema = parseMysqlSchema(`
  CREATE TABLE app.orders (customer_id bigint, FOREIGN KEY (customer_id) REFERENCES customers (id));
  CREATE TABLE app.customers (id bigint PRIMARY KEY);
`);
const { links, diagnostics } = resolveMysqlSchema(schema);
```

This optional pass links foreign-key declarations, explicit index keys, and table `LIKE` clauses. It uses the owning table's database for an unqualified `REFERENCES` target and the current `USE` or initial context for an unqualified `LIKE` source. Database and table keys use exact spelling. Columns match using MySQL 8.4's system-charset lowercase mappings or ASCII case folding in Doris, without accent folding or Unicode normalization. MySQL table-level foreign keys look for permanent tables. Inline `REFERENCES` attributes are marked `inline: true` because MySQL 8.4 does not enforce them. If the target column list is omitted, the resolver can link the table but does not infer columns. Doris column `KEY` describes membership in the table's key, not a standalone index.

`target` uses catalog keys and a `definitionIndex` into the target table's `definitions`. Inline keys point to their own declaration. Other references with multiple candidate declarations are reported instead of selecting one. `columns` preserves each explicit column request; `column` is present only when it matches a column in the target declaration. Index expressions are skipped.

Both arrays use `statementIndex` into `schema.statements` and a per-statement `referenceIndex` to identify the source. A known table still produces a link when some of its columns cannot be matched. A rename or drop can make a declaration uncertain; a reference is not linked to a later table just because it reuses the name. `diagnostics` supplies machine-readable `code` values and a `message`, separately from the builder's `unresolved` list. Resolving does not mutate the catalog, expand copied columns, apply `ALTER` actions, or check engine-specific constraint enforcement.

`describeMysqlSchema(schema, { resolution })` projects to the common `SchemaDescription` from `@wener/miniquery/schema`. Omit the options to resolve automatically. The view shows declared columns and inline keys, semantic `COMMENT` clauses, and standalone indexes (nested when the owner is known). It does not project `ALTER` changes. A database declaration is a `schema` object. For other objects, `schema` and `catalog` come from written qualifiers or `USE`, not from the initial `defaultDatabase` or `defaultCatalog` used for native lookups.
