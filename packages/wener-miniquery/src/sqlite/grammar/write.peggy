// SQLite top-level DML and control. WITH bodies reuse the SELECT grammar.
WriteStatement
  = withClause:(@WithClause _)? statement:(WriteInsert / WriteUpdate / WriteDelete) {
      return withClause ? at({ ...statement, with: withClause }) : statement;
    }

ControlStatement
  = WritePragma / WriteBegin / WriteCommit / WriteRollback / WriteSavepoint / WriteRelease

WriteInsert
  = resolution:WriteInsertCommand _ W_INTO _ table:WriteTable
    columns:(_ @WriteColumnList)? _ source:WriteInsertSource returning:(_ @WriteReturning)? {
      return at(omit({ type: 'Insert', ...table, resolution, columns, ...source, returning }));
    }

WriteInsertCommand
  = W_INSERT resolution:(_ @WriteConflictResolution)? { return resolution; }
  / W_REPLACE { return 'REPLACE'; }

WriteInsertSource
  = source:WriteDefaultValues { return { source }; }
  / source:Query upsert:(_ @WriteUpsertList)? {
      // SQLite shifts ON into the last FROM term if it can still take a join constraint.
      const last = source.type === 'SetOperation' ? source.right : source;
      if (upsert && last.type === 'Select' && last.from && !last.where && !last.groupBy &&
          !last.windows && !source.orderBy && !source.limit &&
          !(last.from.type === 'Join' && last.from.constraint)) {
        error('Ambiguous ON CONFLICT after FROM. Add WHERE true before ON CONFLICT.');
      }
      return omit({ source, upsert });
    }

WriteDefaultValues
  = W_DEFAULT _ W_VALUES { return at({ type: 'DefaultValues' }); }

WriteUpsertList
  = clauses:WriteUpsert|1.., _| &{ return clauses.slice(0, -1).every(clause => clause.target); } {
      return clauses;
    }

WriteUpsert
  = W_ON _ W_CONFLICT target:(_ @WriteConflictTarget)? _ W_DO _ action:WriteUpsertAction {
      return at(omit({ type: 'Upsert', target, action }));
    }

WriteConflictTarget
  = '(' _ terms:WriteConflictTerm|1.., _ ',' _| _ ')' where:(_ @WriteWhere)? {
      return at(omit({ type: 'ConflictTarget', terms, where }));
    }

WriteConflictTerm
  = expr:Expr direction:(_ @WriteDirection)? { return omit({ expr, direction }); }

WriteDirection = keyword:$(W_ASC / W_DESC) { return keyword.toUpperCase(); }

WriteUpsertAction
  = W_NOTHING { return { kind: 'nothing' }; }
  / W_UPDATE _ W_SET _ set:WriteAssignments where:(_ @WriteWhere)? {
      return omit({ kind: 'update', set, where });
    }

WriteUpdate
  = W_UPDATE resolution:(_ @WriteConflictResolution)? _ table:WriteTable indexedBy:(_ @WriteIndexHint)?
    _ W_SET _ set:WriteAssignments from:(_ W_FROM _ @FromTree)?
    where:(_ @WriteWhere)? returning:(_ @WriteReturning)? {
      return at(omit({ type: 'Update', ...table, resolution, indexedBy, set, from, where, returning }));
    }

WriteDelete
  = W_DELETE _ W_FROM _ table:WriteTable indexedBy:(_ @WriteIndexHint)?
    where:(_ @WriteWhere)? returning:(_ @WriteReturning)? {
      return at(omit({ type: 'Delete', ...table, indexedBy, where, returning }));
    }

WriteTable
  = table:QualifiedName alias:(_ W_AS _ @ObjectIdentifier)? { return omit({ table, alias }); }

WriteIndexHint
  = W_INDEXED _ W_BY _ @ObjectIdentifier
  / W_NOT _ W_INDEXED { return false; }

WriteConflictResolution
  = W_OR _ keyword:$(W_ROLLBACK / W_ABORT / W_FAIL / W_IGNORE / W_REPLACE) { return keyword.toUpperCase(); }

WriteAssignments = WriteAssignment|1.., _ ',' _|

WriteAssignment
  = columns:(WriteColumnList / ObjectIdentifier) _ '=' _ value:Expr {
      return at({ type: 'Assignment', columns, value });
    }

WriteColumnList = '(' _ @ObjectIdentifier|1.., _ ',' _| _ ')'
WriteWhere = W_WHERE _ @Expr
WriteReturning = W_RETURNING _ @WriteReturningTarget|1.., _ ',' _|

WriteReturningTarget
  = target:Target &{ return target.expr.type !== 'Star' || !target.expr.qualifier; } { return target; }

WritePragma
  = W_PRAGMA _ name:QualifiedName argument:(_ @WritePragmaArgument)? {
      return at({ type: 'Pragma', name, ...argument });
    }

WritePragmaArgument
  = '=' _ value:WritePragmaValue { return { style: '=', value }; }
  / '(' _ value:WritePragmaValue _ ')' { return { style: '()', value }; }

WritePragmaValue
  = value:SignedNumber &{ return !value.includes('_'); } { return at({ type: 'PragmaNumber', value }); }
  / name:WritePragmaName { return at({ type: 'PragmaName', name }); }

WritePragmaName
  = ObjectIdentifier
  / name:$(W_ON / W_DELETE / W_DEFAULT) { return { name }; }

WriteBegin
  = W_BEGIN mode:(_ @WriteTransactionMode)? transaction:(_ @WriteTransaction)? {
      return at(omit({ type: 'Begin', mode, transaction }));
    }

WriteCommit
  = (W_COMMIT / W_END) transaction:(_ @WriteTransaction)? {
      return at(omit({ type: 'Commit', transaction }));
    }

WriteRollback
  = W_ROLLBACK transaction:(_ @WriteTransaction)? savepoint:(_ W_TO _ @WriteSavepointName)? {
      return at(omit({ type: 'Rollback', transaction, savepoint }));
    }

WriteSavepoint
  = W_SAVEPOINT _ name:ObjectIdentifier { return at({ type: 'Savepoint', name }); }

WriteRelease
  = W_RELEASE _ name:WriteSavepointName { return at({ type: 'Release', name }); }

WriteSavepointName = (W_SAVEPOINT _)? @ObjectIdentifier

WriteTransaction
  = W_TRANSACTION name:(_ !W_TO @ObjectIdentifier)? { return name ?? true; }

WriteTransactionMode = keyword:$(W_DEFERRED / W_IMMEDIATE / W_EXCLUSIVE) { return keyword.toUpperCase(); }

W_ABORT = 'ABORT'i !ident_part
W_ASC = 'ASC'i !ident_part
W_AS = 'AS'i !ident_part
W_BEGIN = 'BEGIN'i !ident_part
W_BY = 'BY'i !ident_part
W_COMMIT = 'COMMIT'i !ident_part
W_CONFLICT = 'CONFLICT'i !ident_part
W_DEFAULT = 'DEFAULT'i !ident_part
W_DEFERRED = 'DEFERRED'i !ident_part
W_DELETE = 'DELETE'i !ident_part
W_DESC = 'DESC'i !ident_part
W_DO = 'DO'i !ident_part
W_END = 'END'i !ident_part
W_EXCLUSIVE = 'EXCLUSIVE'i !ident_part
W_FAIL = 'FAIL'i !ident_part
W_FROM = 'FROM'i !ident_part
W_IGNORE = 'IGNORE'i !ident_part
W_IMMEDIATE = 'IMMEDIATE'i !ident_part
W_INDEXED = 'INDEXED'i !ident_part
W_INSERT = 'INSERT'i !ident_part
W_INTO = 'INTO'i !ident_part
W_NOT = 'NOT'i !ident_part
W_NOTHING = 'NOTHING'i !ident_part
W_ON = 'ON'i !ident_part
W_OR = 'OR'i !ident_part
W_PRAGMA = 'PRAGMA'i !ident_part
W_RELEASE = 'RELEASE'i !ident_part
W_REPLACE = 'REPLACE'i !ident_part
W_RETURNING = 'RETURNING'i !ident_part
W_ROLLBACK = 'ROLLBACK'i !ident_part
W_SAVEPOINT = 'SAVEPOINT'i !ident_part
W_SET = 'SET'i !ident_part
W_TO = 'TO'i !ident_part
W_TRANSACTION = 'TRANSACTION'i !ident_part
W_UPDATE = 'UPDATE'i !ident_part
W_VALUES = 'VALUES'i !ident_part
W_WHERE = 'WHERE'i !ident_part
