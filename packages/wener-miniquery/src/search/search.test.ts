import { describe, expect, test } from 'vitest';
import { formatSearch, optimizeSearchExpr, parseSearch } from './index';
import { parse } from './parser';
import type { Expr, SearchExpr } from './types';

const kw = (value: string, extra: Partial<Expr> = {}): Expr => ({ type: 'keyword', value, ...extra }) as Expr;
const cmp = (field: string, operator: string, value: unknown, extra: object = {}): Expr =>
	({ type: 'compare', field, operator, value, ...extra }) as Expr;
const lit = (value: string | number, format?: string) =>
	format ? { type: 'literal', format, value } : { type: 'literal', value };

describe('parseSearch', () => {
	test.each<[string | null | undefined, SearchExpr]>([
		[null, []],
		[undefined, []],
		['', []],
		['   ', []],
		['hello world', [kw('hello'), kw('world')]],
		['a-b', [kw('a-b')]],
		['-a', [kw('a', { negative: true })]],
		['"Hello world"', [kw('Hello world', { exact: true })]],
		['-"Hello"', [kw('Hello', { exact: true, negative: true })]],
		['"say \\"hi\\" \\\\ \\u0041"', [kw('say "hi" \\ A', { exact: true })]],
		['"line\nbreak"', [kw('line\nbreak', { exact: true })]],
		['/*Hi*/ hello -world', [{ type: 'comment', value: 'Hi' }, kw('hello'), kw('world', { negative: true })]],
		['/* a*b */x', [{ type: 'comment', value: 'a*b' }, kw('x')]],
		['f(x) g(a)b', [kw('f(x)'), kw('g(a)b')]],
	])('keywords and comments: %j', (input, expected) => {
		expect(parseSearch(input)).toEqual(expected);
	});

	test.each<[string, Expr]>([
		['is:ok', cmp('is', 'match', lit('ok'))],
		['-is:ok', cmp('is', 'match', lit('ok'), { negative: true })],
		['a:=1', cmp('a', 'eq', lit(1))],
		['a:!=1', cmp('a', 'ne', lit(1))],
		['a:>1', cmp('a', 'gt', lit(1))],
		// longest operator first: `:>=` used to fall back to a keyword
		['a:>=1', cmp('a', 'gte', lit(1))],
		['a:<1', cmp('a', 'lt', lit(1))],
		['a:<=1', cmp('a', 'lte', lit(1))],
		['a:-1.5', cmp('a', 'match', lit(-1.5))],
		['a:1e3', cmp('a', 'match', lit(1000))],
		['x:1e999', cmp('x', 'match', lit('1e999'))],
		['size:>=1..2', cmp('size', 'gte', lit('1..2'))],
		['owner.name:bob', cmp('owner.name', 'match', lit('bob'))],
		['tag:foo-bar', cmp('tag', 'match', lit('foo-bar'))],
		['version:1.2.3', cmp('version', 'match', lit('1.2.3'))],
		['email:a@b.com', cmp('email', 'match', lit('a@b.com'))],
		['id:_x', cmp('id', 'match', lit('_x'))],
		['list:a,b', cmp('list', 'match', lit('a,b'))],
		['fn:f(x)', cmp('fn', 'match', lit('f(x)'))],
		['a:true', cmp('a', 'match', lit('true'))],
		['a:"123"', cmp('a', 'match', lit('123'))],
		['a:""', cmp('a', 'match', lit(''))],
		['a:"x y"', cmp('a', 'match', lit('x y'))],
		['d:2024-01-01', cmp('d', 'match', lit('2024-01-01', 'date'))],
		['d:>2019-09-12T12:20:30.123+08:00', cmp('d', 'gt', lit('2019-09-12T12:20:30.123+08:00', 'date-time'))],
		['d:2024-01-01T10:00-08:00', cmp('d', 'match', lit('2024-01-01T10:00-08:00', 'date-time'))],
		['owner:@me', cmp('owner', 'eq', lit('me', 'mention'))],
		['owner:!=@me', cmp('owner', 'ne', lit('me', 'mention'))],
		['email:@x.com', cmp('email', 'match', lit('@x.com'))],
		['@AI:"Where is my car"', cmp('AI', 'match', lit('Where is my car'), { mention: true })],
		['-@AI:"x"', cmp('AI', 'match', lit('x'), { mention: true, negative: true })],
		// `+` is accepted and has no effect
		['+is:open', cmp('is', 'match', lit('open'))],
		// an open quote runs to the end of input
		['label:"bug fix', cmp('label', 'match', lit('bug fix'))],
	])('comparison: %s', (input, expected) => {
		expect(parseSearch(input)).toEqual([expected]);
	});

	test.each(['+8:00', '-08:5', '+8:5', '+0800'])('date-time offset %s survives formatting', (offset) => {
		const value = `2024-01-01T09:00:00${offset}`;
		const parsed = parseSearch(`created:>${value}`);
		expect(parsed).toEqual([cmp('created', 'gt', lit(value, 'date-time'))]);
		expect(parseSearch(formatSearch(parsed))).toEqual(parsed);
	});

	test.each<[string, object]>([
		['a:1..2', { type: 'range', minimum: lit(1), maximum: lit(2) }],
		['a:*..1', { type: 'range', maximum: lit(1) }],
		['a:1.5..*', { type: 'range', minimum: lit(1.5) }],
		[
			'd:2024-01-01..2024-02-01',
			{ type: 'range', minimum: lit('2024-01-01', 'date'), maximum: lit('2024-02-01', 'date') },
		],
		['a:[1, 2 )', { type: 'range', minimum: lit(1), maximum: lit(2), minimumExclusive: false, maximumExclusive: true }],
		['a:(,3]', { type: 'range', maximum: lit(3), minimumExclusive: true, maximumExclusive: false }],
		[
			'a:["a,b",z]',
			{ type: 'range', minimum: lit('a,b'), maximum: lit('z'), minimumExclusive: false, maximumExclusive: false },
		],
		['x:"1."..2', { type: 'range', minimum: lit('1.'), maximum: lit(2) }],
	])('range: %s', (input, value) => {
		expect(parseSearch(input)).toEqual([cmp(input.slice(0, input.indexOf(':')), 'range', value)]);
	});

	test.each<[string, SearchExpr]>([
		[
			'a OR b AND c',
			[
				{
					type: 'logical',
					operator: 'or',
					value: [kw('a'), { type: 'logical', operator: 'and', value: [kw('b'), kw('c')] }],
				},
			],
		],
		['NOT a', [{ type: 'not', value: kw('a') }]],
		['NOT(a)', [{ type: 'not', value: { type: 'parentheses', value: [kw('a')] } }]],
		['(a) AND b', [{ type: 'logical', operator: 'and', value: [{ type: 'parentheses', value: [kw('a')] }, kw('b')] }]],
		['(a)b', [{ type: 'parentheses', value: [kw('a')] }, kw('b')]],
		['a b OR c', [kw('a'), { type: 'logical', operator: 'or', value: [kw('b'), kw('c')] }]],
		// lower case words are keywords
		['a and b', [kw('a'), kw('and'), kw('b')]],
	])('logic: %s', (input, expected) => {
		expect(parseSearch(input)).toEqual(expected);
	});

	test.each<[string, SearchExpr]>([
		['(a b', [{ type: 'parentheses', value: [kw('a'), kw('b')] }]],
		['a) b', [kw('a'), kw('b')]],
		['() a ( ( ) )', [kw('a')]],
		['"open quote', [kw('open quote', { exact: true })]],
		['"a"b', [kw('"a"b')]],
		["+a ,b 'c'", [kw('+a'), kw(',b'), kw("'c'")]],
		['a OR', [kw('a'), kw('OR')]],
		['NOT', [kw('NOT')]],
		['a:', [kw('a:')]],
		['- a', [kw('-'), kw('a')]],
	])('never throws, keeps text as keywords: %j', (input, expected) => {
		expect(parseSearch(input)).toEqual(expected);
	});

	test('extreme nesting falls back to plain keywords', () => {
		const deep = `${'('.repeat(5000)}a${')'.repeat(5000)}`;
		expect(parseSearch(deep)).toEqual([kw(deep)]);
	});

	test.each(['a b c', 'ORANGE NOTE ANDROID', 'x1 y_2 é', "it's +1 a,b"])(
		'fast path matches the grammar: %s',
		(input) => {
			expect(parseSearch(input)).toEqual(parse(input));
		},
	);
	test('uses the grammar whitespace definition in the fast path', () => {
		expect(parseSearch('a\u00a0b')).toEqual([kw('a\u00a0b')]);
		expect(parseSearch('a\u00a0b x:1')).toEqual([kw('a\u00a0b'), cmp('x', 'match', lit(1))]);
	});
});

describe('formatSearch', () => {
	test.each([
		'a -b "exact phrase" -"x"',
		'a:ok a:=1 a:>1 a:<1 a:>=1 a:<=1 a:!=1 a:1..2 a:*..1 a:1..* a:[1,2] a:(1,2) a:[1,2) a:(1,2] a:(,3]',
		'NOT (A B) AND (a:ok AND size:>1)',
		'owner:@me owner:!=@me @AI:"Where is my car"',
		'a OR b AND NOT c',
		'(a OR b) AND c',
		'/* hint */ a',
		'tag:foo-bar version:1.2.3 d:2024-01-01T10:00:00-08:00',
		'a:["a,b",z] a:"*"..z a:[x,"]"]',
		'(x:"[a,b")',
	])('formats back to the same text: %s', (input) => {
		expect(formatSearch(parseSearch(input))).toBe(input);
	});

	test.each<[SearchExpr, string]>([
		[[cmp('a', 'match', lit('123'))], 'a:"123"'],
		[[cmp('a', 'match', lit(''))], 'a:""'],
		[[cmp('a', 'match', lit('say "hi"'))], 'a:"say \\"hi\\""'],
		[[cmp('a', 'match', lit('@me'))], 'a:"@me"'],
		[[cmp('a', 'match', lit('2024-01-01'))], 'a:"2024-01-01"'],
		[[kw('a\\b', { exact: true })], '"a\\\\b"'],
		// precedence: an operand that binds weaker is wrapped
		[[{ type: 'not', value: { type: 'logical', operator: 'or', value: [kw('a'), kw('b')] } }], 'NOT (a OR b)'],
		[
			[
				{
					type: 'logical',
					operator: 'and',
					value: [kw('c'), { type: 'logical', operator: 'or', value: [kw('a'), kw('b')] }],
				},
			],
			'c AND (a OR b)',
		],
		[[{ type: 'comment', value: '' }], '/**/'],
		[
			[
				{
					type: 'compare',
					field: 'f',
					operator: 'match',
					mention: true,
					value: { type: 'range', minimum: lit(1) },
				} as unknown as Expr,
			],
			'__throws__',
		],
		[
			[{ type: 'compare', field: 'f', operator: 'eq', mention: true, value: lit('x') } as unknown as Expr],
			'__throws__',
		],
		[
			[{ type: 'compare', field: 'f', operator: 'match', mention: true, value: lit(42) } as unknown as Expr],
			'__throws__',
		],
		[
			[{ type: 'compare', field: 'f', operator: 'match', value: lit('me', 'mention') } as unknown as Expr],
			'__throws__',
		],
		[
			[{ type: 'compare', field: 'f', operator: 'eq', value: lit('a OR b', 'mention') } as unknown as Expr],
			'__throws__',
		],
		[[{ type: 'keyword', value: '-archived' } as Expr], '__throws__'],
		[[{ type: 'parentheses', value: [{ type: 'keyword', value: 'x OR y' }] } as Expr], '__throws__'],
	])('quotes and parenthesizes where needed: %s', (expr, text) => {
		if (text === '__throws__') expect(() => formatSearch(expr)).toThrow();
		else expect(formatSearch(expr)).toBe(text);
		if (text !== '__throws__')
			expect(parseSearch(text)).toEqual(
				expr.map((e) => (e.type === 'logical' || e.type === 'not' ? expect.anything() : e)),
			);
	});

	test('rejects expressions whose surrounding list changes their parse', () => {
		const comments = [...(parseSearch('/*') as SearchExpr), ...parseSearch('is:open /* note */')];
		expect(() => formatSearch(comments)).toThrow();
	});

	test('keeps glob-like keywords after optimization', () => {
		const input = 'NOT (draft OR archived) src/*.ts';
		expect(formatSearch(optimizeSearchExpr(parseSearch(input)))).toBe(input);
	});

	test('keeps negative operator-looking keywords', () => {
		const input = 'NOT (a OR b) x -OR';
		expect(formatSearch(optimizeSearchExpr(parseSearch(input)))).toBe(input);
	});

	test('preserves negative zero', () => {
		const [expr] = parseSearch('n:-0');
		expect(formatSearch([expr!])).toBe('n:-0');
	});
});

describe('optimizeSearchExpr', () => {
	test.each([
		['( a )', 'a'],
		['NOT a', '-a'],
		['NOT -a', 'a'],
		['NOT is:ok', '-is:ok'],
		['NOT -is:ok', 'is:ok'],
		['NOT is:=ok', 'is:!=ok'],
		['-a:>1', 'a:<=1'],
		['NOT (NOT -a)', '-a'],
		['x AND NOT y', 'x AND -y'],
		['a AND (b AND c)', 'a AND b AND c'],
		// grouping that changes the meaning is kept
		['NOT (a OR b)', 'NOT (a OR b)'],
		['c AND (a OR b)', 'c AND (a OR b)'],
		['a (OR) b', 'a (OR) b'],
		['(a /**/)OR b', '(a /**/)OR b'],
		['NOT (a)OR b', 'NOT (a)OR b'],
		['a NOT -OR b', 'a NOT -OR b'],
		['x AND (a)OR b', 'x AND (a)OR b'],
		['x AND NOT (a)OR b', 'x AND NOT (a)OR b'],
		['x OR y AND (a)OR b', 'x OR y AND (a)OR b'],
		['(a) /**/ OR b', '(a) /**/ OR b'],
		['a /**/ OR b', 'a /**/ OR b'],
		['/**/ a', 'a'],
		// `--a` negates the keyword `-a`; a plain `-a` can not be written, so NOT stays
		['NOT --a', 'NOT --a'],
	])('%s → %s', (input, expected) => {
		const ast = parseSearch(input);
		const before = structuredClone(ast);
		expect(formatSearch(optimizeSearchExpr(ast))).toBe(expected);
		expect(ast, 'input is not modified').toEqual(before);
	});
});

// Deterministic random inputs built from search syntax fragments.
function randomInputs(seed: number, count: number, pieces: string[]): string[] {
	const rand = (n: number) => {
		seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
		return (seed >>> 8) % n;
	};
	return Array.from({ length: count }, () =>
		Array.from({ length: 1 + rand(10) }, () => pieces[rand(pieces.length)]).join(''),
	);
}

// Known limits, excluded from the round-trip properties. Malformed input is kept as keywords, and some of it
// reads back differently once formatted: AND / OR / NOT kept as plain keywords (`a OR`), text around a
// dropped unmatched parenthesis (`x ) AND ( y`), and keywords holding a stray quote (`-"x y"z`).
const hasOperatorWord = (e: SearchExpr) =>
	/"type":"keyword","value":"(AND|OR|NOT)(?![A-Za-z0-9_])[^"]*"(?!,"exact")/.test(JSON.stringify(e));
const unbalanced = (input: string) => {
	let depth = 0;
	for (const c of input) {
		if (c === '(') depth++;
		else if (c === ')' && --depth < 0) return true;
	}
	return depth > 0;
};
// a keyword holding a stray `"` comes from an unclosed quote in the middle of the input
const strayQuote = (e: SearchExpr) => /"type":"keyword","value":"[^"]*\\"/.test(JSON.stringify(e));
const unsafeKeyword = (e: SearchExpr): boolean =>
	e.some((x) =>
		x.type === 'keyword'
			? !x.exact && !x.negative && !/^(?:[A-Za-z0-9_@+\-.,]+|OR|AND|NOT)$/.test(x.value)
			: x.type === 'parentheses'
				? unsafeKeyword(x.value)
				: x.type === 'logical'
					? unsafeKeyword(x.value)
					: x.type === 'not'
						? unsafeKeyword([x.value])
						: false,
	);
const knownLimit = (input: string, ...exprs: SearchExpr[]) =>
	exprs.some((e) => hasOperatorWord(e) || strayQuote(e) || unsafeKeyword(e)) ||
	(unbalanced(input) && /AND|OR|NOT|"/.test(input));

describe('properties', () => {
	test('any input parses and formats back to the same expression', () => {
		const pieces = [
			'a',
			'b',
			'foo-bar',
			' ',
			' ',
			' ',
			'AND',
			'OR',
			'NOT',
			'(',
			')',
			'-',
			'+',
			'"',
			'\\',
			':',
			':=',
			':>=',
			':<',
			':!=',
			'@me',
			'@',
			'..',
			'*',
			'[',
			']',
			',',
			'1',
			'-2',
			'1.5',
			'2024-01-01',
			'T10:00',
			'/*',
			'*/',
			'is',
			'.',
			"'",
			'\t',
			'\n',
			'é',
			'"x y"',
			'"a,b"',
			'x:',
			'x:[',
			'+x:1',
		];
		for (const input of randomInputs(42, 3000, pieces)) {
			const ast = parseSearch(input);
			if (knownLimit(input, ast)) continue;
			expect(parseSearch(formatSearch(ast)), JSON.stringify(input)).toEqual(ast);
		}
	});

	// SQL-like three-valued logic: juxtaposition and groups are AND, an incomparable comparison is unknown
	// (null), only `true` matches. Comments, and groups left with only comments, add no condition.
	type B = boolean | null | undefined;
	type Doc = { words: Set<string>; x: number; y: string };
	const not3 = (v: B): B => (v === undefined ? undefined : v === null ? null : !v);
	const all = (vs: B[], or: boolean): B => {
		const known = vs.filter((v) => v !== undefined);
		if (!known.length) return undefined;
		if (known.includes(or)) return or;
		return known.includes(null) ? null : !or;
	};
	const evaluate = (e: Expr, d: Doc): B => {
		switch (e.type) {
			case 'comment':
				return undefined;
			case 'keyword':
				return d.words.has(e.value) !== !!e.negative;
			case 'parentheses':
				return all(
					e.value.map((v) => evaluate(v, d)),
					false,
				);
			case 'not':
				return not3(evaluate(e.value, d));
			case 'logical':
				return all(
					e.value.map((v) => evaluate(v, d)),
					e.operator === 'or',
				);
			case 'compare': {
				const v = e.value.type === 'literal' ? e.value.value : undefined;
				const actual = e.field === 'x' ? d.x : d.y;
				let r: B = null;
				if (e.operator === 'eq' || e.operator === 'match') r = actual === v;
				else if (e.operator === 'ne') r = actual !== v;
				else if (e.operator !== 'range' && typeof actual === typeof v) {
					r = { gt: actual > v!, gte: actual >= v!, lt: actual < v!, lte: actual <= v! }[e.operator];
				}
				return e.negative ? not3(r) : r;
			}
		}
	};
	const matches = (es: SearchExpr, d: Doc) => {
		const r = all(
			es.map((e) => evaluate(e, d)),
			false,
		);
		return r === undefined || r === true;
	};

	test('optimizing keeps the meaning, is idempotent and formats back', () => {
		const pieces = [
			'a',
			'b',
			'c',
			' ',
			' ',
			' ',
			' AND ',
			' OR ',
			'NOT ',
			'(',
			')',
			'-',
			'x:1',
			'x:>1',
			'x:>=2',
			'x:<1',
			'x:!=1',
			'x:=2',
			'y:@me',
			'"a"',
			'/*c*/',
			' ( ',
			' ) ',
		];
		const docs: Doc[] = [];
		for (const words of [[], ['a'], ['b'], ['a', 'b'], ['a', 'c'], ['a', 'b', 'c']]) {
			for (const x of [0, 1, 2, 3]) for (const y of ['me', 'you']) docs.push({ words: new Set(words), x, y });
		}
		for (const input of randomInputs(7, 3000, pieces)) {
			const ast = parseSearch(input);
			const opt = optimizeSearchExpr(ast);
			for (const d of docs) expect(matches(opt, d), `meaning: ${input}`).toBe(matches(ast, d));
			if (knownLimit(input, ast, opt)) continue;
			expect(optimizeSearchExpr(opt), `idempotent: ${input}`).toEqual(opt);
			let formatted: string;
			try {
				formatted = formatSearch(opt);
			} catch {
				continue;
			}
			expect(optimizeSearchExpr(parseSearch(formatted)), `formats back: ${input}`).toEqual(opt);
			for (const d of docs) expect(matches(opt, d), `meaning: ${input}`).toBe(matches(ast, d));
		}
	});

	test('well-formed random expressions keep their meaning when optimized', () => {
		let seed = 2024;
		const rand = (n: number) => {
			seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
			return (seed >>> 8) % n;
		};
		const atoms = [
			'a',
			'b',
			'c',
			'-a',
			'"b"',
			'x:1',
			'x:>1',
			'-x:>=2',
			'x:<1',
			'x:!=1',
			'x:=2',
			'y:@me',
			'y:!=@me',
			'-y:you',
		];
		const gen = (depth: number): string => {
			const pick = depth > 3 ? 0 : rand(7);
			const comment = rand(8) ? '' : '/*c*/ ';
			switch (pick) {
				case 1:
					return `NOT ${comment}${gen(depth + 1)}`;
				case 2:
					return `${gen(depth + 1)} AND ${gen(depth + 1)}`;
				case 3:
					return `${gen(depth + 1)} OR ${gen(depth + 1)}`;
				case 4:
					return `(${comment}${gen(depth + 1)} ${rand(2) ? gen(depth + 1) : ''})`;
				case 5:
					return `(${gen(depth + 1)})`;
				default:
					return atoms[rand(atoms.length)];
			}
		};
		const docs: Doc[] = [];
		for (const words of [[], ['a'], ['b'], ['a', 'b'], ['a', 'c'], ['a', 'b', 'c']]) {
			for (const x of [0, 1, 2, 3]) for (const y of ['me', 'you']) docs.push({ words: new Set(words), x, y });
		}
		for (let i = 0; i < 2000; i++) {
			const input = Array.from({ length: 1 + rand(3) }, () => gen(0)).join(' ');
			const ast = parseSearch(input);
			const opt = optimizeSearchExpr(ast);
			for (const d of docs) expect(matches(opt, d), `meaning: ${input}`).toBe(matches(ast, d));
			let beforeText: string;
			try {
				beforeText = formatSearch(ast);
			} catch {
				continue;
			}
			expect(parseSearch(beforeText), `round trip: ${input}`).toEqual(ast);
			let optimizedText: string;
			try {
				optimizedText = formatSearch(opt);
			} catch {
				continue;
			}
			expect(optimizeSearchExpr(parseSearch(optimizedText)), `formats back: ${input}`).toEqual(opt);
		}
	});
});
