import type { SqliteStatement } from './ast/types';
import { formatSqliteDdl } from './ddl/format';
import { formatSqliteQuery } from './formatQuery';
import { formatSqliteWrite } from './write/format';

/** Format one statement, or a semicolon-terminated script when passed an array. */
export function formatSqlite(statement: SqliteStatement | readonly SqliteStatement[]): string {
	if ('type' in statement) return formatStatement(statement);
	return statement.map((stmt) => `${formatStatement(stmt)};`).join('\n');
}

function formatStatement(statement: SqliteStatement): string {
	switch (statement.type) {
		case 'Explain':
			return `EXPLAIN${statement.queryPlan ? ' QUERY PLAN' : ''} ${formatStatement(statement.statement)}`;
		case 'Select':
		case 'Values':
		case 'SetOperation':
			return formatSqliteQuery(statement);
		case 'CreateTable':
		case 'CreateIndex':
		case 'CreateView':
		case 'AlterTable':
		case 'Drop':
			return formatSqliteDdl(statement);
		case 'Insert':
		case 'Update':
		case 'Delete':
		case 'Pragma':
		case 'Begin':
		case 'Commit':
		case 'Rollback':
		case 'Savepoint':
		case 'Release':
			return formatSqliteWrite(statement);
	}
	statement satisfies never;
	throw new TypeError('unknown SQLite statement node');
}
