import { createPostgresQueryFormatter, formatPostgresName, quotePostgresIdent } from './formatQuery';
import type {
	PostgresAssignment,
	PostgresDataStatement,
	PostgresExpr,
	PostgresInsert,
	PostgresOnConflict,
	PostgresQuery,
	PostgresRelation,
	PostgresTarget,
	PostgresTypeName,
} from './types';

const formatter = /* @__PURE__ */ createPostgresQueryFormatter(formatPostgresDataStatement);

export function formatPostgresExpr(expr: PostgresExpr): string {
	return formatter.formatPostgresExpr(expr);
}

export function formatPostgresQuery(query: PostgresQuery): string {
	return formatter.formatPostgresQuery(query);
}

export function formatPostgresType(type: PostgresTypeName): string {
	return formatter.formatPostgresType(type);
}

/** Format a query or write statement, including CTE bodies. */
export function formatPostgresDataStatement(statement: PostgresDataStatement): string {
	switch (statement.type) {
		case 'Insert': {
			const columns = statement.columns ? ` ${formatColumns(statement.columns)}` : '';
			const source = formatInsertSource(statement.source);
			const conflict = statement.onConflict ? formatOnConflict(statement.onConflict) : '';
			return (
				formatWith(statement.with) +
				`INSERT INTO ${formatTable(statement.table)}${columns} ${source}${conflict}` +
				formatReturning(statement.returning)
			);
		}
		case 'Update': {
			const from = statement.from ? ` FROM ${formatter.formatPostgresFrom(statement.from)}` : '';
			return (
				formatWith(statement.with) +
				`UPDATE ${formatTable(statement.table)} SET ${formatAssignments(statement.assignments)}${from}` +
				formatWhere(statement.where) +
				formatReturning(statement.returning)
			);
		}
		case 'Delete': {
			const using = statement.using ? ` USING ${formatter.formatPostgresFrom(statement.using)}` : '';
			return (
				formatWith(statement.with) +
				`DELETE FROM ${formatTable(statement.table)}${using}` +
				formatWhere(statement.where) +
				formatReturning(statement.returning)
			);
		}
		default:
			return formatPostgresQuery(statement);
	}
}

function formatInsertSource(source: PostgresInsert['source']): string {
	if (source === 'DEFAULT VALUES') return source;
	if (source.type !== 'InsertValues') return formatPostgresQuery(source);
	if (!source.rows.some((row) => row.includes('DEFAULT')) || source.rows.some((row) => !row.length)) {
		throw new Error('PostgreSQL InsertValues requires a DEFAULT cell and nonempty rows');
	}
	return `VALUES ${source.rows.map((row) => `(${row.map((cell) => (cell === 'DEFAULT' ? cell : formatPostgresExpr(cell))).join(', ')})`).join(', ')}`;
}

function formatWith(withClause: PostgresDataStatement['with']): string {
	return withClause ? formatter.formatPostgresWith(withClause) : '';
}

function formatTable({ name, alias }: PostgresRelation): string {
	if (alias?.columns) throw new Error('PostgreSQL write target aliases cannot contain column lists');
	return formatPostgresName(name) + (alias ? ` AS ${quotePostgresIdent(alias.name)}` : '');
}

function formatColumns(columns: readonly string[]): string {
	if (!columns.length) throw new Error('Expected at least one PostgreSQL column name');
	return `(${columns.map(quotePostgresIdent).join(', ')})`;
}

function formatAssignments(assignments: readonly PostgresAssignment[]): string {
	if (!assignments.length) throw new Error('Expected at least one PostgreSQL assignment');
	return assignments
		.map(
			({ column, value }) =>
				`${quotePostgresIdent(column)} = ${value === 'DEFAULT' ? value : formatPostgresExpr(value)}`,
		)
		.join(', ');
}

function formatWhere(where?: PostgresExpr): string {
	return where ? ` WHERE ${formatPostgresExpr(where)}` : '';
}

function formatReturning(returning?: PostgresTarget[]): string {
	if (!returning) return '';
	if (!returning.length) throw new Error('Expected at least one PostgreSQL RETURNING target');
	return ` RETURNING ${formatter.formatPostgresTargetList(returning)}`;
}

function formatOnConflict(conflict: PostgresOnConflict): string {
	const { target } = conflict;
	let sql = ' ON CONFLICT';
	if (target) {
		sql +=
			'constraint' in target
				? ` ON CONSTRAINT ${quotePostgresIdent(target.constraint)}`
				: ` ${formatColumns(target.columns)}${formatWhere(target.where)}`;
	}
	if (conflict.action === 'NOTHING') return `${sql} DO NOTHING`;
	return `${sql} DO UPDATE SET ${formatAssignments(conflict.assignments)}${formatWhere(conflict.where)}`;
}
