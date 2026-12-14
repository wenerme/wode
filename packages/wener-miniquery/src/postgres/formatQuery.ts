import { formatBarePostgresIdent, formatQualifiedPostgresName, quotePostgresIdent } from './formatIdentifiers';
import { compactPostgresLayout, type PostgresLayout } from './formatLayout';
import type {
	PostgresAlias,
	PostgresBuiltinType,
	PostgresDataStatement,
	PostgresExpr,
	PostgresFrom,
	PostgresName,
	PostgresOrderBy,
	PostgresQuery,
	PostgresTarget,
	PostgresTypeName,
	PostgresWith,
} from './types';

export { quotePostgresIdent } from './formatIdentifiers';

const numberToken = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const builtinTypes: ReadonlySet<PostgresBuiltinType> = new Set([
	'SMALLINT',
	'INT',
	'BIGINT',
	'NUMERIC',
	'REAL',
	'DOUBLE PRECISION',
	'FLOAT',
	'BOOLEAN',
	'CHARACTER',
	'CHARACTER VARYING',
	'BIT',
	'BIT VARYING',
	'INTERVAL',
	'JSON',
	'TIME',
	'TIMESTAMP',
]);

function requireItems(items: readonly unknown[], description: string): void {
	if (!items.length) throw new Error(`Expected at least one PostgreSQL ${description}`);
}

// Match the expression layers in grammar/expressions.peggy. A larger level binds more tightly.
const precedence = {
	or: 1,
	and: 2,
	not: 3,
	is: 4,
	comparison: 5,
	predicate: 6,
	operator: 7,
	sum: 8,
	product: 9,
	power: 10,
	collate: 11,
	sign: 12,
} as const;

function binaryPrecedence(operator: string): number {
	switch (operator) {
		case 'OR':
			return precedence.or;
		case 'AND':
			return precedence.and;
		case '=':
		case '<>':
		case '<':
		case '<=':
		case '>':
		case '>=':
			return precedence.comparison;
		case '+':
		case '-':
			return precedence.sum;
		case '*':
		case '/':
		case '%':
			return precedence.product;
		case '^':
			return precedence.power;
		default:
			return precedence.operator;
	}
}

/** Let the full entry supply write CTE formatting without importing it from the query entry. */
export function createPostgresQueryFormatter(
	formatCteStatement?: (statement: PostgresDataStatement) => string,
	layout: PostgresLayout = compactPostgresLayout,
) {
	const formatPostgresIdent = layout.quoteIdentifiers === 'always' ? quotePostgresIdent : formatBarePostgresIdent;
	const formatPostgresName = (name: PostgresName) => formatQualifiedPostgresName(name, formatPostgresIdent);

	function formatNames(names: readonly string[]): string {
		requireItems(names, 'column name');
		return `(${names.map(formatPostgresIdent).join(', ')})`;
	}

	function formatQueryCte(statement: PostgresDataStatement): string {
		if (statement.type === 'Insert' || statement.type === 'Update' || statement.type === 'Delete') {
			throw new Error('The PostgreSQL query entry cannot format a data-modifying CTE');
		}
		return formatPostgresQuery(statement);
	}
	const formatCteBody = formatCteStatement ?? formatQueryCte;

	/** Format a type name for a cast or schema definition. */
	function formatPostgresType(type: PostgresTypeName): string {
		if (typeof type.name === 'string' && !builtinTypes.has(type.name))
			throw new Error('Unsupported PostgreSQL type name');
		let sql = typeof type.name === 'string' ? type.name : formatPostgresName(type.name);
		if (type.modifiers) {
			if (
				typeof type.name === 'string' &&
				/^(SMALLINT|INT|BIGINT|REAL|DOUBLE PRECISION|BOOLEAN|JSON)$/.test(type.name)
			) {
				throw new Error('PostgreSQL type does not allow modifiers');
			}
			requireItems(type.modifiers, 'type modifier');
			if (type.name === 'INTERVAL') {
				const [precision] = type.modifiers;
				if (
					type.modifiers.length !== 1 ||
					precision?.type !== 'Literal' ||
					precision.kind !== 'number' ||
					!/^\d+$/.test(precision.value)
				) {
					throw new Error('INTERVAL precision must be one non-negative integer');
				}
			}
			sql += `(${formatExprs(type.modifiers)})`;
		}
		if (type.timeZone) {
			if (type.name !== 'TIME' && type.name !== 'TIMESTAMP')
				throw new Error('Time zone requires a time or timestamp type');
			sql += ` ${type.timeZone} TIME ZONE`;
		}
		for (const bound of type.arrayBounds ?? []) {
			if (bound !== null && !/^\d+$/.test(bound)) throw new Error('Invalid PostgreSQL array bound');
			sql += `[${bound ?? ''}]`;
		}
		return sql;
	}

	function formatExprs(values: readonly PostgresExpr[]): string {
		return values.map(formatPostgresExpr).join(', ');
	}

	function formatPostgresExpr(expr: PostgresExpr): string {
		return formatExpr(expr, 0);
	}

	function formatExpr(expr: PostgresExpr, minimum: number, restricted = false): string {
		const f = formatPostgresExpr;
		const child = (expr: PostgresExpr, minimum: number) => formatExpr(expr, minimum, restricted);
		const group = (level: number, sql: string, required = false) =>
			!layout.pretty || level < minimum || required ? `(${sql})` : sql;
		switch (expr.type) {
			case 'Literal':
				switch (expr.kind) {
					case 'null':
						return 'NULL';
					case 'boolean':
						return expr.value ? 'TRUE' : 'FALSE';
					case 'number':
						if (!numberToken.test(expr.value)) throw new Error('Invalid PostgreSQL numeric literal');
						return expr.value;
					case 'string':
						if (expr.value.includes('\0')) throw new Error('NUL is not allowed in PostgreSQL strings');
						return `'${expr.value.replaceAll("'", "''")}'`;
				}
				break;
			case 'Parameter':
				if (!Number.isInteger(expr.index) || expr.index < 1 || expr.index > 2147483647) {
					throw new Error('Invalid PostgreSQL parameter index');
				}
				return `$${expr.index}`;
			case 'Column':
				return formatPostgresName(expr.name);
			case 'Unary': {
				const level = expr.operator === 'NOT' ? precedence.not : precedence.sign;
				return group(level, `${expr.operator} ${child(expr.expr, level)}`);
			}
			case 'Binary': {
				const { operator } = expr;
				if (operator !== 'AND' && operator !== 'OR') {
					if (
						!/^[~!@#%^&|`?+*/<>=-]{1,63}$/.test(operator) ||
						operator.includes('/*') ||
						operator.includes('--') ||
						operator === '=>' ||
						operator === '!=' ||
						(operator.length > 1 && /[+-]$/.test(operator) && !/[~!@#%^&|`?]/.test(operator))
					) {
						throw new Error('Invalid PostgreSQL operator');
					}
				}
				const level = binaryPrecedence(operator);
				// A same-level right operand is grouped, even for matching operators, to preserve the tree.
				const left = child(expr.left, level === precedence.comparison ? level + 1 : level);
				return group(level, `${left} ${operator} ${child(expr.right, level + 1)}`);
			}
			case 'Is':
				return group(
					precedence.is,
					`${formatExpr(expr.expr, precedence.comparison)} IS ${expr.not ? 'NOT ' : ''}${expr.test}`,
				);
			case 'DistinctFrom':
				return group(
					precedence.is,
					`${formatExpr(expr.left, precedence.comparison)} IS ${expr.not ? 'NOT ' : ''}DISTINCT FROM ${formatExpr(expr.right, precedence.comparison)}`,
				);
			case 'Between':
				return group(
					precedence.predicate,
					`${formatExpr(expr.expr, precedence.operator)}${expr.not ? ' NOT' : ''} BETWEEN ${expr.symmetric ? 'SYMMETRIC ' : ''}${formatExpr(expr.lower, precedence.operator, true)} AND ${formatExpr(expr.upper, precedence.operator)}`,
				);
			case 'In': {
				const { values } = expr;
				if (Array.isArray(values)) requireItems(values, 'IN value');
				const set = Array.isArray(values)
					? `(${formatExprs(values)})`
					: layout.block(() => formatPostgresQuery(values));
				return group(
					precedence.predicate,
					`${formatExpr(expr.expr, precedence.operator)}${expr.not ? ' NOT' : ''} IN ${set}`,
				);
			}
			case 'Like': {
				const escape = expr.escape ? ` ESCAPE ${formatExpr(expr.escape, precedence.operator)}` : '';
				return group(
					precedence.predicate,
					`${formatExpr(expr.expr, precedence.operator)}${expr.not ? ' NOT' : ''} ${expr.insensitive ? 'ILIKE' : 'LIKE'} ${formatExpr(expr.pattern, precedence.operator)}${escape}`,
				);
			}
			case 'Cast':
				return `CAST(${f(expr.expr)} AS ${formatPostgresType(expr.target)})`;
			case 'Collate':
				// PostgreSQL's native b_expr (the lower BETWEEN bound) does not include bare COLLATE.
				return group(
					precedence.collate,
					`${child(expr.expr, precedence.collate)} COLLATE ${formatPostgresName(expr.collation)}`,
					restricted,
				);
			case 'Extract':
				return `EXTRACT(${f({ type: 'Literal', kind: 'string', value: expr.field })} FROM ${f(expr.expr)})`;
			case 'Case':
				requireItems(expr.branches, 'CASE branch');
				return `CASE${expr.expr ? ` ${f(expr.expr)}` : ''}${expr.branches.map(({ when, then }) => ` WHEN ${f(when)} THEN ${f(then)}`).join('')}${expr.else ? ` ELSE ${f(expr.else)}` : ''} END`;
			case 'Call': {
				if (expr.args === '*' || !expr.args.length) {
					if (expr.distinct || expr.orderBy)
						throw new Error('PostgreSQL call requires arguments for DISTINCT or ORDER BY');
				}
				let named = false;
				const args =
					expr.args === '*'
						? '*'
						: expr.args
								.map((arg) => {
									if (arg.type === 'NamedArgument') {
										named = true;
										return `${formatPostgresIdent(arg.name)} => ${f(arg.value)}`;
									}
									if (named) throw new Error('A positional argument cannot follow a named argument');
									return f(arg);
								})
								.join(', ');
				const orderBy = expr.orderBy ? ` ORDER BY ${formatOrderBy(expr.orderBy)}` : '';
				const filter = expr.filter ? ` FILTER (WHERE ${f(expr.filter)})` : '';
				const [first] = expr.name;
				// GROUP BY gives these unqualified calls distinct grouping-set syntax in PostgreSQL.
				const name =
					expr.name.length === 1 && (first === 'cube' || first === 'rollup')
						? quotePostgresIdent(first)
						: formatPostgresName(expr.name);
				return `${name}(${expr.distinct ? 'DISTINCT ' : ''}${args}${orderBy})${filter}`;
			}
			case 'SpecialCall':
				if (!expr.args.length || (expr.name === 'NULLIF' && expr.args.length !== 2))
					throw new Error('Invalid PostgreSQL call argument count');
				return `${expr.name}(${formatExprs(expr.args)})`;
			case 'Keyword':
				if ('precision' in expr && expr.precision !== undefined) {
					if (!/^\d+$/.test(expr.precision)) throw new Error('Invalid PostgreSQL time precision');
					return `${expr.name}(${expr.precision})`;
				}
				return expr.name;
			case 'Exists':
				return `EXISTS ${layout.block(() => formatPostgresQuery(expr.query))}`;
			case 'Subquery':
				return layout.block(() => formatPostgresQuery(expr.query));
			case 'Array':
				return `ARRAY[${formatExprs(expr.items)}]`;
			case 'Row':
				if (expr.implicit && expr.items.length < 2) throw new Error('Implicit PostgreSQL row needs at least two items');
				// GROUP BY (a,b) groups by each item, whereas GROUP BY ROW(a,b) groups by the row value.
				return `${expr.implicit ? '' : 'ROW'}(${formatExprs(expr.items)})`;
			case 'Subscript': {
				if (expr.groupedBase && expr.expr.type !== 'Subscript') {
					throw new Error('A grouped PostgreSQL subscript base must itself be a subscript');
				}
				const base = f(expr.expr);
				// A subquery already has parentheses; consecutive subscripts must remain in the same dimension list.
				const wrap =
					expr.expr.type !== 'Subquery' &&
					!(layout.pretty && expr.expr.type === 'Column') &&
					(expr.expr.type !== 'Subscript' || expr.groupedBase);
				return `${wrap ? `(${base})` : base}[${f(expr.index)}]`;
			}
		}
		throw new Error('Unsupported PostgreSQL expression');
	}

	function formatPostgresTargets(targets: readonly PostgresTarget[]): string {
		return layout.list(targets, ({ expr, alias }) => {
			if (expr.type === 'Star') {
				if (!expr.qualifier && alias !== undefined) throw new Error('PostgreSQL unqualified star cannot have an alias');
				const star = expr.qualifier ? `${formatPostgresName(expr.qualifier)}.*` : '*';
				return star + (alias === undefined ? '' : ` AS ${formatPostgresIdent(alias)}`);
			}
			return formatPostgresExpr(expr) + (alias === undefined ? '' : ` AS ${formatPostgresIdent(alias)}`);
		});
	}

	function formatOrderBy(items: readonly PostgresOrderBy[]): string {
		requireItems(items, 'ORDER BY item');
		return items
			.map(
				({ expr, direction, nulls }) =>
					formatPostgresExpr(expr) + (direction ? ` ${direction}` : '') + (nulls ? ` NULLS ${nulls}` : ''),
			)
			.join(', ');
	}

	function formatAlias(alias?: PostgresAlias): string {
		return alias ? ` AS ${formatPostgresIdent(alias.name)}${alias.columns ? formatNames(alias.columns) : ''}` : '';
	}

	function formatFrom(t: PostgresFrom): string {
		switch (t.type) {
			case 'Relation':
				return formatPostgresName(t.name) + formatAlias(t.alias);
			case 'Derived':
				return `${t.lateral ? 'LATERAL ' : ''}${layout.block(() => formatPostgresQuery(t.query))}${formatAlias(t.alias)}`;
			case 'FromFunction':
				return `${t.lateral ? 'LATERAL ' : ''}${formatPostgresExpr(t.call)}${t.ordinality ? ' WITH ORDINALITY' : ''}${formatAlias(t.alias)}`;
			case 'JoinGroup':
				if (t.from.type !== 'Join' && t.from.type !== 'JoinGroup')
					throw new Error('PostgreSQL join group requires a join');
				return layout.block(() => formatFrom(t.from)) + formatAlias(t.alias);
			case 'Join': {
				if (t.right.type === 'Join') throw new Error('Right-hand join requires a JoinGroup');
				const left = formatFrom(t.left) + layout.line();
				const right = formatFrom(t.right);
				if (t.kind === 'CROSS') return `${left}CROSS JOIN ${right}`;
				if ('natural' in t.test) return `${left}NATURAL ${t.kind} JOIN ${right}`;
				const qualifier = 'on' in t.test ? `ON ${formatPostgresExpr(t.test.on)}` : `USING ${formatNames(t.test.using)}`;
				return `${left}${t.kind} JOIN ${right} ${qualifier}`;
			}
		}
	}

	function formatPostgresFrom(items: readonly PostgresFrom[]): string {
		requireItems(items, 'table expression');
		return items.map(formatFrom).join(', ');
	}

	function formatPostgresWith(withClause: PostgresWith): string {
		requireItems(withClause.items, 'CTE');
		const items = layout.list(withClause.items, ({ name, columns, materialized, statement }) => {
			const hint = materialized === undefined ? '' : materialized ? 'MATERIALIZED ' : 'NOT MATERIALIZED ';
			return `${formatPostgresIdent(name)}${columns ? formatNames(columns) : ''} AS ${hint}${layout.block(() => formatCteBody(statement))}`;
		});
		return `WITH${withClause.recursive ? ' RECURSIVE' : ''}${items}${layout.line()}`;
	}

	function setStrength(query: PostgresQuery): number {
		return query.type === 'SetOperation' ? (query.operator === 'INTERSECT' ? 2 : 1) : 3;
	}

	function hasQueryTail(query: PostgresQuery): boolean {
		return Boolean(query.with || query.orderBy || query.limit || query.offset);
	}

	/** Format a SELECT, VALUES or set query. Explicit QueryGroup nodes keep their own query scope. */
	function formatPostgresQuery(query: PostgresQuery): string {
		let sql = query.with ? formatPostgresWith(query.with) : '';
		switch (query.type) {
			case 'Select': {
				sql += 'SELECT';
				if (query.distinct && !query.targets.length) throw new Error('DISTINCT requires a PostgreSQL target');
				if (query.distinct === true) sql += ' DISTINCT';
				else if (query.distinct) {
					requireItems(query.distinct, 'DISTINCT ON expression');
					sql += ` DISTINCT ON (${formatExprs(query.distinct)})`;
				}
				sql += formatPostgresTargets(query.targets);
				if (query.from) sql += `${layout.line()}FROM ${formatPostgresFrom(query.from)}`;
				if (query.where) sql += `${layout.line()}WHERE ${formatPostgresExpr(query.where)}`;
				if (query.groupBy) {
					requireItems(query.groupBy, 'GROUP BY expression');
					sql += `${layout.line()}GROUP BY ${formatExprs(query.groupBy)}`;
				}
				if (query.having) sql += `${layout.line()}HAVING ${formatPostgresExpr(query.having)}`;
				break;
			}
			case 'Values':
				requireItems(query.rows, 'VALUES row');
				sql += `VALUES${layout.list(query.rows, (row) => {
					requireItems(row, 'VALUES item');
					return `(${formatExprs(row)})`;
				})}`;
				break;
			case 'QueryGroup':
				sql += layout.block(() => formatPostgresQuery(query.query));
				break;
			case 'SetOperation':
				if (
					hasQueryTail(query.left) ||
					hasQueryTail(query.right) ||
					setStrength(query.left) < setStrength(query) ||
					setStrength(query.right) <= setStrength(query)
				) {
					throw new Error('PostgreSQL set operand requires a QueryGroup');
				}
				sql += `${formatPostgresQuery(query.left)}${layout.line()}${query.operator}${query.all ? ' ALL' : ''}${layout.line()}${formatPostgresQuery(query.right)}`;
				break;
			default:
				throw new Error('Unsupported PostgreSQL query');
		}
		if (query.orderBy) sql += `${layout.line()}ORDER BY ${formatOrderBy(query.orderBy)}`;
		if (query.limit) sql += `${layout.line()}LIMIT ${query.limit === 'ALL' ? 'ALL' : formatPostgresExpr(query.limit)}`;
		if (query.offset) sql += `${layout.line()}OFFSET ${formatPostgresExpr(query.offset)}`;
		return sql;
	}
	return {
		formatPostgresExpr,
		formatPostgresFrom,
		formatPostgresIdent,
		formatPostgresName,
		formatPostgresQuery,
		formatPostgresTargets,
		formatPostgresType,
		formatPostgresWith,
	};
}
