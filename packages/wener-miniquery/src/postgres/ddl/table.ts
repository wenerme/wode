import { compactPostgresDataFormatter, type PostgresDataFormatter } from '../formatDataStatement';
import { quotePostgresIdent as ident, formatPostgresName as name } from '../formatQuery';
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

function columns(values: string[]): string {
	return `(${formatList(values, ident, 'column name')})`;
}

function collate(value: PostgresName | undefined): string {
	return value ? ` COLLATE ${name(value)}` : '';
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
			return ident(value.value);
	}
}

function relOptions(options: RelOption[]): string {
	const format = (option: RelOption) =>
		name(option.name) + (option.value ? ` = ${formatRelOptionValue(option.value)}` : '');
	return `(${formatList(options, format, 'storage parameter')})`;
}

function storageOptions(options?: RelOption[]): string {
	return options ? ` WITH ${relOptions(options)}` : '';
}

function formatReferenceAction(action: ReferentialAction): string {
	return action.kind + ('columns' in action && action.columns ? ` ${columns(action.columns)}` : '');
}

function formatReferences(ref: References): string {
	return (
		`REFERENCES ${name(ref.table)}` +
		(ref.columns ? ` ${columns(ref.columns)}` : '') +
		(ref.match ? ` MATCH ${ref.match}` : '') +
		(ref.onDelete ? ` ON DELETE ${formatReferenceAction(ref.onDelete)}` : '') +
		(ref.onUpdate ? ` ON UPDATE ${formatReferenceAction(ref.onUpdate)}` : '')
	);
}

function formatIdentityOption(option: IdentityOption, context: PostgresDataFormatter): string {
	const integer = (value: string) => numberToken(value, /^[+-]?\d+$/);
	switch (option.kind) {
		case 'Name':
			return `SEQUENCE NAME ${name(option.name)}`;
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
	const prefix = c.name === undefined ? '' : `CONSTRAINT ${ident(c.name)} `;
	const attributes = [
		c.deferrable === undefined ? '' : c.deferrable ? ' DEFERRABLE' : ' NOT DEFERRABLE',
		c.initially ? ` INITIALLY ${c.initially}` : '',
		c.enforced === undefined ? '' : c.enforced ? ' ENFORCED' : ' NOT ENFORCED',
	].join('');
	return prefix + formatConstraintBody(c, context) + attributes;
}

function formatConstraintBody(c: ColumnConstraint | TableConstraint, context: PostgresDataFormatter): string {
	const { formatPostgresExpr: expr } = context;
	switch (c.kind) {
		case 'Null':
			return 'NULL';
		case 'NotNull':
			return `NOT NULL${'column' in c ? ` ${ident(c.column)}` : ''}${c.noInherit ? ' NO INHERIT' : ''}`;
		case 'Check':
			return `CHECK (${expr(c.expr)})${c.noInherit ? ' NO INHERIT' : ''}`;
		case 'Default':
			return `DEFAULT (${expr(c.expr)})`;
		case 'Generated':
			return `GENERATED ALWAYS AS (${expr(c.expr)})${c.storage ? ` ${c.storage}` : ''}`;
		case 'Identity':
			return formatIdentity(c, context);
		case 'ForeignKey':
			return ('columns' in c ? `FOREIGN KEY ${columns(c.columns)} ` : '') + formatReferences(c.references);
		case 'PrimaryKey':
		case 'Unique': {
			const operator = c.kind === 'PrimaryKey' ? 'PRIMARY KEY' : `UNIQUE${c.nulls ? ` NULLS ${c.nulls}` : ''}`;
			return (
				operator +
				('columns' in c ? ` ${columns(c.columns)}` : '') +
				(c.include ? ` INCLUDE ${columns(c.include)}` : '') +
				storageOptions(c.storage) +
				(c.tablespace === undefined ? '' : ` USING INDEX TABLESPACE ${ident(c.tablespace)}`)
			);
		}
	}
}

function formatColumn(column: Column, context: PostgresDataFormatter): string {
	return (
		`${ident(column.name)} ${context.formatPostgresType(column.dataType)}${collate(column.collation)}` +
		column.constraints.map((constraint) => ` ${formatConstraint(constraint, context)}`).join('')
	);
}

function formatTableOptions(stmt: TableOptions): string {
	return (
		(stmt.method === undefined ? '' : ` USING ${ident(stmt.method)}`) +
		storageOptions(stmt.storage) +
		(stmt.onCommit ? ` ON COMMIT ${stmt.onCommit}` : '') +
		(stmt.tablespace === undefined ? '' : ` TABLESPACE ${ident(stmt.tablespace)}`)
	);
}

function formatCreateTable(stmt: CreateTable, context: PostgresDataFormatter): string {
	const { layout } = context;
	const sql = `CREATE ${stmt.persistence ? `${stmt.persistence} ` : ''}TABLE ${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${name(stmt.name)}`;
	switch (stmt.kind) {
		case 'Definition': {
			const elements = stmt.elements.length
				? layout.block(() =>
						stmt.elements
							.map((el) => {
								if (el.kind === 'Column') return formatColumn(el, context);
								if (el.kind !== 'Like') return formatConstraint(el, context);
								return `LIKE ${name(el.table)}${el.options.map(({ include, option }) => ` ${include ? 'INCLUDING' : 'EXCLUDING'} ${option}`).join('')}`;
							})
							.join(`,${layout.line()}`),
					)
				: '()';
			const inherits = stmt.inherits ? ` INHERITS (${formatList(stmt.inherits, name, 'parent table')})` : '';
			return `${sql} ${elements}${inherits}${formatTableOptions(stmt)}`;
		}
		case 'AsQuery':
			return (
				sql +
				(stmt.columns ? ` ${columns(stmt.columns)}` : '') +
				formatTableOptions(stmt) +
				` AS${layout.line()}${context.formatPostgresQuery(stmt.query)}` +
				(stmt.withData === undefined ? '' : `${layout.line()}WITH ${stmt.withData ? '' : 'NO '}DATA`)
			);
	}
}

function formatIndexKey(key: IndexKey, context: PostgresDataFormatter): string {
	const sql = key.kind === 'Column' ? ident(key.column) : `(${context.formatPostgresExpr(key.expr)})`;
	const opclass = key.opclass
		? ` ${name(key.opclass.name)}${key.opclass.parameters ? ` ${relOptions(key.opclass.parameters)}` : ''}`
		: '';
	return (
		sql +
		collate(key.collation) +
		opclass +
		(key.direction ? ` ${key.direction}` : '') +
		(key.nulls ? ` NULLS ${key.nulls}` : '')
	);
}

function formatCreateIndex(stmt: CreateIndex, context: PostgresDataFormatter): string {
	const { layout } = context;
	if (stmt.ifNotExists && stmt.name === undefined) throw new Error('IF NOT EXISTS requires a PostgreSQL index name');
	const prefix = `CREATE ${stmt.unique ? 'UNIQUE ' : ''}INDEX ${stmt.concurrently ? 'CONCURRENTLY ' : ''}`;
	const indexName = stmt.name === undefined ? '' : `${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${ident(stmt.name)} `;
	const method = stmt.method === undefined ? '' : ` USING ${ident(stmt.method)}`;
	const keys = () => formatList(stmt.keys, (key) => formatIndexKey(key, context), 'index key', `,${layout.line()}`);
	return (
		`${prefix}${indexName}ON ${stmt.only ? 'ONLY ' : ''}${name(stmt.table)}${method} ${layout.block(keys)}` +
		(stmt.include ? ` INCLUDE ${columns(stmt.include)}` : '') +
		(stmt.nulls ? ` NULLS ${stmt.nulls}` : '') +
		storageOptions(stmt.storage) +
		(stmt.tablespace === undefined ? '' : ` TABLESPACE ${ident(stmt.tablespace)}`) +
		(stmt.where ? `${layout.line()}WHERE ${context.formatPostgresExpr(stmt.where)}` : '')
	);
}

function formatAlterTableAction(action: AlterTableAction, context: PostgresDataFormatter): string {
	const { formatPostgresExpr: expr, formatPostgresType } = context;
	switch (action.kind) {
		case 'AddConstraint':
			return `ADD ${formatConstraint(action.constraint, context)}${action.notValid ? ' NOT VALID' : ''}`;
		case 'AddColumn':
			return `ADD COLUMN ${action.ifNotExists ? 'IF NOT EXISTS ' : ''}${formatColumn(action.column, context)}`;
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
			return `ALTER COLUMN ${ident(action.column)} TYPE ${formatPostgresType(action.dataType)}${collate(action.collation)}${action.using ? ` USING ${expr(action.using)}` : ''}`;
		case 'SetDefault':
			return `ALTER COLUMN ${ident(action.column)} SET DEFAULT (${expr(action.expr)})`;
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
			const table = `${stmt.ifExists ? 'IF EXISTS ' : ''}${stmt.only ? 'ONLY ' : ''}${name(stmt.table)}${stmt.star ? ' *' : ''}`;
			if (!stmt.actions.length) throw new Error('Expected at least one PostgreSQL ALTER TABLE action');
			return `ALTER TABLE ${table}${context.layout.list(stmt.actions, (action) => formatAlterTableAction(action, context))}`;
		}
	}
}
