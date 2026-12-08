// PostgreSQL 19 lexical rules for the supported grammar. Standard-conforming strings only.
{{
  // From REL_19_0's src/include/parser/kwlist.h. ColId excludes reserved and
  // type/function-name keywords; a name after a dot is a ColLabel instead.
  const reserved = new Set(`all analyse analyze and any array as asc asymmetric both case cast check collate
    column constraint create current_catalog current_date current_role current_time current_timestamp current_user
    default deferrable desc distinct do else end except false fetch for foreign from grant group having in initially
    intersect into lateral leading limit localtime localtimestamp not null offset on only or order placing primary
    references returning select session_user some symmetric system_user table then to trailing true union unique
    user using variadic when where window with`.split(/\s+/));
  const typeFunctionKeywords = new Set(`authorization binary collation concurrently cross current_schema freeze full
    ilike inner is isnull join left like natural notnull outer overlaps right similar tablesample verbose`.split(/\s+/));
  const columnKeywords = new Set(`between bigint bit boolean char character coalesce dec decimal exists extract float
    greatest grouping inout int integer interval json json_array json_arrayagg json_exists json_object json_objectagg
    json_query json_scalar json_serialize json_table json_value least merge_action national nchar none normalize nullif
    numeric out overlay position precision real row setof smallint substring time timestamp treat trim values varchar
    xmlattributes xmlconcat xmlelement xmlexists xmlforest xmlnamespaces xmlparse xmlpi xmlroot xmlserialize xmltable`.split(/\s+/));
  const explicitAliasOnly = new Set(`array as char character create day except fetch filter for from grant group having
    hour ignore intersect into isnull limit minute month notnull offset on order over overlaps precision respect returning
    second to union varying where window with within without year`.split(/\s+/));

  const comparisonOps = new Set(["=", "<>", "!=", "<", ">", "<=", ">="]);
  const builtinOps = new Set(["+", "-", "*", "/", "%", "^", "=>", ...comparisonOps]);
}}

{
  function opt(fields) {
    return Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined && value !== null));
  }

  function at(node, bounds) {
    if (options.locations) {
      const { start, end } = bounds ?? range();
      return { ...node, loc: { start, end } };
    }
    return node;
  }

  function span(node, left, right) {
    if (options.locations) return at(node, { start: left.loc.start, end: right.loc.end });
    return node;
  }

  function binary(head, tail) {
    return tail.reduce((left, { operator, right }) => span({ type: "Binary", operator, left, right }, left, right), head);
  }

  function applyPredicate(expr, { node, end }) {
    return at({ ...node, expr }, options.locations ? { start: expr.loc.start, end } : undefined);
  }
}

ident_start = [A-Za-z_] / [^\x00-\x7f]u
ident_tag_part = ident_start / [0-9]
ident_part = ident_tag_part / "$"

bare_identifier = raw:$(ident_start ident_part*) { return raw.replace(/[A-Z]/g, (c) => c.toLowerCase()); }
quoted_identifier = '"' value:('""' { return '"'; } / [^"\0])+ '"' { return value.join(""); }

identifier
  = quoted_identifier
  / n:bare_identifier &{ return !reserved.has(n) && !typeFunctionKeywords.has(n); } { return n; }

label = quoted_identifier / bare_identifier

target_alias
  = AS _ @label
  / quoted_identifier
  / n:bare_identifier &{ return !explicitAliasOnly.has(n); } { return n; }

relation_name = first:identifier rest:(_ "." _ @label)|..2| { return [first, ...rest]; }
column_name = first:identifier rest:(_ "." _ @label)|..3| { return [first, ...rest]; }

function_name
  = first:identifier rest:(_ "." _ @label)|1..2| { return [first, ...rest]; }
  / n:(quoted_identifier / v:bare_identifier &{ return !reserved.has(v) && !columnKeywords.has(v); } { return v; }) { return [n]; }

column_names = "(" _ @identifier|1.., _ "," _| _ ")"

digits = [0-9]+
integer_token = @$digits !ident_part
numeric_token = @$((digits ("." !"." [0-9]*)? / "." digits) ([eE] [+-]? digits)?) !ident_part

string_literal
  = first:single_quoted_string rest:(string_continuation @single_quoted_string)* { return [first, ...rest].join(""); }
  / tag:dollar_tag content:$(!{ return input.startsWith(tag, offset()); } [^\0])*
    &{ return input.startsWith(tag, offset()); } .|{ return tag.length; }| { return content; }

single_quoted_string = "'" parts:("''" { return "'"; } / [^'\0])* "'" { return parts.join(""); }
// PostgreSQL joins adjacent standard strings only over whitespace with a line break.
// A line comment can participate in that separator, a block comment cannot.
string_continuation = ([ \t\f\v] / line_comment)* [\r\n] ([ \t\r\n\f\v] / line_comment)*

dollar_tag = $("$" (ident_start ident_tag_part*)? "$")

// PostgreSQL splits a trailing + or - from SQL operators (`1*-2`), unless the run
// contains one of its non-SQL operator characters. Comment openers always break a run.
op_plain = !("--" / "/*") [+/*<>=-]
op_plain_end = !"/*" [/*<>=]
op_other = [~!@#%^&|`?]
op_token
  = value:$(&(op_plain* op_other) (op_plain / op_other)+ / ((!"--" [+-])* op_plain_end)+ / !"--" [+-])
    &{ return value.length <= 63; } { return value; }

other_operator = op:op_token &{ return !builtinOps.has(op); } { return op; }
comparison_operator = op:op_token &{ return comparisonOps.has(op); } { return op === "!=" ? "<>" : op; }
sum_operator = op:op_token &{ return op === "+" || op === "-"; } { return op; }
product_operator = op:op_token &{ return op === "*" || op === "/" || op === "%"; } { return op; }
power_operator = op:op_token &{ return op === "^"; } { return op; }

SELECT = "SELECT"i !ident_part
DISTINCT = "DISTINCT"i !ident_part
ALL = "ALL"i !ident_part
ON = "ON"i !ident_part
FROM = "FROM"i !ident_part
WHERE = "WHERE"i !ident_part
GROUP = "GROUP"i !ident_part
BY = "BY"i !ident_part
HAVING = "HAVING"i !ident_part
ORDER = "ORDER"i !ident_part
ASC = "ASC"i !ident_part
DESC = "DESC"i !ident_part
NULLS = "NULLS"i !ident_part
FIRST = "FIRST"i !ident_part
LAST = "LAST"i !ident_part
LIMIT = "LIMIT"i !ident_part
OFFSET = "OFFSET"i !ident_part
ROW = "ROW"i !ident_part
ROWS = "ROWS"i !ident_part
WITH = "WITH"i !ident_part
RECURSIVE = "RECURSIVE"i !ident_part
MATERIALIZED = "MATERIALIZED"i !ident_part
AS = "AS"i !ident_part
VALUES = "VALUES"i !ident_part
UNION = "UNION"i !ident_part
INTERSECT = "INTERSECT"i !ident_part
EXCEPT = "EXCEPT"i !ident_part
LATERAL = "LATERAL"i !ident_part
ORDINALITY = "ORDINALITY"i !ident_part
JOIN = "JOIN"i !ident_part
INNER = "INNER"i !ident_part
LEFT = "LEFT"i !ident_part
RIGHT = "RIGHT"i !ident_part
FULL = "FULL"i !ident_part
OUTER = "OUTER"i !ident_part
CROSS = "CROSS"i !ident_part
NATURAL = "NATURAL"i !ident_part
USING = "USING"i !ident_part
OR = "OR"i !ident_part
AND = "AND"i !ident_part
NOT = "NOT"i !ident_part
IS = "IS"i !ident_part
NULL = "NULL"i !ident_part
TRUE = "TRUE"i !ident_part
FALSE = "FALSE"i !ident_part
UNKNOWN = "UNKNOWN"i !ident_part
BETWEEN = "BETWEEN"i !ident_part
SYMMETRIC = "SYMMETRIC"i !ident_part
ASYMMETRIC = "ASYMMETRIC"i !ident_part
IN = "IN"i !ident_part
LIKE = "LIKE"i !ident_part
ILIKE = "ILIKE"i !ident_part
ESCAPE = "ESCAPE"i !ident_part
EXISTS = "EXISTS"i !ident_part
CAST = "CAST"i !ident_part
ARRAY = "ARRAY"i !ident_part
CASE = "CASE"i !ident_part
WHEN = "WHEN"i !ident_part
THEN = "THEN"i !ident_part
ELSE = "ELSE"i !ident_part
END = "END"i !ident_part
FILTER = "FILTER"i !ident_part

_ = ([ \t\r\n\f\v] / line_comment / block_comment)*
line_comment = "--" [^\r\n\0]*
block_comment = "/*" (block_comment / !("/*" / "*/") [^\0])* "*/"
EOF = !.
