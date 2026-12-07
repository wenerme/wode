import { match } from 'ts-pattern';
import { parse } from './parser';
import type { Expr, KeywordCondition, LiteralValue, SearchExpr, Value } from './types';

const OP = { match: ':', eq: ':=', ne: ':!=', gt: ':>', lt: ':<', gte: ':>=', lte: ':<=', range: ':' } as const;
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;

// Binding strength; an operand that binds weaker than its parent needs parentheses.
const PRECEDENCE = { or: 1, and: 2, not: 3, atom: 4 } as const;

function precedence(e: Expr): number {
	if (e.type === 'logical') return PRECEDENCE[e.operator];
	if (e.type === 'not') return PRECEDENCE.not;
	return PRECEDENCE.atom;
}

/** Quote and escape a string for the search syntax. */
export function quoteSearchString(s: string): string {
	return `"${s.replace(/["\\\x00-\x1f\x7f]/g, (c) => {
		switch (c) {
			case '"':
				return '\\"';
			case '\\':
				return '\\\\';
			case '\n':
				return '\\n';
			case '\r':
				return '\\r';
			case '\t':
				return '\\t';
		}
		return `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`;
	})}"`;
}

/** A string may be written bare when it reads back as the same string value. */
function isBareString(s: string): boolean {
	// `[` / `(` would start an interval once a `)` follows (e.g. at the end of a group)
	if (!/^[^\s()"[]+$/.test(s) || s.startsWith('@') || s.startsWith('*') || s.includes('..') || s.includes('/*')) {
		return false;
	}
	try {
		const [expr] = parse(`f:${s}`);
		return expr?.type === 'compare' && expr.operator === 'match' && expr.value.value === s && !expr.value.format;
	} catch {
		return false;
	}
}

/**
 * Whether a keyword reads back as an AND / OR / NOT operand. Text that is not keyword syntax (such as
 * `"a"b`, which the parser keeps as a keyword) is only accepted as a list item.
 */
function isOperandKeyword(k: KeywordCondition): boolean {
	if (k.exact) return true;
	try {
		const [e] = parse(`x AND ${k.negative ? '-' : ''}${k.value}`);
		return (
			e?.type === 'logical' &&
			e.value[1]?.type === 'keyword' &&
			e.value[1].value === k.value &&
			!!e.value[1].negative === !!k.negative
		);
	} catch {
		return false;
	}
}

function isStandaloneKeyword(k: KeywordCondition): boolean {
	if (k.exact) return true;
	try {
		const [parsed] = parse(`${k.negative ? '-' : ''}${k.value}`);
		return parsed?.type === 'keyword' && parsed.value === k.value && !!parsed.negative === !!k.negative;
	} catch {
		return false;
	}
}

/** A range or interval end point; `,`, `[`, `]` and `*` separate or mark the bounds there. */
function formatBound(v: LiteralValue): string {
	if (
		typeof v.value === 'string' &&
		!v.format &&
		(/[,[\]]|^[*![><=]|^\*$/.test(v.value) || v.value.endsWith('.') || v.value.includes('..'))
	)
		return quoteSearchString(v.value);
	return formatValue(v);
}

function formatValue(v: Value): string {
	return match(v)
		.with({ type: 'range' }, ({ minimum, maximum, minimumExclusive, maximumExclusive }) => {
			if (minimumExclusive === undefined && maximumExclusive === undefined) {
				return `${minimum ? formatBound(minimum) : '*'}..${maximum ? formatBound(maximum) : '*'}`;
			}
			const min = minimum ? formatBound(minimum) : '';
			const max = maximum ? formatBound(maximum) : '';
			return `${minimumExclusive ? '(' : '['}${min},${max}${maximumExclusive ? ')' : ']'}`;
		})
		.with({ format: 'mention' }, ({ value }) => `@${value}`)
		.otherwise(({ value, format }) => {
			if (typeof value === 'number') {
				if (!Number.isFinite(value) || format) throw new Error('Number value is not safely formattable');
				return Object.is(value, -0) ? '-0' : String(value);
			}
			if (format === 'date' || format === 'date-time') {
				const datePattern =
					format === 'date'
						? /^\d{4}-\d{1,2}-\d{1,2}$/
						: /^\d{4}-\d{1,2}-\d{1,2}T\d{1,2}:\d{1,2}(?::\d{1,2})?(?:\.\d{1,9})?(?:Z|[+-](?:\d{1,2}:\d{1,2}|\d{4}))?$/;
				if (!datePattern.test(value)) throw new Error('Date value is not safely formattable');
				return value;
			}
			return isBareString(value) ? value : quoteSearchString(value);
		});
}

/**
 * Format a parsed search back to text. `parseSearch(formatSearch(e))` reads back the same expression;
 * parentheses are added where precedence (NOT > AND > OR) requires them.
 */
export function formatSearch(input: SearchExpr): string {
	const canonical = (value: unknown): unknown => {
		if (Array.isArray(value)) return value.map(canonical);
		if (value && typeof value === 'object') {
			if ((value as { type?: string }).type === 'comment')
				return { type: 'comment', value: (value as { value: string }).value };
			if ((value as { type?: string }).type === 'parentheses') return canonical((value as { value: unknown }).value);
			return Object.fromEntries(
				Object.entries(value as Record<string, unknown>)
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([key, child]) => [key, canonical(child)]),
			);
		}
		return value;
	};
	const closed = (e: Expr): boolean => {
		if (e.type === 'parentheses') return true;
		if (e.type === 'not') return closed(e.value);
		if (e.type === 'logical') return closed(e.value[e.value.length - 1]!);
		return false;
	};
	const exprs = (s: Expr[]): string =>
		s
			.map((e, i) => {
				const quoteOperatorWord =
					e.type === 'keyword' &&
					/^(AND|OR|NOT)$/.test(e.value) &&
					s[i + 1]?.type === 'parentheses' &&
					s[i - 1]?.type !== 'comment';
				const text = quoteOperatorWord ? `${e.negative ? '-' : ''}${quoteSearchString(e.value)}` : expr(e);
				if (i === 0) return text;
				const previous = s[i - 1]!;
				const noSpace = closed(previous) && e.type === 'keyword' && /^(AND|OR|NOT)$/.test(e.value);
				return `${noSpace ? '' : ' '}${text}`;
			})
			.join('');
	// wrap an operand that binds weaker than its parent, or a keyword that only parses as a list item
	const operand = (e: Expr, parent: number): string =>
		precedence(e) < parent || (e.type === 'keyword' && !isOperandKeyword(e))
			? expr({ type: 'parentheses', value: [e] })
			: expr(e);
	const expr = (s: Expr): string => {
		return match(s)
			.with({ type: 'keyword' }, ({ value, exact, negative }) => {
				if (!isStandaloneKeyword({ type: 'keyword', value, negative, exact }))
					throw new Error('Keyword is not safely formattable');
				return `${negative ? '-' : ''}${exact ? quoteSearchString(value) : value}`;
			})
			.with({ type: 'logical' }, (e) => {
				if (e.value.length < 2) throw new Error('Logical expressions require at least two operands');
				if (e.value.some((operand) => operand.type === 'comment'))
					throw new Error('Comments can not be logical operands');
				const p = PRECEDENCE[e.operator];
				// same-operator operands are associative: written without parentheses
				return e.value.map((v) => operand(v, p)).join(` ${e.operator.toUpperCase()} `);
			})
			.with({ type: 'not' }, ({ value }) => {
				if (value.type === 'comment') throw new Error('Comments can not be NOT operands');
				return `NOT ${operand(value, PRECEDENCE.not)}`;
			})
			.with({ type: 'compare' }, ({ field, operator, value, negative, mention }) => {
				if (!IDENT.test(field)) throw new Error('Search field is not a valid identifier');
				const rawValue = value as Value;
				if (mention) {
					if (
						operator !== 'match' ||
						rawValue.type !== 'literal' ||
						rawValue.format ||
						typeof rawValue.value !== 'string'
					) {
						throw new Error('Mention comparison requires a plain literal value');
					}
				}
				if (
					!mention &&
					rawValue.type === 'literal' &&
					rawValue.format === 'mention' &&
					operator !== 'eq' &&
					operator !== 'ne'
				) {
					throw new Error('Mention values require equality comparison');
				}
				if (
					!mention &&
					rawValue.type === 'literal' &&
					rawValue.format === 'mention' &&
					!/^[A-Za-z_][A-Za-z0-9_]*$/.test(rawValue.value)
				) {
					throw new Error('Mention value is not a valid identifier');
				}
				if (operator === 'range' && rawValue.type !== 'range')
					throw new Error('Range comparison requires a range value');
				if (operator !== 'range' && rawValue.type === 'range')
					throw new Error('Non-range comparison can not use a range value');
				const v = mention
					? quoteSearchString(String(rawValue.type === 'literal' ? rawValue.value : ''))
					: formatValue(rawValue);
				// `owner:@me` and `owner:=@me` both mean eq; write the usual form
				const op =
					rawValue.type === 'literal' && rawValue.format === 'mention' && operator === 'eq' ? ':' : OP[operator];
				return `${negative ? '-' : ''}${mention ? '@' : ''}${field}${op}${v}`;
			})
			.with({ type: 'comment' }, ({ value }) => {
				if (value.includes('*/')) throw new Error('Comment value is not safely formattable');
				if (value.trim() !== value) throw new Error('Comment value is not safely formattable');
				return value ? `/* ${value} */` : '/**/';
			})
			.with({ type: 'parentheses' }, ({ value }) => {
				if (value.length === 0) throw new Error('Empty search groups are not formattable');
				// a keyword ending in an unbalanced `(` would take the closing `)` as part of itself
				const last = value[value.length - 1];
				const open = last?.type === 'keyword' && !last.exact && last.value.includes('(');
				return `(${exprs(value)}${open ? ' ' : ''})`;
			})
			.exhaustive();
	};
	const text = exprs(input);
	const needsContextValidation = (items: Expr[]): boolean =>
		items.some((item, index) => {
			if (item.type === 'comment') return false;
			if (item.type === 'keyword')
				return (
					(!item.exact && !item.negative && (item.value.startsWith('/*') || item.value === '*/')) ||
					(!item.exact &&
						!item.negative &&
						/^(AND|OR|NOT)$/.test(item.value) &&
						(item.value === 'NOT' ? index === 0 : index > 0) &&
						items[index - 1]?.type !== 'parentheses')
				);
			if (item.type === 'parentheses') {
				if (item.value.length === 1 && item.value[0]?.type === 'keyword' && /^(AND|OR|NOT)$/.test(item.value[0].value))
					return false;
				return needsContextValidation(item.value);
			}
			if (item.type === 'logical') return needsContextValidation(item.value);
			if (item.type === 'not') return needsContextValidation([item.value]);
			return false;
		});
	if (needsContextValidation(input) && JSON.stringify(canonical(parse(text))) !== JSON.stringify(canonical(input))) {
		throw new Error('Search expression is not safely formattable');
	}
	return text;
}
