/*
Advance search query
====================

GitHub / Google style search: keywords, `field:value` qualifiers, AND / OR / NOT, parentheses and comments.
The grammar is lenient: a token that is not valid syntax becomes a keyword, so any input parses.

grammar history: https://github.com/wenerme/wener/blob/master/notes/languages/parser/peg/advance-search.peggy
playground: https://peggyjs.org/online

Syntax
------

  hello "exact phrase" -excluded        keywords, quoted keywords match exactly, `-` negates
  is:open label:bug-fix -author:bot     field:value, `-` negates
  size:>10 size:>=10 size:<10 size:<=10 size:=10 size:!=10
  created:2024-01-01..2024-02-01        range, `*` for an open end: created:2024-01-01..*
  score:[1,10) score:(,5]               interval, `(` / `)` exclusive, missing end is open
  owner:@me owner:!=@me                 mention
  @AI:"where is my car"                 mention qualifier
  a OR b AND NOT c                      precedence NOT > AND > OR > juxtaposition
  (a OR b) c                            parentheses
  (slash-star) comment (star-slash)    block comment, kept as a comment node

Values are dates (`2024-01-01`, `2024-01-01T10:00:00.123+08:00`), numbers (`-1.5`, `1e3`), quoted strings
(`"a \"b\""`) or bare words (`foo-bar`, `1.2.3`, `a@b.com`). `true` / `false` / `null` are bare words.
AND / OR / NOT are upper case; lower case words are keywords.
*/

{
  const OPERATORS = {
    ":": "match",
    ":=": "eq",
    ":!=": "ne",
    ":>": "gt",
    ":>=": "gte",
    ":<": "lt",
    ":<=": "lte",
  };

  function keyword(value, negative, exact) {
    const node = { type: "keyword", value };
    if (negative) node.negative = true;
    if (exact) node.exact = true;
    return node;
  }

  // An expression that ends with `)` needs no separator before the next one: `(a)b` is `(a) b`.
  function closed(e) {
    if (e.type === "parentheses") return true;
    if (e.type === "not") return closed(e.value);
    if (e.type === "logical") return closed(e.value[e.value.length - 1]);
    return false;
  }

  function literal(value, format) {
    return format ? { type: "literal", format, value } : { type: "literal", value };
  }
}

Main = _ items:Items EOF { return items.filter(Boolean); }

// Top level: any input parses. A `(` without `)` closes at the end of input. Syntax noise is dropped
// (null, filtered out): an unmatched `)` and empty groups such as `()`, `( (  ) )` or a trailing `(`.
Items = Item*

Item
  = @Comment _
  / EmptyGroup _ { return null; }
  / e:Expr (__ / &"/*" / &")" / !. / &{ return closed(e); }) { return e; }
  / ")" _ { return null; }
  / value:$[^ \t\r\n]+ _ { return keyword(value); }

// Inside parentheses `)` closes the group.
GroupItems = items:GroupItem+ { return items.filter(Boolean); }

GroupItem
  = @Comment _
  / EmptyGroup _ { return null; }
  / e:Expr (__ / &"/*" / &")" / !. / &{ return closed(e); }) { return e; }
  / value:$[^ \t\r\n)]+ _ { return keyword(value); }

EmptyGroup = "(" _ (EmptyGroup _)* (")" / !.)

Comment
  = "/*" value:$(!"*/" .)* "*/" { return { type: "comment", value: value.trim() }; }

Expr = OrExpr

OrExpr
  = head:AndExpr tail:(__ KW_OR __ @AndExpr)* {
      return tail.length ? { type: "logical", operator: "or", value: [head, ...tail] } : head;
    }

AndExpr
  = head:NotExpr tail:(__ KW_AND __ @NotExpr)* {
      return tail.length ? { type: "logical", operator: "and", value: [head, ...tail] } : head;
    }

NotExpr
  = KW_NOT _ value:ParenthesesExpr { return { type: "not", value }; }
  / KW_NOT __ value:NotExpr { return { type: "not", value }; }
  / ParenthesesExpr
  / ComparisonExpr

ParenthesesExpr
  = "(" _ value:GroupItems _ (")" / !.) &{ return value.length > 0; } { return { type: "parentheses", value }; }

ComparisonExpr
  = modifier:("-" / "+")? expr:(
      "@" field:field ":" value:(string / string_to_end) &delimiter {
        return { type: "compare", field, operator: "match", value: literal(value), mention: true };
      }
      / field:field ":" ![><=!] value:range &delimiter { return { type: "compare", field, operator: "range", value }; }
      / field:field operator:(":=" / ":!=" / ":") value:mention &delimiter {
        return { type: "compare", field, operator: operator === ":!=" ? "ne" : "eq", value };
      }
      // longest operator first: a PEG choice does not come back to try `:>=` after `:>` matched
      / field:field operator:(":>=" / ":<=" / ":!=" / ":=" / ":>" / ":<" / ":") value:value &delimiter {
        return { type: "compare", field, operator: OPERATORS[operator], value };
      }
    ) { return modifier === "-" ? { ...expr, negative: true } : expr; }
  / KeywordExpr

// explicit alternatives: an optional `-` is greedy and would not give a lone `-` back to `keyword`
KeywordExpr
  = "-" value:string &delimiter { return keyword(value, true, true); }
  / value:string &delimiter { return keyword(value, false, true); }
  // a quote left open runs to the end of input, like an unclosed `(`
  / negative:"-"? value:string_to_end { return keyword(value, negative, true); }
  / "-" value:keyword { return keyword(value, true); }
  / value:keyword { return keyword(value); }

// A bare keyword runs to whitespace or an unbalanced `)`; `f(x)` keeps its parentheses. It does not
// start with a quote, parenthesis or comment.
keyword = $(!"/*" [^ \t\r\n()"] bare_part*)

bare_part = [^ \t\r\n()] / "(" [^ \t\r\n()]* ")"

field = $(ident|1.., "."|)

range
  = minimum:range_end ".." maximum:range_end {
      return { type: "range", minimum, maximum };
    }
  / minimumBoundary:[\[(] _ minimum:interval_value? _ "," _ maximum:interval_value? _ maximumBoundary:[)\]] {
      return {
        type: "range",
        minimum: minimum ?? undefined,
        maximum: maximum ?? undefined,
        minimumExclusive: minimumBoundary === "(",
        maximumExclusive: maximumBoundary === ")",
      };
    }

range_end
  = "*" { return undefined; }
  / @date &(".." / delimiter)
  / @number &(".." / delimiter)
  / value:string { return literal(value); }
  / value:$(!".." [^ \t\r\n()",\[\]])+ { return literal(value); }

mention = "@" value:ident &delimiter { return { type: "literal", format: "mention", value }; }

value
  = @date &delimiter
  / @number &delimiter
  / value:(string / string_to_end) { return literal(value); }
  / value:$([^ \t\r\n()"] / "(" [^ \t\r\n()"]* ")")+ { return literal(value); }

// inside `[a,b]` a value also ends at `,` and the closing bracket
interval_value
  = @date &interval_end
  / @number &interval_end
  / value:string { return literal(value); }
  / value:$[^ \t\r\n()",\[\]]+ { return literal(value); }

interval_end = [ \t\r\n,\])]

delimiter = [ \t\r\n)] / "/*" / !.

// date-fns yyyy-MM-dd'T'HH:mm:ss.SSSXXX, dayjs YYYY-MM-DDTHH:mm:ss.SSSZ
date
  = [0-9]|4| "-" [0-9]|1..2| "-" [0-9]|1..2|
    time:("T" [0-9]|1..2| ":" [0-9]|1..2| (":" [0-9]|1..2|)? ("." [0-9]|1..9|)? ("Z" / [+-] ([0-9]|1..2| ":" [0-9]|1..2| / [0-9]|4|))?)? {
      return literal(text(), time ? "date-time" : "date");
    }

number = "-"? ([0-9]+ ("." [0-9]+)? / "." [0-9]+) ([eE] [+-]? [0-9]+)? {
  const raw = text();
  const value = Number(raw);
  return literal(Number.isFinite(value) ? value : raw);
}

ident = $([a-zA-Z_] [_a-zA-Z0-9]*)

string = "\"" v:string_char* "\"" { return v.join(""); }

// a quote that is never closed takes the rest of the input
string_to_end = "\"" v:string_char* !. { return v.join(""); }

// tabs and line breaks may appear unescaped; other control characters must be escaped
string_char
  = [^"\\\0-\x08\x0B\x0C\x0E-\x1F\x7f]
  / escape_char

escape_char
  = "\\'" { return "'"; }
  / "\\\"" { return '"'; }
  / "\\\\" { return "\\"; }
  / "\\/" { return "/"; }
  / "\\b" { return "\b"; }
  / "\\f" { return "\f"; }
  / "\\n" { return "\n"; }
  / "\\r" { return "\r"; }
  / "\\t" { return "\t"; }
  / "\\u" h:$(hex_digit hex_digit hex_digit hex_digit) { return String.fromCharCode(parseInt(h, 16)); }

hex_digit = [0-9a-fA-F]

ident_part = [A-Za-z0-9_]

KW_OR = "OR" !ident_part

KW_AND = "AND" !ident_part

KW_NOT = "NOT" !ident_part

_ "whitespace" = white* { return ""; }

__ "whitespace" = white+ { return " "; }

white = [ \t\n\r]

EOF = !.
