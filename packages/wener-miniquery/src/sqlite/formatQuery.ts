import type {
	SqliteExpr,
	SqliteFrom,
	SqliteIdentifier,
	SqliteOrdering,
	SqliteQuery,
	SqliteQueryBody,
	SqliteTarget,
	SqliteWindow,
	SqliteWindowBound,
	SqliteWith,
} from './ast/types';
import {
	formatSqliteIdentifier,
	formatSqliteName,
	formatSqliteTypeName,
	quoteSqliteString,
	requireQuotedDateKeyword,
} from './names';
import { asciiUpper, isSqliteNumber, sqlitePrecedence as p, sqliteBinaryPrecedence } from './syntax';

/** Format a SELECT, compound SELECT or VALUES query without a terminating semicolon. */
export function formatSqliteQuery(query: SqliteQuery): string {
	const { with: ctes, orderBy, limit, offset, limitComma } = query;
	const last = query.type === 'SetOperation' ? query.right : query;
	if (last.type === 'Values' && (orderBy || limit)) {
		throw new TypeError('a query ending in VALUES cannot have ORDER BY or LIMIT');
	}
	if (offset && !limit) throw new TypeError('SQLite OFFSET requires LIMIT');
	if (limitComma && !offset) throw new TypeError('SQLite comma LIMIT requires an offset');
	let sql = ctes ? `${formatSqliteWith(ctes)} ` : '';
	sql += formatQueryBody(query);
	if (orderBy) sql += ` ORDER BY ${ordered(orderBy)}`;
	if (limit && offset && limitComma) {
		// Reversing these expressions would also reverse the binding order of anonymous parameters.
		sql += ` LIMIT ${formatSqliteExpr(offset)}, ${formatSqliteExpr(limit)}`;
	} else if (limit) {
		sql += ` LIMIT ${formatSqliteExpr(limit)}`;
		if (offset) sql += ` OFFSET ${formatSqliteExpr(offset)}`;
	}
	return sql;
}

function formatQueryBody(query: SqliteQueryBody): string {
	const terms: string[] = [];
	while (query.type === 'SetOperation') {
		terms.push(formatQueryBody(query.right), query.operator);
		query = query.left;
	}
	if (query.type === 'Values') {
		if (!query.rows.length || query.rows.some((row) => !row.length)) throw new TypeError('empty SQLite VALUES');
		terms.push(`VALUES ${query.rows.map((row) => `(${exprs(row)})`).join(', ')}`);
		return terms.reverse().join(' ');
	}
	if (!query.targets.length) throw new TypeError('empty SQLite SELECT');
	let text = `SELECT${query.quantifier ? ` ${query.quantifier}` : ''} ${query.targets.map(formatSqliteTarget).join(', ')}`;
	if (query.from) text += ` FROM ${formatSqliteFrom(query.from)}`;
	if (query.where) text += ` WHERE ${formatSqliteExpr(query.where)}`;
	if (query.groupBy) text += ` GROUP BY ${exprs(query.groupBy)}`;
	if (query.having) text += ` HAVING ${formatSqliteExpr(query.having)}`;
	if (query.windows) {
		text += ` WINDOW ${query.windows.map(({ name, window }) => `${formatSqliteIdentifier(name)} AS ${formatWindow(window)}`).join(', ')}`;
	}
	terms.push(text);
	return terms.reverse().join(' ');
}

/** Format a CTE clause shared by queries and write statements. */
export function formatSqliteWith({ recursive, items }: SqliteWith): string {
	if (!items.length) throw new TypeError('empty SQLite WITH');
	const formatted = items.map(({ name, columns, materialized, query }) => {
		const cols = columns ? ` (${identifiers(columns)})` : '';
		const hint = materialized === undefined ? '' : materialized ? ' MATERIALIZED' : ' NOT MATERIALIZED';
		return `${formatSqliteIdentifier(name)}${cols} AS${hint} (${formatSqliteQuery(query)})`;
	});
	return `WITH${recursive ? ' RECURSIVE' : ''} ${formatted.join(', ')}`;
}

export function formatSqliteTarget({ expr, alias }: SqliteTarget): string {
	if (expr.type === 'Star') {
		if (alias) throw new TypeError('cannot alias a SQLite wildcard');
		if (expr.qualifier) requireQuotedDateKeyword(expr.qualifier);
		return expr.qualifier ? `${formatSqliteIdentifier(expr.qualifier)}.*` : '*';
	}
	return `${formatSqliteExpr(expr)}${alias ? ` AS ${formatSqliteIdentifier(alias)}` : ''}`;
}

export function formatSqliteOrderBy({ expr, direction, nulls }: SqliteOrdering): string {
	return `${formatSqliteExpr(expr)}${direction ? ` ${direction}` : ''}${nulls ? ` NULLS ${nulls}` : ''}`;
}

/** Format a SQLite FROM tree. Comma and keyword joins have the same precedence. */
export function formatSqliteFrom(from: SqliteFrom): string {
	const tail: string[] = [];
	while (from.type === 'Join') {
		const { natural, kind, constraint, right } = from;
		if (natural && constraint) throw new TypeError('NATURAL JOIN cannot have ON or USING');
		const test = !constraint
			? ''
			: 'on' in constraint
				? ` ON ${formatSqliteExpr(constraint.on)}`
				: ` USING (${identifiers(constraint.using)})`;
		const join = kind === ',' ? ',' : ` ${natural ? 'NATURAL ' : ''}${kind === 'JOIN' ? '' : `${kind} `}JOIN`;
		tail.push(`${join} ${formatSqliteFrom(right)}${test}`);
		from = from.left;
	}
	const alias = from.alias ? ` AS ${formatSqliteIdentifier(from.alias)}` : '';
	switch (from.type) {
		case 'Relation': {
			const hint =
				from.indexedBy === false
					? ' NOT INDEXED'
					: from.indexedBy
						? ` INDEXED BY ${formatSqliteIdentifier(from.indexedBy)}`
						: '';
			tail.push(`${formatSqliteName(from.name)}${alias}${hint}`);
			break;
		}
		case 'TableFunction':
			tail.push(`${formatSqliteName(from.name)}(${exprs(from.args)})${alias}`);
			break;
		case 'Derived':
			tail.push(`(${formatSqliteQuery(from.query)})${alias}`);
			break;
		case 'JoinGroup':
			tail.push(`(${formatSqliteFrom(from.from)})${alias}`);
			break;
	}
	return tail.reverse().join('');
}

const parameterToken =
	/^(?:\?\d*|[:@$](?:::)*[\w$\u0080-\uFFFF]+(?:[\w$\u0080-\uFFFF]|::)*(?:\([^) \t\n\v\f\r\0]*\))?)$/;
type Fragment = string | { expr: SqliteExpr; min?: number };

/** Format an expression, adding parentheses as needed for SQLite's operator precedence. */
export function formatSqliteExpr(expr: SqliteExpr): string {
	const pending: Fragment[] = [{ expr }];
	const output: string[] = [];
	while (pending.length) {
		const piece = pending.pop()!;
		if (typeof piece === 'string') {
			output.push(piece);
		} else {
			const parts = expressionParts(piece.expr, piece.min ?? 0);
			for (let i = parts.length - 1; i >= 0; i--) pending.push(parts[i]!);
		}
	}
	return output.join('');
}

function expressionParts(expr: SqliteExpr, min: number): Fragment[] {
	const group = (precedence: number, parts: Fragment[]) => (min > precedence ? ['(', ...parts, ')'] : parts);
	switch (expr.type) {
		case 'Literal':
			switch (expr.kind) {
				case 'null':
					return ['NULL'];
				case 'string':
					return [quoteSqliteString(expr.value)];
				case 'blob':
					if (!/^(?:[\da-f]{2})*$/i.test(expr.value)) throw new TypeError('invalid SQLite blob literal');
					return [`X'${expr.value}'`];
				case 'number':
					if (!isSqliteNumber(expr.value)) throw new TypeError('invalid SQLite number');
					return [expr.value];
			}
			break;
		case 'Parameter':
			if (!parameterToken.test(expr.token)) throw new TypeError('invalid SQLite parameter');
			return [expr.token];
		case 'Keyword':
			return [expr.name];
		case 'Column':
			if (expr.name.length === 1 && expr.name[0].quote === "'") {
				throw new TypeError('single quoted column is a string literal');
			}
			requireQuotedDateKeyword(expr.name[0]);
			return [formatSqliteName(expr.name)];
		case 'Unary': {
			const level = expr.operator === 'NOT' ? p.not : p.unary;
			const negated = expr.expr.type === 'Unary' && expr.expr.operator === '-';
			const space = expr.operator === 'NOT' || (expr.operator === '-' && negated) ? ' ' : '';
			return group(level, [expr.operator + space, { expr: expr.expr, min: level }]);
		}
		case 'Binary': {
			if (!Object.hasOwn(sqliteBinaryPrecedence, expr.operator)) throw new TypeError('invalid SQLite binary operator');
			const level = sqliteBinaryPrecedence[expr.operator];
			return group(level, [
				{ expr: expr.left, min: level },
				` ${expr.operator} `,
				{ expr: expr.right, min: level + 1 },
			]);
		}
		case 'Collate':
			return group(p.collate, [{ expr: expr.expr, min: p.collate }, ` COLLATE ${formatSqliteIdentifier(expr.name)}`]);
		case 'IsNull':
			return group(p.compare, [{ expr: expr.expr, min: p.compare }, ` ${expr.operator}`]);
		case 'Between':
			return group(p.compare, [
				{ expr: expr.expr, min: p.compare },
				expr.not ? ' NOT BETWEEN ' : ' BETWEEN ',
				{ expr: expr.lower, min: p.compare + 1 },
				' AND ',
				{ expr: expr.upper, min: p.compare + 1 },
			]);
		case 'Pattern': {
			const parts: Fragment[] = [
				{ expr: expr.expr, min: p.compare },
				` ${expr.not ? 'NOT ' : ''}${expr.operator} `,
				{ expr: expr.pattern, min: p.compare + 1 },
			];
			if (expr.escape) parts.push(' ESCAPE ', { expr: expr.escape, min: p.compare + 1 });
			return group(p.compare, parts);
		}
		case 'In': {
			const { source } = expr;
			const sql =
				source.kind === 'query'
					? `(${formatSqliteQuery(source.query)})`
					: source.kind === 'list'
						? `(${exprs(source.items)})`
						: `${formatSqliteName(source.name)}${source.args ? `(${exprs(source.args)})` : ''}`;
			return group(p.compare, [{ expr: expr.expr, min: p.compare }, `${expr.not ? ' NOT' : ''} IN ${sql}`]);
		}
		case 'Cast':
			return ['CAST(', { expr: expr.expr }, expr.typeName ? ` AS ${formatSqliteTypeName(expr.typeName)})` : ' AS)'];
		case 'Case': {
			if (!expr.branches.length) throw new TypeError('SQLite CASE requires a WHEN branch');
			const parts: Fragment[] = ['CASE'];
			if (expr.expr) parts.push(' ', { expr: expr.expr });
			for (const { when, then } of expr.branches) parts.push(' WHEN ', { expr: when }, ' THEN ', { expr: then });
			if (expr.else) parts.push(' ELSE ', { expr: expr.else });
			parts.push(' END');
			return parts;
		}
		case 'Row':
			if (expr.items.length < 2) throw new TypeError('SQLite row expressions require at least two elements');
			return [`(${exprs(expr.items)})`];
		case 'Subquery':
			return [`(${formatSqliteQuery(expr.query)})`];
		case 'Exists':
			return [`EXISTS (${formatSqliteQuery(expr.query)})`];
		case 'Call': {
			if (expr.name.quote === "'" || (!expr.name.quote && asciiUpper(expr.name.name) === 'CAST')) {
				throw new TypeError('invalid SQLite function identifier');
			}
			requireQuotedDateKeyword(expr.name);
			const quantifier = expr.quantifier ? `${expr.quantifier} ` : '';
			const args = expr.args === '*' ? '*' : exprs(expr.args);
			const order = expr.orderBy ? ` ORDER BY ${ordered(expr.orderBy)}` : '';
			let text = `${formatSqliteIdentifier(expr.name)}(${quantifier}${args}${order})`;
			if (expr.filter) text += ` FILTER (WHERE ${formatSqliteExpr(expr.filter)})`;
			if (expr.over) {
				text += ` OVER ${'name' in expr.over ? formatSqliteIdentifier(expr.over.name) : formatWindow(expr.over.window)}`;
			}
			return [text];
		}
	}
	throw new TypeError('unknown SQLite expression node');
}

function formatWindow({ base, partitionBy, orderBy, frame }: SqliteWindow): string {
	const parts: string[] = [];
	if (base) parts.push(formatSqliteIdentifier(base));
	if (partitionBy) parts.push(`PARTITION BY ${exprs(partitionBy)}`);
	if (orderBy) parts.push(`ORDER BY ${ordered(orderBy)}`);
	if (frame) {
		const { unit, start, end, exclude } = frame;
		const bound = end ? `BETWEEN ${formatBound(start)} AND ${formatBound(end)}` : formatBound(start);
		parts.push(`${unit} ${bound}${exclude ? ` EXCLUDE ${exclude}` : ''}`);
	}
	return `(${parts.join(' ')})`;
}

function formatBound(bound: SqliteWindowBound): string {
	return typeof bound === 'string' ? bound : `${formatSqliteExpr(bound.expr)} ${bound.direction}`;
}

const exprs = (expressions: SqliteExpr[]) => expressions.map(formatSqliteExpr).join(', ');
const ordered = (ordering: SqliteOrdering[]) => ordering.map(formatSqliteOrderBy).join(', ');
const identifiers = (names: SqliteIdentifier[]) => names.map(formatSqliteIdentifier).join(', ');
