import type { CommentNode, MysqlDialect, QueryStatement } from '../ast/index';

export function parse(input: string, options: { startRule: 'Comments' }): CommentNode[];
export function parse(
	input: string,
	options: { startRule: 'QueryMain'; dialect: MysqlDialect; locations?: boolean },
): QueryStatement;
