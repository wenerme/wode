// See SQLite parse.y precedence declarations. The local operator stack lets a
// postfix predicate become the LHS of even a higher-precedence operator, and
// lets a low-precedence prefix (NOT) appear where an operand is expected.
{
  function buildExpr(head, tail) {
    const values = [];
    const ops = [];
    const before = (left, end) => withLocations ? { start: left.loc.start, end } : undefined;

    function pushOperand({ prefixes, atom }) {
      for (const prefix of prefixes) ops.push(prefix);
      values.push(atom);
    }

    function reduce() {
      const op = ops.pop();
      const right = values.pop();
      if (op.kind === 'prefix') {
        const span = withLocations ? { start: op.start, end: right.loc.end } : undefined;
        values.push(at({ type: 'Unary', operator: op.operator, expr: right }, span));
        return;
      }
      const left = values.pop();
      const span = spanBetween(left, right);
      switch (op.kind) {
        case 'binary':
          values.push(at({ type: 'Binary', operator: op.operator, left, right }, span));
          break;
        case 'between':
          values.push(at(omit({ type: 'Between', expr: left, not: op.not, lower: op.lower, upper: right }), span));
          break;
        case 'pattern':
          values.push(at(omit({ type: 'Pattern', expr: left, not: op.not, operator: op.operator, pattern: right }), span));
          break;
        case 'escape':
          values.push(at(omit({ type: 'Pattern', expr: left, not: op.not, operator: op.operator, pattern: op.pattern, escape: right }), span));
          break;
      }
    }

    pushOperand(head);
    for (const op of tail) {
      if (op.kind === 'escape') {
        // ESCAPE qualifies the pending pattern comparison, not an already reduced expression.
        while (ops.length && ops[ops.length - 1].kind !== 'pattern') reduce();
        if (!ops.length) error('ESCAPE must follow a LIKE, GLOB, MATCH or REGEXP expression');
        const previous = ops.pop();
        const pattern = values.pop();
        ops.push({ ...previous, kind: 'escape', pattern });
        pushOperand(op.right);
        continue;
      }
      while (ops.length && ops[ops.length - 1].precedence >= op.precedence) reduce();
      if (op.kind === 'postfix') {
        const expr = values.pop();
        values.push(at({ expr, ...op.node }, before(expr, op.end)));
      } else {
        ops.push(op);
        pushOperand(op.right);
      }
    }
    while (ops.length) reduce();
    return values[0];
  }
}

Expr = head:ExprOperand tail:(_ @(LogicTail / NonLogicalTail))* { return buildExpr(head, tail); }
NonLogicalExpr = head:ExprOperand tail:(_ @NonLogicalTail)* { return buildExpr(head, tail); }

ExprOperand = prefixes:(@PrefixOperator _)* atom:PrimaryExpr { return { prefixes, atom }; }
PrefixOperator
  = operator:(E_NOT / '+' / '-' / '~') {
      return { kind: 'prefix', operator, start: offset(), precedence: operator === 'NOT' ? sqlitePrecedence.not : sqlitePrecedence.unary };
    }

LogicTail = operator:(E_AND / E_OR) _ right:ExprOperand {
  return { kind: 'binary', operator, precedence: sqliteBinaryPrecedence[operator], right };
}

NonLogicalTail
  = not:Negated? E_BETWEEN _ lower:NonLogicalExpr _ E_AND _ right:ExprOperand {
      return { kind: 'between', not, lower, right, precedence: sqlitePrecedence.compare };
    }
  / not:Negated? E_IN _ source:InSource {
      return { kind: 'postfix', node: omit({ type: 'In', not, source }), precedence: sqlitePrecedence.compare, end: range().end };
    }
  / not:Negated? operator:pattern_operator _ right:ExprOperand {
      return { kind: 'pattern', operator, not, right, precedence: sqlitePrecedence.compare };
    }
  / E_ESCAPE _ right:ExprOperand { return { kind: 'escape', right }; }
  / E_COLLATE _ name:ObjectIdentifier {
      return { kind: 'postfix', node: { type: 'Collate', name }, precedence: sqlitePrecedence.collate, end: range().end };
    }
  / operator:null_operator {
      return { kind: 'postfix', node: { type: 'IsNull', operator }, precedence: sqlitePrecedence.compare, end: range().end };
    }
  / operator:binary_operator _ right:ExprOperand {
      return { kind: 'binary', operator, precedence: sqliteBinaryPrecedence[operator], right };
    }

Negated = E_NOT _ { return true; }

InSource
  = '(' _ query:Query _ ')' { return { kind: 'query', query }; }
  / '(' _ items:Expr|.., _ ',' _| _ ')' { return { kind: 'list', items }; }
  / name:QualifiedName args:(_ '(' _ @Expr|.., _ ',' _| _ ')')? { return omit({ kind: 'table', name, args }); }

PrimaryExpr
  = E_EXISTS _ '(' _ query:Query _ ')' { return at({ type: 'Exists', query }); }
  / '(' _ query:Query _ ')' { return at({ type: 'Subquery', query }); }
  / '(' _ items:Expr|1.., _ ',' _| _ ')' { return at(items.length === 1 ? items[0] : { type: 'Row', items }); }
  / E_CAST _ '(' _ expr:Expr _ Q_AS _ typeName:TypeName? _ ')' { return at(omit({ type: 'Cast', expr, typeName })); }
  / CaseExpr
  / BlobLiteral
  / NumberLiteral
  / Parameter
  / E_NULL { return at({ type: 'Literal', kind: 'null', value: null }); }
  // SQLite shifts this token as an expression before falling back to an identifier.
  // A bare date keyword therefore cannot start a column path or a function call.
  / name:CURRENT_DATE_TIME {
      return at({ type: 'Keyword', name: name.toUpperCase() });
    }
  / CallExpr
  / name:ColumnPath { return at({ type: 'Column', name }); }
  / StringLiteral

CallExpr
  = !E_CAST name:Identifier _ '(' _ inner:CallArguments _ ')'
    filter:(_ E_FILTER _ '(' _ Q_WHERE _ @Expr _ ')')?
    over:(_ E_OVER _ @OverClause)? {
      return at(omit({ type: 'Call', name, ...inner, filter, over }));
    }

CallArguments
  = '*' { return { args: '*' }; }
  / quantifier:(@(Q_DISTINCT / Q_ALL) _)? args:Expr|1.., _ ',' _| orderBy:(_ @OrderClause)? {
      return omit({ args, quantifier, orderBy });
    }
  / '' { return { args: [] }; }

OverClause = window:WindowSpec { return { window }; } / name:ObjectIdentifier { return { name }; }

CaseExpr
  = E_CASE _ expr:(@Expr _)? branches:CaseBranch|1.., _|
    fallback:(_ E_ELSE _ @Expr)? _ E_END { return at(omit({ type: 'Case', expr, branches, else: fallback })); }
CaseBranch = E_WHEN _ when:Expr _ E_THEN _ then:Expr { return { when, then }; }

binary_operator
  = is_operator
  / '==' / '<>' / '!=' / '<=' / '>=' / '<<' / '>>' / '=' / '<' / '>'
  / '||' / '->>' / '->' / '|' / '&' / '+' / '-' / '*' / '/' / '%'

null_operator
  = E_NOT _ E_NULL { return 'NOT NULL'; }
  / 'ISNULL'i !ident_part { return 'ISNULL'; }
  / 'NOTNULL'i !ident_part { return 'NOTNULL'; }

is_operator
  = E_IS _ E_NOT _ Q_DISTINCT _ Q_FROM { return 'IS NOT DISTINCT FROM'; }
  / E_IS _ Q_DISTINCT _ Q_FROM { return 'IS DISTINCT FROM'; }
  / E_IS _ E_NOT { return 'IS NOT'; }
  / E_IS { return 'IS'; }

pattern_operator = op:('LIKE'i / 'GLOB'i / 'REGEXP'i / 'MATCH'i) !ident_part { return op.toUpperCase(); }
E_NOT = 'NOT'i !ident_part { return 'NOT'; }
E_OR = 'OR'i !ident_part { return 'OR'; }
E_AND = 'AND'i !ident_part { return 'AND'; }
E_IS = 'IS'i !ident_part
E_NULL = 'NULL'i !ident_part
E_IN = 'IN'i !ident_part
E_BETWEEN = 'BETWEEN'i !ident_part
E_ESCAPE = 'ESCAPE'i !ident_part
E_COLLATE = 'COLLATE'i !ident_part
E_EXISTS = 'EXISTS'i !ident_part
E_CAST = 'CAST'i !ident_part
E_CASE = 'CASE'i !ident_part
E_WHEN = 'WHEN'i !ident_part
E_THEN = 'THEN'i !ident_part
E_ELSE = 'ELSE'i !ident_part
E_END = 'END'i !ident_part
E_FILTER = 'FILTER'i !ident_part
E_OVER = 'OVER'i !ident_part
