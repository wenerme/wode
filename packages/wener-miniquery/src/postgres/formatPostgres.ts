import { formatPostgresObjectDdl } from './ddl/object';
import { formatPostgresTableDdl } from './ddl/table';
import { formatPostgresDataStatement } from './formatDataStatement';
import type { PostgresStatement } from './types';

function formatStatement(statement: PostgresStatement): string {
	switch (statement.type) {
		case 'Select':
		case 'Values':
		case 'SetOperation':
		case 'QueryGroup':
		case 'Insert':
		case 'Update':
		case 'Delete':
			return formatPostgresDataStatement(statement);
		case 'CreateTable':
		case 'CreateIndex':
		case 'AlterTable':
			return formatPostgresTableDdl(statement);
		default:
			return formatPostgresObjectDdl(statement);
	}
}

/** Format one statement or a semicolon-separated PostgreSQL script. */
export function formatPostgres(statement: PostgresStatement | readonly PostgresStatement[]): string {
	if ('type' in statement) return formatStatement(statement);
	return statement.map(formatStatement).join(';\n');
}
