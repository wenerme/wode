import type { SqliteExpr, SqliteIdentifier, SqliteName, SqliteTarget } from '../ast/types';
import {
	formatSqliteExpr,
	formatSqliteFrom,
	formatSqliteQuery,
	formatSqliteTarget,
	formatSqliteWith,
} from '../formatQuery';
import { formatSqliteIdentifier, formatSqliteName } from '../names';
import { isSqliteNumber } from '../syntax';
import type { SqliteAssignment, SqliteControlStatement, SqliteUpsert, SqliteWriteStatement } from './types';

/** Format a SQLite write or control statement without a trailing semicolon. */
export function formatSqliteWrite(statement: SqliteWriteStatement | SqliteControlStatement): string {
	switch (statement.type) {
		case 'Insert': {
			const { resolution, columns, source, upsert } = statement;
			const command = resolution ? `INSERT OR ${resolution}` : 'INSERT';
			const columnList = columns ? ` ${formatColumnList(columns)}` : '';
			const defaults = source.type === 'DefaultValues';
			const body = defaults ? 'DEFAULT VALUES' : formatSqliteQuery(source);
			if (upsert?.length) {
				if (defaults) throw new Error('DEFAULT VALUES cannot have an ON CONFLICT clause.');
				if (upsert.slice(0, -1).some((clause) => !clause.target)) {
					throw new Error('Only the final ON CONFLICT clause may omit its target.');
				}
				const last = source.type === 'SetOperation' ? source.right : source;
				if (
					last.type === 'Select' &&
					last.from &&
					!last.where &&
					!last.groupBy &&
					!last.windows &&
					!source.orderBy &&
					!source.limit &&
					!(last.from.type === 'Join' && last.from.constraint)
				) {
					throw new Error('Ambiguous ON CONFLICT after FROM. Add WHERE true before ON CONFLICT.');
				}
			}
			const conflicts = upsert?.length ? ` ${upsert.map(formatUpsert).join(' ')}` : '';
			return `${withPrefix(statement)}${command} INTO ${formatTable(statement)}${columnList} ${body}${conflicts}${formatReturning(statement.returning)}`;
		}
		case 'Update': {
			const { resolution, set, from, where, returning } = statement;
			const command = resolution ? `UPDATE OR ${resolution}` : 'UPDATE';
			const fromClause = from ? ` FROM ${formatSqliteFrom(from)}` : '';
			return `${withPrefix(statement)}${command} ${formatTable(statement)} SET ${formatAssignments(set)}${fromClause}${formatWhere(where)}${formatReturning(returning)}`;
		}
		case 'Delete':
			return `${withPrefix(statement)}DELETE FROM ${formatTable(statement)}${formatWhere(statement.where)}${formatReturning(statement.returning)}`;
		case 'Pragma': {
			const { style, value } = statement;
			const name = formatObjectName(statement.name);
			if (!value) return `PRAGMA ${name}`;
			let argument: string;
			if (value.type === 'PragmaNumber') {
				if (value.value.includes('_') || !isSqliteNumber(value.value.replace(/^[+-]/, ''))) {
					throw new TypeError('invalid PRAGMA numeric literal');
				}
				argument = value.value;
			} else if (value.name.quote === undefined && /^(on|delete|default)$/i.test(value.name.name)) {
				// These three reserved tokens are accepted unquoted in PRAGMA argument position.
				argument = value.name.name;
			} else {
				argument = formatSqliteIdentifier(value.name);
			}
			return style === '=' ? `PRAGMA ${name} = ${argument}` : `PRAGMA ${name}(${argument})`;
		}
		case 'Begin':
			return `BEGIN${statement.mode ? ` ${statement.mode}` : ''}${formatTransaction(statement.transaction)}`;
		case 'Commit':
			return `COMMIT${formatTransaction(statement.transaction)}`;
		case 'Rollback': {
			const savepoint = statement.savepoint ? ` TO SAVEPOINT ${formatSqliteIdentifier(statement.savepoint)}` : '';
			return `ROLLBACK${formatTransaction(statement.transaction)}${savepoint}`;
		}
		case 'Savepoint':
			return `SAVEPOINT ${formatSqliteIdentifier(statement.name)}`;
		case 'Release':
			return `RELEASE SAVEPOINT ${formatSqliteIdentifier(statement.name)}`;
	}
}

function withPrefix({ with: withClause }: SqliteWriteStatement): string {
	return withClause ? `${formatSqliteWith(withClause)} ` : '';
}

function formatObjectName(name: SqliteName): string {
	if (name.length > 2) throw new TypeError('SQLite write and PRAGMA names allow at most two parts');
	return formatSqliteName(name);
}

function formatTable({
	table,
	alias,
	indexedBy,
}: {
	table: SqliteName;
	alias?: SqliteIdentifier;
	indexedBy?: SqliteIdentifier | false;
}): string {
	const name = formatObjectName(table);
	const aliasClause = alias ? ` AS ${formatSqliteIdentifier(alias)}` : '';
	const index =
		indexedBy === false ? ' NOT INDEXED' : indexedBy ? ` INDEXED BY ${formatSqliteIdentifier(indexedBy)}` : '';
	return `${name}${aliasClause}${index}`;
}

function formatColumnList(columns: SqliteIdentifier[]): string {
	if (!columns.length) throw new Error('empty SQLite column list');
	return `(${columns.map(formatSqliteIdentifier).join(', ')})`;
}

function formatAssignments(assignments: SqliteAssignment[]): string {
	if (!assignments.length) throw new Error('empty SQLite SET clause');
	return assignments
		.map(({ columns, value }) => {
			const target = Array.isArray(columns) ? formatColumnList(columns) : formatSqliteIdentifier(columns);
			return `${target} = ${formatSqliteExpr(value)}`;
		})
		.join(', ');
}

function formatUpsert({ target, action }: SqliteUpsert): string {
	let conflict = 'ON CONFLICT';
	if (target) {
		if (!target.terms.length) throw new Error('empty SQLite conflict target');
		const terms = target.terms.map(
			({ expr, direction }) => `${formatSqliteExpr(expr)}${direction ? ` ${direction}` : ''}`,
		);
		conflict += ` (${terms.join(', ')})${formatWhere(target.where)}`;
	}
	return action.kind === 'nothing'
		? `${conflict} DO NOTHING`
		: `${conflict} DO UPDATE SET ${formatAssignments(action.set)}${formatWhere(action.where)}`;
}

function formatWhere(where?: SqliteExpr): string {
	return where ? ` WHERE ${formatSqliteExpr(where)}` : '';
}

function formatReturning(returning?: SqliteTarget[]): string {
	if (!returning) return '';
	if (!returning.length) throw new Error('empty SQLite RETURNING clause');
	if (returning.some(({ expr }) => expr.type === 'Star' && expr.qualifier)) {
		throw new Error('RETURNING cannot use a qualified wildcard.');
	}
	return ` RETURNING ${returning.map(formatSqliteTarget).join(', ')}`;
}

function formatTransaction(transaction?: true | SqliteIdentifier): string {
	if (!transaction) return '';
	return transaction === true ? ' TRANSACTION' : ` TRANSACTION ${formatSqliteIdentifier(transaction)}`;
}
