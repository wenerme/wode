import { formatPostgresObjectDdl } from './ddl/object';
import { formatPostgresTableDdl } from './ddl/table';
import {
	compactPostgresDataFormatter,
	createPostgresDataFormatter,
	type PostgresDataFormatter,
} from './formatDataStatement';
import { createPostgresLayout, type PostgresFormatOptions } from './formatLayout';
import type { PostgresStatement } from './types';

function formatStatement(statement: PostgresStatement, context: PostgresDataFormatter): string {
	switch (statement.type) {
		case 'Select':
		case 'Values':
		case 'SetOperation':
		case 'QueryGroup':
		case 'Insert':
		case 'Update':
		case 'Delete':
			return context.formatDataStatement(statement);
		case 'CreateTable':
		case 'CreateIndex':
		case 'AlterTable':
			return formatPostgresTableDdl(statement, context);
		default:
			return formatPostgresObjectDdl(statement, context);
	}
}

/** Format one statement or a semicolon-separated PostgreSQL script. */
export function formatPostgres(
	statement: PostgresStatement | readonly PostgresStatement[],
	options?: PostgresFormatOptions,
): string {
	const layout = createPostgresLayout(options);
	const context = layout.pretty ? createPostgresDataFormatter(layout) : compactPostgresDataFormatter;
	const sql =
		'type' in statement
			? formatStatement(statement, context)
			: statement.map((item) => formatStatement(item, context)).join(layout.pretty ? ';\n\n' : ';\n');
	return sql && options?.trailingSemicolon ? `${sql};` : sql;
}
