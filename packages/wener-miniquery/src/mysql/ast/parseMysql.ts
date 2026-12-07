import { parse } from './parser';
import { expandMysqlInput, type ParseMysqlOptions, prepareMysqlInput } from './prepareMysqlInput';
import type { CommentNode, Expr, MysqlScript, Statement } from './types';

export type { ParseMysqlOptions } from './prepareMysqlInput';

/** Parse statements only. Use parseMysqlScript when comments and hints are needed. */
export function parseMysql(sql: string, options: ParseMysqlOptions = {}): Statement[] {
	return parseMysqlScript(sql, options).statements;
}

/** Capture all comments alongside semantic statements without relocating any hint. */
export function parseMysqlScript(sql: string, options: ParseMysqlOptions = {}): MysqlScript {
	const comments = scanMysqlComments(sql);
	const input = prepareMysqlInput(sql, comments, options);
	return {
		type: 'Script',
		statements: parse(input, { dialect: options.dialect ?? 'mysql', locations: options.locations }) as Statement[],
		comments,
		loc: { start: 0, end: sql.length },
	};
}

/** Scan native comment tokens even when the SQL statement itself is not modeled. */
export function scanMysqlComments(sql: string): CommentNode[] {
	return parse(sql, { startRule: 'Comments' }) as CommentNode[];
}

/** Parse a single expression, using the same executable-comment handling as statements. */
export function parseMysqlExpr(expr: string, options: ParseMysqlOptions = {}): Expr {
	return parse(prepareMysqlInput(expr, scanMysqlComments(expr), options), {
		dialect: options.dialect ?? 'mysql',
		locations: options.locations,
		startRule: 'Expression',
	}) as Expr;
}

/** Expand active native executable-comment delimiters, retaining UTF-16 offsets and line endings. */
export function expandExecutableComments(sql: string, mysqlVersion?: number): string {
	return expandMysqlInput(sql, scanMysqlComments(sql), mysqlVersion);
}
