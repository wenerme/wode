// SQLite schema statements: https://www.sqlite.org/lang.html
// CREATE TRIGGER and CREATE VIRTUAL TABLE are outside this grammar. Expressions
// and schema-dependent restrictions (e.g. determinism or column existence) are
// checked by SQLite, as are version-specific restrictions on ALTER TABLE.

DdlStatement
  = DdlCreateTable / DdlCreateIndex / DdlCreateView / DdlAlterTable / DdlDrop

DdlCreateTable
  = DDL_CREATE _ temporary:(@DdlTemporary _)? DDL_TABLE _ ifNotExists:(@DdlIfNotExists _)? name:QualifiedName _
    body:(DdlTableAsQuery / DdlTableDefinition)
    { return at(omit({ type: 'CreateTable', temporary, ifNotExists, name, ...body })); }

DdlTableAsQuery
  = DDL_AS _ query:Query { return { query }; }

DdlTableDefinition
  = "(" _ columns:DdlColumnDefinition|1.., _ "," _|
    constraints:(_ "," _ @DdlTableConstraint|1.., _ ","? _|)? _ ")"
    options:(_ @DdlTableOption|1.., _ "," _|)?
    { return { columns, constraints: constraints ?? [], options }; }

DdlTableOption
  = DDL_WITHOUT _ DDL_ROWID { return 'WITHOUT ROWID'; }
  / DDL_STRICT { return 'STRICT'; }

DdlColumnDefinition
  = !(DDL_PRIMARY / DDL_UNIQUE / DDL_CHECK / DDL_FOREIGN / DDL_CONSTRAINT)
    name:ObjectIdentifier dataType:(_ @TypeName)? constraints:(_ @DdlColumnConstraint)*
    { return at(omit({ type: 'ColumnDefinition', name, dataType, constraints })); }

DdlColumnConstraint
  = name:(@DdlConstraintName _)? constraint:(
      DDL_PRIMARY _ DDL_KEY direction:(_ @DdlDirection)? conflict:(_ @DdlConflict)? autoIncrement:(_ @DdlAutoIncrement)?
      { return { type: 'ColumnPrimaryKey', direction, conflict, autoIncrement }; }
    / notNull:(DDL_NOT _ DDL_NULL { return true; } / DDL_NULL { return false; }) conflict:(_ @DdlConflict)?
      { return { type: 'ColumnNullability', notNull, conflict }; }
    / DDL_UNIQUE conflict:(_ @DdlConflict)?
      { return { type: 'ColumnUnique', conflict }; }
    / DDL_CHECK _ expr:DdlParenthesizedExpr
      { return { type: 'ColumnCheck', expr }; }
    / DDL_DEFAULT _ value:DdlDefault
      { return { type: 'ColumnDefault', value }; }
    / DDL_COLLATE _ collation:ObjectIdentifier
      { return { type: 'ColumnCollate', collation }; }
    / references:DdlReferences
      { return { type: 'ColumnReferences', references }; }
    / (DDL_GENERATED _ DDL_ALWAYS _)? DDL_AS _ expr:DdlParenthesizedExpr storage:(_ @DdlGeneratedStorage)?
      { return { type: 'ColumnGenerated', expr, storage }; }
    )
    { return at(omit({ ...constraint, name })); }

DdlDefault
  = expr:DdlParenthesizedExpr { return { kind: 'expression', expr }; }
  / expr:(StringLiteral / BlobLiteral) { return { kind: 'literal', expr }; }
  / value:SignedNumber { return { kind: 'number', value }; }
  / value:$(DDL_CURRENT_TIMESTAMP / DDL_CURRENT_TIME / DDL_CURRENT_DATE / DDL_NULL / DDL_TRUE / DDL_FALSE)
    { return { kind: 'keyword', value: value.toUpperCase() }; }
  / name:Identifier { return { kind: 'name', name }; }

DdlTableConstraint
  = DdlTableCheck
  / name:(@DdlConstraintName _)? constraint:(
      DDL_PRIMARY _ DDL_KEY _ "(" _ columns:DdlKeyColumn|1.., _ "," _|
      autoIncrement:(_ @DdlAutoIncrement)? _ ")" conflict:(_ @DdlConflict)?
      { return { type: 'TablePrimaryKey', columns, conflict, autoIncrement }; }
    / DDL_UNIQUE _ "(" _ columns:DdlKeyColumn|1.., _ "," _| _ ")" conflict:(_ @DdlConflict)?
      { return { type: 'TableUnique', columns, conflict }; }
    / DDL_FOREIGN _ DDL_KEY _ columns:DdlColumnNames _ references:DdlReferences
      { return { type: 'TableForeignKey', columns, references }; }
    )
    { return at(omit({ ...constraint, name })); }

DdlTableCheck
  = name:(@DdlConstraintName _)? DDL_CHECK _ expr:DdlParenthesizedExpr conflict:(_ @DdlConflict)?
    { return at(omit({ type: 'TableCheck', name, expr, conflict })); }

DdlKeyColumn
  = term:DdlKeyTerm direction:(_ @DdlDirection)?
    { return at(omit({ type: 'TableKeyColumn', ...term, direction })); }

DdlKeyTerm
  = term:('(' _ @DdlKeyTerm _ ')' / name:ObjectIdentifier { return { name }; })
    collation:(_ DDL_COLLATE _ @ObjectIdentifier)? {
      if (term.collation && collation) error('multiple collations on a table-key column are not supported');
      return { ...term, ...(collation && { collation }) };
    }

DdlReferences
  = DDL_REFERENCES _ table:ObjectIdentifier columns:(_ @DdlColumnNames)? clauses:(_ @DdlReferenceOption)*
    deferral:(_ @DdlReferenceDeferral)?
    { return at(omit({ type: 'ForeignKeyClause', table, columns, clauses, deferral })); }

DdlReferenceOption
  = DDL_MATCH _ name:ObjectIdentifier { return at({ type: 'ForeignKeyMatch', name }); }
  / DDL_ON _ event:$(DDL_DELETE / DDL_UPDATE) _ action:DdlReferenceAction
    { return at({ type: 'ForeignKeyOn', event: event.toUpperCase(), action }); }

DdlReferenceAction
  = DDL_SET _ DDL_NULL { return 'SET NULL'; }
  / DDL_SET _ DDL_DEFAULT { return 'SET DEFAULT'; }
  / DDL_NO _ DDL_ACTION { return 'NO ACTION'; }
  / action:$(DDL_CASCADE / DDL_RESTRICT) { return action.toUpperCase(); }

DdlReferenceDeferral
  = negated:(DDL_NOT _)? DDL_DEFERRABLE initially:(_ DDL_INITIALLY _ @DdlInitialState)?
    { return omit({ deferrable: negated === null, initially }); }

DdlInitialState
  = state:$(DDL_DEFERRED / DDL_IMMEDIATE) { return state.toUpperCase(); }

DdlGeneratedStorage
  = storage:$(DDL_STORED / DDL_VIRTUAL) { return storage.toUpperCase(); }

DdlDirection
  = direction:$(DDL_ASC / DDL_DESC) { return direction.toUpperCase(); }

DdlAutoIncrement
  = DDL_AUTOINCREMENT { return true; }

DdlConflict
  = DDL_ON _ DDL_CONFLICT _ action:$(DDL_ROLLBACK / DDL_ABORT / DDL_FAIL / DDL_IGNORE / DDL_REPLACE)
    { return action.toUpperCase(); }

DdlCreateIndex
  = DDL_CREATE _ unique:(DDL_UNIQUE _ { return true; })? DDL_INDEX _ ifNotExists:(@DdlIfNotExists _)?
    name:QualifiedName _ DDL_ON _ table:ObjectIdentifier _ "(" _ columns:DdlIndexColumn|1.., _ "," _| _ ")"
    where:(_ DDL_WHERE _ @Expr)?
    { return at(omit({ type: 'CreateIndex', unique, ifNotExists, name, table, columns, where })); }

DdlIndexColumn
  = column:Ordering &{ return column.nulls === undefined; } { return column; }

DdlCreateView
  = DDL_CREATE _ temporary:(@DdlTemporary _)? DDL_VIEW _ ifNotExists:(@DdlIfNotExists _)? name:QualifiedName _
    columns:(@DdlColumnNames _)? DDL_AS _ query:Query
    { return at(omit({ type: 'CreateView', temporary, ifNotExists, name, columns, query })); }

DdlAlterTable
  = DDL_ALTER _ DDL_TABLE _ table:QualifiedName _ action:DdlAlterAction
    { return at({ type: 'AlterTable', table, action }); }

DdlAlterAction
  = DDL_RENAME _ DDL_TO _ name:ObjectIdentifier
    { return at({ type: 'RenameTable', name }); }
  / DDL_RENAME _ (DDL_COLUMN _)? column:ObjectIdentifier _ DDL_TO _ name:ObjectIdentifier
    { return at({ type: 'RenameColumn', column, name }); }
  / DDL_ADD _ constraint:DdlTableCheck
    { return at({ type: 'AddCheck', constraint }); }
  / DDL_ADD _ (DDL_COLUMN _)? column:DdlColumnDefinition
    { return at({ type: 'AddColumn', column }); }
  / DDL_DROP _ DDL_CONSTRAINT _ name:ObjectIdentifier
    { return at({ type: 'DropConstraint', name }); }
  / DDL_DROP _ (DDL_COLUMN _)? column:ObjectIdentifier
    { return at({ type: 'DropColumn', column }); }
  / DDL_ALTER _ (DDL_COLUMN _)? column:ObjectIdentifier _ DDL_SET _ DDL_NOT _ DDL_NULL conflict:(_ @DdlConflict)?
    { return at(omit({ type: 'SetNotNull', column, conflict })); }
  / DDL_ALTER _ (DDL_COLUMN _)? column:ObjectIdentifier _ DDL_DROP _ DDL_NOT _ DDL_NULL
    { return at({ type: 'DropNotNull', column }); }

DdlDrop
  = DDL_DROP _ object:$(DDL_TABLE / DDL_INDEX / DDL_VIEW / DDL_TRIGGER) _ ifExists:(@DdlIfExists _)? name:QualifiedName
    { return at(omit({ type: 'Drop', object: object.toUpperCase(), ifExists, name })); }

DdlConstraintName = DDL_CONSTRAINT _ @ObjectIdentifier
DdlColumnNames = "(" _ @ObjectIdentifier|1.., _ "," _| _ ")"
DdlParenthesizedExpr = "(" _ @Expr _ ")"
DdlTemporary = (DDL_TEMPORARY / DDL_TEMP) { return true; }
DdlIfNotExists = DDL_IF _ DDL_NOT _ DDL_EXISTS { return true; }
DdlIfExists = DDL_IF _ DDL_EXISTS { return true; }

DDL_ABORT = "ABORT"i !ident_part
DDL_ACTION = "ACTION"i !ident_part
DDL_ADD = "ADD"i !ident_part
DDL_ALTER = "ALTER"i !ident_part
DDL_ALWAYS = "ALWAYS"i !ident_part
DDL_AS = "AS"i !ident_part
DDL_ASC = "ASC"i !ident_part
DDL_AUTOINCREMENT = "AUTOINCREMENT"i !ident_part
DDL_CASCADE = "CASCADE"i !ident_part
DDL_CHECK = "CHECK"i !ident_part
DDL_COLLATE = "COLLATE"i !ident_part
DDL_COLUMN = "COLUMN"i !ident_part
DDL_CONFLICT = "CONFLICT"i !ident_part
DDL_CONSTRAINT = "CONSTRAINT"i !ident_part
DDL_CREATE = "CREATE"i !ident_part
DDL_CURRENT_DATE = "CURRENT_DATE"i !ident_part
DDL_CURRENT_TIME = "CURRENT_TIME"i !ident_part
DDL_CURRENT_TIMESTAMP = "CURRENT_TIMESTAMP"i !ident_part
DDL_DEFAULT = "DEFAULT"i !ident_part
DDL_DEFERRABLE = "DEFERRABLE"i !ident_part
DDL_DEFERRED = "DEFERRED"i !ident_part
DDL_DELETE = "DELETE"i !ident_part
DDL_DESC = "DESC"i !ident_part
DDL_DROP = "DROP"i !ident_part
DDL_EXISTS = "EXISTS"i !ident_part
DDL_FAIL = "FAIL"i !ident_part
DDL_FALSE = "FALSE"i !ident_part
DDL_FOREIGN = "FOREIGN"i !ident_part
DDL_GENERATED = "GENERATED"i !ident_part
DDL_IF = "IF"i !ident_part
DDL_IGNORE = "IGNORE"i !ident_part
DDL_IMMEDIATE = "IMMEDIATE"i !ident_part
DDL_INDEX = "INDEX"i !ident_part
DDL_INITIALLY = "INITIALLY"i !ident_part
DDL_KEY = "KEY"i !ident_part
DDL_MATCH = "MATCH"i !ident_part
DDL_NO = "NO"i !ident_part
DDL_NOT = "NOT"i !ident_part
DDL_NULL = "NULL"i !ident_part
DDL_ON = "ON"i !ident_part
DDL_PRIMARY = "PRIMARY"i !ident_part
DDL_REFERENCES = "REFERENCES"i !ident_part
DDL_RENAME = "RENAME"i !ident_part
DDL_REPLACE = "REPLACE"i !ident_part
DDL_RESTRICT = "RESTRICT"i !ident_part
DDL_ROLLBACK = "ROLLBACK"i !ident_part
DDL_ROWID = "ROWID"i !ident_part
DDL_SET = "SET"i !ident_part
DDL_STORED = "STORED"i !ident_part
DDL_STRICT = "STRICT"i !ident_part
DDL_TABLE = "TABLE"i !ident_part
DDL_TEMP = "TEMP"i !ident_part
DDL_TEMPORARY = "TEMPORARY"i !ident_part
DDL_TO = "TO"i !ident_part
DDL_TRIGGER = "TRIGGER"i !ident_part
DDL_TRUE = "TRUE"i !ident_part
DDL_UNIQUE = "UNIQUE"i !ident_part
DDL_UPDATE = "UPDATE"i !ident_part
DDL_VIEW = "VIEW"i !ident_part
DDL_VIRTUAL = "VIRTUAL"i !ident_part
DDL_WHERE = "WHERE"i !ident_part
DDL_WITHOUT = "WITHOUT"i !ident_part
