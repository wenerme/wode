import { describe, expect, it } from 'vitest';
import {
	BigModelChatWebSearchFieldsSchema,
	BigModelChatWebSearchToolSchema,
	BigModelReaderRequestSchema,
	BigModelReaderResponseSchema,
	BigModelResponsesWebSearchCallSchema,
	BigModelResponsesWebSearchEventSchema,
	BigModelResponsesWebSearchItemEventSchema,
	BigModelResponsesWebSearchToolSchema,
	BigModelWebSearchRequestSchema,
	BigModelWebSearchResponseSchema,
} from './index';

describe('BigModel direct Web Search wire schemas', () => {
	const request = { search_query: '  synthetic query  ', search_engine: 'search_std', search_intent: false };

	it('preserves whitespace, explicit false, unknown values and omitted defaults', () => {
		const input = { ...request, vendor_extension: { enabled: null } };
		expect(BigModelWebSearchRequestSchema.parse(input)).toStrictEqual(input);
		expect(BigModelWebSearchRequestSchema.parse({ ...request, count: 50 })).toStrictEqual({ ...request, count: 50 });
	});

	it('rejects missing required fields, bad enums, and invalid bounds or wire types', () => {
		for (const input of [
			{ search_query: request.search_query, search_engine: request.search_engine },
			{ ...request, search_query: 'x'.repeat(71) },
			{ ...request, search_engine: 'other' },
			{ ...request, search_intent: 'false' },
			{ ...request, count: 0 },
			{ ...request, count: 51 },
			{ ...request, count: 1.5 },
			{ ...request, count: '5' },
			{ ...request, content_size: null },
			{ ...request, search_recency_filter: 'yesterday' },
			{ ...request, request_id: 'short' },
			{ ...request, user_id: 'x'.repeat(129) },
		]) {
			expect(BigModelWebSearchRequestSchema.safeParse(input).success).toBe(false);
		}
	});

	it('allows only the documented page sizes for Sogou in direct and Chat searches', () => {
		for (const count of [5, 10, 15, 30, 50]) {
			const options = { search_engine: 'search_pro_sogou', count };
			const valid = count % 10 === 0;
			expect(BigModelWebSearchRequestSchema.safeParse({ ...request, ...options }).success).toBe(valid);
			expect(BigModelChatWebSearchToolSchema.safeParse({ type: 'web_search', web_search: options }).success).toBe(
				valid,
			);
		}
		expect(BigModelWebSearchRequestSchema.safeParse({ ...request, count: 5 }).success).toBe(true);
	});

	it('allows partial results and retains their wire fields', () => {
		const input = {
			search_intent: [{}, { intent: 'SEARCH_ALL', provider: { trace: true } }],
			search_result: [{}, { title: '  Example  ', publish_date: '2025-05-23', refer: 'ref_1', rank: 0 }],
		};
		expect(BigModelWebSearchResponseSchema.parse(input)).toStrictEqual(input);
		expect(BigModelWebSearchResponseSchema.safeParse({ search_intent: [{ intent: 'SEARCH_OTHER' }] }).success).toBe(
			false,
		);
		expect(BigModelWebSearchResponseSchema.safeParse({ search_result: [{ title: null }] }).success).toBe(false);
	});
});

describe('BigModel Reader wire schemas', () => {
	it('leaves request defaults absent and does not constrain return_format to examples', () => {
		const minimal = { url: 'https://example.test/page' };
		const input = { ...minimal, return_format: 'custom', retain_images: false, extension: ['raw'] };
		expect(BigModelReaderRequestSchema.parse(minimal)).toStrictEqual(minimal);
		expect(BigModelReaderRequestSchema.parse(input)).toStrictEqual(input);
		for (const invalid of [{}, { url: null }, { ...minimal, timeout: 0.5 }, { ...minimal, no_gfm: 'false' }]) {
			expect(BigModelReaderRequestSchema.safeParse(invalid).success).toBe(false);
		}
	});

	it('preserves nested resource maps, metadata, and omission', () => {
		const input = {
			reader_result: {
				title: 'Page',
				description: 'Example',
				external: {
					stylesheet: {
						'https://example.test/base.css': { type: 'text/css', integrity: 'opaque' },
						'https://example.test/empty.css': {},
					},
					other_resource: null,
				},
				metadata: { 'format-detection': 'telephone=no', description: 'Meta', extra: [1] },
			},
		};
		expect(BigModelReaderResponseSchema.parse(input)).toStrictEqual(input);
		expect(BigModelReaderResponseSchema.parse({ reader_result: { external: {}, metadata: {} } })).toStrictEqual({
			reader_result: { external: {}, metadata: {} },
		});
		const malformed = { reader_result: { external: { stylesheet: { 'base.css': { type: false } } } } };
		expect(BigModelReaderResponseSchema.safeParse(malformed).success).toBe(false);
		expect(BigModelReaderResponseSchema.safeParse({ reader_result: null }).success).toBe(false);
	});
});

describe('BigModel Chat Web Search fragments', () => {
	it('requires nested search_engine and uses Chat-specific types', () => {
		const input = {
			type: 'web_search',
			web_search: {
				search_engine: 'search_pro',
				search_intent: 'false',
				search_result: true,
				result_sequence: 'before',
				vendor: { value: null },
			},
		};
		expect(BigModelChatWebSearchToolSchema.parse(input)).toStrictEqual(input);
		for (const invalid of [
			{ type: 'web_search' },
			{ ...input, type: 'function' },
			{ ...input, web_search: {} },
			{ ...input, web_search: { ...input.web_search, search_intent: false } },
			{ ...input, web_search: { ...input.web_search, search_result: 'True' } },
			{ ...input, web_search: { ...input.web_search, result_sequence: 'during' } },
		]) {
			expect(BigModelChatWebSearchToolSchema.safeParse(invalid).success).toBe(false);
		}
	});

	it('validates only the optional top-level source fragment', () => {
		const input = { web_search: [{ refer: 'ref_1', extra: 1 }, {}], choices: [{ delta: {} }] };
		expect(BigModelChatWebSearchFieldsSchema.parse(input)).toStrictEqual(input);
		expect(BigModelChatWebSearchFieldsSchema.parse({ choices: [] })).toStrictEqual({ choices: [] });
		expect(BigModelChatWebSearchFieldsSchema.safeParse({ web_search: [{ refer: 1 }] }).success).toBe(false);
	});
});

describe('BigModel Responses Web Search fragments', () => {
	const call = {
		type: 'web_search_call',
		action: { type: 'search', queries: ['  query  '], source: ['provider'], extension: null },
		result: [{ raw: [1, false, null, { payload: 'kept' }] }, {}],
	};

	it('does not impose Chat options on the tool declaration', () => {
		const input = { type: 'web_search', web_search: { opaque_extension: true } };
		expect(BigModelResponsesWebSearchToolSchema.parse({ type: 'web_search' })).toStrictEqual({ type: 'web_search' });
		expect(BigModelResponsesWebSearchToolSchema.parse(input)).toStrictEqual(input);
		expect(BigModelResponsesWebSearchToolSchema.safeParse({ type: 'web_search_call' }).success).toBe(false);
		expect(BigModelResponsesWebSearchToolSchema.safeParse({}).success).toBe(false);
	});

	it('preserves singular action.source and open result objects', () => {
		expect(BigModelResponsesWebSearchCallSchema.parse(call)).toStrictEqual(call);
		expect(BigModelResponsesWebSearchCallSchema.parse({ action: {} })).toStrictEqual({ action: {} });
		for (const invalid of [
			{ ...call, type: 'function_call' },
			{ ...call, action: { type: 'open_page' } },
			{ ...call, action: { source: [{ url: 'https://example.test' }] } },
			{ ...call, action: { source: null } },
			{ ...call, result: ['raw'] },
			{ ...call, result: [[]] },
		]) {
			expect(BigModelResponsesWebSearchCallSchema.safeParse(invalid).success).toBe(false);
		}
	});

	it('validates the documented progress and item event types without a full SSE envelope', () => {
		for (const state of ['in_progress', 'searching', 'completed']) {
			const event = { type: `response.web_search_call.${state}`, item_id: 'ws_test', output_index: 0, extra: 1 };
			expect(BigModelResponsesWebSearchEventSchema.parse(event)).toStrictEqual(event);
		}
		for (const phase of ['added', 'done']) {
			const event = { type: `response.output_item.${phase}`, sequence_number: 1, item: call };
			expect(BigModelResponsesWebSearchItemEventSchema.parse(event)).toStrictEqual(event);
		}
		expect(BigModelResponsesWebSearchEventSchema.safeParse({ type: 'response.web_search_call.failed' }).success).toBe(
			false,
		);
		expect(BigModelResponsesWebSearchEventSchema.safeParse({ output_index: '0' }).success).toBe(false);
		expect(BigModelResponsesWebSearchItemEventSchema.safeParse({ type: 'response.completed' }).success).toBe(false);
		const otherItem = { type: 'response.output_item.added', item: { type: 'message' } };
		expect(BigModelResponsesWebSearchItemEventSchema.safeParse(otherItem).success).toBe(false);
	});
});

it('standalone Web Search preserves native options and Sogou count limits', () => {
	const wire = { search_query: '  cats  ', search_engine: 'search_std', search_intent: false, unknown: null };
	expect(BigModelWebSearchRequestSchema.parse(wire)).toStrictEqual(wire);
	for (const count of [5, 10, 15, 20, 30, 40, 50]) {
		const parsed = BigModelWebSearchRequestSchema.safeParse({ ...wire, search_engine: 'search_pro_sogou', count });
		expect(parsed.success).toBe(count % 10 === 0);
	}
	const result = { search_result: [{ link: 'https://example.test/', refer: 'ref_1', extra: false }, {}] };
	expect(BigModelWebSearchResponseSchema.parse(result)).toStrictEqual(result);
});

it('Reader preserves optional switches and partial nested result wire', () => {
	const request = { url: 'https://example.test/', retain_images: false, return_format: 'markdown', extension: [] };
	expect(BigModelReaderRequestSchema.parse(request)).toStrictEqual(request);
	const result = {
		reader_result: {
			external: { stylesheet: { 'https://example.test/a.css': { type: 'text/css', ext: null } } },
			metadata: { 'format-detection': 'telephone=no' },
		},
	};
	expect(BigModelReaderResponseSchema.parse(result)).toStrictEqual(result);
	expect(BigModelReaderRequestSchema.safeParse({ ...request, retain_images: 'false' }).success).toBe(false);
});
