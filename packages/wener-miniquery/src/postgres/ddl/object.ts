import { compactPostgresDataFormatter, type PostgresDataFormatter } from '../formatDataStatement';
import { quotePostgresIdent } from '../formatIdentifiers';
import type { PostgresExpr, PostgresLocation, PostgresName, PostgresQuery, PostgresTypeName } from '../types';

type Located = { loc?: PostgresLocation };

type ObjectValue =
	| { kind: 'string' | 'identifier' | 'number'; value: string }
	| { kind: 'keyword'; value: 'ON' | 'TRUE' | 'FALSE' };
type Role =
	| { kind: 'identifier'; value: string }
	| { kind: 'keyword'; value: 'CURRENT_ROLE' | 'CURRENT_USER' | 'SESSION_USER' };
type Grantee = Role | { kind: 'keyword'; value: 'PUBLIC' };
type TablePrivilege = 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'TRUNCATE' | 'REFERENCES' | 'TRIGGER' | 'MAINTAIN';
type SessionAuthorization = { kind: 'string' | 'identifier'; value: string } | { kind: 'keyword'; value: 'DEFAULT' };
type SettingValue = { kind: 'value'; name: PostgresName; value: 'DEFAULT' | ObjectValue[] };
type FunctionSetting = SettingValue | { kind: 'fromCurrent'; name: PostgresName };

/** A table column reference used in a function's type declaration. */
export type PostgresFunctionColumnType = Located & { type: 'FunctionColumnType'; column: PostgresName };
type FunctionType = PostgresTypeName | PostgresFunctionColumnType;

/** A parameter in a function declaration or a function's identifying signature. */
export type PostgresFunctionParameter = Located & {
	type: 'FunctionParameter';
	mode?: 'IN' | 'OUT' | 'INOUT' | 'VARIADIC';
	name?: string;
	dataType: FunctionType;
	default?: PostgresExpr;
};

type FunctionReturn =
	| { kind: 'type'; setOf?: true; dataType: FunctionType }
	| { kind: 'table'; columns: { name: string; dataType: FunctionType }[] };
type FunctionAttribute =
	| { kind: 'language'; name: string }
	| { kind: 'transform'; types: PostgresTypeName[] }
	| { kind: 'window' }
	| { kind: 'volatility'; value: 'IMMUTABLE' | 'STABLE' | 'VOLATILE' }
	| { kind: 'leakproof' | 'strict'; value: boolean }
	| { kind: 'security'; value: 'INVOKER' | 'DEFINER' }
	| { kind: 'parallel'; value: 'UNSAFE' | 'RESTRICTED' | 'SAFE' }
	| { kind: 'cost' | 'rows'; value: string }
	| { kind: 'support'; name: PostgresName }
	| { kind: 'set'; setting: FunctionSetting };

/** A function whose implementation is a SQL string literal. */
export type PostgresCreateFunction = Located & {
	type: 'CreateFunction';
	replace?: true;
	name: PostgresName;
	parameters: PostgresFunctionParameter[];
	returns?: FunctionReturn;
	attributes: FunctionAttribute[];
	/** Decoded body literal or object-file path when a link symbol is present. */
	body: string;
	symbol?: string;
};

type FunctionTarget = {
	name: PostgresName;
	/** Omission leaves the signature unspecified. An empty list selects the zero-argument overload. */
	parameters?: PostgresFunctionParameter[];
};
type ExtensionOption = { kind: 'schema'; name: string } | { kind: 'version'; value: string } | { kind: 'cascade' };
type TriggerEvent = { kind: 'INSERT' | 'DELETE' | 'TRUNCATE' } | { kind: 'UPDATE'; columns?: string[] };
type TriggerReference = { kind: 'OLD' | 'NEW'; name: string };
type SequenceOption =
	| { kind: 'increment' | 'start' | 'cache'; value: string }
	| { kind: 'minvalue' | 'maxvalue'; value: string | null }
	| { kind: 'cycle'; value: boolean }
	| { kind: 'ownedBy'; column: PostgresName | null }
	| { kind: 'as'; dataType: PostgresTypeName };
type NamedDropKind = 'TABLE' | 'VIEW' | 'SEQUENCE' | 'TYPE' | 'SCHEMA' | 'EXTENSION';
type CommentTarget =
	| ({ kind: 'FUNCTION' } & FunctionTarget)
	| { kind: 'TRIGGER' | 'CONSTRAINT'; name: string; table: PostgresName }
	| { kind: NamedDropKind | 'INDEX' | 'COLUMN'; name: PostgresName };
type DropTarget =
	| { kind: 'FUNCTION'; targets: FunctionTarget[] }
	| { kind: 'INDEX'; names: PostgresName[]; concurrently?: true }
	| { kind: NamedDropKind; names: PostgresName[] };

/** PostgreSQL object DDL and related statements supported by the schema-script parser. */
export type PostgresObjectDdl =
	| PostgresCreateFunction
	| (Located &
			(
				| { type: 'CreateExtension'; name: string; ifNotExists?: true; options: ExtensionOption[] }
				| {
						type: 'CreateView';
						replace?: true;
						temporary?: true;
						recursive?: true;
						name: PostgresName;
						columns?: string[];
						options?: { name: string; value?: ObjectValue }[];
						query: PostgresQuery;
						checkOption?: 'LOCAL' | 'CASCADED';
				  }
				| {
						type: 'CreateTrigger';
						replace?: true;
						name: string;
						timing: 'BEFORE' | 'AFTER' | 'INSTEAD OF';
						events: TriggerEvent[];
						table: PostgresName;
						referencing?: TriggerReference[];
						each?: 'ROW' | 'STATEMENT';
						when?: PostgresExpr;
						function: PostgresName;
						args: ObjectValue[];
				  }
				| {
						type: 'CreateSequence';
						name: PostgresName;
						persistence?: 'TEMPORARY' | 'UNLOGGED';
						ifNotExists?: true;
						options: SequenceOption[];
				  }
				| { type: 'CreateSchema'; ifNotExists?: true; name?: string; authorization?: Role }
				| { type: 'CreateEnum'; name: PostgresName; values: string[] }
				| { type: 'Comment'; target: CommentTarget; value: string | null }
				| ({ type: 'Drop'; ifExists?: true; behavior?: 'CASCADE' | 'RESTRICT' } & DropTarget)
				| { type: 'Do'; language?: string; body: string }
				| { type: 'Transaction'; command: 'BEGIN' | 'START TRANSACTION' | 'COMMIT' | 'ROLLBACK'; chain?: boolean }
				| {
						type: 'GrantTable';
						privileges: 'ALL' | TablePrivilege[];
						tables: PostgresName[];
						grantees: Grantee[];
						grantOption?: true;
				  }
				| {
						type: 'Set';
						scope?: 'LOCAL' | 'SESSION';
						setting: SettingValue | { kind: 'authorization'; value: SessionAuthorization };
				  }
			));

/** Visitor-visible nodes unique to PostgreSQL object DDL. */
export type PostgresObjectDdlNode = PostgresObjectDdl | PostgresFunctionParameter | PostgresFunctionColumnType;

function formatString(value: string): string {
	if (value.includes('\0')) throw new Error('Invalid NUL in PostgreSQL string');
	return `'${value.replaceAll("'", "''")}'`;
}

function formatBody(value: string): string {
	if (value.includes('\0')) throw new Error('Invalid NUL in PostgreSQL body');
	let tag = '$$';
	let suffix = 0;
	// A delimiter can start within the body and finish within the closing tag.
	while ((value + tag).indexOf(tag) !== value.length) tag = `$body${++suffix}$`;
	return `${tag}${value}${tag}`;
}

const numberPattern = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

function formatNumber(value: string, pattern = numberPattern): string {
	if (!pattern.test(value)) throw new Error('Invalid PostgreSQL numeric value');
	return value;
}

function formatValue(
	{ kind, value }: ObjectValue | Role | SessionAuthorization,
	ident: PostgresDataFormatter['formatPostgresIdent'],
): string {
	switch (kind) {
		case 'identifier':
			return ident(value);
		case 'string':
			return formatString(value);
		case 'number':
			return formatNumber(value);
		case 'keyword':
			return value;
	}
}

function formatList<T>(items: readonly T[], format: (item: T) => string, separator = ', '): string {
	if (!items.length) throw new Error('Expected a nonempty PostgreSQL list');
	return items.map(format).join(separator);
}

function formatSetting(setting: FunctionSetting, context: PostgresDataFormatter): string {
	// A bare name in SET can be read as LOCAL/SESSION scope, not a setting name.
	const [first] = setting.name;
	const name =
		setting.name.length === 1 && (first === 'local' || first === 'session')
			? quotePostgresIdent(first)
			: context.formatPostgresName(setting.name);
	if (setting.kind === 'fromCurrent') return `${name} FROM CURRENT`;
	return `${name} TO ${setting.value === 'DEFAULT' ? 'DEFAULT' : formatList(setting.value, (v) => formatValue(v, context.formatPostgresIdent))}`;
}

function formatFunctionType(dataType: FunctionType, context: PostgresDataFormatter): string {
	return dataType.type === 'FunctionColumnType'
		? `${context.formatPostgresName(dataType.column)}%TYPE`
		: context.formatPostgresType(dataType);
}

function formatParameter(
	{ mode, name, dataType, default: value }: PostgresFunctionParameter,
	context: PostgresDataFormatter,
): string {
	return [
		mode,
		name === undefined ? undefined : context.formatPostgresIdent(name),
		formatFunctionType(dataType, context),
		value && `DEFAULT ${context.formatPostgresExpr(value)}`,
	]
		.filter(Boolean)
		.join(' ');
}

function formatFunctionTarget({ name, parameters }: FunctionTarget, context: PostgresDataFormatter): string {
	const target = context.formatPostgresName(name);
	if (parameters === undefined) return target;
	return `${target}(${parameters.map((parameter) => formatParameter(parameter, context)).join(', ')})`;
}

function formatFunctionReturn(returns: FunctionReturn, context: PostgresDataFormatter): string {
	if (returns.kind === 'type')
		return `${returns.setOf ? 'SETOF ' : ''}${formatFunctionType(returns.dataType, context)}`;
	return `TABLE (${formatList(returns.columns, ({ name, dataType }) => `${context.formatPostgresIdent(name)} ${formatFunctionType(dataType, context)}`)})`;
}

function formatFunctionAttribute(attribute: FunctionAttribute, context: PostgresDataFormatter): string {
	switch (attribute.kind) {
		case 'language':
			return `LANGUAGE ${formatString(attribute.name)}`;
		case 'transform':
			return `TRANSFORM ${formatList(attribute.types, (type) => `FOR TYPE ${context.formatPostgresType(type)}`)}`;
		case 'window':
			return 'WINDOW';
		case 'volatility':
			return attribute.value;
		case 'leakproof':
			return attribute.value ? 'LEAKPROOF' : 'NOT LEAKPROOF';
		case 'strict':
			return attribute.value ? 'STRICT' : 'CALLED ON NULL INPUT';
		case 'security':
			return `SECURITY ${attribute.value}`;
		case 'parallel':
			return `PARALLEL ${attribute.value}`;
		case 'cost':
		case 'rows':
			return `${attribute.kind.toUpperCase()} ${formatNumber(attribute.value)}`;
		case 'support':
			return `SUPPORT ${context.formatPostgresName(attribute.name)}`;
		case 'set':
			return `SET ${formatSetting(attribute.setting, context)}`;
	}
}

function formatSequenceOption(option: SequenceOption, context: PostgresDataFormatter): string {
	const integer = (value: string) => formatNumber(value, /^[+-]?\d+$/);
	switch (option.kind) {
		case 'as':
			return `AS ${context.formatPostgresType(option.dataType)}`;
		case 'increment':
			return `INCREMENT BY ${integer(option.value)}`;
		case 'start':
			return `START WITH ${integer(option.value)}`;
		case 'cache':
			return `CACHE ${integer(option.value)}`;
		case 'minvalue':
		case 'maxvalue':
			return option.value === null
				? `NO ${option.kind.toUpperCase()}`
				: `${option.kind.toUpperCase()} ${integer(option.value)}`;
		case 'cycle':
			return option.value ? 'CYCLE' : 'NO CYCLE';
		case 'ownedBy':
			return `OWNED BY ${option.column === null ? 'NONE' : context.formatPostgresName(option.column)}`;
	}
}

function formatExtensionOption(option: ExtensionOption, context: PostgresDataFormatter): string {
	switch (option.kind) {
		case 'schema':
			return `SCHEMA ${context.formatPostgresIdent(option.name)}`;
		case 'version':
			return `VERSION ${formatString(option.value)}`;
		case 'cascade':
			return 'CASCADE';
	}
}

function formatCommentTarget(target: CommentTarget, context: PostgresDataFormatter): string {
	if (target.kind === 'FUNCTION') return `FUNCTION ${formatFunctionTarget(target, context)}`;
	if ('table' in target)
		return `${target.kind} ${context.formatPostgresIdent(target.name)} ON ${context.formatPostgresName(target.table)}`;
	return `${target.kind} ${context.formatPostgresName(target.name)}`;
}

/** Format a PostgreSQL object DDL statement without adding the script delimiter. */
export function formatPostgresObjectDdl(
	stmt: PostgresObjectDdl,
	context: PostgresDataFormatter = compactPostgresDataFormatter,
): string {
	const {
		layout,
		formatPostgresExpr,
		formatPostgresQuery,
		formatPostgresIdent: ident,
		formatPostgresName: name,
	} = context;
	switch (stmt.type) {
		case 'Transaction':
			if (stmt.chain !== undefined && stmt.command !== 'COMMIT' && stmt.command !== 'ROLLBACK') {
				throw new Error('Only COMMIT or ROLLBACK accepts a chain option');
			}
			return stmt.command + (stmt.chain === undefined ? '' : stmt.chain ? ' AND CHAIN' : ' AND NO CHAIN');
		case 'GrantTable': {
			if (!stmt.tables.length || !stmt.grantees.length || !stmt.privileges.length)
				throw new Error('GRANT requires privileges, tables and grantees');
			const privileges = stmt.privileges === 'ALL' ? 'ALL PRIVILEGES' : stmt.privileges.join(', ');
			const grantees = stmt.grantees.map(({ kind, value }) => {
				if (kind === 'keyword') return value;
				return value === 'public' ? quotePostgresIdent(value) : ident(value);
			});
			return `GRANT ${privileges} ON TABLE ${stmt.tables.map(name).join(', ')} TO ${grantees.join(', ')}${stmt.grantOption ? ' WITH GRANT OPTION' : ''}`;
		}
		case 'CreateFunction': {
			const head = `CREATE ${stmt.replace ? 'OR REPLACE ' : ''}FUNCTION ${formatFunctionTarget(stmt, context)}`;
			const clauses = layout.nested(() => {
				let sql = stmt.returns ? `${layout.line()}RETURNS ${formatFunctionReturn(stmt.returns, context)}` : '';
				for (const attribute of stmt.attributes) {
					sql += `${layout.line()}${formatFunctionAttribute(attribute, context)}`;
				}
				return sql;
			});
			return `${head}${clauses}${layout.line()}AS ${stmt.symbol === undefined ? formatBody(stmt.body) : `${formatString(stmt.body)}, ${formatString(stmt.symbol)}`}`;
		}
		case 'CreateExtension': {
			const target = ident(stmt.name);
			const options = stmt.options.length
				? ` WITH ${stmt.options.map((option) => formatExtensionOption(option, context)).join(' ')}`
				: '';
			return `CREATE EXTENSION ${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${target}${options}`;
		}
		case 'CreateView': {
			let sql = `CREATE ${stmt.replace ? 'OR REPLACE ' : ''}${stmt.temporary ? 'TEMPORARY ' : ''}${stmt.recursive ? 'RECURSIVE ' : ''}VIEW ${name(stmt.name)}`;
			if (stmt.columns) sql += ` (${formatList(stmt.columns, ident)})`;
			if (stmt.options) {
				sql += ` WITH (${formatList(stmt.options, ({ name, value }) => ident(name) + (value ? ` = ${formatValue(value, ident)}` : ''))})`;
			}
			sql += ` AS${layout.line()}${formatPostgresQuery(stmt.query)}`;
			return sql + (stmt.checkOption ? `${layout.line()}WITH ${stmt.checkOption} CHECK OPTION` : '');
		}
		case 'CreateTrigger': {
			const events = formatList(
				stmt.events,
				(event) => {
					if (event.kind !== 'UPDATE' || !event.columns) return event.kind;
					return `UPDATE OF ${formatList(event.columns, ident)}`;
				},
				' OR ',
			);
			let sql = `CREATE ${stmt.replace ? 'OR REPLACE ' : ''}TRIGGER ${ident(stmt.name)} ${stmt.timing} ${events} ON ${name(stmt.table)}`;
			if (stmt.referencing)
				sql += ` REFERENCING ${formatList(stmt.referencing, ({ kind, name }) => `${kind} TABLE AS ${ident(name)}`, ' ')}`;
			if (stmt.each) sql += ` FOR EACH ${stmt.each}`;
			if (stmt.when) sql += ` WHEN (${formatPostgresExpr(stmt.when)})`;
			return `${sql} EXECUTE FUNCTION ${name(stmt.function)}(${stmt.args.map((arg) => formatValue(arg, ident)).join(', ')})`;
		}
		case 'CreateSequence': {
			const sql = `CREATE ${stmt.persistence ? `${stmt.persistence} ` : ''}SEQUENCE ${stmt.ifNotExists ? 'IF NOT EXISTS ' : ''}${name(stmt.name)}`;
			return (
				sql +
				(stmt.options.length ? ` ${stmt.options.map((option) => formatSequenceOption(option, context)).join(' ')}` : '')
			);
		}
		case 'CreateSchema': {
			if (stmt.name === undefined && !stmt.authorization) throw new Error('Expected PostgreSQL schema name or owner');
			const schema = stmt.name === undefined ? '' : ` ${ident(stmt.name)}`;
			return `CREATE SCHEMA${stmt.ifNotExists ? ' IF NOT EXISTS' : ''}${schema}${stmt.authorization ? ` AUTHORIZATION ${formatValue(stmt.authorization, ident)}` : ''}`;
		}
		case 'CreateEnum':
			return `CREATE TYPE ${name(stmt.name)} AS ENUM (${stmt.values.map(formatString).join(', ')})`;
		case 'Comment':
			return `COMMENT ON ${formatCommentTarget(stmt.target, context)} IS ${stmt.value === null ? 'NULL' : formatString(stmt.value)}`;
		case 'Drop': {
			const names =
				stmt.kind === 'FUNCTION'
					? formatList(stmt.targets, (target) => formatFunctionTarget(target, context))
					: formatList(stmt.names, name);
			const concurrently = stmt.kind === 'INDEX' && stmt.concurrently ? ' CONCURRENTLY' : '';
			return `DROP ${stmt.kind}${concurrently}${stmt.ifExists ? ' IF EXISTS' : ''} ${names}${stmt.behavior ? ` ${stmt.behavior}` : ''}`;
		}
		case 'Do':
			return `DO ${stmt.language === undefined ? '' : `LANGUAGE ${formatString(stmt.language)} `}${formatBody(stmt.body)}`;
		case 'Set': {
			const { setting, scope } = stmt;
			return `SET ${scope ? `${scope} ` : ''}${setting.kind === 'authorization' ? `SESSION AUTHORIZATION ${formatValue(setting.value, ident)}` : formatSetting(setting, context)}`;
		}
	}
}
