# Search syntax

GitHub / Google style search queries: keywords, `field:value` qualifiers, `AND` / `OR` / `NOT`,
parentheses and comments.

```ts
import { formatSearch, optimizeSearchExpr, parseSearch } from '@wener/miniquery/search';

const expr = parseSearch('is:open label:bug-fix -author:bot size:>=10 (a OR b)');
formatSearch(expr); // 'is:open label:bug-fix -author:bot size:>=10 (a OR b)'
optimizeSearchExpr(parseSearch('NOT is:=ok')); // [{ type: 'compare', field: 'is', operator: 'ne', ... }]
```

## Syntax

| Input                                       | Meaning                                            |
| ------------------------------------------- | -------------------------------------------------- |
| `hello world`                               | keywords                                           |
| `"exact phrase"`, `-word`, `-"x"`           | exact keyword, negation                            |
| `is:open`, `-is:open`, `+is:open`           | `match`; `-` negates, `+` has no effect            |
| `size:=1` `:!=` `:>` `:>=` `:<` `:<=`       | `eq`, `ne`, `gt`, `gte`, `lt`, `lte`               |
| `owner:@me`, `owner:!=@me`                  | mention value (`eq` / `ne`)                        |
| `@AI:"where is my car"`                     | mention qualifier (`mention: true`)                |
| `created:2024-01-01..2024-02-01`, `n:*..10` | range, `*` is an open end                          |
| `n:[1,10)`, `n:(,5]`                        | interval; `(` `)` exclusive, a missing end is open |
| `a OR b AND NOT c`                          | precedence `NOT` > `AND` > `OR` > juxtaposition    |
| `(a OR b) c`, `NOT(a)`                      | groups                                             |
| block comments                              | kept as `comment` nodes between items              |

Values are numbers (`-1.5`, `1e3`), dates (`2024-01-01`, `2024-01-01T10:00:00.123+08:00`), quoted strings
(`"a \"b\""`) or bare words (`foo-bar`, `1.2.3`, `a@b.com`, `f(x)`). `true`, `false` and `null` are bare
words. Fields are dotted identifiers. Operators are upper case: `a and b` is three keywords.

## Lenient parsing

`parseSearch` never throws. Text that is not valid syntax becomes keywords (`a:`, `+a`, `"a"b`); a `(` or
`"` left open runs to the end of input; an unmatched `)` and empty groups such as `()` are dropped.

## AST

`SearchExpr` is a list of `Expr` (see `types.ts`): `keyword`, `compare`, `logical` (`and` / `or`, two or more
operands), `not`, `parentheses`, `comment`. `false` flags are omitted. Values are
`{ type: 'literal', value, format? }` (`format` is `date`, `date-time` or `mention`) or ranges with optional
`minimum` / `maximum`.

`formatSearch` writes an expression back so that `parseSearch` reads the same expression: it adds parentheses
where precedence requires them and quotes values that would otherwise read differently (`"123"`, `""`, `"@me"`).
`optimizeSearchExpr` simplifies without changing what matches (with SQL-style `NULL` semantics): removes
comments that are not list items, unwraps single-item groups, folds `NOT` into `-`, rewrites `-a:>1` as
`a:<=1`, and flattens nested `AND` / `OR`.

## Known limits

Formatting reproduces the expression for well-formed input. Malformed input kept as keywords may read back
differently once formatted:

- `AND`, `OR`, `NOT` used as plain keywords (`a OR`, `x ) AND y`) may read back as operators; quote them
  (`"OR"`) to search for the word.
- text around a dropped unmatched `)`, and keywords that hold a stray `"` (`-"x y"z`).

Comments between an operator and its operand (`a /* c */ OR b`) end the expression: `OR` becomes a keyword.
