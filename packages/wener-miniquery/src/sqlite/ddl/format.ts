import type { SqliteExpr, SqliteIdentifier } from '../ast/types';
import { formatSqliteExpr, formatSqliteOrderBy, formatSqliteQuery } from '../formatQuery';
import { formatSqliteIdentifier, formatSqliteName, formatSqliteTypeName, requireQuotedDateKeyword } from '../names';
import { asciiUpper } from '../syntax';
import type {
	SqliteAlterTableAction,
	SqliteColumnConstraint,
	SqliteColumnDefinition,
	SqliteDdlConflict,
	SqliteDdlDefault,
	SqliteDdlStatement,
	SqliteForeignKeyClause,
	SqliteTableConstraint,
	SqliteTableKeyColumn,
} from './types';

/**
 * Formats structured SQLite schema statements without a trailing semicolon.
 * Use explicit result column names in CTAS and views when names must stay stable:
 * SQLite can derive an implicit name from the spelling of a SELECT expression.
 */
export function formatSqliteDdl(statement: SqliteDdlStatement): string {
	switch (statement.type) {
		case 'CreateTable': {
			const head = `CREATE${statement.temporary ? ' TEMP' : ''} TABLE${ifNotExists(statement.ifNotExists)} ${formatSqliteName(statement.name)}`;
			if (statement.query !== undefined) return `${head} AS ${formatSqliteQuery(statement.query)}`;
			const definitions = [...statement.columns.map(formatColumn), ...statement.constraints.map(formatTableConstraint)];
			return `${head} (${definitions.join(', ')})${statement.options ? ` ${statement.options.join(', ')}` : ''}`;
		}
		case 'CreateIndex': {
			const head = `CREATE${statement.unique ? ' UNIQUE' : ''} INDEX${ifNotExists(statement.ifNotExists)} ${formatSqliteName(statement.name)}`;
			const columns = statement.columns.map(formatSqliteOrderBy).join(', ');
			const where = statement.where ? ` WHERE ${formatSqliteExpr(statement.where)}` : '';
			return `${head} ON ${formatSqliteIdentifier(statement.table)} (${columns})${where}`;
		}
		case 'CreateView': {
			const head = `CREATE${statement.temporary ? ' TEMP' : ''} VIEW${ifNotExists(statement.ifNotExists)} ${formatSqliteName(statement.name)}`;
			const columns = statement.columns ? ` ${formatColumnNames(statement.columns)}` : '';
			return `${head}${columns} AS ${formatSqliteQuery(statement.query)}`;
		}
		case 'AlterTable':
			return `ALTER TABLE ${formatSqliteName(statement.table)} ${formatAlterAction(statement.action)}`;
		case 'Drop':
			return `DROP ${statement.object}${statement.ifExists ? ' IF EXISTS' : ''} ${formatSqliteName(statement.name)}`;
	}
}

function ifNotExists(value?: true): string {
	return value ? ' IF NOT EXISTS' : '';
}

function formatColumnNames(columns: SqliteIdentifier[]): string {
	return `(${columns.map(formatSqliteIdentifier).join(', ')})`;
}

function formatConflict(conflict?: SqliteDdlConflict): string {
	return conflict ? ` ON CONFLICT ${conflict}` : '';
}

function formatConstraintName(name?: SqliteIdentifier): string {
	return name ? `CONSTRAINT ${formatSqliteIdentifier(name)} ` : '';
}

function formatParenthesized(expr: SqliteExpr): string {
	return `(${formatSqliteExpr(expr)})`;
}

function formatColumn(column: SqliteColumnDefinition): string {
	const name = formatSqliteIdentifier(column.name);
	const dataType = column.dataType ? ` ${formatSqliteTypeName(column.dataType)}` : '';
	const constraints = column.constraints.map(formatColumnConstraint);
	return `${name}${dataType}${constraints.length ? ` ${constraints.join(' ')}` : ''}`;
}

function formatColumnConstraint(constraint: SqliteColumnConstraint): string {
	const head = formatConstraintName(constraint.name);
	switch (constraint.type) {
		case 'ColumnPrimaryKey':
			return `${head}PRIMARY KEY${constraint.direction ? ` ${constraint.direction}` : ''}${formatConflict(constraint.conflict)}${constraint.autoIncrement ? ' AUTOINCREMENT' : ''}`;
		case 'ColumnNullability':
			return `${head}${constraint.notNull ? 'NOT NULL' : 'NULL'}${formatConflict(constraint.conflict)}`;
		case 'ColumnUnique':
			return `${head}UNIQUE${formatConflict(constraint.conflict)}`;
		case 'ColumnCheck':
			return `${head}CHECK ${formatParenthesized(constraint.expr)}`;
		case 'ColumnDefault':
			return `${head}DEFAULT ${formatDefault(constraint.value)}`;
		case 'ColumnCollate':
			return `${head}COLLATE ${formatSqliteIdentifier(constraint.collation)}`;
		case 'ColumnReferences':
			return `${head}${formatReferences(constraint.references)}`;
		case 'ColumnGenerated':
			return `${head}GENERATED ALWAYS AS ${formatParenthesized(constraint.expr)}${constraint.storage ? ` ${constraint.storage}` : ''}`;
	}
}

function formatDefault(value: SqliteDdlDefault): string {
	switch (value.kind) {
		case 'expression':
			return formatParenthesized(value.expr);
		case 'literal':
			return formatSqliteExpr(value.expr);
		case 'name': {
			requireQuotedDateKeyword(value.name);
			const { name, quote } = value.name;
			if (quote === undefined && /^(?:TRUE|FALSE)$/.test(asciiUpper(name))) {
				throw new TypeError(`SQLite boolean keyword ${name} must be quoted in this position`);
			}
			return formatSqliteIdentifier(value.name);
		}
		case 'number':
		case 'keyword':
			return value.value;
	}
}

function formatTableConstraint(constraint: SqliteTableConstraint): string {
	const head = formatConstraintName(constraint.name);
	switch (constraint.type) {
		case 'TablePrimaryKey':
			return `${head}PRIMARY KEY (${constraint.columns.map(formatKeyColumn).join(', ')}${constraint.autoIncrement ? ' AUTOINCREMENT' : ''})${formatConflict(constraint.conflict)}`;
		case 'TableUnique':
			return `${head}UNIQUE (${constraint.columns.map(formatKeyColumn).join(', ')})${formatConflict(constraint.conflict)}`;
		case 'TableCheck':
			return `${head}CHECK ${formatParenthesized(constraint.expr)}${formatConflict(constraint.conflict)}`;
		case 'TableForeignKey':
			return `${head}FOREIGN KEY ${formatColumnNames(constraint.columns)} ${formatReferences(constraint.references)}`;
	}
}

function formatKeyColumn(column: SqliteTableKeyColumn): string {
	requireQuotedDateKeyword(column.name);
	const collation = column.collation ? ` COLLATE ${formatSqliteIdentifier(column.collation)}` : '';
	return `${formatSqliteIdentifier(column.name)}${collation}${column.direction ? ` ${column.direction}` : ''}`;
}

function formatReferences(references: SqliteForeignKeyClause): string {
	const clauses = [`REFERENCES ${formatSqliteIdentifier(references.table)}`];
	if (references.columns) clauses.push(formatColumnNames(references.columns));
	for (const option of references.clauses) {
		clauses.push(
			option.type === 'ForeignKeyOn'
				? `ON ${option.event} ${option.action}`
				: `MATCH ${formatSqliteIdentifier(option.name)}`,
		);
	}
	if (references.deferral) {
		clauses.push(references.deferral.deferrable ? 'DEFERRABLE' : 'NOT DEFERRABLE');
		if (references.deferral.initially) clauses.push(`INITIALLY ${references.deferral.initially}`);
	}
	return clauses.join(' ');
}

function formatAlterAction(action: SqliteAlterTableAction): string {
	switch (action.type) {
		case 'RenameTable':
			return `RENAME TO ${formatSqliteIdentifier(action.name)}`;
		case 'RenameColumn':
			return `RENAME COLUMN ${formatSqliteIdentifier(action.column)} TO ${formatSqliteIdentifier(action.name)}`;
		case 'AddColumn':
			return `ADD COLUMN ${formatColumn(action.column)}`;
		case 'DropColumn':
			return `DROP COLUMN ${formatSqliteIdentifier(action.column)}`;
		case 'SetNotNull':
			return `ALTER COLUMN ${formatSqliteIdentifier(action.column)} SET NOT NULL${formatConflict(action.conflict)}`;
		case 'DropNotNull':
			return `ALTER COLUMN ${formatSqliteIdentifier(action.column)} DROP NOT NULL`;
		case 'AddCheck':
			return `ADD ${formatTableConstraint(action.constraint)}`;
		case 'DropConstraint':
			return `DROP CONSTRAINT ${formatSqliteIdentifier(action.name)}`;
	}
}
