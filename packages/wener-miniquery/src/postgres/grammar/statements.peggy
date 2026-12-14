// PostgreSQL scripts and data modification statements. DDL is only reachable
// from the script entry, not from subqueries or data-modifying CTEs.

Main
  = _ first:Statement? rest:(_ ";" _ @Statement?)* _ EOF {
      return [first, ...rest].filter(statement => statement !== null);
    }

Statement
  = TableDdl
  / ObjectDdl
  / DataStatement

DataStatement
  = withClause:(@WithClause _)? statement:(InsertStatement / UpdateStatement / DeleteStatement) {
      return at(opt({ ...statement, with: withClause }), range());
    }
  / Query

CteBody = DataStatement

InsertStatement
  = DML_INSERT _ DML_INTO _ table:InsertTarget columns:(_ @column_names)?
    _ source:(DmlDefaultValues / DmlValuesWithDefaults / Query) onConflict:(_ @OnConflict)? returning:(_ @DmlReturning)? {
      return opt({ type: 'Insert', table, columns, source, onConflict, returning });
    }

InsertTarget
  = name:relation_name alias:(_ @DmlExplicitAlias)? {
      // A list after the optional alias names INSERT columns, not alias columns.
      return at(opt({ type: 'Relation', name, alias }), range());
    }

DmlDefaultValues
  = DML_DEFAULT _ DML_VALUES { return 'DEFAULT VALUES'; }

// DEFAULT as a cell is allowed only in a direct INSERT source. Ordinary VALUES
// fall through to Query so they still share the same AST and query tail rules.
DmlValuesWithDefaults
  = DML_VALUES _ rows:DmlValueRow|1.., _ ',' _|
    &{ return rows.some(row => row.includes('DEFAULT')); } { return at({ type: 'InsertValues', rows }); }
DmlValueRow = '(' _ @(DmlDefault / Expr)|1.., _ ',' _| _ ')'

OnConflict
  = ON _ DML_CONFLICT _ target:ConflictTarget? _ DML_DO _ DML_NOTHING {
      return opt({ action: 'NOTHING', target });
    }
  // PostgreSQL 19's raw parser allows omission of the target and RETURNING.
  // Whether DO SELECT is usable without them is checked during analysis.
  / ON _ DML_CONFLICT _ target:ConflictTarget? _ DML_DO _ SELECT
    lock:(_ "FOR"i !ident_part _ @ConflictLock)? where:(_ @DmlWhere)? {
      return opt({ action: 'SELECT', target, lock, where });
    }
  / ON _ DML_CONFLICT _ target:ConflictTarget _ DML_DO _ DML_UPDATE _ DML_SET
    _ assignments:DmlAssignments where:(_ @DmlWhere)? {
      return opt({ action: 'UPDATE', target, assignments, where });
    }

ConflictLock
  = "NO"i !ident_part _ "KEY"i !ident_part _ DML_UPDATE { return 'NO KEY UPDATE'; }
  / "KEY"i !ident_part _ "SHARE"i !ident_part { return 'KEY SHARE'; }
  / DML_UPDATE { return 'UPDATE'; }
  / "SHARE"i !ident_part { return 'SHARE'; }

ConflictTarget
  = columns:column_names where:(_ @DmlWhere)? { return opt({ columns, where }); }
  / ON _ DML_CONSTRAINT _ constraint:identifier { return { constraint }; }

UpdateStatement
  = DML_UPDATE _ table:UpdateTarget _ DML_SET _ assignments:DmlAssignments
    from:(_ FROM _ @TableList)? where:(_ @DmlWhere)? returning:(_ @DmlReturning)? {
      return opt({ type: 'Update', table, assignments, from, where, returning });
    }

UpdateTarget
  = name:relation_name alias:(_ @(DmlExplicitAlias / !DML_SET @DmlAlias))? {
      // SET is a valid identifier but starts the assignments unless preceded by AS.
      return at(opt({ type: 'Relation', name, alias }), range());
    }

DeleteStatement
  = DML_DELETE _ FROM _ table:DeleteTarget
    using:(_ USING _ @TableList)? where:(_ @DmlWhere)? returning:(_ @DmlReturning)? {
      return opt({ type: 'Delete', table, using, where, returning });
    }

DeleteTarget
  = name:relation_name alias:(_ @(DmlExplicitAlias / !(USING / WHERE / DML_RETURNING) @DmlAlias))? {
      return at(opt({ type: 'Relation', name, alias }), range());
    }

DmlExplicitAlias = AS _ @DmlAlias
DmlAlias = name:identifier { return { name }; }

DmlAssignments = DmlAssignment|1.., _ "," _|
DmlAssignment
  = column:identifier _ "=" _ value:(DmlDefault / Expr) { return { column, value }; }
DmlDefault = DML_DEFAULT { return 'DEFAULT'; }

DmlWhere = WHERE _ @Expr
DmlReturning = DML_RETURNING _ @TargetList

DML_INSERT = "INSERT"i !ident_part
DML_INTO = "INTO"i !ident_part
DML_DEFAULT = "DEFAULT"i !ident_part
DML_VALUES = "VALUES"i !ident_part
DML_CONFLICT = "CONFLICT"i !ident_part
DML_DO = "DO"i !ident_part
DML_NOTHING = "NOTHING"i !ident_part
DML_CONSTRAINT = "CONSTRAINT"i !ident_part
DML_UPDATE = "UPDATE"i !ident_part
DML_SET = "SET"i !ident_part
DML_DELETE = "DELETE"i !ident_part
DML_RETURNING = "RETURNING"i !ident_part
