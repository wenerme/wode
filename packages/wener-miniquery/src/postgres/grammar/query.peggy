// Shared query rules. The profile supplies CteBody, not a runtime option.
Query = withClause:(WithClause _)? q:QueryExpr { return withClause ? at({ ...q, with: withClause[0] }) : q; }

WithClause = WITH _ recursive:(RECURSIVE _)? items:Cte|1.., _ "," _| {
  return at(opt({ type: "With", items, recursive: recursive ? true : undefined }));
}

Cte
  = name:identifier columns:(_ @column_names)? _ AS _ materialized:Materialized? "(" _ statement:CteBody _ ")" {
      return at(opt({ type: "Cte", name, columns, materialized, statement }));
    }

Materialized
  = NOT _ MATERIALIZED _ { return false; }
  / MATERIALIZED _ { return true; }

QueryExpr
  = query:UnionExpr orderBy:(_ @OrderBy)? bounds:(_ @QueryBounds)? {
      return orderBy || bounds ? at(opt({ ...query, orderBy, ...bounds })) : query;
    }

UnionExpr
  = left:IntersectExpr tail:(_ operator:$(UNION / EXCEPT) quantifier:(_ @$(ALL / DISTINCT))? _ right:IntersectExpr {
      return opt({ operator: operator.toUpperCase(), all: quantifier?.toUpperCase() === "ALL" ? true : undefined, right });
    })* {
      return tail.reduce((a, b) => span({ type: "SetOperation", left: a, ...b }, a, b.right), left);
    }

IntersectExpr
  = left:QueryTerm tail:(_ INTERSECT quantifier:(_ @$(ALL / DISTINCT))? _ right:QueryTerm {
      return opt({ operator: "INTERSECT", all: quantifier?.toUpperCase() === "ALL" ? true : undefined, right });
    })* {
      return tail.reduce((a, b) => span({ type: "SetOperation", left: a, ...b }, a, b.right), left);
    }

QueryTerm
  = SelectCore
  / Values
  / "(" _ query:Query _ ")" { return at({ type: "QueryGroup", query }); }

SelectCore
  = SELECT _ distinct:DistinctClause? targets:TargetList? &{ return distinct === null || distinct === undefined || targets !== null; }
    from:(_ FROM _ @TableList)? where:(_ WHERE _ @Expr)?
    groupBy:(_ GROUP _ BY _ @ExprList)? having:(_ HAVING _ @Expr)? {
      return at(opt({ type: "Select", distinct, targets: targets ?? [], from, where, groupBy, having }));
    }

DistinctClause
  = DISTINCT _ ON _ "(" _ items:ExprList _ ")" _ { return items; }
  / DISTINCT _ { return true; }
  / ALL _ { return undefined; }

Values = VALUES _ rows:ValueRow|1.., _ "," _| { return at({ type: "Values", rows }); }
ValueRow = "(" _ @ExprList _ ")"

TargetList = Target|1.., _ "," _|
Target
  = expr:QualifiedStar alias:(_ @target_alias)? { return opt({ expr, alias }); }
  / "*" { return { expr: at({ type: "Star" }) }; }
  / expr:Expr alias:(_ @target_alias)? { return opt({ expr, alias }); }

QualifiedStar = qualifier:column_name _ "." _ "*" { return at({ type: "Star", qualifier }); }

OrderBy = ORDER _ BY _ @SortItem|1.., _ "," _|
SortItem
  = expr:Expr direction:(_ @$(ASC / DESC))? nulls:(_ NULLS _ @$(FIRST / LAST))? {
      return opt({ expr, direction: direction?.toUpperCase(), nulls: nulls?.toUpperCase() });
    }

QueryBounds
  = limit:Limit offset:(_ @Offset)? { return opt({ limit, offset }); }
  / offset:Offset limit:(_ @Limit)? { return opt({ limit, offset }); }

Limit = LIMIT _ @(ALL { return "ALL"; } / Expr)
Offset
  = OFFSET _ @OffsetCount _ (ROWS / ROW)
  / OFFSET _ @Expr !(_ (ROWS / ROW))

// The optional ROW(S) spelling follows the SQL-standard restricted count grammar.
OffsetCount
  = operator:sum_operator _ value:numeric_token {
      const { end } = range();
      return at({ type: "Unary", operator, expr: at({ type: "Literal", kind: "number", value }, { start: end - value.length, end }) });
    }
  / PrimaryExpr

TableList = TableItem|1.., _ "," _|
TableItem
  = head:TableFactor tail:(_ @JoinTail)* {
      return tail.reduce((left, { end, ...join }) =>
        at({ type: "Join", left, ...join }, options.locations ? { start: left.loc.start, end } : undefined), head);
    }

JoinTail
  = NATURAL _ kind:(@JoinKind _)? JOIN _ right:TableFactor {
      return { kind: kind ?? "INNER", right, test: { natural: true }, end: range().end };
    }
  / CROSS _ JOIN _ right:TableFactor { return { kind: "CROSS", right, end: range().end }; }
  / kind:(@JoinKind _)? JOIN _ right:TableFactor _ test:JoinTest {
      return { kind: kind ?? "INNER", right, test, end: range().end };
    }

JoinKind
  = INNER { return "INNER"; }
  / side:$(LEFT / RIGHT / FULL) (_ OUTER)? { return side.toUpperCase(); }

JoinTest
  = ON _ on:Expr { return { on }; }
  / USING _ using:column_names { return { using }; }

TableFactor
  = lateral:(LATERAL _)? "(" _ query:Query _ ")" alias:(_ @TableAlias)? {
      return at(opt({ type: "Derived", query, alias, lateral: lateral ? true : undefined }));
    }
  / "(" _ from:TableItem _ ")" &{ return from.type === "Join" || from.type === "JoinGroup"; }
    alias:(_ @TableAlias)? { return at(opt({ type: "JoinGroup", from, alias })); }
  / lateral:(LATERAL _)? call:Call ordinality:(_ WITH _ ORDINALITY)? alias:(_ @TableAlias)? {
      return at(opt({ type: "FromFunction", call, alias, lateral: lateral ? true : undefined, ordinality: ordinality ? true : undefined }));
    }
  / name:relation_name alias:(_ @TableAlias)? { return at(opt({ type: "Relation", name, alias })); }

TableAlias
  = name:(AS _ @identifier / identifier) columns:(_ @column_names)? { return opt({ name, columns }); }
