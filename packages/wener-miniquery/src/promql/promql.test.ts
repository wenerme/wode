import {
	formatPromql,
	type PromqlBinaryOperator,
	type PromqlExpr,
	type PromqlUnary,
	type PromqlVectorSelector,
	parsePromql,
	quotePromqlString,
	visitPromql,
} from '@wener/miniquery/promql';
import { expect, test } from 'vitest';
import { invalidPromql, validPromql } from '../../tests/promqlCases';

const number = (value: string): PromqlExpr => ({ type: 'NumberLiteral', value });
const vector = (metric: string): PromqlVectorSelector => ({ type: 'VectorSelector', metric, matchers: [] });
const binary = (operator: PromqlBinaryOperator, left: PromqlExpr, right: PromqlExpr): PromqlExpr => ({
	type: 'Binary',
	operator,
	left,
	right,
});

test.each(validPromql)('round trips %s', (source) => {
	const expr = parsePromql(source);
	const text = formatPromql(expr);
	expect(parsePromql(text)).toEqual(expr);
	expect(formatPromql(parsePromql(text))).toBe(text);
});

test.each(invalidPromql)('rejects %j', (source) => {
	let failure: unknown;
	try {
		parsePromql(source);
	} catch (error) {
		failure = error;
	}
	expect(failure).toMatchObject({ name: 'SyntaxError', location: { start: { offset: expect.any(Number) } } });
});

test('parses operator precedence independently of the formatter', () => {
	const a = vector('a');
	const b = vector('b');
	const c = vector('c');
	const d = vector('d');
	expect(parsePromql('a or b and c unless d')).toEqual(binary('or', a, binary('unless', binary('and', b, c), d)));
	expect(parsePromql('a < b + c atan2 d * 3')).toEqual(
		binary('<', a, binary('+', b, binary('*', binary('atan2', c, d), number('3')))),
	);
	expect(parsePromql('a </ b + c')).toEqual(binary('</', a, binary('+', b, c)));
	expect(parsePromql('a / b / c')).toEqual(binary('/', binary('/', a, b), c));
	expect(parsePromql('-2^3^4')).toEqual({
		type: 'Unary',
		operator: '-',
		expr: binary('^', number('2'), binary('^', number('3'), number('4'))),
	});
	expect(parsePromql('2^-3^4')).toEqual(
		binary('^', number('2'), {
			type: 'Unary',
			operator: '-',
			expr: binary('^', number('3'), number('4')),
		}),
	);
	const leftPower = binary('^', binary('^', number('2'), number('3')), number('4'));
	expect(formatPromql(leftPower)).toBe('(2 ^ 3) ^ 4');
	expect(parsePromql(formatPromql(leftPower))).toEqual(leftPower);
});

test('models vector matching and aggregation grouping without folding names', () => {
	expect(parsePromql('SUM(Requests) Without("pod.name", job) >= BoOl ON(job) GROUP_LEFT(zone) Limits')).toEqual({
		type: 'Binary',
		operator: '>=',
		left: {
			type: 'Aggregate',
			operator: 'sum',
			args: [vector('Requests')],
			grouping: { kind: 'without', labels: ['pod.name', 'job'] },
		},
		right: vector('Limits'),
		bool: true,
		matching: { kind: 'on', labels: ['job'], group: { kind: 'group_left', labels: ['zone'] } },
	});
	expect(parsePromql('sum by (job) (up)')).toEqual(parsePromql('sum(up) by(job)'));
	expect(formatPromql(parsePromql('up + on(job) GROUP_LEFT errors'))).toBe('up + on(job) group_left() errors');
});

test('keeps zero-argument calls and nonempty aggregates representable', () => {
	const call: PromqlExpr = { type: 'Call', name: 'time', args: [] };
	const aggregate: PromqlExpr = { type: 'Aggregate', operator: 'sum', args: [vector('up')] };
	expect(parsePromql('time()')).toEqual(call);
	expect(formatPromql(call)).toBe('time()');
	expect(parsePromql('sum(up)')).toEqual(aggregate);
	expect(formatPromql(aggregate)).toBe('sum(up)');
});

test('attaches time modifiers to the selector or subquery they follow', () => {
	const [offset, at] = ['offset -2m', '@ start()'];
	const selector = 'http_requests_total{method="GET",code!~"5.."}[5m]';
	const parsed = parsePromql(`${selector} ${offset} ${at}`);
	expect(parsed).toEqual({
		type: 'MatrixSelector',
		metric: 'http_requests_total',
		range: '5m',
		offset: '-2m',
		at: { kind: 'start' },
		matchers: [
			{ type: 'LabelMatcher', name: 'method', operator: '=', value: 'GET' },
			{ type: 'LabelMatcher', name: 'code', operator: '!~', value: '5..' },
		],
	});
	expect(parsePromql(`${selector} ${at} ${offset}`)).toEqual(parsed);
	expect(parsePromql('(foo offset 5m + bar)[1h:30s] @ - 123.25')).toEqual({
		type: 'Subquery',
		expr: binary('+', { ...vector('foo'), offset: '5m' }, vector('bar')),
		range: '1h',
		step: '30s',
		at: { kind: 'timestamp', value: '-123.25' },
	});
	expect(parsePromql('up[5m:]')).toEqual({ type: 'Subquery', expr: vector('up'), range: '5m' });
	expect(parsePromql('up smoothed[5m]')).toEqual({
		...vector('up'),
		type: 'MatrixSelector',
		range: '5m',
		extension: 'smoothed',
	});
});

test('decodes escaped bytes, Unicode code points, raw strings and quoted names', () => {
	expect(parsePromql(String.raw`{"温度🌡️", "标签.名"="caf\303\251/\xE6\x98\x9F\U0001f525"}`)).toEqual({
		type: 'VectorSelector',
		matchers: [
			{ type: 'LabelMatcher', name: '__name__', operator: '=', value: '温度🌡️' },
			{ type: 'LabelMatcher', name: '标签.名', operator: '=', value: 'café/星🔥' },
		],
	});
	const value = '\uFEFF\uFFFD\0\r\n\x07\t#\\\'"`🔥';
	expect(parsePromql(quotePromqlString(value))).toEqual({ type: 'StringLiteral', value });
	expect(parsePromql('`\nraw\\\"\r\n`')).toEqual({ type: 'StringLiteral', value: '\nraw\\\"\r\n' });
	expect(() => parsePromql(String.raw`"\xff"`)).toThrow(/UTF-8/);
	expect(() => quotePromqlString('\uD800')).toThrow(TypeError);
});

test('tracks UTF-16 source ranges and traverses with parents in source order', () => {
	const source = ' # comment\n sum (foo{job="😀"}[5s]) + bar -\n 2 ';
	const ast = parsePromql(source, { locations: true });
	const visited: string[][] = [];
	visitPromql(ast, (node, parent) => {
		expect(node.loc).toBeDefined();
		visited.push([node.type, source.slice(node.loc!.start, node.loc!.end), parent?.type ?? '']);
		return node.type === 'MatrixSelector';
	});
	expect(visited).toEqual([
		['Binary', 'sum (foo{job="😀"}[5s]) + bar -\n 2', ''],
		['Binary', 'sum (foo{job="😀"}[5s]) + bar', 'Binary'],
		['Aggregate', 'sum (foo{job="😀"}[5s])', 'Binary'],
		['MatrixSelector', 'foo{job="😀"}[5s]', 'Aggregate'],
		['VectorSelector', 'bar', 'Binary'],
		['NumberLiteral', '2', 'Binary'],
	]);
	visitPromql(ast, (node, parent) => {
		if (node.type === 'LabelMatcher') {
			expect(source.slice(node.loc!.start, node.loc!.end)).toBe('job="😀"');
			expect(parent?.type).toBe('MatrixSelector');
		}
	});
	expect(parsePromql(source)).not.toHaveProperty('loc');
});

test('formatter rejects unrepresentable hand-built values', () => {
	expect(() => formatPromql(number('1 or up'))).toThrow(TypeError);
	expect(() => formatPromql(vector('up or other'))).toThrow(TypeError);
	expect(() => formatPromql(vector('NaN'))).toThrow(TypeError);
	expect(() => formatPromql({ type: 'Call', name: 'sum', args: [vector('up')] })).toThrow(TypeError);
	expect(() => formatPromql({ type: 'Aggregate', operator: 'sum', args: [] })).toThrow(TypeError);
	expect(() =>
		formatPromql({ type: 'Aggregate', operator: 'sum', args: [], grouping: { kind: 'by', labels: ['job'] } }),
	).toThrow(TypeError);
	expect(() => formatPromql({ type: 'Subquery', expr: vector('up'), range: '1m', step: '0' })).toThrow(TypeError);
	expect(() => formatPromql({ type: 'MatrixSelector', metric: 'up', matchers: [], range: '5m] or foo[5m' })).toThrow(
		TypeError,
	);
});

test('formatter rejects cycles but permits shared subtrees', () => {
	const one = number('1');
	expect(formatPromql(binary('+', one, one))).toBe('1 + 1');
	const cyclic: PromqlUnary = { type: 'Unary', operator: '-', expr: one };
	cyclic.expr = cyclic;
	expect(() => formatPromql(cyclic)).toThrow(/cyclic PromQL expression/);
});

test('round trips generated binary tree shapes with mixed precedence and associativity', () => {
	let state = 0x976acf3;
	const next = (max: number) => {
		state = (Math.imul(1664525, state) + 1013904223) >>> 0;
		return (state >>> 8) % max;
	};
	// Generate ASTs first so the parser cannot constrain this to its default associativity.
	const ops = ['or', 'and', 'unless', '==', '</', '+', '-', '*', '/', '%', 'atan2', '^'] as const;
	function gen(depth: number): PromqlExpr {
		if (!depth || next(5) === 0) return next(2) === 0 ? vector(`metric_${next(4)}`) : number(String(next(9) + 1));
		if (next(4) === 0) return { type: 'Unary', operator: next(2) ? '-' : '+', expr: gen(depth - 1) };
		return binary(ops[next(ops.length)]!, gen(depth - 1), gen(depth - 1));
	}
	for (let i = 0; i < 250; i++) {
		const expr = gen(5);
		expect(parsePromql(formatPromql(expr))).toEqual(expr);
	}
});

test('formats and reparses long left-associative chains without using the call stack', () => {
	const length = 12_000;
	const terms = Array<string>(length).fill('up');
	const source = terms.join('+');
	const text = formatPromql(parsePromql(source));
	expect(text).toBe(terms.join(' + '));
	let ast = parsePromql(text);
	let count = 0;
	while (
		ast.type === 'Binary' &&
		ast.operator === '+' &&
		ast.right.type === 'VectorSelector' &&
		ast.right.metric === 'up'
	) {
		count++;
		ast = ast.left;
	}
	expect(count).toBe(length - 1);
	expect(ast).toEqual(vector('up'));
});

test('rejects repeated time modifiers even if the first offset is zero', () => {
	expect(() => parsePromql('up offset 0 offset 1m')).toThrow(/duplicate offset modifier/);
});
