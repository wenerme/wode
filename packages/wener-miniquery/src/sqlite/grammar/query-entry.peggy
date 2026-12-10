{{
  import { formatSqliteTypeName } from '../names.js';
  import { isSqliteBareIdentifier, isSqliteNumber, sqliteBinaryPrecedence, sqlitePrecedence } from '../syntax.js';
}}

Main = _ @Query _ (';' _)? !.
