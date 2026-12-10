// PostgreSQL 18 expression precedence; keep the Op, predicate, comparison and IS
// levels distinct (they are not interchangeable with the MySQL precedence).
Expr = OrExpr
ExprList = Expr|1.., _ "," _|

OrExpr = head:AndExpr tail:(_ OR _ right:AndExpr { return { operator: "OR", right }; })* { return binary(head, tail); }
AndExpr = head:NotExpr tail:(_ AND _ right:NotExpr { return { operator: "AND", right }; })* { return binary(head, tail); }

NotExpr
  = NOT _ expr:NotExpr { return at({ type: "Unary", operator: "NOT", expr }); }
  / IsExpr

IsExpr
  = head:ComparisonExpr tail:(_ suffix:IsSuffix predicate:(_ @PredicateSuffix)? comparison:(_ @ComparisonTail)? {
      return { suffix, predicate, comparison };
    })*
    &{ return tail.every(({ suffix, predicate, comparison }, i) =>
      suffix.node.type !== "DistinctFrom" || (!predicate && !comparison && i === tail.length - 1)); } {
      // IS NULL/TRUE/... is complete at the keyword, so a higher-precedence
      // operator such as `=` can follow it. IS DISTINCT FROM takes a full right
      // operand at the comparison level and is non-associative instead.
      return tail.reduce((expr, { suffix, predicate, comparison }) => {
        const node = suffix.node.type === "Is" ? { ...suffix.node, expr } : { ...suffix.node, left: expr };
        const is = at(node, options.locations ? { start: expr.loc.start, end: suffix.end } : undefined);
        const next = predicate ? applyPredicate(is, predicate) : is;
        return comparison ? binary(next, [comparison]) : next;
      }, head);
    }

IsSuffix
  = IS _ not:(NOT _)? node:(
      DISTINCT _ FROM _ right:ComparisonExpr { return { type: "DistinctFrom", right }; }
      / test:$(NULL / TRUE / FALSE / UNKNOWN) { return { type: "Is", test: test.toUpperCase() }; }
    ) { return { node: opt({ ...node, not: not ? true : undefined }), end: range().end }; }
  / "ISNULL"i !ident_part { return { node: { type: "Is", test: "NULL" }, end: range().end }; }
  / "NOTNULL"i !ident_part { return { node: { type: "Is", test: "NULL", not: true }, end: range().end }; }

ComparisonExpr
  = head:PredicateExpr tail:(_ @ComparisonTail)? {
      return tail ? binary(head, [tail]) : head;
    }
ComparisonTail = operator:comparison_operator _ right:PredicateExpr { return { operator, right }; }

PredicateExpr
  = expr:OperatorExpr tail:(_ @PredicateSuffix)? { return tail ? applyPredicate(expr, tail) : expr; }

PredicateSuffix
  = not:(NOT _)? node:(
      BETWEEN _ mode:($(SYMMETRIC / ASYMMETRIC) _)? lower:OperatorExpr _ AND _ upper:OperatorExpr {
        return opt({ type: "Between", lower, upper, symmetric: mode?.[0].toUpperCase() === "SYMMETRIC" ? true : undefined });
      }
      / IN _ "(" _ values:(@Query _ &")" / ExprList) _ ")" { return { type: "In", values }; }
      / op:$(LIKE / ILIKE) _ pattern:OperatorExpr escape:(_ ESCAPE _ @OperatorExpr)? {
        return opt({ type: "Like", pattern, escape, insensitive: op.toUpperCase() === "ILIKE" ? true : undefined });
      }
    ) { return { node: opt({ ...node, not: not ? true : undefined }), end: range().end }; }

OperatorExpr = head:AdditiveExpr tail:(_ operator:other_operator _ right:AdditiveExpr { return { operator, right }; })* { return binary(head, tail); }
AdditiveExpr = head:MultiplicativeExpr tail:(_ operator:sum_operator _ right:MultiplicativeExpr { return { operator, right }; })* { return binary(head, tail); }
MultiplicativeExpr = head:PowerExpr tail:(_ operator:product_operator _ right:PowerExpr { return { operator, right }; })* { return binary(head, tail); }
PowerExpr = head:CollateExpr tail:(_ operator:power_operator _ right:CollateExpr { return { operator, right }; })* { return binary(head, tail); }

CollateExpr
  = head:UnaryExpr tail:(_ COLLATE _ collation:relation_name { return { collation, end: range().end }; })* {
      return tail.reduce((expr, { collation, end }) =>
        at({ type: "Collate", expr, collation }, options.locations ? { start: expr.loc.start, end } : undefined), head);
    }

UnaryExpr
  = operator:sum_operator _ expr:UnaryExpr { return at({ type: "Unary", operator, expr }); }
  / PostfixExpr

PostfixExpr
  = head:PrimaryExpr tail:(_ @(
      "::" _ target:TypeName { return { node: { type: "Cast", target }, end: range().end }; }
      / "[" _ index:Expr _ "]" { return { node: { type: "Subscript", index }, end: range().end }; }
    ))* {
      return tail.reduce((expr, { node, end }, i) => {
        // A Subscript used as the primary operand had parentheses. PostgreSQL
        // distinguishes subscripting its result from adding a second dimension.
        const applied = i === 0 && expr.type === "Subscript" && node.type === "Subscript"
          ? { ...node, expr, groupedBase: true }
          : { ...node, expr };
        return at(applied, options.locations ? { start: expr.loc.start, end } : undefined);
      }, head);
    }

PrimaryExpr
  = Literal
  / Parameter
  / target:IntervalType _ expr:StringLiteral { return at({ type: "Cast", expr, target }); }
  / CAST _ "(" _ expr:Expr _ AS _ target:TypeName _ ")" { return at({ type: "Cast", expr, target }); }
  / EXTRACT _ "(" _ field:extract_field _ FROM _ expr:Expr _ ")" { return at({ type: "Extract", field, expr }); }
  / ARRAY _ "[" _ items:ExprList? _ "]" { return at({ type: "Array", items: items ?? [] }); }
  / ROW _ "(" _ items:ExprList? _ ")" { return at({ type: "Row", items: items ?? [] }); }
  / EXISTS _ "(" _ query:Query _ ")" { return at({ type: "Exists", query }); }
  / CaseExpr
  / SpecialCall
  / name:$( ("CURRENT_TIMESTAMP"i / "CURRENT_TIME"i / "LOCALTIMESTAMP"i / "LOCALTIME"i) !ident_part )
    precision:(_ "(" _ @integer_token _ ")")? {
      return at(opt({ type: "Keyword", name: name.toUpperCase(), precision }));
    }
  / name:$( ("CURRENT_DATE"i / "CURRENT_USER"i / "SESSION_USER"i) !ident_part ) {
      return at({ type: "Keyword", name: name.toUpperCase() });
    }
  / "CURRENT_SCHEMA"i !ident_part !(_ "(") { return at({ type: "Keyword", name: "CURRENT_SCHEMA" }); }
  / Call
  / "(" _ query:Query _ ")" { return at({ type: "Subquery", query }); }
  / "(" _ first:Expr rest:(_ "," _ @Expr)|1..| _ ")" { return at({ type: "Row", items: [first, ...rest], implicit: true }); }
  / "(" _ expr:Expr _ ")" { return at(expr); }
  / name:column_name { return at({ type: "Column", name }); }

CaseExpr
  = CASE _ expr:Expr? _ branches:(WHEN _ when:Expr _ THEN _ then:Expr _ { return { when, then }; })+
    otherwise:(ELSE _ @Expr _)? END {
      return at(opt({ type: "Case", expr, branches, else: otherwise }));
    }

Call
  = name:function_name _ "(" _ call:CallArgs _ ")" filter:(_ FILTER _ "(" _ WHERE _ @Expr _ ")")? {
      return at(opt({ type: "Call", name, ...call, filter }));
    }

CallArgs
  = "*" { return { args: "*" }; }
  / quantifier:($(DISTINCT / ALL) _)? args:(CallArgument|1.., _ "," _|) orderBy:(_ @OrderBy)?
    &{ const named = args.findIndex((arg) => arg.type === "NamedArgument");
       return named === -1 || args.slice(named).every((arg) => arg.type === "NamedArgument"); } {
      return opt({ args, orderBy, distinct: quantifier?.[0].toUpperCase() === "DISTINCT" ? true : undefined });
    }
  / &")" { return { args: [] }; }

CallArgument
  = name:identifier _ ("=>" / ":=") _ value:Expr { return at({ type: "NamedArgument", name, value }); }
  / Expr

SpecialCall
  = "NULLIF"i !ident_part _ "(" _ left:Expr _ "," _ right:Expr _ ")" { return at({ type: "SpecialCall", name: "NULLIF", args: [left, right] }); }
  / name:$( ("COALESCE"i / "GREATEST"i / "LEAST"i) !ident_part ) _ "(" _ args:ExprList _ ")" {
      return at({ type: "SpecialCall", name: name.toUpperCase(), args });
    }

Literal
  = StringLiteral
  / value:numeric_token { return at({ type: "Literal", kind: "number", value }); }
  / TRUE { return at({ type: "Literal", kind: "boolean", value: true }); }
  / FALSE { return at({ type: "Literal", kind: "boolean", value: false }); }
  / NULL { return at({ type: "Literal", kind: "null", value: null }); }

StringLiteral = value:string_literal { return at({ type: "Literal", kind: "string", value }); }

Parameter
  = "$" raw:integer_token &{ return Number(raw) > 0 && Number(raw) <= 2147483647; } {
      return at({ type: "Parameter", index: Number(raw) });
    }

TypeName
  = spec:TypeBase bounds:(_ "[" _ @integer_token? _ "]")* {
      return at(opt({ type: "TypeName", ...spec, arrayBounds: bounds.length ? bounds : undefined }));
    }

TypeBase
  = "DOUBLE"i !ident_part _ "PRECISION"i !ident_part { return { name: "DOUBLE PRECISION" }; }
  / name:$( ("TIMESTAMP"i / "TIME"i) !ident_part ) modifiers:(_ @TypeModifiers)?
    timeZone:(_ side:$(WITH / ("WITHOUT"i !ident_part)) _ "TIME"i !ident_part _ "ZONE"i !ident_part { return side.toUpperCase(); })? {
      return opt({ name: name.toUpperCase(), modifiers, timeZone });
    }
  / "VARCHAR"i !ident_part modifiers:(_ @TypeModifiers)? { return opt({ name: "CHARACTER VARYING", modifiers }); }
  / name:$( ("CHARACTER"i / "CHAR"i / "BIT"i) !ident_part ) varying:(_ "VARYING"i !ident_part)? modifiers:(_ @TypeModifiers)? {
      const upper = name.toUpperCase();
      return opt({ name: upper === "BIT" ? (varying ? "BIT VARYING" : "BIT") : (varying ? "CHARACTER VARYING" : "CHARACTER"), modifiers });
    }
  / ("NUMERIC"i / "DECIMAL"i / "DEC"i) !ident_part modifiers:(_ @TypeModifiers)? { return opt({ name: "NUMERIC", modifiers }); }
  / "FLOAT"i !ident_part modifiers:(_ @TypeModifiers)? { return opt({ name: "FLOAT", modifiers }); }
  // Bare JSON is pg_catalog.json, unlike a user-defined quoted type "json".
  / "JSON"i !ident_part { return { name: "JSON" }; }
  / IntervalTypeBase
  / ("INTEGER"i / "INT"i) !ident_part { return { name: "INT" }; }
  / name:$( ("SMALLINT"i / "BIGINT"i / "REAL"i / "BOOLEAN"i) !ident_part ) { return { name: name.toUpperCase() }; }
  / name:relation_name modifiers:(_ @TypeModifiers)? { return opt({ name, modifiers }); }

TypeModifiers = "(" _ @ExprList _ ")"

IntervalTypeBase = INTERVAL precision:(_ "(" _ @IntervalPrecision _ ")")? {
  return opt({ name: "INTERVAL", modifiers: precision ? [precision] : undefined });
}
IntervalPrecision = value:integer_token { return at({ type: "Literal", kind: "number", value }); }
IntervalType = spec:IntervalTypeBase { return at({ type: "TypeName", ...spec }); }

extract_field
  = string_literal
  / quoted_identifier
  / value:bare_identifier &{ return /^(century|day|decade|dow|doy|epoch|hour|isodow|isoyear|julian|microseconds|millennium|milliseconds|minute|month|quarter|second|timezone|timezone_hour|timezone_minute|week|year)$/.test(value); } { return value; }

COLLATE = "COLLATE"i !ident_part
EXTRACT = "EXTRACT"i !ident_part
INTERVAL = "INTERVAL"i !ident_part
