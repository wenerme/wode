import { describe, expect, test } from 'vitest';
import { ApiType } from '../schema/ApiType';
import { OpenAIModelSchema, OpenAIModelsRequestSchema, OpenAIModelsResponseSchema } from './OpenAIModelsSchema';

describe('OpenAIModelSchema', () => {
	test('使用复数形式描述自定义输入、输出模态和API能力', () => {
		const model = OpenAIModelSchema.parse({
			id: 'gpt-demo',
			object: 'model',
			created: 0,
			owned_by: 'configured',
			apis: [ApiType.OpenAIChatCompletions],
			inputs: ['text', 'image'],
			outputs: ['text'],
		});

		expect(model.apis).toEqual([ApiType.OpenAIChatCompletions]);
		expect(model.inputs).toEqual(['text', 'image']);
		expect(model.outputs).toEqual(['text']);
	});
});

// Public OpenAPI 62d7cac5: GET /models defines cursor query fields and a
// paginated list with nullable endpoint IDs. Earlier lists only had object/data.
describe('OpenAI Models list wire schema', () => {
	const model = { id: 'model-fixture', object: 'model', created: 0, owned_by: 'fixture' };

	test('retains pagination query values and provider extensions without defaults or coercion', () => {
		const query = { limit: 10000, order: 'asc', after: 'previous-model', provider_option: { value: true } };
		expect(OpenAIModelsRequestSchema.parse(query)).toEqual(query);
		expect(OpenAIModelsRequestSchema.parse({})).toEqual({});
		expect(OpenAIModelsRequestSchema.parse({ limit: 1, order: 'desc' })).toEqual({ limit: 1, order: 'desc' });
	});

	test.each([
		{ limit: 0 },
		{ limit: 10001 },
		{ limit: 1.5 },
		{ limit: '1' },
		{ limit: null },
		{ after: '' },
		{ after: null },
		{ order: 'newest' },
		{ order: null },
	])('rejects invalid query field %j', (query) =>
		expect(OpenAIModelsRequestSchema.safeParse(query).success).toBe(false),
	);

	test('preserves paginated models, nullable boundaries, and legacy unpaginated lists', () => {
		const list = {
			object: 'list',
			data: [{ ...model, shutdown_date: '2030-01-01', provider_field: { retained: true } }],
			first_id: 'model-fixture',
			last_id: 'model-fixture',
			has_more: true,
			future_field: ['retained'],
		};
		const empty = { object: 'list', data: [], first_id: null, last_id: null, has_more: false };
		const legacy = { object: 'list', data: [model] };
		expect(OpenAIModelsResponseSchema.parse(list)).toEqual(list);
		expect(OpenAIModelsResponseSchema.parse(empty)).toEqual(empty);
		expect(OpenAIModelsResponseSchema.parse(legacy)).toEqual(legacy);
		expect(OpenAIModelsResponseSchema.parse({ ...legacy, has_more: false })).toEqual({ ...legacy, has_more: false });
	});

	test.each([{ first_id: 0 }, { last_id: [] }, { has_more: 'false' }, { has_more: null }])(
		'rejects wrong pagination value %j',
		(fields) => {
			expect(OpenAIModelsResponseSchema.safeParse({ object: 'list', data: [], ...fields }).success).toBe(false);
		},
	);

	test('types the stable SDK shutdown_date field without inserting it or rewriting its spelling', () => {
		expect(OpenAIModelSchema.parse(model)).toEqual(model);
		for (const value of ['2030-01-01', null]) {
			const input = { ...model, shutdown_date: value };
			expect(OpenAIModelSchema.parse(input)).toEqual(input);
		}
		expect(OpenAIModelSchema.safeParse({ ...model, shutdown_date: 0 }).success).toBe(false);
	});
});
