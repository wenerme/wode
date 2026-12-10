import { compactPostgresDataFormatter, type PostgresDataFormatter } from '../formatDataStatement';
import { quotePostgresIdent } from '../formatQuery';
import type { PostgresExpr, PostgresLocation, PostgresName, PostgresQuery, PostgresTypeName } from '../types';

type Located = { loc?: PostgresLocation };
type NullsDistinct = 'DISTINCT' | 'NOT DISTINCT';
type DropBehavior = 'CASCADE' | 'RESTRICT';

type RelOptionValue = { kind: 'Number' | 'String' | 'Word' | 'Identifier'; value: string };
type RelOption = Located & { name: PostgresName; value?: RelOptionValue };
type IndexOptions = { include?: string[]; storage?: RelOption[]; tablespace?: string };
type TableOptions = Pick<IndexOptions, 'storage' | 'tablespace'> & {
	method?: string;
	onCommit?: 'PRESERVE ROWS' | 'DELETE ROWS' | 'DROP';
};

type Column = Located & {
	kind: 'Column';
	name: string;
	dataType: PostgresTypeName;
	collation?: PostgresName;
	constraints: ColumnConstraint[];
};

type ReferentialAction = Located &
	({ kind: 'SET NULL' | 'SET DEFAULT'; columns?: string[] } | { kind: 'NO ACTION' | 'CASCADE' | 'RESTRICT' });
type References = Located & {
	table: PostgresName;
	columns?: string[];
	match?: 'FULL' | 'PARTIAL' | 'SIMPLE';
	onDelete?: ReferentialAction;
	onUpdate?: ReferentialAction;
};

type IdentityOption = Located &
	(
		| { kind: 'Name'; name: PostgresName }
		| { kind: 'Type'; dataType: PostgresTypeName }
		| { kind: 'Start' | 'Increment' | 'Cache'; value: string }
		| { kind: 'MinValue' | 'MaxValue'; value: string | null }
		| { kind: 'Restart'; value?: string }
		| { kind: 'Cycle'; enabled: boolean }
	);

type Identity = Located & { kind: 'Identity'; generation: 'ALWAYS' | 'BY DEFAULT'; sequence?: IdentityOption[] };
type Constraint = Located & {
	name?: string;
	deferrable?: boolean;
	initially?: 'DEFERRED' | 'IMMEDIATE';
	enforced?: boolean;
};

type Check = { kind: 'Check'; expr: PostgresExpr; noInherit?: true };
type Unique = IndexOptions & { kind: 'Unique'; nulls?: NullsDistinct };
type PrimaryKey = IndexOptions & { kind: 'PrimaryKey' };
type ForeignKey = { kind: 'ForeignKey'; references: References };
type NotNull = { kind: 'NotNull'; noInherit?: true };

type ColumnConstraint = Constraint &
	(
		| Check
		| Unique
		| PrimaryKey
		| ForeignKey
		| NotNull
		| Identity
		| { kind: 'Null' }
		| { kind: 'Default'; expr: PostgresExpr }
		| { kind: 'Generated'; expr: PostgresExpr; storage?: 'STORED' | 'VIRTUAL' }
	);
type TableConstraint = Constraint &
	(Check | ((Unique | PrimaryKey | ForeignKey) & { columns: string[] }) | (NotNull & { column: string }));
type TableLike = Located & {
	kind: 'Like';
	table: PostgresName;
	options: {
		include: boolean;
		option:
			| 'ALL'
			| 'COMMENTS'
			| 'COMPRESSION'
			| 'CONSTRAINTS'
			| 'DEFAULTS'
			| 'GENERATED'
			| 'IDENTITY'
			| 'INDEXES'
			| 'STATISTICS'
			| 'STORAGE';
	}[];
};

type IndexKey = Located &
	({ kind: 'Column'; column: string } | { kind: 'Expression'; expr: PostgresExpr }) & {
		collation?: PostgresName;
		opclass?: { name: PostgresName; parameters?: RelOption[] };
		direction?: 'ASC' | 'DESC';
		nulls?: 'FIRST' | 'LAST';
	};

type AlterTableAction = Located &
	(
		| { kind: 'AddConstraint'; constraint: TableConstraint; notValid?: true }
		| { kind: 'AddColumn'; column: Column; ifNotExists?: true }
		| { kind: 'DropColumn'; column: string; ifExists?: true; behavior?: DropBehavior }
		| { kind: 'DropConstraint'; name: string; ifExists?: true; behavior?: DropBehavior }
		| { kind: 'ValidateConstraint'; name: string }
		| {
				kind: 'AlterColumnType';
				column: string;
				dataType: PostgresTypeName;
				collation?: PostgresName;
				using?: PostgresExpr;
		  }
		| { kind: 'SetDefault'; column: string; expr: PostgresExpr }
		| { kind: 'DropDefault' | 'SetNotNull' | 'DropNotNull'; column: string }
		| { kind: 'AddIdentity'; column: string; identity: Identity }
		| { kind: 'DropIdentity'; column: string; ifExists?: true }
		| { kind: 'RenameTable' | 'SetSchema'; name: string }
		| { kind: 'RenameColumn'; column: string; name: string }
		| { kind: 'RenameConstraint'; oldName: string; name: string }
	);

type CreateTable = Located &
	TableOptions & {
		type: 'CreateTable';
		name: PostgresName;
		persistence?: 'TEMPORARY' | 'UNLOGGED';
		ifNotExists?: true;
	} & (
		| { kind: 'Definition'; elements: (Column | TableConstraint | TableLike)[]; inherits?: PostgresName[] }
		| { kind: 'AsQuery'; columns?: string[]; query: PostgresQuery; withData?: boolean }
	);

type CreateIndex = Located &
	IndexOptions & {
		type: 'CreateIndex';
		unique?: true;
		concurrently?: true;
		name?: string;
		ifNotExists?: true;
		only?: true;
		table: PostgresName;
		method?: string;
		keys: IndexKey[];
		nulls?: NullsDistinct;
		where?: PostgresExpr;
	};

type AlterTable = Located & {
	type: 'AlterTable';
	table: PostgresName;
	ifExists?: true;
	only?: true;
	star?: true;
	actions: AlterTableAction[];
};

/** PostgreSQL table and index definitions and ALTER TABLE statements. */
export type PostgresTableDdl = CreateTable | CreateIndex | AlterTable;

/** Nodes introduced by this grammar. Expressions, types and queries use the shared AST. */
export type PostgresTableDdlNode = PostgresTableDdl;

function formatList<T>(
	items: readonly T[],
	format: (item: T) => string,
	description: string,
	separator = ', ',
): string {
	if (!items.length) throw new Error(`Expected at least one PostgreSQL ${description}`);
	return items.map(format).join(separator);
}

function columns(values: string[], context: PostgresDataFormatter): string {
	return `(${formatList(values, context.formatPostgresIdent, 'column name')})`;
}

function collate(value: PostgresName | undefined, context: PostgresDataFormatter): string {
	return value ? ` COLLATE ${context.formatPostgresName(value)}` : '';
}

function numberToken(value: string, pattern: RegExp): string {
	if (!pattern.test(value)) throw new Error('Invalid PostgreSQL numeric option');
	return value;
}

function formatRelOptionValue(value: RelOptionValue): string {
	switch (value.kind) {
		case 'Number':
			return numberToken(value.value, /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/);
		case 'String':
			return compactPostgresDataFormatter.formatPostgresExpr({ type: 'Literal', kind: 'string', value: value.value });
		case 'Word':
			if (!/^(?:[a-z_]|[^\x00-\x7f])(?:[a-z0-9_$]|[^\x00-\x7f])*$/u.test(value.value)) {
				throw new Error('Invalid PostgreSQL option value');
			}
			return value.value;
		case 'Identifier':
			// Unlike a name, this token must stay quoted to preserve its AST kind.
			return quotePostgresIdent(value.value);
	}
}

function relOptions(options: RelOption[], context: PostgresDataFormatter): string {
	const format = (option: RelOption) =>
		context.formatPostgresName(option.name) + (option.value ? ` = ${formatRelOptionValue(option.value)}` : '');
	return `(${formatList(options, format, 'storage parameter')})`;
}

function storageOptions(options: RelOption[] | undefined, context: PostgresDataFormatter): string {
	return options ? ` WITH ${relOptions(options, context)}` : '';
}

function formatReferenceAction(action: ReferentialAction, context: PostgresDataFormatter): string {
	return action.kind + ('columns' in action && action.columns ? ` ${columns(action.columns, context)}` : '');
}

function formatReferences(ref: References, context: PostgresDataFormatter): string {
	return (
		`REFERENCES ${context.formatPostgresName(ref.table)}` +
		(ref.columns ? ` ${columns(ref.columns, context)}` : '') +
		(ref.match ? ` MATCH ${ref.match}` : '') +
		(ref.onDelete ? ` ON DELETE ${formatReferenceAction(ref.onDelete, context)}` : '') +
		(ref.onUpdate ? ` ON UPDATE ${formatReferenceAction(ref.onUpdate, context)}` : '')
	);
}

function formatIdentityOption(option: IdentityOption, context: PostgresDataFormatter): string {
	const integer = (value: string) => numberToken(value, /^[+-]?\d+$/);
	switch (option.kind) {
		case 'Name':
			return `SEQUENCE NAME ${context.formatPostgresName(option.name)}`;
		case 'Type':
			return `AS ${context.formatPostgresType(option.dataType)}`;
		case 'Start':
			return `START WITH ${integer(option.value)}`;
		case 'Increment':
			return `INCREMENT BY ${integer(option.value)}`;
		case 'Cache':
			return `CACHE ${integer(option.value)}`;
		case 'MinValue':
			return option.value === null ? 'NO MINVALUE' : `MINVALUE ${integer(option.value)}`;
		case 'MaxValue':
			return option.value === null ? 'NO MAXVALUE' : `MAXVALUE ${integer(option.value)}`;
		case 'Restart':
			return option.value === undefined ? 'RESTART' : `RESTART WITH ${integer(option.value)}`;
		case 'Cycle':
			return option.enabled ? 'CYCLE' : 'NO CYCLE';
	}
}

function formatIdentity(value: Identity, context: PostgresDataFormatter): string {
	if (value.sequence?.length === 0) throw new Error('Expected at least one PostgreSQL identity sequence option');
	const sequence = value.sequence
		? ` (${value.sequence.map((option) => formatIdentityOption(option, context)).join(' ')})`
		: '';
	return `GENERATED ${value.generation} AS IDENTITY${sequence}`;
}

function formatConstraint(c: ColumnConstraint | TableConstraint, context: PostgresDataFormatter): string {
	const prefix = c.name === undefined ? '' : `CONSTRAINT ${context.formatPostgresIdent(c.name)} `;
	const attributes = [
		c.deferrable === undefined ? '' : c.deferrable ? ' DEFERRABLE' : ' NOT DEFERRABLE',
		c.initially ? ` INITIALLY ${c.initially}` : '',
		c.enforced === undefined ? '' : c.enforced ? ' ENFORCED' : ' NOT ENFORCED',
	].join('');
	return prefix + formatConstraintBody(c, context) + attributes;
}

function formatDefault(expr: PostgresExpr, context: PostgresDataFormatter): string {
	const sql = context.formatPostgresExpr(expr);
	if (context.layout.pretty) {
		// These forms are also unambiguous in the restricted column DEFAULT (b_expr).
		switch (expr.type) {
			case 'Literal':
			case 'Parameter':
			case 'Column':
			case 'Keyword':
			case 'Call':
			case 'SpecialCall':
			case 'Cast':
			case 'Extract':
				return sql;
		}
	}
	return `(${sql})`;
}

function formatConstraintBody(c: ColumnConstraint | TableConstraint, context: PostgresDataFormatter): string {
	const { formatPostgresExpr: expr, formatPostgresIdent: ident } = context;
	switch (c.kind) {
		case 'Null':
			return 'NULL';
		case 'NotNull':
			return `NOT NULL${'column' in c ? ` ${ident(c.column)}` : ''}${c.noInherit ? ' NO INHERIT' : ''}`;
		case 'Check':
			return `CHECK (${expr(c.expr)})${c.noInherit ? ' NO INHERIT' : ''}`;
		case 'Default':
			return `DEFAULT ${formatDefault(c.expr, context)}`;
		case 'Generated':
			return `GENERATED ALWAYS AS (${expr(c.expr)})${c.storage ? ` ${c.storage}` : ''}`;
		case 'Identity':
			return formatIdentity(c, context);
		case 'ForeignKey':
			return (
				('columns' in c ? `FOREIGN KEY ${columns(c.columns, context)} ` : '') + formatReferences(c.references, context)
			);
		case 'PrimaryKey':
		case 'Unique': {
			const operator = c.kind === 'PrimaryKey' ? 'PRIMARY KEY' : `UNIQUE${c.nulls ? ` NULLS ${c.nulls}` : ''}`;
			return (
				operator +
				('columns' in c ? ` ${columns(c.columns, context)}` : '') +
				(c.include ? ` INCLUDE ${columns(c.include, context)}` : '') +
				storageOptions(c.storage, context) +
				(c.tablespace === undefined ? '' : ` USING INDEX TABLESPACE ${ident(c.tablespace)}`)
			);
		}
	}
}

function formatColumn(column: Column, context: PostgresDataFormatter) {
	return {
		name: context.formatPostgresIdent(column.name),
		type: context.formatPostgresType(column.dataType) + collate(column.collation, context),
		constraints: column.constraints.map((constraint) => formatConstraint(constraint, context)).join(' '),
	};
}

type FormattedColumn = ReturnType<typeof formatColumn>;

function renderColumn({ name, type, constraints }: FormattedColumn, nameWidth = 0, typeWidth = 0): string {
	return `${name.padEnd(nameWidth)} ${constraints ? `${type.padEnd(typeWidth)} ${constraints}` : type}`;
}

function formatDefinition(
	elements: Extract<CreateTable, { kind: 'Definition' }>['elements'],
	context: PostgresDataFormatter,
): string {
	const { layout, formatPostgresName: name } = context;
	// Only pad single-line prefixes with a predictable display width.
	const alignable = (column: FormattedColumn) => /^[ -~]+$/.test(column.name + column.type);
	const rows = elements.map((el) => {
		if (el.kind === 'Column') return formatColumn(el, context);
		if (el.kind !== 'Like') return formatConstraint(el, context);
		return `LIKE ${name(el.table)}${el.options.map(({ include, option }) => ` ${include ? 'INCLUDING' : 'EXCLUDING'} ${option}`).join('')}`;
	});
	let nameWidth = 0;
	let typeWidth = 0;
	if (layout.pretty) {
		for (const row of rows) {
			if (typeof row === 'string' || !alignable(row)) continue;
			nameWidth = Math.max(nameWidth, row.name.length);
			typeWidth = Math.max(typeWidth, row.type.length);
		}
	}
	return rows
		.map((row) => {
			if (typeof row === 'string') return row;
			return layout.pretty && alignable(row) ? renderColumn(row, nameWidth, typeWidth) : renderColumn(row);
		})
		.join(`,${layout.line()}`);
}

function formatTableOptions(stmt: TableOptions, context: PostgresDataFormatter): string {
	const { formatPostgresIdent: ident } = context;
	return (
		(stmt.method === undefined ? '' : ` USING ${ident(stmt.method)}`) +
		storageOptions(stmt.storage, context) +
		(stmt.onCommit ? ` ON COMMIT ${stmt.onCommit}` : '') +
		(stmt.tablespace === undefined ? '' : ` TABLESPACE ${ident(stmt.tablespace)}`)
	);
}

function formatCreateTable(stmt: CreateTable, context: PostgresDataFormatter): string {
	const { layout, formatPostgresName: name } = context;
	const sql = `CREATE ${stmt.persistence ? `${stmt.persistence} ` : ''}TABLE ${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${name(stmt.name)}`;
	switch (stmt.kind) {
		case 'Definition': {
			const elements = stmt.elements.length ? layout.block(() => formatDefinition(stmt.elements, context)) : '()';
			const inherits = stmt.inherits ? ` INHERITS (${formatList(stmt.inherits, name, 'parent table')})` : '';
			return `${sql} ${elements}${inherits}${formatTableOptions(stmt, context)}`;
		}
		case 'AsQuery':
			return (
				sql +
				(stmt.columns ? ` ${columns(stmt.columns, context)}` : '') +
				formatTableOptions(stmt, context) +
				` AS${layout.line()}${context.formatPostgresQuery(stmt.query)}` +
				(stmt.withData === undefined ? '' : `${layout.line()}WITH ${stmt.withData ? '' : 'NO '}DATA`)
			);
	}
}

function formatIndexKey(key: IndexKey, context: PostgresDataFormatter): string {
	const { formatPostgresIdent: ident, formatPostgresName: name } = context;
	const sql = key.kind === 'Column' ? ident(key.column) : `(${context.formatPostgresExpr(key.expr)})`;
	const opclass = key.opclass
		? ` ${name(key.opclass.name)}${key.opclass.parameters ? ` ${relOptions(key.opclass.parameters, context)}` : ''}`
		: '';
	return (
		sql +
		collate(key.collation, context) +
		opclass +
		(key.direction ? ` ${key.direction}` : '') +
		(key.nulls ? ` NULLS ${key.nulls}` : '')
	);
}

function formatCreateIndex(stmt: CreateIndex, context: PostgresDataFormatter): string {
	const { formatPostgresIdent: ident, formatPostgresName: name } = context;
	if (stmt.ifNotExists && stmt.name === undefined) throw new Error('IF NOT EXISTS requires a PostgreSQL index name');
	const prefix = `CREATE ${stmt.unique ? 'UNIQUE ' : ''}INDEX ${stmt.concurrently ? 'CONCURRENTLY ' : ''}`;
	const indexName = stmt.name === undefined ? '' : `${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${ident(stmt.name)} `;
	const method = stmt.method === undefined ? '' : ` USING ${ident(stmt.method)}`;
	const keys = formatList(stmt.keys, (key) => formatIndexKey(key, context), 'index key');
	// Keep index DDL inline until there is a clause-aware line wrapping policy.
	return (
		`${prefix}${indexName}ON ${stmt.only ? 'ONLY ' : ''}${name(stmt.table)}${method} (${keys})` +
		(stmt.include ? ` INCLUDE ${columns(stmt.include, context)}` : '') +
		(stmt.nulls ? ` NULLS ${stmt.nulls}` : '') +
		storageOptions(stmt.storage, context) +
		(stmt.tablespace === undefined ? '' : ` TABLESPACE ${ident(stmt.tablespace)}`) +
		(stmt.where ? ` WHERE ${context.formatPostgresExpr(stmt.where)}` : '')
	);
}

function formatAlterTableAction(action: AlterTableAction, context: PostgresDataFormatter): string {
	const { formatPostgresExpr: expr, formatPostgresType, formatPostgresIdent: ident } = context;
	switch (action.kind) {
		case 'AddConstraint':
			return `ADD ${formatConstraint(action.constraint, context)}${action.notValid ? ' NOT VALID' : ''}`;
		case 'AddColumn':
			return `ADD COLUMN ${action.ifNotExists ? 'IF NOT EXISTS ' : ''}${renderColumn(formatColumn(action.column, context))}`;
		case 'DropColumn':
		case 'DropConstraint': {
			const drop =
				action.kind === 'DropColumn'
					? `COLUMN ${action.ifExists ? 'IF EXISTS ' : ''}${ident(action.column)}`
					: `CONSTRAINT ${action.ifExists ? 'IF EXISTS ' : ''}${ident(action.name)}`;
			return `DROP ${drop}${action.behavior ? ` ${action.behavior}` : ''}`;
		}
		case 'ValidateConstraint':
			return `VALIDATE CONSTRAINT ${ident(action.name)}`;
		case 'AlterColumnType':
			return `ALTER COLUMN ${ident(action.column)} TYPE ${formatPostgresType(action.dataType)}${collate(action.collation, context)}${action.using ? ` USING ${expr(action.using)}` : ''}`;
		case 'SetDefault':
			return `ALTER COLUMN ${ident(action.column)} SET DEFAULT ${formatDefault(action.expr, context)}`;
		case 'DropDefault':
			return `ALTER COLUMN ${ident(action.column)} DROP DEFAULT`;
		case 'SetNotNull':
			return `ALTER COLUMN ${ident(action.column)} SET NOT NULL`;
		case 'DropNotNull':
			return `ALTER COLUMN ${ident(action.column)} DROP NOT NULL`;
		case 'AddIdentity':
			return `ALTER COLUMN ${ident(action.column)} ADD ${formatIdentity(action.identity, context)}`;
		case 'DropIdentity':
			return `ALTER COLUMN ${ident(action.column)} DROP IDENTITY${action.ifExists ? ' IF EXISTS' : ''}`;
		case 'RenameTable':
			return `RENAME TO ${ident(action.name)}`;
		case 'RenameColumn':
			return `RENAME COLUMN ${ident(action.column)} TO ${ident(action.name)}`;
		case 'RenameConstraint':
			return `RENAME CONSTRAINT ${ident(action.oldName)} TO ${ident(action.name)}`;
		case 'SetSchema':
			return `SET SCHEMA ${ident(action.name)}`;
	}
}

/** Format a PostgreSQL table or index statement without a trailing semicolon. */
export function formatPostgresTableDdl(
	stmt: PostgresTableDdl,
	context: PostgresDataFormatter = compactPostgresDataFormatter,
): string {
	switch (stmt.type) {
		case 'CreateTable':
			return formatCreateTable(stmt, context);
		case 'CreateIndex':
			return formatCreateIndex(stmt, context);
		case 'AlterTable': {
			const table = `${stmt.ifExists ? 'IF EXISTS ' : ''}${stmt.only ? 'ONLY ' : ''}${context.formatPostgresName(stmt.table)}${stmt.star ? ' *' : ''}`;
			if (!stmt.actions.length) throw new Error('Expected at least one PostgreSQL ALTER TABLE action');
			return `ALTER TABLE ${table}${context.layout.list(stmt.actions, (action) => formatAlterTableAction(action, context))}`;
		}
	}
}
