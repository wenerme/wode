import type { BinaryExpr, CompareExpr, Expr, LiteralExpr } from '../ast/types';
import { compileLike } from './like';
import type { EvalFunction, EvalOptions, Predicate } from './types';
import { contains, equal, negate, numeric, order, type Scalar, scalar, truth } from './values';

type Read = (row: object) => unknown;

const arithmetic = {
	'+': (a, b) => a + b,
	'-': (a, b) => a - b,
	'*': (a, b) => a * b,
	'/': (a, b) => a / b,
	'%': (a, b) => a % b,
} satisfies Record<BinaryExpr['op'], (a: number, b: number) => number>;

/** Compile a MiniQuery expression once. Missing fields and unknown results are returned as null. */
export function compileExpression(expr: Expr, options: EvalOptions = {}): (row: object) => unknown {
	const functions = new Map<string, EvalFunction>();
	for (const [name, fn] of Object.entries(options.functions ?? {})) {
		const key = name.toUpperCase();
		if (key === 'LENGTH' || functions.has(key)) throw new TypeError(`Duplicate MiniQuery function: ${name}`);
		if (typeof fn !== 'function') throw new TypeError(`Invalid MiniQuery function: ${name}`);
		functions.set(key, fn);
	}

	return compile(expr);

	function compile(node: Expr): Read {
		if (!node || typeof node !== 'object') throw new TypeError('Expected a MiniQuery expression');
		switch (node.type) {
			case 'literal': {
				const value = scalar(node.value);
				return () => value;
			}
			case 'ref':
				return compileRef(node.value);
			case 'list': {
				const items = Array.from(node.items);
				if (items.every(isLiteral)) {
					const values = Object.freeze(items.map(({ value }) => scalar(value)));
					return () => values;
				}
				const terms = items.map(compile);
				return (row) => terms.map((read) => read(row));
			}
			case 'logic': {
				if (node.op !== 'AND' && node.op !== 'OR') throw unsupported('logic operator', node.op);
				if (node.exprs.length < 2) throw new TypeError(`${node.op} requires at least two expressions`);
				const terms = Array.from(node.exprs, compile);
				const stop = node.op === 'OR';
				return (row) => {
					let unknown = false;
					for (const read of terms) {
						const value = truth(read(row));
						if (value === stop) return stop;
						if (value === null) unknown = true;
					}
					return unknown ? null : !stop;
				};
			}
			case 'unary': {
				const read = compile(node.expr);
				const op = node.op;
				switch (op) {
					case '!':
					case 'NOT':
						return (row) => negate(truth(read(row)));
					case '+':
					case '-': {
						const negative = op === '-';
						return (row) => {
							const value = read(row);
							return value === null ? null : negative ? -numeric(value) : numeric(value);
						};
					}
					default:
						throw unsupported('unary operator', op);
				}
			}
			case 'binary': {
				const op = node.op;
				if (!Object.hasOwn(arithmetic, op)) throw unsupported('arithmetic operator', op);
				const calculate = arithmetic[op];
				return compare(node, (a, b) => (a === null || b === null ? null : numeric(calculate(numeric(a), numeric(b)))));
			}
			case 'compare':
				return compileCompare(node);
			case 'case': {
				const condition = node.condition == null ? undefined : compile(node.condition);
				if (node.cases.length === 0) throw new TypeError('CASE requires at least one WHEN clause');
				const cases = Array.from(node.cases, ({ when, then }) => ({ when: compile(when), then: compile(then) }));
				const fallback = node.else === undefined ? undefined : compile(node.else);
				return (row) => {
					const value = condition?.(row);
					for (const { when, then } of cases) {
						const test = when(row);
						if ((condition ? equal(value, test) : truth(test)) === true) return then(row);
					}
					return fallback ? fallback(row) : null;
				};
			}
			case 'func': {
				const name = node.name.toUpperCase();
				const args = Array.from(node.args, compile);
				if (name === 'LENGTH') {
					if (args.length !== 1) throw new TypeError('LENGTH requires exactly one argument');
					return (row) => length(args[0](row));
				}
				const fn = functions.get(name);
				if (!fn) throw unsupported('function', node.name);
				return (row) => fn(...args.map((read) => read(row))) ?? null;
			}
			default:
				throw unsupported('expression', (node as { type: string }).type);
		}
	}

	function compare(node: BinaryExpr | CompareExpr, run: (a: unknown, b: unknown) => unknown): Read {
		const left = compile(node.left);
		const right = compile(node.right);
		return (row) => run(left(row), right(row));
	}

	function ordered(node: CompareExpr, accept: (order: -1 | 0 | 1) => boolean): Read {
		return compare(node, (a, b) => {
			const result = order(a, b);
			return result === null ? null : accept(result);
		});
	}

	function compileCompare(node: CompareExpr): Read {
		switch (node.op) {
			case '=':
			case '==':
				return compare(node, equal);
			case '!=':
			case '<>':
				return compare(node, (a, b) => negate(equal(a, b)));
			case '>':
				return ordered(node, (v) => v > 0);
			case '>=':
				return ordered(node, (v) => v >= 0);
			case '<':
				return ordered(node, (v) => v < 0);
			case '<=':
				return ordered(node, (v) => v <= 0);
			case 'IS':
			case 'IS NOT': {
				const right = node.right;
				if (right.type !== 'literal' || (right.value !== null && typeof right.value !== 'boolean')) {
					throw new TypeError(`${node.op} requires NULL or a boolean literal`);
				}
				const read = compile(node.left);
				const value = right.value;
				const not = node.op === 'IS NOT';
				return (row) => (read(row) === value) !== not;
			}
			case 'IN':
			case 'NOT IN':
				return compileMembership(node);
			case 'BETWEEN':
			case 'NOT BETWEEN': {
				if (node.right.type !== 'list' || node.right.items.length !== 2) {
					throw new TypeError(`${node.op} requires exactly two bounds`);
				}
				const read = compile(node.left);
				const lower = compile(node.right.items[0]);
				const upper = compile(node.right.items[1]);
				const not = node.op === 'NOT BETWEEN';
				return (row) => {
					const value = read(row);
					const low = order(value, lower(row));
					if (low === -1) return not;
					const high = order(value, upper(row));
					if (high === 1) return not;
					return low === null || high === null ? null : !not;
				};
			}
			case 'LIKE':
			case 'NOT LIKE':
			case '~': {
				const op = node.op;
				if (node.right.type !== 'literal' || typeof node.right.value !== 'string') {
					throw new TypeError(`${op} requires a literal string pattern`);
				}
				const read = compile(node.left);
				const pattern = node.right.value;
				const not = op === 'NOT LIKE';
				const match = op === '~' ? options.compileRegex?.(pattern) : compileLike(pattern);
				if (typeof match !== 'function') throw new TypeError('MiniQuery ~ requires the compileRegex option');
				return (row) => {
					const value = read(row);
					if (value === null) return null;
					if (typeof value !== 'string') throw new TypeError(`${op} requires a string operand`);
					const matched = match(value);
					if (typeof matched !== 'boolean') throw new TypeError(`${op} matcher must return a boolean`);
					return matched !== not;
				};
			}
			case '@>':
				return compare(node, contains);
			case '<@':
				return compare(node, (a, b) => contains(b, a));
			default:
				throw unsupported('comparison operator', node.op);
		}
	}

	function compileMembership(node: CompareExpr): Read {
		if (node.right.type !== 'list') throw new TypeError(`${node.op} requires a list`);
		const left = compile(node.left);
		const items = Array.from(node.right.items);
		const not = node.op === 'NOT IN';
		if (!items.length) return () => not;
		if (items.every(isLiteral)) {
			const values = items.map(({ value }) => scalar(value));
			const hasNull = values.includes(null);
			const has = makeLookup(values);
			return (row) => {
				const value = scalar(left(row));
				return value === null ? null : has(value) ? !not : hasNull ? null : not;
			};
		}
		const reads = items.map(compile);
		return (row) => {
			const value = scalar(left(row));
			if (value === null) return null;
			let hasNull = false;
			for (const read of reads) {
				const item = scalar(read(row));
				if (item === value) return !not;
				if (item === null) hasNull = true;
			}
			return hasNull ? null : not;
		};
	}
}

/** Compile a filter. A false or unknown expression does not match. */
export function compilePredicate(expr: Expr, options?: EvalOptions): Predicate {
	const read = compileExpression(expr, options);
	return (row) => truth(read(row)) === true;
}

function isLiteral(expr: Expr): expr is LiteralExpr {
	return expr?.type === 'literal';
}

function makeLookup(values: Scalar[]): (value: Scalar) => boolean {
	if (values.length < 16) return (value) => values.includes(value);
	const set = new Set(values);
	return (value) => set.has(value);
}

function length(value: unknown): number | null {
	if (value === null) return null;
	if (Array.isArray(value)) return value.length;
	if (typeof value === 'string') {
		let count = 0;
		for (let i = 0; i < value.length; count++) i += value.codePointAt(i)! > 0xffff ? 2 : 1;
		return count;
	}
	throw new TypeError('LENGTH requires a string or array');
}

function own(data: object, key: string): unknown {
	return Object.hasOwn(data, key) ? ((data as Record<string, unknown>)[key] ?? null) : null;
}

function compileRef(path: string[]): Read {
	if (!Array.isArray(path)) throw new TypeError('Expected a MiniQuery field path');
	const keys = Array.from(path);
	if (!keys.length || !keys.every((key) => typeof key === 'string' && key.length > 0)) {
		throw new TypeError('MiniQuery field paths require non-empty string segments');
	}
	const first = keys[0];
	if (keys.length === 1) return (row) => own(row, first);
	return (row) => {
		let value: unknown = own(row, first);
		for (let i = 1; i < keys.length; i++) {
			if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
			value = own(value, keys[i]);
		}
		return value;
	};
}

function unsupported(what: string, name: string): TypeError {
	return new TypeError(`Unsupported MiniQuery ${what}: ${name}`);
}
