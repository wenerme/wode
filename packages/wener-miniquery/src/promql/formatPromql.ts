import { PromqlMatcherOperator, PromqlRangeExtension } from './ast/const';
import type { PromqlExpr, PromqlMatrixSelector, PromqlTimeModifiers, PromqlVectorSelector } from './ast/types';
import { quotePromqlString } from './string';
import {
	aggregationOperators,
	binaryModifierError,
	binaryPrecedence,
	isBareGroupingLabel,
	isBareLabelName,
	isCallName,
	isTimeQuantity,
	readQuantity,
	selectorError,
	stabilizeHex,
} from './syntax';

const unaryPrecedence = 6;
const postfixPrecedence = 8;
type Fragment = string | { expr: PromqlExpr; minPrecedence?: number };

/** Format an AST with the parentheses needed to preserve associativity and precedence. */
export function formatPromql(expr: PromqlExpr): string {
	// Long left-associative chains are shallow syntax but produce deeply nested ASTs.
	const pending: (Fragment | { leave: PromqlExpr })[] = [{ expr }];
	const path = new WeakSet<PromqlExpr>();
	const text: string[] = [];
	while (pending.length) {
		const part = pending.pop()!;
		if (typeof part === 'string') {
			text.push(part);
		} else if ('leave' in part) {
			path.delete(part.leave);
		} else {
			if (path.has(part.expr)) throw new TypeError('cyclic PromQL expression');
			const parts = fragments(part.expr, part.minPrecedence ?? 0);
			path.add(part.expr);
			pending.push({ leave: part.expr });
			for (let i = parts.length - 1; i >= 0; i--) pending.push(parts[i]!);
		}
	}
	return text.join('');
}

function fragments(expr: PromqlExpr, minPrecedence: number): Fragment[] {
	switch (expr.type) {
		case 'NumberLiteral':
			if (readQuantity(expr.value) === undefined || stabilizeHex(expr.value) !== expr.value) {
				throw new TypeError('invalid or non-canonical PromQL number or duration');
			}
			return [expr.value];
		case 'StringLiteral':
			return [quotePromqlString(expr.value)];
		case 'VectorSelector':
		case 'MatrixSelector':
			return [formatSelector(expr)];
		case 'Subquery': {
			const step = expr.step === undefined ? '' : timeQuantity(expr.step, 'range');
			return [
				{ expr: expr.expr, minPrecedence: postfixPrecedence },
				`[${timeQuantity(expr.range, 'range')}:${step}]${timeModifiers(expr)}`,
			];
		}
		case 'Call':
			if (!isCallName(expr.name)) throw new TypeError('invalid PromQL function name');
			return argsFragments(expr.name, expr.args);
		case 'Aggregate': {
			if (!aggregationOperators.has(expr.operator)) throw new TypeError('invalid PromQL aggregation operator');
			if (expr.args.length === 0) throw new TypeError('PromQL aggregation requires at least one argument');
			const grouping = expr.grouping;
			if (!grouping) return argsFragments(expr.operator, expr.args);
			if (grouping.kind !== 'by' && grouping.kind !== 'without') throw new TypeError('invalid PromQL grouping');
			return argsFragments(`${expr.operator} ${grouping.kind}${formatLabels(grouping.labels)} `, expr.args);
		}
		case 'Unary': {
			if (expr.operator !== '+' && expr.operator !== '-') throw new TypeError('invalid PromQL unary operator');
			const parts: Fragment[] = [expr.operator, { expr: expr.expr, minPrecedence: unaryPrecedence }];
			return minPrecedence > unaryPrecedence ? ['(', ...parts, ')'] : parts;
		}
		case 'Binary': {
			if (!Object.hasOwn(binaryPrecedence, expr.operator)) throw new TypeError('invalid PromQL binary operator');
			const error = binaryModifierError(expr);
			if (error) throw new TypeError(error);
			const precedence = binaryPrecedence[expr.operator];
			const power = expr.operator === '^';
			let modifiers = expr.bool ? ' bool' : '';
			const matching = expr.matching;
			if (matching) {
				if (matching.kind !== 'on' && matching.kind !== 'ignoring') throw new TypeError('invalid PromQL matching');
				modifiers += ` ${matching.kind}${formatLabels(matching.labels)}`;
				if (matching.group) {
					const { kind, labels } = matching.group;
					if (kind !== 'group_left' && kind !== 'group_right') throw new TypeError('invalid PromQL matching group');
					modifiers += ` ${kind}${formatLabels(labels)}`;
				}
			}
			const parts: Fragment[] = [
				{ expr: expr.left, minPrecedence: power ? precedence + 1 : precedence },
				` ${expr.operator}${modifiers} `,
				{ expr: expr.right, minPrecedence: power ? unaryPrecedence : precedence + 1 },
			];
			return minPrecedence > precedence ? ['(', ...parts, ')'] : parts;
		}
	}
	expr satisfies never;
	throw new TypeError('unknown PromQL expression node');
}

function argsFragments(prefix: string, args: PromqlExpr[]): Fragment[] {
	const parts: Fragment[] = [`${prefix}(`];
	for (let i = 0; i < args.length; i++) {
		if (i > 0) parts.push(', ');
		parts.push({ expr: args[i]! });
	}
	parts.push(')');
	return parts;
}

function formatLabels(labels: string[]): string {
	const names = labels.map((label) => {
		if (!label) throw new TypeError('empty PromQL grouping label');
		return isBareGroupingLabel(label) ? label : quotePromqlString(label);
	});
	return `(${names.join(', ')})`;
}

function formatSelector(node: PromqlVectorSelector | PromqlMatrixSelector): string {
	const error = selectorError(node);
	if (error) throw new TypeError(error);
	let text = node.metric ?? '';
	if (node.matchers.length || node.metric === undefined) {
		const matchers = node.matchers.map(({ name, operator, value }) => {
			if (!Object.values(PromqlMatcherOperator).includes(operator)) {
				throw new TypeError('invalid PromQL matcher operator');
			}
			return `${isBareLabelName(name) ? name : quotePromqlString(name)}${operator}${quotePromqlString(value)}`;
		});
		text += `{${matchers.join(', ')}}`;
	}
	if (node.type === 'MatrixSelector') text += `[${timeQuantity(node.range, 'range')}]`;
	if (node.extension !== undefined) {
		if (!Object.values(PromqlRangeExtension).includes(node.extension)) {
			throw new TypeError('invalid PromQL range extension');
		}
		text += ` ${node.extension}`;
	}
	return text + timeModifiers(node);
}

function timeQuantity(token: string, kind: 'range' | 'offset' | 'timestamp'): string {
	const quantity = token.replace(/^[+-]/, '');
	if (!isTimeQuantity(token, kind) || stabilizeHex(quantity) !== quantity) {
		throw new TypeError(`invalid or non-canonical PromQL ${kind} quantity`);
	}
	return token;
}

function timeModifiers({ at, offset }: PromqlTimeModifiers): string {
	let text = '';
	if (at) {
		switch (at.kind) {
			case 'start':
			case 'end':
				text += ` @ ${at.kind}()`;
				break;
			case 'timestamp':
				text += ` @ ${timeQuantity(at.value, 'timestamp')}`;
				break;
			default:
				throw new TypeError('invalid PromQL @ modifier');
		}
	}
	if (offset !== undefined) text += ` offset ${timeQuantity(offset, 'offset')}`;
	return text;
}
