# PromQL

Parse and format a single Prometheus expression with a browser-compatible AST. The parser targets the common stable syntax in Prometheus 3.16.

```ts
import { formatPromql, parsePromql, visitPromql } from '@wener/miniquery/promql';

const expr = parsePromql(`sum by (service) (rate(http_requests_total{status=~"5.."}[5m])) > 10`);
const labels = new Set<string>();
visitPromql(expr, (node) => {
	if (node.type === 'LabelMatcher') labels.add(node.name);
});
console.log(formatPromql(expr));
// sum by(service) (rate(http_requests_total{status=~"5.."}[5m])) > 10
```

For types, constants and traversal only, import `@wener/miniquery/promql/ast`. It loads no parser, formatter or syntax helpers. `visitPromql` walks expressions and label matchers in source order; returning `true` skips that node's children.

## Syntax and AST

- Instant and range selectors, `=`, `!=`, `=~`, `!~`, quoted UTF-8 names, and recording-rule names with colons. A quoted metric inside braces is represented as a `__name__` matcher.
- Subqueries, literal ranges, steps and signed `offset` values, `@` timestamps and `@ start()` / `@ end()`, and `anchored` / `smoothed` on selectors. Numeric ranges and offsets without a unit are in seconds.
- Calls, aggregations with either position of `by` / `without`, unary signs, binary operators (including `atan2`, `</` and `>/`), `bool` and vector matching.
- Go-style quoted strings, raw backtick strings, and `#` comments. Strings decode to Unicode: byte escapes that do not form valid UTF-8 are rejected. Use `quotePromqlString` to embed a string value, not a metric name or expression.

```ts
const ast = parsePromql('(up + errors)[15m:30s] @ end() offset -1h', { locations: true });
```

`locations: true` records `loc: { start, end }` as UTF-16 offsets. The formatter drops comments, normalizes spacing and prints only the parentheses needed to keep the same expression tree. Numeric and duration tokens are kept as strings, so formatting does not round large values or change their units. Hexadecimal tokens that would be ambiguous at end of input are padded with leading zeroes.

## Limits

This is a syntax parser, not a Prometheus type checker. It does not resolve function names, validate argument or operand types, compile RE2 patterns, or enforce all engine constraints, such as whether a regular expression matches the empty string. It does not evaluate or authorize queries. Each time modifier can occur only once per selector or subquery; unlike Prometheus, the parser also rejects a repeated `offset` when the first offset is zero.

Duration arithmetic (`[step()*5]`, `offset (1h + 30m)`), experimental syntax such as `fill`, unquoted UTF-8 names, MetricsQL extensions, Grafana interpolation, and rule files are out of scope.

Run the module tests as part of `pnpm test`. `just promql-oracle` checks the shared fixtures with Prometheus's offline `promtool promql format` command. Use `PROMTOOL=/path/to/promtool` for a specific 3.16 build. The oracle starts no server and executes no queries.
