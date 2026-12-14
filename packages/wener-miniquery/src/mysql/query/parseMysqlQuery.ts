import type { QueryStatement } from '../ast/index';
import { type ParseMysqlOptions, prepareMysqlInput } from '../ast/prepareMysqlInput';
import { parse } from './parser';

/** Parse one MySQL or Doris query, excluding INTO, locking and variable assignments. */
export function parseMysqlQuery(sql: string, options: ParseMysqlOptions = {}): QueryStatement {
	const comments = parse(sql, { startRule: 'Comments' });
	return parse(prepareMysqlInput(sql, comments, options), {
		startRule: 'QueryMain',
		dialect: options.dialect ?? 'mysql',
		locations: options.locations,
	});
}
