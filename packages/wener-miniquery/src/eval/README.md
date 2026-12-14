# In-memory MiniQuery evaluation

`@wener/miniquery/eval` takes an expression AST. `compileExpression(expr, options?)` returns a function that
evaluates it on a record. `compilePredicate(expr, options?)` returns a boolean filter for `rows.filter()`. Parse
MiniQuery text separately with `parseQuery` from `@wener/miniquery/ast`. `@wener/miniquery/doc/eval` exposes
`compileDocumentPredicate(query, options?)`, which lowers Doc Query to the same AST without rendering text.
An empty or disabled Doc Query matches every row.

Compile once per query and reuse the result. Field paths, operator dispatch, constant `IN` lookups and `LIKE`
patterns are prepared at compile time. Boolean operators short-circuit, and the scalar comparisons do not
allocate per-row evaluation objects. Neither entry loads a parser or generates JavaScript code.

## Evaluation rules

- Inputs are plain data records. Paths read own properties, do not expand arrays and treat missing and
  `undefined` as `NULL`. Use scalar strings (e.g. ISO dates) and numbers for comparisons; the evaluator does
  not convert row objects such as `Date`. These APIs are not a sandbox for JavaScript getters or proxies.
- `AND`, `OR` and `NOT` accept `true`, `false` or `null` (unknown). Comparisons with `NULL` are unknown except
  for `IS [NOT] NULL` and `IS [NOT] TRUE/FALSE`, which are exact, two-valued tests. A filter keeps only `true`.
- Equality compares scalars without casting; `1` and `"1"` are different. Ordering requires two strings
  (JavaScript lexicographic order) or two finite numbers. Numeric arithmetic uses JavaScript numbers and
  rejects non-finite results. `CASE` only takes a branch whose condition is true.
- Raw `IN` and `NOT IN` retain unknown when a nonempty list contains `NULL` and there is no known match.
  `IN ()` is false and `NOT IN ()` is true, including for a null operand.
- `LIKE` and `NOT LIKE` are case-sensitive. `%` matches zero or more code points, and `_` matches one;
  there is no escape character. Matching work is bounded: unusually costly wildcard patterns throw a
  `RangeError` rather than silently failing to match.
- `@>` and `<@` implement containment over flat arrays of scalars. Duplicate elements do not affect
  containment; an explicit null array element is matched as an element.
- `LENGTH(value)` is the only built-in function: it counts array elements or string code points and returns
  null for a null argument. Unrecognized functions and unsupported operators throw when compiled, even
  in a branch that would never run. Incompatible row values throw if the operation is reached.

This contract is independent of database-specific coercions, collations and array types. It does not change
`resolveQuery`, which keeps its JavaScript behavior for existing callers.

## Optional functions and regex

Supply trusted, synchronous functions in `options.functions`. Names are matched without regard to case;
duplicates and overriding `LENGTH` are rejected. The compiler resolves functions once and never looks up a
callable in the row. Functions receive evaluated arguments, including `null` for missing fields. An
`undefined` result is normalized to `null`.

```ts
const matches = compilePredicate(parseQuery('startsWith(title, "draft:")'), {
	functions: {
		startsWith: (value, prefix) =>
			value === null ? null : typeof value === 'string' && typeof prefix === 'string' && value.startsWith(prefix),
	},
});
```

There is no default regex engine. To enable `~` (including Doc Query `$regex`), provide
`compileRegex(pattern): (value: string) => boolean`. It is called once per literal pattern occurrence when
compiling. Nonliteral patterns are rejected. The caller controls the engine and must bound its cost for
untrusted patterns. A Doc Query `$text` still requires `onSearch` to produce an expression; calls in that
expression must be supported by the same function registry.
