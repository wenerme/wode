// SQLite lexer-compatible tokens. Comments are trivia; original identifier quote kind is not.
_ = (white / line_comment / block_comment)*
__ = (white / line_comment / block_comment)+
white = [ \t\r\n\f\uFEFF]
line_comment = '--' [^\n\0]*
block_comment = '/*' &. (!'*/' [^\0])* ('*/' / !.)

// Runtime helpers in syntax.ts are shared by the two generated profiles and the formatter.
Identifier "identifier"
  = name:bare_name { return { name }; }
  / '"' content:$(('""' / [^"\0])*) '"' { return { name: content.replaceAll('""', '"'), quote: '"' }; }
  / '`' content:$(('``' / [^`\0])*) '`' { return { name: content.replaceAll('``', '`'), quote: '`' }; }
  / '[' name:$([^\]\0]*) ']' { return { name, quote: '[' }; }

ObjectIdentifier = Identifier / name:string_value { return { name, quote: "'" }; }

QualifiedName = first:ObjectIdentifier second:(_ '.' _ @ObjectIdentifier)? { return second ? [first, second] : [first]; }
ColumnPath
  = first:ObjectIdentifier _ '.' _ rest:ObjectIdentifier|1..2, _ '.' _| { return [first, ...rest]; }
  / name:Identifier { return [name]; }

bare_name = !('x'i "'") name:$(ident_start ident_part*) &{ return isSqliteBareIdentifier(name); } { return name; }
CURRENT_DATE_TIME = $(('CURRENT_DATE'i / 'CURRENT_TIMESTAMP'i / 'CURRENT_TIME'i) !ident_part)
ident_start = [A-Za-z_\u0080-\uFFFF]
ident_part = [A-Za-z_0-9$\u0080-\uFFFF]

TypeName = names:TypeWord|1.., __| size:(_ '(' _ @SignedNumber|1..2, _ ',' _| _ ')')? {
  const typeName = omit({ names, size });
  const source = text();
  return formatSqliteTypeName(typeName) === source ? typeName : { ...typeName, source };
}
TypeWord
  = !('CONSTRAINT'i !ident_part / 'DEFAULT'i !ident_part / 'CHECK'i !ident_part / 'COLLATE'i !ident_part
      / 'PRIMARY'i !ident_part / 'NOT'i !ident_part / 'NULL'i !ident_part / 'REFERENCES'i !ident_part
      / 'UNIQUE'i !ident_part / ('GENERATED'i !ident_part _ 'ALWAYS'i !ident_part _ 'AS'i !ident_part)
      / 'AS'i !ident_part)
    @ObjectIdentifier

StringLiteral = value:string_value { return at({ type: 'Literal', kind: 'string', value }); }
string_value "string literal" = "'" body:$( ("''" / [^'\0])* ) "'" { return body.replaceAll("''", "'"); }

NumberLiteral = value:number_token { return at({ type: 'Literal', kind: 'number', value }); }
SignedNumber = sign:('+' / '-')? _ n:number_token { return (sign ?? '') + n; }
number_token "number"
  = value:$((('0x'i hex_digits) / decimal_number) !ident_part) {
      if (!isSqliteNumber(value)) error('invalid SQLite numeric literal');
      return value;
    }
hex_digits = [0-9A-Fa-f] ('_'? [0-9A-Fa-f])*
digits = [0-9] ('_'? [0-9])*
decimal_number = (digits ('.' digits?)? / '.' digits) ([eE] [+-]? digits)?

BlobLiteral = 'x'i "'" value:$(([0-9A-Fa-f] [0-9A-Fa-f])*) "'" { return at({ type: 'Literal', kind: 'blob', value }); }

Parameter = token:parameter_token { return at({ type: 'Parameter', token }); }
parameter_token
  = $('?' [0-9]*)
  / $([:@$] ('::')* ident_part+ (ident_part / '::')* ('(' [^) \t\n\v\f\r\0]* ')')?)
