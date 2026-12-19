import { type Expr, formatQuery, parseQuery } from '@wener/miniquery/ast';
import { type AnyDocumentQuery, documentQueryToExpr, formatDocumentQuery } from '@wener/miniquery/doc';
import { compileDocumentPredicate, type DocumentEvalOptions } from '@wener/miniquery/doc/eval';
import { compilePredicate } from '@wener/miniquery/eval';
import { expect, test } from 'vitest';

function assertPaths(query: AnyDocumentQuery, row: object, expected: boolean, options?: DocumentEvalOptions) {
	const ast = documentQueryToExpr(query, options);
	const text = formatDocumentQuery(query, options).join(' AND ') || 'TRUE';
	// These fixtures deliberately exercise dynamic queries, not a typed row schema.
	expect(compileDocumentPredicate<any>(query, options)(row), text).toBe(expected);
	expect(compilePredicate(parseQuery(text), options)(row), text).toBe(expected);
	if (ast) expect(compilePredicate(parseQuery(formatQuery(ast)), options)(row), text).toBe(expected);
}

test.each<[string, AnyDocumentQuery, object, boolean]>([
	[
		'nested fields and ranges',
		{ status: 'active', profile: { age: { $gte: 18, $lt: 65 } } },
		{ status: 'active', profile: { age: 23 } },
		true,
	],
	[
		'nested and dotted keys read the same path',
		{ 'profile.age': 23, profile: { age: 23 } },
		{ profile: { age: 23 } },
		true,
	],
	[
		'named groups and metadata',
		{ $or: { adult: { 'profile.age': { $gte: 18 } }, disabled: { $$disable: true } }, $comment: 'ignored' },
		{ profile: { age: 4 } },
		false,
	],
	['not equal does not include null', { a: { $ne: 5 } }, { a: null }, false],
	['negation does not turn unknown into true', { $not: { a: 5 } }, {}, false],
	['an explicitly null value matches absent fields', { a: null }, {}, true],
	['exists means non-null, not own-property presence', { a: { $exists: true } }, { a: null }, false],
	['not exists also matches null', { a: { $exists: false } }, { a: null }, true],
	['a scalar array is shorthand for IN', { a: [1, 2] }, { a: 2 }, true],
	['IN explicitly includes null when requested', { a: { $in: [1, null] } }, {}, true],
	['NIN with null excludes null and missing', { a: { $nin: [1, null] } }, {}, false],
	['NIN with null matches other values', { a: { $nin: [1, null] } }, { a: 2 }, true],
	['empty IN', { a: { $in: [] } }, {}, false],
	['empty NIN', { a: { $nin: [] } }, {}, true],
	['array size and element containment', { tags: { $size: 2, $all: ['x', null] } }, { tags: [null, 'x'] }, true],
	['array paths do not traverse each element', { 'items.price': { $gt: 10 } }, { items: [{ price: 99 }] }, false],
	['like and not like', { a: { $like: 'x_', $nlike: 'xa' } }, { a: 'x🌱' }, true],
	['date literals are strings', { a: new Date('2026-01-01T00:00:00Z') }, { a: '2026-01-01T00:00:00.000Z' }, true],
	['empty query', {}, {}, true],
	['disabled query', { $$disable: true, a: 42 }, {}, true],
	['empty active OR member matches every row', { $or: [{}, { a: 1 }] }, {}, true],
	['empty active NOR member never matches', { $nor: [{}] }, {}, false],
])('%s through Doc Query and MiniQuery text', (_, query, row, expected) => {
	assertPaths(query, row, expected);
});

test('distinguishes Doc Query null membership from literal SQL-style IN', () => {
	const row = { a: null };
	expect(compileDocumentPredicate({ a: { $in: [1, null] } })(row)).toBe(true);
	expect(compilePredicate(parseQuery('a IN (1, NULL)'))(row)).toBe(false);
});

test('opts in to the same regex and function extension points', () => {
	const compileRegex: DocumentEvalOptions['compileRegex'] = (p) => {
		if (p !== '^x') throw new Error('pattern outside the test');
		return (value) => value.startsWith('x');
	};
	assertPaths({ a: /^x/ }, { a: 'xyz' }, true, { compileRegex });
	expect(() => compileDocumentPredicate({ a: /^x/ })).toThrow(/compileRegex/);
	const query = { $text: { $search: 'hello' } };
	const onSearch: DocumentEvalOptions['onSearch'] = (search) => ({
		type: 'func',
		name: 'search',
		args: [
			{ type: 'literal', value: search },
			{ type: 'ref', value: ['title'] },
		],
	});
	expect(() => compileDocumentPredicate(query)).toThrow(/onSearch/);
	expect(() => compileDocumentPredicate(query, { onSearch })).toThrow(/Unsupported MiniQuery function/);
	assertPaths(query, { title: 'say hello' }, true, {
		onSearch,
		functions: {
			search: (term, value) => typeof term === 'string' && typeof value === 'string' && value.includes(term),
		},
	});
});

test('does not silently accept a Doc Query that cannot be converted', () => {
	expect(() => compileDocumentPredicate({ _id: 1 })).toThrow(/Field can not be written/);
	expect(() => compileDocumentPredicate<any>({ a: { $elemMatch: { b: 1 } } } as AnyDocumentQuery)).toThrow(
		/Unsupported operator/,
	);
	expect(() => compileDocumentPredicate(Object.create({ $$disable: true }))).toThrow(/expected an object/);
	expect(compileDocumentPredicate(null)({ x: 1 })).toBe(true);
});

test('compiles a search AST directly, without weakening the text-facing API', () => {
	const query = { $text: { $search: 'example' } };
	const onSearch = (): Expr => ({
		type: 'compare',
		op: '=',
		left: { type: 'unary', op: '-', expr: { type: 'literal', value: 1 } },
		right: { type: 'literal', value: -1 },
	});
	expect(compileDocumentPredicate(query, { onSearch })({})).toBe(true);
	expect(() => documentQueryToExpr(query, { onSearch })).toThrow(/Unary operator - is not supported/);
	expect(() => formatDocumentQuery(query, { onSearch })).toThrow(/Unary operator - is not supported/);
	expect(() => compileDocumentPredicate(query, { onSearch: () => ({ type: 'logic', op: 'AND', exprs: [] }) })).toThrow(
		/at least two expressions/,
	);
});

test('generated Doc predicates and rendered MiniQuery agree with an independent nullable reference', () => {
	type Row = { a?: number | null };
	type Truth = boolean | null;
	type Example = [AnyDocumentQuery, (row: Row) => Truth];
	const examples: Example[] = [
		[{ a: 1 }, (row) => (row.a == null ? null : row.a === 1)],
		[{ a: { $gt: 0 } }, (row) => (row.a == null ? null : row.a > 0)],
		[{ a: { $ne: 2 } }, (row) => (row.a == null ? null : row.a !== 2)],
		[{ a: { $in: [1, null] } }, (row) => row.a == null || row.a === 1],
		[{ a: { $nin: [1, null] } }, (row) => row.a != null && row.a !== 1],
		[{ a: { $exists: true } }, (row) => row.a != null],
	];
	const and: Record<string, Truth> = {
		'true:true': true,
		'true:null': null,
		'true:false': false,
		'null:true': null,
		'null:null': null,
		'null:false': false,
		'false:true': false,
		'false:null': false,
		'false:false': false,
	};
	const not = (value: Truth) => (value === null ? null : !value);
	let seed = 0x9e3779b9;
	const pick = (count: number) => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return (seed >>> 16) % count;
	};
	function build(depth: number): Example {
		const op = depth ? pick(4) : 0;
		if (op === 0) return examples[pick(examples.length)];
		const [a, checkA] = build(depth - 1);
		if (op === 1) return [{ $not: a }, (row) => not(checkA(row))];
		const [b, checkB] = build(depth - 1);
		return op === 2
			? [{ $and: [a, b] }, (row) => and[`${checkA(row)}:${checkB(row)}`]]
			: [{ $nor: [a, b] }, (row) => and[`${not(checkA(row))}:${not(checkB(row))}`]];
	}
	for (let i = 0; i < 300; i++) {
		const [query, check] = build(4);
		const matchDoc = compileDocumentPredicate<any>(query);
		const text = formatDocumentQuery(query).join(' AND ');
		const matchMini = compilePredicate(parseQuery(text));
		for (const row of [{}, { a: null }, { a: -1 }, { a: 0 }, { a: 1 }, { a: 2 }]) {
			const expected = check(row) === true;
			expect(matchDoc(row), text).toBe(expected);
			expect(matchMini(row), text).toBe(expected);
		}
	}
});
