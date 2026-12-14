// PostgreSQL 18 object definitions and related schema-script statements.

ObjectDdl
  = ObjectCreateFunction / ObjectCreateExtension / ObjectCreateView / ObjectCreateTrigger
  / ObjectCreateSequence / ObjectCreateSchema / ObjectCreateEnum / ObjectComment / ObjectDrop / ObjectDo / ObjectSet / ObjectTransaction / ObjectGrantTable

ObjectTransaction
  = "BEGIN"i !ident_part (_ ("WORK"i / "TRANSACTION"i) !ident_part)? { return at({ type: "Transaction", command: "BEGIN" }); }
  / "START"i !ident_part _ "TRANSACTION"i !ident_part { return at({ type: "Transaction", command: "START TRANSACTION" }); }
  / command:$( ("COMMIT"i / "ROLLBACK"i) !ident_part ) (_ ("WORK"i / "TRANSACTION"i) !ident_part)?
    chain:(_ AND _ no:("NO"i !ident_part _)? "CHAIN"i !ident_part { return !no; })? {
      return at(opt({ type: "Transaction", command: command.toUpperCase(), chain }));
    }

ObjectCreateFunction
  = OD_CREATE _ replace:(@ObjectReplace _)? OD_FUNCTION _ name:function_name _
    "(" _ parameters:ObjectFunctionParameter|.., _ "," _| _ ")"
    returns:(_ OD_RETURNS _ @ObjectFunctionReturn)?
    before:(_ @ObjectFunctionAttribute)* _ OD_AS _ body:string_literal symbol:(_ "," _ @string_literal)?
    after:(_ @ObjectFunctionAttribute)* {
      return at(opt({ type: 'CreateFunction', replace, name, parameters, returns, body, symbol,
        attributes: [...before, ...after] }));
    }

ObjectFunctionParameter
  = signature:ObjectFunctionSignature defaultValue:(_ (OD_DEFAULT / "=") _ @Expr)? {
      return at(opt({ type: 'FunctionParameter', ...signature, default: defaultValue }));
    }

// A complete type wins over the named-parameter interpretation of multiword types.
ObjectFunctionSignature
  = mode:(@ObjectParameterMode _)? dataType:ObjectFunctionType &ObjectParameterEnd { return opt({ mode, dataType }); }
  / mode:(@ObjectParameterMode _)? name:object_parameter_name _ dataType:ObjectFunctionType &ObjectParameterEnd {
      return opt({ mode, name, dataType });
    }
  / name:object_parameter_name _ mode:ObjectParameterMode _ dataType:ObjectFunctionType &ObjectParameterEnd {
      return { mode, name, dataType };
    }

ObjectParameterEnd = _ ("," / ")" / OD_DEFAULT / "=")
ObjectParameterMode
  = IN _ OD_OUT { return 'INOUT'; }
  / word:$(IN / OD_OUT / OD_INOUT / OD_VARIADIC) { return word.toUpperCase(); }

object_parameter_name
  = quoted_identifier
  / n:bare_identifier &{ return !reserved.has(n) && !columnKeywords.has(n); } { return n; }

ObjectFunctionType
  = first:object_parameter_name rest:(_ "." _ @label)|1..3| _ "%" _ OD_TYPE {
      return at({ type: 'FunctionColumnType', column: [first, ...rest] });
    }
  / TypeName

ObjectFunctionReturn
  = OD_TABLE _ "(" _ columns:ObjectFunctionReturnColumn|1.., _ "," _| _ ")" { return { kind: 'table', columns }; }
  / setOf:(OD_SETOF _ { return true; })? dataType:ObjectFunctionType { return opt({ kind: 'type', setOf, dataType }); }

ObjectFunctionReturnColumn
  = name:object_parameter_name _ dataType:ObjectFunctionType { return { name, dataType }; }

ObjectFunctionAttribute
  = OD_LANGUAGE _ name:(object_nonreserved_word / string_literal) { return { kind: 'language', name }; }
  / OD_TRANSFORM _ types:ObjectFunctionTransform|1.., _ "," _| { return { kind: 'transform', types }; }
  / OD_WINDOW { return { kind: 'window' }; }
  / value:$(OD_IMMUTABLE / OD_STABLE / OD_VOLATILE) { return { kind: 'volatility', value: value.toUpperCase() }; }
  / no:(NOT _)? OD_LEAKPROOF { return { kind: 'leakproof', value: !no }; }
  / (OD_STRICT / OD_RETURNS _ NULL _ ON _ NULL _ OD_INPUT) { return { kind: 'strict', value: true }; }
  / OD_CALLED _ ON _ NULL _ OD_INPUT { return { kind: 'strict', value: false }; }
  / (OD_EXTERNAL _)? OD_SECURITY _ value:$(OD_INVOKER / OD_DEFINER) { return { kind: 'security', value: value.toUpperCase() }; }
  / OD_PARALLEL _ value:$(OD_UNSAFE / OD_RESTRICTED / OD_SAFE) { return { kind: 'parallel', value: value.toUpperCase() }; }
  / OD_COST _ value:ObjectSignedNumber { return { kind: 'cost', value }; }
  / ROWS _ value:ObjectSignedNumber { return { kind: 'rows', value }; }
  / OD_SUPPORT _ name:relation_name { return { kind: 'support', name }; }
  / OD_SET _ setting:ObjectSetting { return { kind: 'set', setting }; }

ObjectFunctionTransform = OD_FOR _ OD_TYPE _ @TypeName

ObjectCreateExtension
  = OD_CREATE _ OD_EXTENSION _ ifNotExists:(@ObjectIfNotExists _)? name:identifier
    (_ WITH)? options:(_ @ObjectExtensionOption)* {
      return at(opt({ type: 'CreateExtension', ifNotExists, name, options }));
    }

ObjectExtensionOption
  = OD_SCHEMA _ name:identifier { return { kind: 'schema', name }; }
  / OD_VERSION _ value:(string_literal / object_nonreserved_word) { return { kind: 'version', value }; }
  / OD_CASCADE { return { kind: 'cascade' }; }

ObjectCreateView
  = OD_CREATE _ replace:(@ObjectReplace _)? temporary:(@ObjectTemporary _)? recursive:(RECURSIVE _ { return true; })?
    OD_VIEW _ name:relation_name columns:(_ @column_names)?
    &{ return !recursive || columns !== null; }
    options:(_ WITH _ "(" _ @ObjectViewOption|1.., _ "," _| _ ")")?
    _ OD_AS _ query:Query checkOption:(_ @ObjectViewCheckOption)? {
      return at(opt({ type: 'CreateView', replace, temporary, recursive, name, columns, options, query, checkOption }));
    }

ObjectViewOption
  = name:identifier value:(_ "=" _ @ObjectValue)? { return opt({ name, value }); }

ObjectViewCheckOption
  = WITH _ mode:(@$(OD_LOCAL / OD_CASCADED) _)? OD_CHECK _ OD_OPTION { return mode?.toUpperCase() ?? 'CASCADED'; }

ObjectCreateTrigger
  = OD_CREATE _ replace:(@ObjectReplace _)? OD_TRIGGER _ name:identifier _
    timing:ObjectTriggerTiming _ events:ObjectTriggerEvent|1.., _ OR _|
    _ ON _ table:relation_name referencing:(_ OD_REFERENCING _ @ObjectTriggerReference|1.., _|)?
    each:(_ OD_FOR _ (OD_EACH _)? @$(ROW / OD_STATEMENT))? when:(_ OD_WHEN _ "(" _ @Expr _ ")")?
    _ OD_EXECUTE _ (OD_FUNCTION / OD_PROCEDURE) _ fn:function_name _
    "(" _ args:ObjectTriggerArgument|.., _ "," _| _ ")" {
      return at(opt({ type: 'CreateTrigger', replace, name, timing,
        events, table, referencing, each: each?.toUpperCase(), when, function: fn, args }));
    }

ObjectTriggerTiming
  = OD_INSTEAD _ OD_OF { return 'INSTEAD OF'; }
  / timing:$(OD_BEFORE / OD_AFTER) { return timing.toUpperCase(); }

ObjectTriggerEvent
  = OD_UPDATE columns:(_ OD_OF _ @identifier|1.., _ "," _|)? { return opt({ kind: 'UPDATE', columns }); }
  / kind:$(OD_INSERT / OD_DELETE / OD_TRUNCATE) { return { kind: kind.toUpperCase() }; }

ObjectTriggerReference
  = kind:$(OD_OLD / OD_NEW) _ OD_TABLE _ (OD_AS _)? name:identifier { return { kind: kind.toUpperCase(), name }; }

ObjectTriggerArgument
  = ObjectStringValue
  / value:numeric_token { return { kind: 'number', value }; }
  / value:label { return { kind: 'identifier', value }; }

ObjectCreateSequence
  = OD_CREATE _ persistence:(@(ObjectTemporary { return 'TEMPORARY'; } / OD_UNLOGGED { return 'UNLOGGED'; }) _)?
    OD_SEQUENCE _ ifNotExists:(@ObjectIfNotExists _)? name:relation_name options:(_ @ObjectSequenceOption)* {
      return at(opt({ type: 'CreateSequence', persistence, ifNotExists, name, options }));
    }

ObjectSequenceOption
  = OD_AS _ dataType:TypeName { return { kind: 'as', dataType }; }
  / OD_INCREMENT _ (BY _)? value:ObjectSignedInteger { return { kind: 'increment', value }; }
  / OD_START _ (WITH _)? value:ObjectSignedInteger { return { kind: 'start', value }; }
  / OD_CACHE _ value:ObjectSignedInteger { return { kind: 'cache', value }; }
  / max:$(OD_MINVALUE / OD_MAXVALUE) _ value:ObjectSignedInteger { return { kind: max.toLowerCase(), value }; }
  / OD_NO _ max:$(OD_MINVALUE / OD_MAXVALUE) { return { kind: max.toLowerCase(), value: null }; }
  / no:(OD_NO _)? OD_CYCLE { return { kind: 'cycle', value: !no }; }
  / OD_OWNED _ BY _ column:(name:column_name &{ return name.length >= 2; } { return name; } / OD_NONE { return null; }) {
      return { kind: 'ownedBy', column };
    }

ObjectCreateSchema
  = OD_CREATE _ OD_SCHEMA _ ifNotExists:(@ObjectIfNotExists _)?
    name:(@identifier _)? authorization:(OD_AUTHORIZATION _ @ObjectRole)?
    &{ return name !== null || authorization !== null; } {
      return at(opt({ type: 'CreateSchema', ifNotExists, name, authorization }));
    }

ObjectRole
  = word:$(OD_CURRENT_ROLE / OD_CURRENT_USER / OD_SESSION_USER) { return { kind: 'keyword', value: word.toUpperCase() }; }
  / value:identifier { return { kind: 'identifier', value }; }

ObjectGrantTable
  = "GRANT"i !ident_part _ privileges:(ALL (_ "PRIVILEGES"i !ident_part)? { return "ALL"; } / ObjectTablePrivilege|1.., _ "," _|)
    _ ON _ (OD_TABLE _)? tables:relation_name|1.., _ "," _| _ "TO"i !ident_part
    _ grantees:ObjectGrantee|1.., _ "," _| grantOption:(_ WITH _ "GRANT"i !ident_part _ "OPTION"i !ident_part { return true; })? {
      return at(opt({ type: "GrantTable", privileges, tables, grantees, grantOption }));
    }

ObjectTablePrivilege
  = word:$( (SELECT / "INSERT"i / "UPDATE"i / "DELETE"i / "TRUNCATE"i / "REFERENCES"i / "TRIGGER"i / "MAINTAIN"i) !ident_part ) {
      return word.toUpperCase();
    }
ObjectGrantee
  = "PUBLIC"i !ident_part { return { kind: "keyword", value: "PUBLIC" }; }
  / ObjectRole

ObjectCreateEnum
  = OD_CREATE _ OD_TYPE _ name:relation_name _ OD_AS _ OD_ENUM _ "(" _ values:string_literal|.., _ "," _| _ ")" {
      return at({ type: 'CreateEnum', name, values });
    }

ObjectComment
  = OD_COMMENT _ ON _ target:ObjectCommentTarget _ OD_IS _ value:(string_literal / NULL { return null; }) {
      return at({ type: 'Comment', target, value });
    }

ObjectCommentTarget
  = OD_FUNCTION _ target:ObjectFunctionTarget { return { kind: 'FUNCTION', ...target }; }
  / kind:$(OD_TRIGGER / OD_CONSTRAINT) _ name:identifier _ ON _ table:relation_name {
      return { kind: kind.toUpperCase(), name, table };
    }
  / OD_COLUMN _ name:column_name &{ return name.length >= 2; } { return { kind: 'COLUMN', name }; }
  / kind:$(OD_SCHEMA / OD_EXTENSION) _ name:identifier { return { kind: kind.toUpperCase(), name: [name] }; }
  / kind:$(OD_TABLE / OD_INDEX / OD_VIEW / OD_SEQUENCE / OD_TYPE) _ name:relation_name { return { kind: kind.toUpperCase(), name }; }

ObjectDrop
  = OD_DROP _ OD_FUNCTION _ ifExists:(@ObjectIfExists _)? targets:ObjectFunctionTarget|1.., _ "," _|
    behavior:(_ @ObjectDropBehavior)? { return at(opt({ type: 'Drop', kind: 'FUNCTION', ifExists, targets, behavior })); }
  / OD_DROP _ OD_INDEX _ OD_CONCURRENTLY _ ifExists:(@ObjectIfExists _)? names:relation_name|1.., _ "," _|
    behavior:(_ @ObjectDropBehavior)? { return at(opt({ type: 'Drop', kind: 'INDEX', concurrently: true, ifExists, names, behavior })); }
  / OD_DROP _ kind:$(OD_SCHEMA / OD_EXTENSION) _ ifExists:(@ObjectIfExists _)?
    names:identifier|1.., _ "," _| behavior:(_ @ObjectDropBehavior)? {
      return at(opt({ type: 'Drop', kind: kind.toUpperCase(), ifExists, names: names.map(name => [name]), behavior }));
    }
  / OD_DROP _ kind:$(OD_TABLE / OD_INDEX / OD_VIEW / OD_SEQUENCE / OD_TYPE) _ ifExists:(@ObjectIfExists _)?
    names:relation_name|1.., _ "," _| behavior:(_ @ObjectDropBehavior)? {
      return at(opt({ type: 'Drop', kind: kind.toUpperCase(), ifExists, names, behavior }));
    }

ObjectDropBehavior = word:$(OD_CASCADE / OD_RESTRICT) { return word.toUpperCase(); }

ObjectFunctionTarget
  = name:function_name parameters:(_ "(" _ @ObjectSignatureParameter|.., _ "," _| _ ")")? {
      return opt({ name, parameters });
    }

ObjectSignatureParameter
  = signature:ObjectFunctionSignature { return at({ type: 'FunctionParameter', ...signature }); }

ObjectDo
  = OD_DO _ before:(OD_LANGUAGE _ @(object_nonreserved_word / string_literal) _)? body:string_literal
    after:(_ OD_LANGUAGE _ @(object_nonreserved_word / string_literal))? &{ return before === null || after === null; } {
      return at(opt({ type: 'Do', language: before ?? after, body }));
    }

ObjectSet
  = OD_SET _ scope:(@$(OD_LOCAL / OD_SESSION) _ &(identifier / OD_SESSION _ OD_AUTHORIZATION))?
    setting:(OD_SESSION _ OD_AUTHORIZATION _ value:(OD_DEFAULT { return { kind: 'keyword', value: 'DEFAULT' }; } / ObjectStringValue
      / value:object_nonreserved_word { return { kind: 'identifier', value }; }) {
      return { kind: 'authorization', value };
    } / ObjectSetting) &{ return setting.kind !== 'fromCurrent'; } {
      return at(opt({ type: 'Set', scope: scope?.toUpperCase(), setting }));
    }

ObjectSetting
  = name:ObjectSettingName _ (OD_TO / "=") _ value:(OD_DEFAULT { return 'DEFAULT'; } / ObjectValue|1.., _ "," _|) {
      return { kind: 'value', name, value };
    }
  / name:ObjectSettingName _ FROM _ OD_CURRENT { return { kind: 'fromCurrent', name }; }

ObjectSettingName = first:identifier rest:(_ "." _ @identifier)|..3| { return [first, ...rest]; }

ObjectValue
  = ObjectStringValue
  / value:ObjectSignedNumber { return { kind: 'number', value }; }
  / word:$(ON / TRUE / FALSE) { return { kind: 'keyword', value: word.toUpperCase() }; }
  / value:object_nonreserved_word { return { kind: 'identifier', value }; }

object_nonreserved_word
  = quoted_identifier
  / n:bare_identifier &{ return !reserved.has(n); } { return n; }

ObjectStringValue = value:string_literal { return { kind: 'string', value }; }
ObjectSignedInteger = sign:$("-" / "+")? _ value:integer_token { return (sign ?? '') + value; }
ObjectSignedNumber = sign:$("-" / "+")? _ value:numeric_token { return (sign ?? '') + value; }

ObjectReplace = OR _ OD_REPLACE { return true; }
ObjectIfExists = OD_IF _ OD_EXISTS { return true; }
ObjectIfNotExists = OD_IF _ NOT _ OD_EXISTS { return true; }
ObjectTemporary = OD_TEMPORARY { return true; }

OD_AFTER = "AFTER"i !ident_part
OD_AS = "AS"i !ident_part
OD_AUTHORIZATION = "AUTHORIZATION"i !ident_part
OD_BEFORE = "BEFORE"i !ident_part
OD_CACHE = "CACHE"i !ident_part
OD_CALLED = "CALLED"i !ident_part
OD_CASCADE = "CASCADE"i !ident_part
OD_CASCADED = "CASCADED"i !ident_part
OD_CHECK = "CHECK"i !ident_part
OD_COLUMN = "COLUMN"i !ident_part
OD_COMMENT = "COMMENT"i !ident_part
OD_CONCURRENTLY = "CONCURRENTLY"i !ident_part
OD_CONSTRAINT = "CONSTRAINT"i !ident_part
OD_COST = "COST"i !ident_part
OD_CREATE = "CREATE"i !ident_part
OD_CURRENT = "CURRENT"i !ident_part
OD_CURRENT_ROLE = "CURRENT_ROLE"i !ident_part
OD_CURRENT_USER = "CURRENT_USER"i !ident_part
OD_CYCLE = "CYCLE"i !ident_part
OD_DEFAULT = "DEFAULT"i !ident_part
OD_DEFINER = "DEFINER"i !ident_part
OD_DELETE = "DELETE"i !ident_part
OD_DO = "DO"i !ident_part
OD_DROP = "DROP"i !ident_part
OD_EACH = "EACH"i !ident_part
OD_ENUM = "ENUM"i !ident_part
OD_EXECUTE = "EXECUTE"i !ident_part
OD_EXISTS = "EXISTS"i !ident_part
OD_EXTENSION = "EXTENSION"i !ident_part
OD_EXTERNAL = "EXTERNAL"i !ident_part
OD_FOR = "FOR"i !ident_part
OD_FUNCTION = "FUNCTION"i !ident_part
OD_IF = "IF"i !ident_part
OD_IMMUTABLE = "IMMUTABLE"i !ident_part
OD_INCREMENT = "INCREMENT"i !ident_part
OD_INDEX = "INDEX"i !ident_part
OD_INOUT = "INOUT"i !ident_part
OD_INPUT = "INPUT"i !ident_part
OD_INSERT = "INSERT"i !ident_part
OD_INSTEAD = "INSTEAD"i !ident_part
OD_INVOKER = "INVOKER"i !ident_part
OD_IS = "IS"i !ident_part
OD_LANGUAGE = "LANGUAGE"i !ident_part
OD_LEAKPROOF = "LEAKPROOF"i !ident_part
OD_LOCAL = "LOCAL"i !ident_part
OD_MAXVALUE = "MAXVALUE"i !ident_part
OD_MINVALUE = "MINVALUE"i !ident_part
OD_NEW = "NEW"i !ident_part
OD_NO = "NO"i !ident_part
OD_NONE = "NONE"i !ident_part
OD_OLD = "OLD"i !ident_part
OD_OF = "OF"i !ident_part
OD_OPTION = "OPTION"i !ident_part
OD_OUT = "OUT"i !ident_part
OD_OWNED = "OWNED"i !ident_part
OD_PARALLEL = "PARALLEL"i !ident_part
OD_PROCEDURE = "PROCEDURE"i !ident_part
OD_REFERENCING = "REFERENCING"i !ident_part
OD_REPLACE = "REPLACE"i !ident_part
OD_RESTRICT = "RESTRICT"i !ident_part
OD_RESTRICTED = "RESTRICTED"i !ident_part
OD_RETURNS = "RETURNS"i !ident_part
OD_SAFE = "SAFE"i !ident_part
OD_SCHEMA = "SCHEMA"i !ident_part
OD_SECURITY = "SECURITY"i !ident_part
OD_SEQUENCE = "SEQUENCE"i !ident_part
OD_SESSION = "SESSION"i !ident_part
OD_SESSION_USER = "SESSION_USER"i !ident_part
OD_SET = "SET"i !ident_part
OD_SETOF = "SETOF"i !ident_part
OD_STABLE = "STABLE"i !ident_part
OD_START = "START"i !ident_part
OD_STATEMENT = "STATEMENT"i !ident_part
OD_STRICT = "STRICT"i !ident_part
OD_SUPPORT = "SUPPORT"i !ident_part
OD_TABLE = "TABLE"i !ident_part
OD_TEMPORARY = ("TEMPORARY"i / "TEMP"i) !ident_part
OD_TO = "TO"i !ident_part
OD_TRANSFORM = "TRANSFORM"i !ident_part
OD_TRIGGER = "TRIGGER"i !ident_part
OD_TRUNCATE = "TRUNCATE"i !ident_part
OD_TYPE = "TYPE"i !ident_part
OD_UNLOGGED = "UNLOGGED"i !ident_part
OD_UNSAFE = "UNSAFE"i !ident_part
OD_UPDATE = "UPDATE"i !ident_part
OD_VARIADIC = "VARIADIC"i !ident_part
OD_VERSION = "VERSION"i !ident_part
OD_VIEW = "VIEW"i !ident_part
OD_VOLATILE = "VOLATILE"i !ident_part
OD_WHEN = "WHEN"i !ident_part
OD_WINDOW = "WINDOW"i !ident_part
