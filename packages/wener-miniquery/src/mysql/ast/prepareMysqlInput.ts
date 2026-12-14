import type { MysqlDialect } from './const';
import type { CommentNode } from './types';

export interface ParseMysqlOptions {
	dialect?: MysqlDialect;
	/** Parse executable-comment payloads for auditing. Defaults to true. */
	executableComments?: boolean;
	/**
	 * MySQL server version as Mmmrr / MMmmrr, e.g. 80400. Without a version,
	 * include every executable payload conservatively; this does not predict execution.
	 */
	mysqlVersion?: number;
	/** Attach source offsets to semantic nodes. Comment offsets are always present. */
	locations?: boolean;
}

export function prepareMysqlInput(sql: string, comments: CommentNode[], options: ParseMysqlOptions): string {
	return options.executableComments === false ? sql : expandMysqlInput(sql, comments, options.mysqlVersion);
}

export function expandMysqlInput(sql: string, comments: CommentNode[], mysqlVersion?: number): string {
	if (mysqlVersion !== undefined && (!Number.isSafeInteger(mysqlVersion) || mysqlVersion < 0)) {
		throw new RangeError('mysqlVersion must be a non-negative integer');
	}
	const out = sql.split('');
	for (const comment of comments) {
		if (
			!comment.body ||
			(mysqlVersion !== undefined && comment.version !== undefined && mysqlVersion < comment.version)
		) {
			continue;
		}
		for (let i = comment.loc.start; i < comment.body.start; i++) out[i] = ' ';
		for (let i = comment.body.end; i < comment.loc.end; i++) out[i] = ' ';
	}
	return out.join('');
}
