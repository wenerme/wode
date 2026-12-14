{{
  import { formatSqliteTypeName } from './names.js';
  import { isSqliteBareIdentifier, isSqliteNumber, sqliteBinaryPrecedence, sqlitePrecedence } from './syntax.js';
}}

Main
  = _ (';' _)* first:Statement? rest:(_ ';' _ @Statement?)* _ !. {
      return [first, ...rest].filter(statement => statement !== null);
    }

Statement
  = 'EXPLAIN'i !ident_part _ queryPlan:('QUERY'i !ident_part _ 'PLAN'i !ident_part _ { return true; })?
    statement:PlainStatement { return at(omit({ type: 'Explain', queryPlan, statement })); }
  / PlainStatement

PlainStatement = DdlStatement / WriteStatement / ControlStatement / Query
