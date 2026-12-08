// Supported PostgreSQL table, index and ALTER TABLE statements.
TableDdl = TD_CreateTable / TD_CreateIndex / TD_AlterTable

TD_CreateTable
  = TD_CREATE _ persistence:TD_Persistence? _ TD_TABLE _ ifNotExists:TD_IfNotExists? _ name:relation_name _ body:(TD_TableAs / TD_TableBody) {
      return at(opt({ type: "CreateTable", persistence, ifNotExists, name, ...body }));
    }

TD_Persistence
  = (("GLOBAL"i / "LOCAL"i) !ident_part _)? ("TEMPORARY"i / "TEMP"i) !ident_part { return "TEMPORARY"; }
  / "UNLOGGED"i !ident_part { return "UNLOGGED"; }

TD_TableBody
  = "(" _ elements:(TD_TableConstraint / TD_TableLike / TD_Column)|.., _ "," _| _ ")"
    inherits:(_ "INHERITS"i !ident_part _ "(" _ @relation_name|1.., _ "," _| _ ")")?
    options:TD_TableOptions {
      return opt({ kind: "Definition", elements, inherits, ...options });
    }

TD_TableLike
  = LIKE _ table:relation_name options:(_ mode:$( ("INCLUDING"i / "EXCLUDING"i) !ident_part ) _ option:TD_LikeOption {
      return { include: mode.toUpperCase() === "INCLUDING", option };
    })* { return at({ kind: "Like", table, options }); }

TD_LikeOption
  = option:$( ("COMMENTS"i / "COMPRESSION"i / "CONSTRAINTS"i / "DEFAULTS"i / "GENERATED"i
    / "IDENTITY"i / "INDEXES"i / "STATISTICS"i / "STORAGE"i / ALL) !ident_part ) { return option.toUpperCase(); }

TD_TableAs
  = columns:(@column_names _)? options:TD_TableOptions _ AS _ query:Query
    withData:(_ WITH _ no:(TD_NO _)? "DATA"i !ident_part { return !no; })? {
      return opt({ kind: "AsQuery", columns, query, withData, ...options });
    }

TD_TableOptions
  = method:(_ USING _ @identifier)? storage:(_ @TD_Storage)?
    onCommit:(_ ON _ "COMMIT"i !ident_part _ @(
      "PRESERVE"i !ident_part _ ROWS { return "PRESERVE ROWS"; }
      / "DELETE"i !ident_part _ ROWS { return "DELETE ROWS"; }
      / TD_DROP { return "DROP"; }
    ))? tablespace:(_ @TD_Tablespace)? {
      return opt({ method, storage, onCommit, tablespace });
    }

TD_Column
  = name:identifier _ dataType:TypeName clauses:(_ @(collation:TD_Collation { return { collation }; } / TD_ColumnConstraint))*
    &{ return clauses.filter((clause) => clause.collation).length <= 1; } {
      const collation = clauses.find((clause) => clause.collation)?.collation;
      const constraints = clauses.filter((clause) => !clause.collation);
      return at(opt({ kind: "Column", name, dataType, collation, constraints }));
    }

TD_ColumnConstraint
  = name:(TD_CONSTRAINT _ @identifier _)? constraint:(
      TD_Check
      / NOT _ NULL noInherit:(_ @TD_NoInherit)? { return opt({ kind: "NotNull", noInherit }); }
      / NULL { return { kind: "Null" }; }
      / TD_DEFAULT _ expr:TD_DefaultExpr { return { kind: "Default", expr }; }
      / TD_GENERATED _ constraint:(
          TD_Identity
          / TD_ALWAYS _ AS _ expr:TD_ParenthesizedExpr storage:(_ @TD_GeneratedStorage)? {
              return opt({ kind: "Generated", expr, storage });
            }
        ) { return constraint; }
      / TD_Unique
      / TD_PrimaryKey
      / references:TD_References { return { kind: "ForeignKey", references }; }
    ) attributes:TD_ConstraintAttributes {
      return at(opt({ ...constraint, name, ...attributes }));
    }

TD_TableConstraint
  = name:(TD_CONSTRAINT _ @identifier _)? constraint:(
      TD_Check
      / NOT _ NULL _ column:identifier noInherit:(_ @TD_NoInherit)? { return opt({ kind: "NotNull", column, noInherit }); }
      / TD_UNIQUE _ nulls:TD_NullsDistinct? _ columns:column_names options:TD_ConstraintIndexOptions {
          return opt({ kind: "Unique", nulls, columns, ...options });
        }
      / TD_PRIMARY _ TD_KEY _ columns:column_names options:TD_ConstraintIndexOptions {
          return { kind: "PrimaryKey", columns, ...options };
        }
      / "FOREIGN"i !ident_part _ TD_KEY _ columns:column_names _ references:TD_References {
          return { kind: "ForeignKey", columns, references };
        }
    ) attributes:TD_ConstraintAttributes {
      return at(opt({ ...constraint, name, ...attributes }));
    }

TD_Check = "CHECK"i !ident_part _ expr:TD_ParenthesizedExpr noInherit:(_ @TD_NoInherit)? {
  return opt({ kind: "Check", expr, noInherit });
}

// PostgreSQL uses b_expr for a column DEFAULT. Restrict unparenthesized operators:
// `DEFAULT 'x' COLLATE "C"` collates the column; `DEFAULT ('x' COLLATE "C")`
// collates only the value. Parenthesized expressions still use Expr via PrimaryExpr.
TD_DefaultExpr
  = left:TD_DefaultCompare tail:(_ IS _ not:(NOT _)? DISTINCT _ FROM _ right:TD_DefaultCompare {
      return opt({ right, not: not ? true : undefined });
    })? { return tail ? at({ type: "DistinctFrom", left, ...tail }) : left; }

TD_DefaultCompare
  = head:TD_DefaultOp tail:(_ operator:comparison_operator _ right:TD_DefaultOp { return { operator, right }; })? {
      return tail ? binary(head, [tail]) : head;
    }
TD_DefaultOp = head:TD_DefaultSum tail:(_ operator:other_operator _ right:TD_DefaultSum { return { operator, right }; })* { return binary(head, tail); }
TD_DefaultSum = head:TD_DefaultProduct tail:(_ operator:sum_operator _ right:TD_DefaultProduct { return { operator, right }; })* { return binary(head, tail); }
TD_DefaultProduct = head:TD_DefaultPower tail:(_ operator:product_operator _ right:TD_DefaultPower { return { operator, right }; })* { return binary(head, tail); }
TD_DefaultPower = head:UnaryExpr tail:(_ operator:power_operator _ right:UnaryExpr { return { operator, right }; })* { return binary(head, tail); }

TD_Identity
  = generation:(TD_ALWAYS { return "ALWAYS"; } / BY _ TD_DEFAULT { return "BY DEFAULT"; }) _ AS _ "IDENTITY"i !ident_part
    sequence:(_ "(" _ @TD_IdentityOption|1.., _| _ ")")? {
      return at(opt({ kind: "Identity", generation, sequence }));
    }

TD_IdentityOption
  = "SEQUENCE"i !ident_part _ "NAME"i !ident_part _ name:relation_name { return at({ kind: "Name", name }); }
  / AS _ dataType:TypeName { return at({ kind: "Type", dataType }); }
  / "INCREMENT"i !ident_part _ (BY _)? value:TD_SignedInteger { return at({ kind: "Increment", value }); }
  / "START"i !ident_part _ (WITH _)? value:TD_SignedInteger { return at({ kind: "Start", value }); }
  / "RESTART"i !ident_part value:(_ (WITH _)? @TD_SignedInteger)? { return at(opt({ kind: "Restart", value })); }
  / "CACHE"i !ident_part _ value:TD_SignedInteger { return at({ kind: "Cache", value }); }
  / no:(TD_NO _)? bound:$( ("MINVALUE"i / "MAXVALUE"i) !ident_part )
    value:(!{ return no; } _ @TD_SignedInteger)? &{ return no || value !== null; } {
      return at({ kind: bound.toUpperCase() === "MINVALUE" ? "MinValue" : "MaxValue", value });
    }
  / no:(TD_NO _)? "CYCLE"i !ident_part { return at({ kind: "Cycle", enabled: !no }); }

TD_SignedInteger = sign:([+-] _)? value:integer_token { return `${sign?.[0] ?? ""}${value}`; }

TD_GeneratedStorage = value:$( ("STORED"i / "VIRTUAL"i) !ident_part ) { return value.toUpperCase(); }

TD_Unique = TD_UNIQUE nulls:(_ @TD_NullsDistinct)? options:TD_ConstraintIndexOptions {
  return opt({ kind: "Unique", nulls, ...options });
}

TD_PrimaryKey = TD_PRIMARY _ TD_KEY options:TD_ConstraintIndexOptions { return { kind: "PrimaryKey", ...options }; }

TD_ConstraintIndexOptions
  = include:(_ @TD_Include)? storage:(_ @TD_Storage)? tablespace:(_ USING _ TD_INDEX _ @TD_Tablespace)? {
      return opt({ include, storage, tablespace });
    }

TD_ConstraintAttributes
  = attributes:(_ @(
      not:(NOT _)? "DEFERRABLE"i !ident_part { return ["deferrable", !not]; }
      / "INITIALLY"i !ident_part _ value:$( ("DEFERRED"i / "IMMEDIATE"i) !ident_part ) {
          return ["initially", value.toUpperCase()];
        }
      / not:(NOT _)? "ENFORCED"i !ident_part { return ["enforced", !not]; }
    ))* &{ return new Set(attributes.map(([key]) => key)).size === attributes.length; } {
      return Object.fromEntries(attributes);
    }

TD_References
  = "REFERENCES"i !ident_part _ table:relation_name columns:(_ @column_names)?
    match:(_ "MATCH"i !ident_part _ value:$( ("FULL"i / "PARTIAL"i / "SIMPLE"i) !ident_part ) { return value.toUpperCase(); })?
    actions:(
      _ onDelete:TD_OnDelete onUpdate:(_ @TD_OnUpdate)? { return opt({ onDelete, onUpdate }); }
      / _ onUpdate:TD_OnUpdate onDelete:(_ @TD_OnDelete)? { return opt({ onDelete, onUpdate }); }
    )? {
      return at(opt({ table, columns, match, ...actions }));
    }

TD_OnDelete
  = ON _ "DELETE"i !ident_part _ action:(TD_SetReferentialAction / TD_OtherReferentialAction) {
      return at(action);
    }

TD_OnUpdate
  = ON _ "UPDATE"i !ident_part _ action:(TD_SetReferentialAction / TD_OtherReferentialAction)
    &{ return !action.columns; } {
      return at(action);
    }

TD_SetReferentialAction = TD_SET _ value:$(NULL / TD_DEFAULT) columns:(_ @column_names)? {
  return opt({ kind: `SET ${value.toUpperCase()}`, columns });
}

TD_OtherReferentialAction
  = TD_NO _ "ACTION"i !ident_part { return { kind: "NO ACTION" }; }
  / kind:$(TD_CASCADE / TD_RESTRICT) { return { kind: kind.toUpperCase() }; }

TD_CreateIndex
  = TD_CREATE _ unique:(TD_UNIQUE _ { return true; })? TD_INDEX _ concurrently:("CONCURRENTLY"i !ident_part _ { return true; })?
    target:(ifNotExists:TD_IfNotExists? _ name:identifier _ { return opt({ ifNotExists, name }); })?
    ON _ only:TD_Only? _ table:relation_name method:(_ USING _ @identifier)?
    _ "(" _ keys:TD_IndexKey|1.., _ "," _| _ ")"
    include:(_ @TD_Include)? nulls:(_ @TD_NullsDistinct)? storage:(_ @TD_Storage)?
    tablespace:(_ @TD_Tablespace)? where:(_ WHERE _ @Expr)? {
      return at(opt({ type: "CreateIndex", unique, concurrently, ...target, only, table, method, keys, include, nulls, storage, tablespace, where }));
    }

TD_IndexKey
  = key:(
      expr:TD_ParenthesizedExpr { return { kind: "Expression", expr }; }
      / expr:TD_IndexCall { return { kind: "Expression", expr }; }
      / column:identifier { return { kind: "Column", column }; }
    ) collation:(_ @TD_Collation)?
    // NULLS is an identifier unless it starts an ordering clause.
    opclass:(_ !(NULLS _ (FIRST / LAST)) @TD_Opclass)?
    direction:(_ value:$(ASC / DESC) { return value.toUpperCase(); })?
    nulls:(_ NULLS _ value:$(FIRST / LAST) { return value.toUpperCase(); })? {
      return at(opt({ ...key, collation, opclass, direction, nulls }));
    }

TD_IndexCall
  = SpecialCall
  / name:function_name _ "(" _ call:CallArgs _ ")" { return at({ type: "Call", name, ...call }); }

TD_Opclass = name:relation_name parameters:(_ @TD_RelOptions)? { return opt({ name, parameters }); }

TD_AlterTable
  = TD_ALTER _ TD_TABLE _ ifExists:TD_IfExists? _ target:TD_AlterTarget _
    actions:(rename:TD_AlterTableRename { return [rename]; } / TD_AlterTableAction|1.., _ "," _|) {
      return at(opt({ type: "AlterTable", ifExists, ...target, actions }));
    }

TD_AlterTarget
  = TD_Only _ table:("(" _ @relation_name _ ")" / relation_name) { return { only: true, table }; }
  / table:relation_name star:(_ "*" { return true; })? { return opt({ table, star }); }

TD_AlterTableAction
  = TD_ADD _ constraint:TD_TableConstraint notValid:(_ NOT _ "VALID"i !ident_part { return true; })? {
      return at(opt({ kind: "AddConstraint", constraint, notValid }));
    }
  / TD_ADD _ (TD_COLUMN _)? ifNotExists:TD_IfNotExists? _ column:TD_Column {
      return at(opt({ kind: "AddColumn", ifNotExists, column }));
    }
  / TD_DROP _ TD_CONSTRAINT _ ifExists:TD_IfExists? _ name:identifier behavior:(_ @TD_DropBehavior)? {
      return at(opt({ kind: "DropConstraint", ifExists, name, behavior }));
    }
  / TD_DROP _ (TD_COLUMN _)? ifExists:TD_IfExists? _ column:identifier behavior:(_ @TD_DropBehavior)? {
      return at(opt({ kind: "DropColumn", ifExists, column, behavior }));
    }
  / "VALIDATE"i !ident_part _ TD_CONSTRAINT _ name:identifier { return at({ kind: "ValidateConstraint", name }); }
  / TD_ALTER _ (TD_COLUMN _)? column:identifier _ change:(
      (TD_SET _ "DATA"i !ident_part _)? "TYPE"i !ident_part _ dataType:TypeName collation:(_ @TD_Collation)? using:(_ USING _ @Expr)? {
        return opt({ kind: "AlterColumnType", dataType, collation, using });
      }
      / TD_SET _ TD_DEFAULT _ expr:Expr { return { kind: "SetDefault", expr }; }
      / TD_DROP _ TD_DEFAULT { return { kind: "DropDefault" }; }
      / TD_SET _ NOT _ NULL { return { kind: "SetNotNull" }; }
      / TD_DROP _ NOT _ NULL { return { kind: "DropNotNull" }; }
      / TD_ADD _ TD_GENERATED _ identity:TD_Identity { return { kind: "AddIdentity", identity }; }
      / TD_DROP _ "IDENTITY"i !ident_part ifExists:(_ @TD_IfExists)? { return opt({ kind: "DropIdentity", ifExists }); }
    ) { return at({ ...change, column }); }

TD_AlterTableRename
  = TD_RENAME _ TD_CONSTRAINT _ oldName:identifier _ TD_TO _ name:identifier { return at({ kind: "RenameConstraint", oldName, name }); }
  / TD_RENAME _ TD_TO _ name:identifier { return at({ kind: "RenameTable", name }); }
  / TD_RENAME _ (TD_COLUMN _)? column:identifier _ TD_TO _ name:identifier { return at({ kind: "RenameColumn", column, name }); }
  / TD_SET _ "SCHEMA"i !ident_part _ name:identifier { return at({ kind: "SetSchema", name }); }

TD_ParenthesizedExpr = "(" _ @Expr _ ")"
TD_Collation = "COLLATE"i !ident_part _ @relation_name
TD_Include = "INCLUDE"i !ident_part _ @column_names
TD_NullsDistinct = NULLS _ not:(NOT _)? DISTINCT { return not ? "NOT DISTINCT" : "DISTINCT"; }
TD_Storage = WITH _ @TD_RelOptions
TD_RelOptions = "(" _ @TD_RelOption|1.., _ "," _| _ ")"
TD_RelOption
  = name:relation_name &{ return name.length <= 2; }
    value:(_ "=" _ @(
      sign:([+-] _)? raw:numeric_token { return { kind: "Number", value: `${sign?.[0] ?? ""}${raw}` }; }
      / raw:string_literal { return { kind: "String", value: raw }; }
      / raw:bare_identifier { return { kind: "Word", value: raw }; }
      / raw:quoted_identifier { return { kind: "Identifier", value: raw }; }
    ))? { return at(opt({ name, value })); }

TD_Tablespace = "TABLESPACE"i !ident_part _ @identifier
TD_NoInherit = TD_NO _ "INHERIT"i !ident_part { return true; }
TD_IfExists = TD_IF _ EXISTS { return true; }
TD_IfNotExists = TD_IF _ NOT _ EXISTS { return true; }
TD_Only = "ONLY"i !ident_part { return true; }
TD_DropBehavior = behavior:$(TD_CASCADE / TD_RESTRICT) { return behavior.toUpperCase(); }

TD_ADD = "ADD"i !ident_part
TD_ALTER = "ALTER"i !ident_part
TD_ALWAYS = "ALWAYS"i !ident_part
TD_CASCADE = "CASCADE"i !ident_part
TD_COLUMN = "COLUMN"i !ident_part
TD_CONSTRAINT = "CONSTRAINT"i !ident_part
TD_CREATE = "CREATE"i !ident_part
TD_DEFAULT = "DEFAULT"i !ident_part
TD_DROP = "DROP"i !ident_part
TD_GENERATED = "GENERATED"i !ident_part
TD_IF = "IF"i !ident_part
TD_INDEX = "INDEX"i !ident_part
TD_KEY = "KEY"i !ident_part
TD_NO = "NO"i !ident_part
TD_PRIMARY = "PRIMARY"i !ident_part
TD_RENAME = "RENAME"i !ident_part
TD_RESTRICT = "RESTRICT"i !ident_part
TD_SET = "SET"i !ident_part
TD_TABLE = "TABLE"i !ident_part
TD_TO = "TO"i !ident_part
TD_UNIQUE = "UNIQUE"i !ident_part
