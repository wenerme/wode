// SQLite SELECT and VALUES, shared by the script and the query-only profiles.
{
  const withLocations = options.locations === true;

  function at(node, span) {
    if (!withLocations) return node;
    const { start, end } = span ?? range();
    return { ...node, loc: { start, end } };
  }

  function omit(node) {
    return Object.fromEntries(Object.entries(node).filter(([, value]) => value !== null && value !== undefined));
  }

  function spanBetween(left, right) {
    return withLocations ? { start: left.loc.start, end: right.loc.end } : undefined;
  }

  // SQLite uses one left-associative precedence level for UNION, EXCEPT and INTERSECT.
  function compound(left, tail) {
    return tail.reduce((left, [operator, right]) => at({ type: 'SetOperation', operator, left, right }, spanBetween(left, right)), left);
  }

  function joinType(modifiers) {
    // SQLite combines up to three join keywords as flags, e.g. LEFT RIGHT is FULL.
    const has = word => modifiers.includes(word);
    const left = has('LEFT') || has('FULL');
    const right = has('RIGHT') || has('FULL');
    const outer = left || right || has('OUTER');
    if ((outer && (has('INNER') || has('CROSS'))) || (outer && !left && !right)) error('invalid SQLite JOIN type');
    const kind = left && right ? 'FULL' : left ? 'LEFT' : right ? 'RIGHT' : has('CROSS') ? 'CROSS' : has('INNER') ? 'INNER' : 'JOIN';
    return has('NATURAL') ? { kind, natural: true } : { kind };
  }
}

Query
  = ctes:(@WithClause _)? head:QueryTerm tail:(_ @SetOperator _ @QueryTerm)*
    orderBy:(_ @OrderClause)? limit:(_ @LimitClause)? {
      const last = tail.length ? tail[tail.length - 1][1] : head;
      if (last.type === 'Values' && (orderBy || limit)) error('a query ending in VALUES cannot have ORDER BY or LIMIT');
      return at(omit({ ...compound(head, tail), with: ctes, orderBy, ...limit }));
    }

WithClause
  = Q_WITH _ recursive:(Q_RECURSIVE _ { return true; })? items:Cte|1.., _ ',' _| {
      return at(omit({ type: 'With', recursive, items }));
    }

Cte
  = name:ObjectIdentifier columns:(_ '(' _ @ObjectIdentifier|1.., _ ',' _| _ ')')? _ Q_AS _
    materialized:((Q_NOT _ Q_MATERIALIZED { return false; }) / (Q_MATERIALIZED { return true; }))?
    _ '(' _ query:Query _ ')' {
      return at(omit({ type: 'Cte', name, columns, materialized, query }));
    }

QueryTerm = SelectCore / ValuesCore

SelectCore
  = Q_SELECT _ quantifier:(@(Q_DISTINCT / Q_ALL) _)? targets:Target|1.., _ ',' _|
    from:(_ Q_FROM _ @FromTree)? where:(_ Q_WHERE _ @Expr)?
    groupBy:(_ Q_GROUP _ Q_BY _ @Expr|1.., _ ',' _|)? having:(_ Q_HAVING _ @Expr)?
    windows:(_ Q_WINDOW _ @WindowDefinition|1.., _ ',' _|)? {
      return at(omit({ type: 'Select', quantifier, targets, from, where, groupBy, having, windows }));
    }

ValuesCore = Q_VALUES _ rows:ValuesRow|1.., _ ',' _| { return at({ type: 'Values', rows }); }
ValuesRow = '(' _ @Expr|1.., _ ',' _| _ ')'

SetOperator
  = Q_UNION _ Q_ALL { return 'UNION ALL'; }
  / Q_UNION { return 'UNION'; }
  / Q_INTERSECT { return 'INTERSECT'; }
  / Q_EXCEPT { return 'EXCEPT'; }

Target
  = expr:Star { return { expr }; }
  / expr:Expr alias:(_ @ProjectionAlias)? { return omit({ expr, alias }); }

Star
  = !CURRENT_DATE_TIME qualifier:ObjectIdentifier _ '.' _ '*' { return at({ type: 'Star', qualifier }); }
  / '*' { return at({ type: 'Star' }); }

ProjectionAlias = Q_AS _ @ObjectIdentifier / !(WindowStart / JoinWord / Q_INDEXED) @ObjectIdentifier
WindowStart = Q_WINDOW _ ObjectIdentifier _ Q_AS _ '('

FromTree
  = head:FromFactor tail:(_ @JoinPart)* {
      return tail.reduce((left, { join, right, constraint, end }) => {
        if (join.natural && constraint) error('NATURAL JOIN cannot have ON or USING');
        return at(omit({ type: 'Join', ...join, left, right, constraint }), withLocations ? { start: left.loc.start, end } : undefined);
      }, head);
    }

JoinPart = join:JoinOperator _ right:FromFactor constraint:(_ @JoinConstraint)? {
  return { join, right, constraint, end: withLocations ? range().end : undefined };
}

JoinOperator
  = ',' { return { kind: ',' }; }
  / Q_JOIN { return { kind: 'JOIN' }; }
  / modifiers:JoinWord|1..3, _| _ Q_JOIN { return joinType(modifiers); }

JoinWord = Q_NATURAL / Q_LEFT / Q_RIGHT / Q_FULL / Q_OUTER / Q_INNER / Q_CROSS

JoinConstraint
  = Q_ON _ on:Expr { return { on }; }
  / Q_USING _ '(' _ using:ObjectIdentifier|1.., _ ',' _| _ ')' { return { using }; }

FromFactor
  = '(' _ query:Query _ ')' alias:(_ @FromAlias)? { return at(omit({ type: 'Derived', query, alias })); }
  / '(' _ from:FromTree _ ')' alias:(_ @FromAlias)? { return at(omit({ type: 'JoinGroup', from, alias })); }
  / name:QualifiedName _ '(' _ args:Expr|.., _ ',' _| _ ')' alias:(_ @FromAlias)? {
      return at(omit({ type: 'TableFunction', name, args, alias }));
    }
  / name:QualifiedName alias:(_ @FromAlias)? indexedBy:(_ @IndexHint)? {
      return at(omit({ type: 'Relation', name, alias, indexedBy }));
    }

FromAlias
  = Q_AS _ @ObjectIdentifier
  / !(WindowStart / Q_INDEXED / JoinWord) @ObjectIdentifier

IndexHint
  = Q_INDEXED _ Q_BY _ @ObjectIdentifier
  / Q_NOT _ Q_INDEXED { return false; }

OrderClause = Q_ORDER _ Q_BY _ @Ordering|1.., _ ',' _|
Ordering
  = expr:Expr direction:(_ @(Q_ASC / Q_DESC))? nulls:(_ Q_NULLS _ @(Q_FIRST / Q_LAST))? {
      return omit({ expr, direction, nulls });
    }

LimitClause
  = Q_LIMIT _ first:Expr rest:(_ (',' _ offsetLimit:Expr { return { value: offsetLimit, comma: true }; }
                                  / Q_OFFSET _ offset:Expr { return { value: offset }; }) )? {
      if (rest === null) return { limit: first };
      const [, pair] = rest;
      return pair.comma ? { offset: first, limit: pair.value, limitComma: true } : { limit: first, offset: pair.value };
    }

WindowDefinition = name:ObjectIdentifier _ Q_AS _ window:WindowSpec { return { name, window }; }
WindowSpec
  = '(' _ base:(@WindowBase _)? partitionBy:(Q_PARTITION _ Q_BY _ @Expr|1.., _ ',' _| _)?
    orderBy:(@OrderClause _)? frame:(@WindowFrame _)? ')' {
      return omit({ base, partitionBy, orderBy, frame });
    }

WindowBase = !(Q_PARTITION _ Q_BY / Q_ORDER _ Q_BY / Q_ROWS / Q_RANGE / Q_GROUPS) @ObjectIdentifier

WindowFrame
  = unit:(Q_ROWS / Q_RANGE / Q_GROUPS) _ frame:(
      Q_BETWEEN _ start:WindowBound _ Q_AND _ end:WindowBound { return { start, end }; }
      / start:WindowBound { return { start }; }
    ) exclude:(_ Q_EXCLUDE _ @WindowExclude)? {
      if (frame.start === 'UNBOUNDED FOLLOWING' || frame.end === 'UNBOUNDED PRECEDING') error('invalid window frame bounds');
      return omit({ unit, ...frame, exclude });
    }

WindowBound
  = Q_UNBOUNDED _ direction:(Q_PRECEDING / Q_FOLLOWING) { return `UNBOUNDED ${direction}`; }
  / Q_CURRENT _ Q_ROW { return 'CURRENT ROW'; }
  / expr:Expr _ direction:(Q_PRECEDING / Q_FOLLOWING) { return { expr, direction }; }

WindowExclude
  = Q_NO _ Q_OTHERS { return 'NO OTHERS'; }
  / Q_CURRENT _ Q_ROW { return 'CURRENT ROW'; }
  / Q_GROUP { return 'GROUP'; }
  / Q_TIES { return 'TIES'; }

Q_SELECT = 'SELECT'i !ident_part
Q_WITH = 'WITH'i !ident_part
Q_RECURSIVE = 'RECURSIVE'i !ident_part
Q_MATERIALIZED = 'MATERIALIZED'i !ident_part
Q_NOT = 'NOT'i !ident_part
Q_AND = 'AND'i !ident_part
Q_BETWEEN = 'BETWEEN'i !ident_part
Q_FROM = 'FROM'i !ident_part
Q_WHERE = 'WHERE'i !ident_part
Q_GROUP = 'GROUP'i !ident_part
Q_HAVING = 'HAVING'i !ident_part
Q_AS = 'AS'i !ident_part
Q_BY = 'BY'i !ident_part
Q_DISTINCT = 'DISTINCT'i !ident_part { return 'DISTINCT'; }
Q_ALL = 'ALL'i !ident_part { return 'ALL'; }
Q_VALUES = 'VALUES'i !ident_part
Q_UNION = 'UNION'i !ident_part
Q_INTERSECT = 'INTERSECT'i !ident_part
Q_EXCEPT = 'EXCEPT'i !ident_part
Q_JOIN = 'JOIN'i !ident_part
Q_NATURAL = 'NATURAL'i !ident_part { return 'NATURAL'; }
Q_LEFT = 'LEFT'i !ident_part { return 'LEFT'; }
Q_RIGHT = 'RIGHT'i !ident_part { return 'RIGHT'; }
Q_FULL = 'FULL'i !ident_part { return 'FULL'; }
Q_CROSS = 'CROSS'i !ident_part { return 'CROSS'; }
Q_INNER = 'INNER'i !ident_part { return 'INNER'; }
Q_OUTER = 'OUTER'i !ident_part { return 'OUTER'; }
Q_ON = 'ON'i !ident_part
Q_USING = 'USING'i !ident_part
Q_INDEXED = 'INDEXED'i !ident_part
Q_LIMIT = 'LIMIT'i !ident_part
Q_OFFSET = 'OFFSET'i !ident_part
Q_ORDER = 'ORDER'i !ident_part
Q_ASC = 'ASC'i !ident_part { return 'ASC'; }
Q_DESC = 'DESC'i !ident_part { return 'DESC'; }
Q_NULLS = 'NULLS'i !ident_part
Q_FIRST = 'FIRST'i !ident_part { return 'FIRST'; }
Q_LAST = 'LAST'i !ident_part { return 'LAST'; }
Q_WINDOW = 'WINDOW'i !ident_part
Q_PARTITION = 'PARTITION'i !ident_part
Q_ROWS = 'ROWS'i !ident_part { return 'ROWS'; }
Q_GROUPS = 'GROUPS'i !ident_part { return 'GROUPS'; }
Q_RANGE = 'RANGE'i !ident_part { return 'RANGE'; }
Q_CURRENT = 'CURRENT'i !ident_part
Q_ROW = 'ROW'i !ident_part
Q_UNBOUNDED = 'UNBOUNDED'i !ident_part
Q_PRECEDING = 'PRECEDING'i !ident_part { return 'PRECEDING'; }
Q_FOLLOWING = 'FOLLOWING'i !ident_part { return 'FOLLOWING'; }
Q_EXCLUDE = 'EXCLUDE'i !ident_part
Q_NO = 'NO'i !ident_part
Q_OTHERS = 'OTHERS'i !ident_part
Q_TIES = 'TIES'i !ident_part
