import { DatabaseSync } from 'node:sqlite';
import { type Expr, parseQuery } from '@wener/miniquery/ast';
import { compileExpression, compilePredicate, type EvalFunction } from '@wener/miniquery/eval';
import { expect, test, vi } from 'vitest';

function evaluate(sql: string, row = {}): unknown {
	return compileExpression(parseQuery(sql))(row);
}

test.each([
	['NULL AND FALSE', false],
	['NULL AND TRUE', null],
	['NULL OR FALSE', null],
	['NULL OR TRUE', true],
	['NOT NULL', null],
	['NULL = NULL', null],
	['missing IS NULL', true],
	['missing IS NOT TRUE', true],
	['1 IS TRUE', false],
	['1 = "1"', false],
	['2 NOT BETWEEN NULL AND 1', true],
	['2 NOT BETWEEN NULL AND 3', null],
	['NULL IN ()', false],
	['NULL NOT IN ()', true],
	['2 IN (1, NULL)', null],
	['1 IN (NULL, 1)', true],
	['2 NOT IN (1, NULL)', null],
	['missing + 2', null],
	['2 + 3 * 4 - 6 / 3 + 5 % 3', 14],
	['CASE missing WHEN NULL THEN 1 ELSE 2 END', 2],
	['CASE WHEN missing > 1 THEN 1 WHEN TRUE THEN 2 END', 2],
	['CASE WHEN FALSE THEN 1 END', null],
])('evaluates %s without JavaScript truthiness', (sql, expected) => {
	expect(evaluate(sql)).toBe(expected);
});

test('matches only TRUE; null is distinct from false and non-boolean values are not predicates', () => {
	const matches = compilePredicate(parseQuery('NOT (a = 5)'));
	expect([{ a: 5 }, {}, { a: null }, { a: 1 }].filter(matches)).toEqual([{ a: 1 }]);
	expect(() => compilePredicate(parseQuery('a'))({ a: 1 })).toThrow(/boolean or NULL/);
	expect(() => evaluate('a < 5', { a: '4' })).toThrow(/ordering requires/);
	expect(() => evaluate('a + 1', { a: '4' })).toThrow(/finite numbers/);
	expect(() => evaluate('1 / 0')).toThrow(/finite numbers/);
});

test('reads own fields only, without traversing arrays or splitting stored path segments', () => {
	const row = Object.assign(Object.create({ inherited: 1 }), {
		child: Object.assign(Object.create({ inherited: 2 }), { value: 3 }),
		list: [{ value: 4 }],
		'child.value': 5,
	});
	expect(evaluate('inherited IS NULL AND child.inherited IS NULL', row)).toBe(true);
	expect(evaluate('child.value = 3 AND list.value IS NULL AND list.length IS NULL', row)).toBe(true);
	expect(compileExpression({ type: 'ref', value: ['child.value'] })(row)).toBe(5);
	expect(evaluate('a IS NULL', { a: undefined })).toBe(true);
});

test('supports dynamic lists and a large prepared constant list with the same NULL logic', () => {
	const large = Array.from({ length: 32 }, (_, i) => i).join(', ');
	expect(evaluate(`a NOT IN (${large}, NULL)`, { a: 40 })).toBeNull();
	expect(evaluate(`a IN (${large}, NULL)`, { a: 20 })).toBe(true);
	expect(evaluate('a IN (b, 2)', { a: 2 })).toBe(true);
	expect(evaluate('a IN (b, 2)', { a: 3 })).toBeNull();
	expect(evaluate('a NOT IN (b, 2)', { a: 3, b: 1 })).toBe(true);
	const expr = parseQuery('a IN (1, 2)');
	const matches = compilePredicate(expr);
	if (expr.type !== 'compare' || expr.left.type !== 'ref' || expr.right.type !== 'list') throw new Error('expected IN');
	expr.left.value[0] = 'b';
	expr.right.items[0] = { type: 'literal', value: 5 };
	expect(matches({ a: 1, b: 5 })).toBe(true);
	expect(matches({ a: 5, b: 1 })).toBe(false);
});

test('registers only explicit functions, resolves names once, and short-circuits calls', () => {
	const check = vi.fn((value: unknown) => value === null);
	const replacement = vi.fn(() => false);
	const functions: Record<string, EvalFunction> = { check };
	const match = compilePredicate(parseQuery('enabled OR CHECK(missing)'), { functions });
	functions.check = replacement;
	expect(match({ enabled: true })).toBe(true);
	expect(check).not.toHaveBeenCalled();
	expect(match({ enabled: false, CHECK: functions.check })).toBe(true);
	expect(check).toHaveBeenCalledExactlyOnceWith(null);
	expect(replacement).not.toHaveBeenCalled();
	expect(() => compilePredicate(parseQuery('TRUE OR check(1)'))).toThrow(/Unsupported MiniQuery function: check/);
	expect(() =>
		compilePredicate(parseQuery('constructor()'), { functions: Object.create({ constructor: check }) }),
	).toThrow(/Unsupported MiniQuery function: constructor/);
	expect(() => compilePredicate(parseQuery('CHECK(1)'), { functions: { check, CHECK: check } })).toThrow(/Duplicate/);
	expect(() => compileExpression(parseQuery('length()'))).toThrow(/exactly one argument/);
});

test('handles containment and length on flat arrays and string code points', () => {
	const injected = vi.fn(() => true);
	const tags = Object.assign(
		Array.from({ length: 18 }, (_, i) => i),
		{ includes: injected },
	);
	expect(evaluate('tags @> [0, 17, 0] AND length(tags) = 18 AND [1, 2] <@ tags', { tags })).toBe(true);
	expect(evaluate('tags @> [0, 90]', { tags })).toBe(false);
	expect(evaluate('tags @> [2]', { tags })).toBe(true);
	expect(evaluate('tags @> [null]', { tags: [null] })).toBe(true);
	expect(evaluate('tags @> []', { tags: [] })).toBe(true);
	expect(evaluate('tags @> []')).toBeNull();
	expect(evaluate('LENGTH("🌱x")')).toBe(2);
	expect(() => evaluate('tags @> []', { tags: [[]] })).toThrow(/scalar/);
	expect(() => evaluate('tags <@ [1]', { tags: '1' })).toThrow(/arrays of scalars/);
	expect(injected).not.toHaveBeenCalled();
});

test.each([
	['a%', 'a\n', true],
	['a%', 'A', false],
	['a_', 'a🌱', true],
	['%a_b%', '\naxby', true],
	['a%%ab', 'aabaaab', true],
	['%a%b', 'aaba', false],
	['a\\_', 'a\\z', true],
	['%', '', true],
	['', '', true],
	['a_', 'a', false],
])('matches LIKE pattern %s on %s', (pattern, value, expected) => {
	expect(evaluate(`a LIKE "${pattern}"`, { a: value })).toBe(expected);
	expect(evaluate(`a NOT LIKE "${pattern}"`, { a: value })).toBe(!expected);
	if (pattern === '%') expect(evaluate('a NOT LIKE "%"')).toBeNull();
});

test('regex is opt-in and literal patterns are prepared once', () => {
	const expr = parseQuery('a ~ "^x"');
	expect(() => compilePredicate(expr)).toThrow(/requires the compileRegex option/);
	const match = vi.fn((value: string) => value.startsWith('x'));
	const compileRegex = vi.fn(() => match);
	const evaluate = compileExpression(expr, { compileRegex });
	expect(evaluate({ a: 'xy' })).toBe(true);
	expect(evaluate({ a: 'yx' })).toBe(false);
	expect(evaluate({})).toBeNull();
	expect(compileRegex).toHaveBeenCalledExactlyOnceWith('^x');
	expect(match.mock.calls).toEqual([['xy'], ['yx']]);
	expect(() => compilePredicate(parseQuery('a ~ b'), { compileRegex })).toThrow(/requires a literal string pattern/);
	const notSupported: Expr = {
		type: 'compare',
		op: 'ILIKE',
		left: { type: 'ref', value: ['a'] },
		right: { type: 'literal', value: 'x' },
	};
	expect(() => compilePredicate(notSupported)).toThrow(/Unsupported MiniQuery comparison operator: ILIKE/);
});

test('agrees with SQLite on generated portable predicates including SQL unknown', () => {
	const db = new DatabaseSync(':memory:');
	try {
		let seed = 0xf1293d86;
		const pick = (size: number) => {
			seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
			return (seed >>> 16) % size;
		};
		const atoms = [
			'x = y',
			'y != 2',
			'x IS NULL',
			'y IS NOT NULL',
			'x < y',
			'x IN (1, NULL, y)',
			'y NOT IN ()',
			'x BETWEEN y AND 5',
			'y NOT BETWEEN NULL AND x',
			'x NOT IN (y, 2, 3)',
			'NULL',
			'TRUE',
			'FALSE',
		];
		function generate(depth: number): string {
			const op = depth ? pick(4) : 0;
			if (op === 0) return atoms[pick(atoms.length)];
			if (op === 1) return `NOT (${generate(depth - 1)})`;
			return `(${generate(depth - 1)}) ${op === 2 ? 'AND' : 'OR'} (${generate(depth - 1)})`;
		}
		const values = [null, -1, 0, 1, 2, 5];
		for (let i = 0; i < 150; i++) {
			const sql = generate(3);
			const ast = parseQuery(sql);
			const evaluate = compileExpression(ast);
			const matches = compilePredicate(ast);
			const stmt = db.prepare(`SELECT (${sql}) AS result FROM (SELECT ? AS x, ? AS y)`);
			for (const x of values) {
				for (const y of values) {
					const { result } = stmt.get(x, y)!;
					expect(evaluate({ x, y }), `${sql}; x=${x}; y=${y}`).toBe(result === null ? null : result === 1);
					expect(matches({ x, y })).toBe(result === 1);
				}
			}
		}
	} finally {
		db.close();
	}
});
