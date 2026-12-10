import type { PostgresName } from './types';

// The reserved, type/function and column-name keyword classes in grammar/tokens.peggy.
// Even some keywords legal as column names change meaning in an expression, call or type name.
const ambiguous = new Set(
	`all analyse analyze and any array as asc asymmetric authorization between bigint binary bit
boolean both case cast char character check coalesce collate collation column concurrently constraint create cross
current_catalog current_date current_role current_schema current_time current_timestamp current_user dec decimal
default deferrable desc distinct do else end except exists extract false fetch float for foreign freeze from full
grant greatest group grouping having ilike in initially inner inout int integer intersect interval into is isnull
join json json_array json_arrayagg json_exists json_object json_objectagg json_query json_scalar json_serialize
json_table json_value lateral leading least left like limit localtime localtimestamp merge_action national natural
nchar none normalize not notnull null nullif numeric offset on only or order out outer overlaps overlay placing
position precision primary real references returning right row select session_user setof similar smallint some
substring symmetric system_user table tablesample then time timestamp to trailing treat trim true union unique user
using values varchar variadic verbose when where window with xmlattributes xmlconcat xmlelement xmlexists xmlforest
xmlnamespaces xmlparse xmlpi xmlroot xmlserialize xmltable`.split(/\s+/),
);

/** Quote a single PostgreSQL identifier component without changing its case. */
export function quotePostgresIdent(name: string): string {
	if (!name || name.includes('\0')) throw new Error('Invalid PostgreSQL identifier');
	return `"${name.replaceAll('"', '""')}"`;
}

export function formatBarePostgresIdent(name: string): string {
	// OPERATOR(...) can be parsed as a qualified operator rather than a function name.
	return /^[a-z_][a-z0-9_$]*$/.test(name) && name !== 'operator' && !ambiguous.has(name)
		? name
		: quotePostgresIdent(name);
}

export function formatQualifiedPostgresName(name: PostgresName, ident: (component: string) => string): string {
	if (!name.length || name.length > 4) throw new Error('Invalid PostgreSQL qualified name');
	return name.map(ident).join('.');
}
