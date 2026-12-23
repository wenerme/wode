import { InMemoryTransport, type JsonSchemaType, type jsonSchemaValidator } from '@modelcontextprotocol/client';
import { DefaultJsonSchemaValidator } from '@modelcontextprotocol/client/_shims';
import { Server } from '@modelcontextprotocol/server';
import { describe, expect, test } from 'vitest';
import { connectMcpClient, createPatternFreeJsonSchemaValidator, stripJsonSchemaPatterns } from './index';

const pattern = '^(a+)+$';
// 短反例即可区分是否仍执行正则，避免回归时真的触发长时间回溯。
const input = 'aaaa!';

describe('connectMcpClient outputSchema', () => {
	test.each(['default', 'undefined', 'override'])('%s', async (mode) => {
		const server = new Server({ name: 'test', version: '1' }, { capabilities: { tools: {} } });
		const text = { type: 'string', pattern };
		server.setRequestHandler('tools/list', () => ({
			tools: ['direct', 'data', 'wrongType'].map((name) => ({
				name,
				inputSchema: { type: 'object' as const },
				outputSchema: {
					type: 'object' as const,
					properties: { v: name === 'data' ? { $ref: '#/examples/0' } : text },
					examples: [text],
					required: ['v'],
				},
			})),
		}));
		server.setRequestHandler('tools/call', ({ params }) => ({
			content: [],
			structuredContent: { v: params.name === 'wrongType' ? 42 : input },
		}));
		const schemas: JsonSchemaType[] = [];
		const override: jsonSchemaValidator = {
			getValidator(schema) {
				schemas.push(schema);
				return () => ({ valid: false, data: undefined, errorMessage: 'caller rejected' });
			},
		};
		const [transport, peer] = InMemoryTransport.createLinkedPair();
		await server.connect(peer);
		const { client } = await connectMcpClient({
			clientInfo: { name: 'client', version: '1' },
			createTransport: () => transport,
			clientOptions:
				mode === 'default' ? undefined : { jsonSchemaValidator: mode === 'override' ? override : undefined },
		});
		try {
			await client.listTools();
			const call = (name: string) => client.callTool({ name, arguments: {} });
			if (mode === 'override') {
				await expect(call('direct')).rejects.toThrow(/caller rejected/u);
				expect(schemas).toContainEqual(expect.objectContaining({ properties: { v: text } }));
			} else {
				for (const name of ['direct', 'data']) {
					await expect(call(name)).resolves.toMatchObject({ structuredContent: { v: input } });
				}
				await expect(call('wrongType')).rejects.toThrow(/output schema/u);
			}
		} finally {
			await Promise.allSettled([client.close(), server.close()]);
		}
	});
});

describe('createPatternFreeJsonSchemaValidator', () => {
	test('显式 base 收到已修剪的 schema，别名不会绕过 base', () => {
		const seen: JsonSchemaType[] = [];
		const sdk = new DefaultJsonSchemaValidator();
		const validator = createPatternFreeJsonSchemaValidator({
			getValidator(schema) {
				seen.push(schema);
				return sdk.getValidator(schema);
			},
		});
		const check = validator.getValidator({ type: 'string', $anchor: 'text', pattern });
		expect(seen).toEqual([{ type: 'string', description: `pattern: ${pattern}` }]);
		expect(check(input).valid).toBe(true);
	});

	test('根 $id 不复用前一个工具的数据或校验器', () => {
		const validator = createPatternFreeJsonSchemaValidator();
		const id = 'https://example.test/schema';
		validator.getValidator({ $id: id, type: 'object', examples: [{ type: 'string', pattern: '^a' }] });
		for (const $id of [id, `${id}#/examples/0`, '#/examples/0']) {
			const check = validator.getValidator({ $id, type: 'string' });
			expect(check('b').valid).toBe(true);
			expect(check(1).valid).toBe(false);
		}
	});

	test('扩展字段可以单独劫持本地引用，即使没有其他关键字需要修剪', () => {
		const $ref = '#/$defs/d';
		const schema = {
			type: 'object' as const,
			properties: { v: { $ref } },
			'x-data': { $id: $ref, type: 'string', pattern: '^a' },
		};
		expect(stripJsonSchemaPatterns(schema)).toEqual({ ...schema, properties: { v: {} } });
		const validator = createPatternFreeJsonSchemaValidator();
		expect(validator.getValidator(schema)({ v: 'b' }).valid).toBe(true);
		const local = validator.getValidator({
			type: 'object',
			$defs: { d: { type: 'string', pattern: '^a' } },
			properties: { v: { $ref } },
		});
		expect(local({ v: 'b' }).valid).toBe(true);
		expect(local({ v: 1 }).valid).toBe(false);
	});

	test('普通示例 id 和同名业务字段不禁用无关的合法本地引用', () => {
		const schema: JsonSchemaType = {
			type: 'object',
			$defs: { name: { type: 'string' } },
			properties: { name: { $ref: '#/$defs/name' }, $id: { type: 'string' } },
			examples: [{ id: 'issue#3', name: 'a' }],
		};
		expect(stripJsonSchemaPatterns(schema)).toEqual(schema);
		const check = createPatternFreeJsonSchemaValidator().getValidator(schema);
		expect(check({ name: 'a' }).valid).toBe(true);
		expect(check({ name: 2 }).valid).toBe(false);
	});

	test('仅清理根 $id 不放宽否定、类型或 unevaluatedProperties', () => {
		const schema: JsonSchemaType = {
			$id: 'https://example.test/schema',
			type: 'object',
			$defs: { name: { type: 'string' }, reserved: { required: ['other'] } },
			properties: { name: { $ref: '#/$defs/name' } },
			not: { $ref: '#/$defs/reserved' },
			unevaluatedProperties: false,
		};
		const { $id: _id, ...withoutIdentity } = schema;
		expect(stripJsonSchemaPatterns(schema)).toEqual(withoutIdentity);
		const check = createPatternFreeJsonSchemaValidator().getValidator(schema);
		expect(check({ name: 'a' }).valid).toBe(true);
		for (const value of [{ name: 2 }, { name: 'a', other: 1 }, { name: 'a', extra: 1 }])
			expect(check(value).valid).toBe(false);
	});
});

describe('stripJsonSchemaPatterns', () => {
	test('保留属性名、数据及描述，不修改输入', () => {
		const data = { pattern, $id: 'example', __absolute_uri__: 'example' };
		const schema = {
			type: 'object',
			properties: {
				pattern: { type: 'string', description: 'glob', pattern: 'x+' },
				$id: { type: 'string' },
				__absolute_uri__: { type: 'number' },
				mode: { const: data, enum: [data], examples: [data], default: data },
			},
			required: ['pattern'],
			dependencies: { pattern: ['mode'], mode: { properties: { x: { pattern: 'g' } } } },
		};
		const before = structuredClone(schema);
		expect(stripJsonSchemaPatterns(schema)).toEqual({
			...before,
			properties: { ...before.properties, pattern: { type: 'string', description: 'glob\npattern: x+' } },
			dependencies: { pattern: ['mode'], mode: { properties: { x: { description: 'pattern: g' } } } },
		});
		expect(schema).toEqual(before);
		expect(stripJsonSchemaPatterns({ pattern: 'x'.repeat(257) })).toEqual({});
		expect(stripJsonSchemaPatterns(true)).toBe(true);
		expect(stripJsonSchemaPatterns(null)).toEqual({});
	});

	test('仅保留未被重定向的文档根和本地定义引用', () => {
		const local = {
			$defs: { a: { type: 'string' } },
			definitions: { b: { type: 'number' } },
			properties: { a: { $ref: '#/$defs/a' }, b: { $ref: '#/definitions/b' }, self: { $ref: '#' } },
			unevaluatedProperties: false,
		};
		expect(stripJsonSchemaPatterns(local)).toEqual(local);
		for (const $ref of [
			'#/examples/0',
			'#/default',
			'#/x-defs/a',
			'#/properties/v/examples/0',
			'#/$defs/a/examples/0',
			'#/$defs/a%2Fexamples%2F0',
			'other.json#/a',
			'#anchor',
		]) {
			expect(stripJsonSchemaPatterns({ $ref, $dynamicRef: '#meta', $recursiveRef: '#' })).toEqual({});
		}
		for (const key of [
			'$id',
			'id',
			'$anchor',
			'$dynamicAnchor',
			'__absolute_ref__',
			'__absolute_uri__',
			'__absolute_recursive_ref__',
		]) {
			const schema = { $ref: '#', properties: { v: { [key]: '#/examples/0' } } };
			expect(stripJsonSchemaPatterns(schema)).toEqual({ properties: { v: {} } });
		}
	});

	test('畸形容器、子 schema 和 __proto__ 不透传', () => {
		const bad = [{ pattern }];
		expect(
			stripJsonSchemaPatterns({
				$defs: bad,
				definitions: bad,
				properties: bad,
				additionalProperties: bad,
				anyOf: { 0: bad },
				items: 'x',
				not: 1,
				dependencies: { a: ['b'], c: [1], d: 'e' },
			}),
		).toEqual({ dependencies: { a: ['b'], c: {}, d: {} } });
		const schema = JSON.parse('{"__proto__":{"pattern":"x"},"properties":{"__proto__":{},"a":"x","b":true}}');
		const result = stripJsonSchemaPatterns(schema);
		expect(result).toEqual({ properties: { a: {}, b: true } });
		expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
		expect(Object.getPrototypeOf(result.properties)).toBe(Object.prototype);
	});

	test('截断过深子树并放宽外层 not', () => {
		let deep: Record<string, unknown> = { pattern };
		for (let i = 0; i < 5000; i++) deep = { items: deep };
		expect(JSON.stringify(stripJsonSchemaPatterns(deep))).not.toContain('pattern');
		expect(stripJsonSchemaPatterns({ not: deep })).toEqual({});
	});

	const cases: Array<[string, JsonSchemaType, unknown]> = [
		['not', { not: { pattern: '^a' } }, 'b'],
		['not via ref', { $defs: { a: { pattern: '^a' } }, not: { $ref: '#/$defs/a' } }, 'b'],
		['if', { if: { pattern: '^a' }, then: { minLength: 3 }, else: { maxLength: 1 } }, 'b'],
		['oneOf', { oneOf: [{ pattern: '^a' }, { pattern: '^b' }] }, 'abc'],
		['oneOf + anyOf', { anyOf: [{ type: 'string' }], oneOf: [{ pattern: '^a' }, { pattern: '^b' }] }, 'b'],
		['contains', { contains: { pattern: '^a' }, maxContains: 1 }, ['a', 'b']],
		[
			'unevaluatedItems',
			{ if: { contains: { pattern: '^a' } }, then: { items: true }, unevaluatedItems: false },
			['a'],
		],
		[
			'unevaluatedProperties',
			{ allOf: [{ patternProperties: { '^x': true } }], unevaluatedProperties: false },
			{ x: 1 },
		],
		[
			'additionalProperties false',
			{ patternProperties: { '^x': { pattern: '^a' } }, additionalProperties: false },
			{ x: 'a' },
		],
		[
			'additionalProperties schema',
			{ patternProperties: { '^n': { type: 'number' } }, additionalProperties: { type: 'boolean' } },
			{ n: 1, flag: true },
		],
	];
	test.each(cases)('%s 放宽后仍接受原合法值', (_, schema, value) => {
		const sdk = new DefaultJsonSchemaValidator();
		const stripped = stripJsonSchemaPatterns(schema);
		expect(JSON.stringify(stripped)).not.toMatch(
			/"(?:pattern|patternProperties|unevaluatedItems|unevaluatedProperties)":/u,
		);
		expect(sdk.getValidator(schema)(value).valid).toBe(true);
		expect(sdk.getValidator(stripped)(value).valid).toBe(true);
	});
});
