// Prometheus 3.16 expression syntax. The AST is not a query evaluator or type checker.
// Reference: https://prometheus.io/docs/prometheus/latest/querying/basics/

{{
  import {
    aggregationOperators, binaryModifierError, isBareGroupingLabel, isBareMetricName,
    isCallName, isTimeQuantity, readQuantity, selectorError, stabilizeHex,
  } from './syntax.js';
  import { unquoteString } from './string.js';
}}

{
  const located = options.locations === true;

  function at(node, span) {
    if (!located) return node;
    const { start, end } = span ?? range();
    return { ...node, loc: { start, end } };
  }

  function appendModifiers(node, mods) {
    const fields = {};
    for (const [key, value] of mods) {
      if (Object.hasOwn(fields, key)) error(`duplicate ${key} modifier`);
      fields[key] = value;
    }
    return { ...node, ...fields };
  }

  function binary(left, operator, mods, right) {
    const node = { type: 'Binary', operator, left, right, ...mods };
    const message = binaryModifierError(node);
    if (message) error(message);
    return at(node, located ? { start: left.loc.start, end: right.loc.end } : undefined);
  }

  function chain(head, tail) {
    return tail.reduce((left, [operator, mods, right]) => binary(left, operator, mods, right), head);
  }
}

Main = _ @Expr _ !.

Expr = OrExpr

// Binary precedence follows Prometheus. Power is right-associative and binds more tightly than unary.
OrExpr = head:AndExpr tail:(_ @OR _ @BinaryModifiers _ @AndExpr)* { return chain(head, tail); }
AndExpr = head:CompareExpr tail:(_ @(AND / UNLESS) _ @BinaryModifiers _ @CompareExpr)* { return chain(head, tail); }
CompareExpr = head:AddExpr tail:(_ @comparison_operator _ @BinaryModifiers _ @AddExpr)* { return chain(head, tail); }
AddExpr = head:MulExpr tail:(_ @('+' / '-') _ @BinaryModifiers _ @MulExpr)* { return chain(head, tail); }
MulExpr = head:UnaryExpr tail:(_ @('*' / '/' / '%' / ATAN2) _ @BinaryModifiers _ @UnaryExpr)* { return chain(head, tail); }

UnaryExpr
  = operator:('+' / '-') _ expr:UnaryExpr { return at({ type: 'Unary', operator, expr }); }
  / PowerExpr

PowerExpr
  = left:PostfixExpr tail:(_ @'^' _ @BinaryModifiers _ @UnaryExpr)? {
      return tail ? binary(left, ...tail) : left;
    }

BinaryModifiers
  = bool:(BOOL _ { return true; })? matching:VectorMatching? {
      return { ...(bool && { bool }), ...(matching && { matching }) };
    }

VectorMatching
  = kind:(ON / IGNORING) _ labels:GroupingLabels group:(_ @GroupModifier)? {
      return { kind, labels, ...(group && { group }) };
    }

GroupModifier
  = kind:(GROUP_LEFT / GROUP_RIGHT) _ labels:(GroupingLabels / !'(' { return []; }) { return { kind, labels }; }

PostfixExpr
  = head:PrimaryExpr tail:(_ @SubquerySuffix)* {
      return tail.reduce((expr, [selector, span]) => at(
        { type: 'Subquery', expr, ...selector },
        located ? { start: expr.loc.start, end: span.end } : undefined,
      ), head);
    }

SubquerySuffix
  = '[' space* width:RangeStart _ ':' _ step:PositiveDuration? _ ']'
    mods:(_ @TimeModifier)* {
      return [appendModifiers({ range: width, ...(step !== null && { step }) }, mods), range()];
    }

PrimaryExpr
  = AggregateExpr
  / CallExpr
  / SeriesSelector
  / value:number_token { return at({ type: 'NumberLiteral', value }); }
  / value:string_value { return at({ type: 'StringLiteral', value }); }
  / '(' _ expr:Expr _ ')' { return at(expr); }

AggregateExpr
  = operator:aggregation_operator _ body:(
      grouping:Grouping _ args:AggregateArguments { return { args, grouping }; }
      / args:AggregateArguments grouping:(_ @Grouping)? { return { args, ...(grouping && { grouping }) }; }
    ) { return at({ type: 'Aggregate', operator, ...body }); }
AggregateArguments = '(' _ @Expr|1.., _ ',' _| _ ')'

CallExpr = name:call_name _ args:Arguments { return at({ type: 'Call', name, args }); }
Arguments = '(' _ @Expr|.., _ ',' _| _ ')'

Grouping = kind:(BY / WITHOUT) _ labels:GroupingLabels { return { kind, labels }; }
GroupingLabels
  = '(' _ labels:grouping_label|1.., _ ',' _| _ ','? _ ')' { return labels; }
  / '(' _ ')' { return []; }

SeriesSelector
  = head:SelectorHead extension:(_ @range_extension)? width:(_ '[' space* @RangeStart _ ']')?
    mods:(_ @(TimeModifier / RangeExtension))* {
      const message = selectorError(head);
      if (message) error(message);
      const body = width === null ? { type: 'VectorSelector' } : { type: 'MatrixSelector', range: width };
      if (extension) return at(appendModifiers({ ...body, ...head }, [['extension', extension], ...mods]));
      return at(appendModifiers({ ...body, ...head }, mods));
    }

SelectorHead
  = metric:metric_name matchers:(_ @MatcherList)? {
      return { metric, matchers: matchers ?? [] };
    }
  / matchers:MatcherList { return { matchers }; }

MatcherList
  = '{' _ matchers:LabelMatcher|1.., _ ',' _| _ ','? _ '}' { return matchers; }
  / '{' _ '}' { return []; }

LabelMatcher
  = name:(label_name / string_value) _ operator:matcher_operator _ value:string_value {
      return at({ type: 'LabelMatcher', name, operator, value });
    }
  / value:string_value { return at({ type: 'LabelMatcher', name: '__name__', operator: '=', value }); }

TimeModifier
  = OFFSET _ value:OffsetDuration { return ['offset', value]; }
  / '@' _ value:AtValue { return ['at', value]; }

RangeExtension = extension:range_extension { return ['extension', extension]; }

AtValue
  = kind:(START / END) _ '(' _ ')' { return { kind }; }
  / value:signed_number {
      if (!isTimeQuantity(value, 'timestamp')) error('timestamp out of bounds for @ modifier');
      return { kind: 'timestamp', value };
    }

OffsetDuration = value:signed_number {
  if (!isTimeQuantity(value, 'offset')) error('offset duration out of range');
  return value;
}

PositiveDuration = value:signed_number {
  if (!isTimeQuantity(value, 'range')) error('range or step must be a positive duration');
  return value;
}

// Prometheus enters a dedicated lexer state immediately after '['; comments are not recognized until the first quantity.
RangeStart = sign:('+' / '-')? space* quantity:number_token {
  const value = (sign ?? '') + quantity;
  if (!isTimeQuantity(value, 'range')) error('range or step must be a positive duration');
  return value;
}

signed_number = sign:('+' / '-')? _ value:number_token { return (sign ?? '') + value; }

comparison_operator = '==' / '!=' / '<=' / '>=' / '</' / '>/' / '<' / '>'
matcher_operator = '!=' / '=~' / '!~' / '='

aggregation_operator = token:label_name &{ return aggregationOperators.has(token.toLowerCase()); } { return token.toLowerCase(); }
metric_name = name:metric_token &{ return isBareMetricName(name); } { return name; }
call_name = name:label_name &{ return isCallName(name); } { return name; }
grouping_label
  = name:metric_token &{ return isBareGroupingLabel(name) || name.includes(':'); } { return name; }
  / name:string_value { if (!name) error('empty grouping label'); return name; }

label_name = $([A-Za-z_] word_char*)
metric_token = $([A-Za-z_:] metric_char*)
metric_char = [A-Za-z_0-9:]
word_char = [A-Za-z_0-9]

number_token "number or duration"
  = token:$(duration_token / hex_token / decimal_token / (('Inf'i / 'NaN'i) !metric_char)) {
      if (readQuantity(token) === undefined) error('invalid number or duration');
      const stable = stabilizeHex(token);
      const next = input[range().end];
      if (stable !== token && (next === undefined || next === '+' || next === '-')) error('invalid hexadecimal number');
      return stable;
    }

duration_token = ([0-9]+ ('ms' / [smhdwy]))+ !word_char
hex_token = '0x'i [0-9a-fA-F_]+ !word_char
decimal_token = ([0-9] [0-9_]* ('.' [0-9_]*)? / '.' [0-9] [0-9_]*) ([Ee] [+-]? [0-9_]+)? !word_char

string_value "string"
  = token:$(
      '"' ('\\' [^\n] / [^"\\\n])* '"'
      / "'" ('\\' [^\n] / [^'\\\n])* "'"
      / '`' [^`]* '`'
    ) {
      const value = unquoteString(token);
      if (value === undefined) error('invalid PromQL string escape or UTF-8');
      return value;
    }

range_extension = ANCHORED / SMOOTHED
OR = 'or'i !metric_char { return 'or'; }
AND = 'and'i !metric_char { return 'and'; }
UNLESS = 'unless'i !metric_char { return 'unless'; }
ATAN2 = 'atan2'i !metric_char { return 'atan2'; }
BOOL = 'bool'i !metric_char
ON = 'on'i !metric_char { return 'on'; }
IGNORING = 'ignoring'i !metric_char { return 'ignoring'; }
GROUP_LEFT = 'group_left'i !metric_char { return 'group_left'; }
GROUP_RIGHT = 'group_right'i !metric_char { return 'group_right'; }
BY = 'by'i !metric_char { return 'by'; }
WITHOUT = 'without'i !metric_char { return 'without'; }
OFFSET = 'offset'i !metric_char
START = 'start'i !metric_char { return 'start'; }
END = 'end'i !metric_char { return 'end'; }
ANCHORED = 'anchored'i !metric_char { return 'anchored'; }
SMOOTHED = 'smoothed'i !metric_char { return 'smoothed'; }

space = [ \t\r\n]
_ = (space / '#' [^\r\n]*)*
