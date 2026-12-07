import type { QueryStatement } from '../ast/index';
import { type ParseMysqlOptions, prepareMysqlInput } from '../ast/prepareMysqlInput';
import { parse } from './parser';

export { formatQuery as formatMysqlQuery } from '../ast/formatQuery';
export type {
	Expr,
	Loc,
	MysqlDialect,
	ParamExpr,
	QueryGroup,
	QueryStatement,
	SelectStatement,
	SetOpStatement,
	TableExpr,
	WithClause,
} from '../ast/index';
export { visitMysql } from '../ast/index';
export type { ParseMysqlOptions } from '../ast/prepareMysqlInput';

/** Parse one MySQL or Doris query, excluding INTO, locking and variable assignments. */
export function parseMysqlQuery(sql: string, options: ParseMysqlOptions = {}): QueryStatement {
	const comments = parse(sql, { startRule: 'Comments' });
	return parse(prepareMysqlInput(sql, comments, options), {
		startRule: 'QueryMain',
		dialect: options.dialect ?? 'mysql',
		locations: options.locations,
	});
}
