import {
	compactPostgresLayout,
	createPostgresLayout,
	type PostgresFormatOptions,
	type PostgresLayout,
	quotedCompactPostgresLayout,
} from './formatLayout';
import { createPostgresQueryFormatter } from './formatQuery';
import type {
	PostgresAssignment,
	PostgresDataStatement,
	PostgresExpr,
	PostgresInsert,
	PostgresOnConflict,
	PostgresQuery,
	PostgresRelation,
	PostgresTarget,
} from './types';

export function createPostgresDataFormatter(layout: PostgresLayout) {
	const formatter = createPostgresQueryFormatter(formatDataStatement, layout);
	const { formatPostgresExpr, formatPostgresIdent, formatPostgresName, formatPostgresQuery } = formatter;

	function formatDataStatement(statement: PostgresDataStatement): string {
		switch (statement.type) {
			case 'Insert': {
				const withSql = formatWith(statement.with);
				const columns = statement.columns ? ` ${formatColumns(statement.columns)}` : '';
				const source = formatInsertSource(statement.source);
				const conflict = statement.onConflict ? formatOnConflict(statement.onConflict) : '';
				return (
					withSql +
					`INSERT INTO ${formatTable(statement.table)}${columns}${layout.line()}${source}${conflict}` +
					formatReturning(statement.returning)
				);
			}
			case 'Update': {
				const from = statement.from ? `${layout.line()}FROM ${formatter.formatPostgresFrom(statement.from)}` : '';
				return (
					formatWith(statement.with) +
					`UPDATE ${formatTable(statement.table)}${layout.line()}SET${formatAssignments(statement.assignments)}` +
					from +
					formatWhere(statement.where) +
					formatReturning(statement.returning)
				);
			}
			case 'Delete': {
				const using = statement.using ? `${layout.line()}USING ${formatter.formatPostgresFrom(statement.using)}` : '';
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
		return `VALUES${layout.list(source.rows, (row) => `(${row.map((cell) => (cell === 'DEFAULT' ? cell : formatPostgresExpr(cell))).join(', ')})`)}`;
	}

	function formatWith(withClause: PostgresDataStatement['with']): string {
		return withClause ? formatter.formatPostgresWith(withClause) : '';
	}

	function formatAssignments(assignments: readonly PostgresAssignment[]): string {
		if (!assignments.length) throw new Error('Expected at least one PostgreSQL assignment');
		return layout.list(
			assignments,
			({ column, value }) =>
				`${formatPostgresIdent(column)} = ${value === 'DEFAULT' ? value : formatPostgresExpr(value)}`,
		);
	}

	function formatWhere(where?: PostgresExpr, separator = layout.line()): string {
		return where ? `${separator}WHERE ${formatPostgresExpr(where)}` : '';
	}

	function formatReturning(returning?: PostgresTarget[]): string {
		if (!returning) return '';
		if (!returning.length) throw new Error('Expected at least one PostgreSQL RETURNING target');
		return `${layout.line()}RETURNING${formatter.formatPostgresTargets(returning)}`;
	}

	function formatOnConflict(conflict: PostgresOnConflict): string {
		const { target } = conflict;
		let sql = `${layout.line()}ON CONFLICT`;
		if (target) {
			sql +=
				'constraint' in target
					? ` ON CONSTRAINT ${formatPostgresIdent(target.constraint)}`
					: ` ${formatColumns(target.columns)}${formatWhere(target.where, ' ')}`;
		}
		if (conflict.action === 'NOTHING') return `${sql} DO NOTHING`;
		if (conflict.action === 'SELECT') {
			const { lock } = conflict;
			if (
				lock !== undefined &&
				lock !== 'UPDATE' &&
				lock !== 'NO KEY UPDATE' &&
				lock !== 'SHARE' &&
				lock !== 'KEY SHARE'
			) {
				throw new Error('Invalid PostgreSQL ON CONFLICT locking strength');
			}
			return `${sql} DO SELECT${lock ? ` FOR ${lock}` : ''}${formatWhere(conflict.where)}`;
		}
		return `${sql} DO UPDATE SET${formatAssignments(conflict.assignments)}${formatWhere(conflict.where)}`;
	}

	function formatTable({ name, alias }: PostgresRelation): string {
		if (alias?.columns) throw new Error('PostgreSQL write target aliases cannot contain column lists');
		return formatPostgresName(name) + (alias ? ` AS ${formatPostgresIdent(alias.name)}` : '');
	}

	function formatColumns(columns: readonly string[]): string {
		if (!columns.length) throw new Error('Expected at least one PostgreSQL column name');
		return `(${columns.map(formatPostgresIdent).join(', ')})`;
	}

	return { ...formatter, layout, formatDataStatement };
}

export type PostgresDataFormatter = ReturnType<typeof createPostgresDataFormatter>;
export const compactPostgresDataFormatter = /* @__PURE__ */ createPostgresDataFormatter(compactPostgresLayout);
export const quotedCompactPostgresDataFormatter =
	/* @__PURE__ */ createPostgresDataFormatter(quotedCompactPostgresLayout);

export function postgresDataFormatterFor(options?: PostgresFormatOptions): PostgresDataFormatter {
	const layout = createPostgresLayout(options);
	if (layout.pretty) return createPostgresDataFormatter(layout);
	return layout.quoteIdentifiers === 'always' ? quotedCompactPostgresDataFormatter : compactPostgresDataFormatter;
}

export function formatPostgresExpr(
	expr: PostgresExpr,
	options?: Omit<PostgresFormatOptions, 'trailingSemicolon'>,
): string {
	return postgresDataFormatterFor(options).formatPostgresExpr(expr);
}

export function formatPostgresQuery(query: PostgresQuery, options?: PostgresFormatOptions): string {
	return postgresDataFormatterFor(options).formatPostgresQuery(query) + (options?.trailingSemicolon ? ';' : '');
}
