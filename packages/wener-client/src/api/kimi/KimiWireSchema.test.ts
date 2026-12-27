import { describe, expect, it } from 'vitest';
import {
	KimiResponsesWebSearchCallItemSchema,
	KimiResponsesWebSearchEventSchema,
	KimiResponsesWebSearchIncludeSchema,
	KimiResponsesWebSearchToolSchema,
	KimiWebFetchRequestSchema,
	KimiWebFetchResponseSchema,
	KimiWebSearchProRequestSchema,
	KimiWebSearchProResponseSchema,
	KimiWebSearchRequestSchema,
	KimiWebSearchResponseSchema,
} from './index';

const blankSearchResult = {
	authority: '',
	date: '',
	icon: '',
	mime: '',
	site_name: '',
	snippet: '',
	title: '',
	url: '',
};

describe('Kimi standalone Search Basic', () => {
	it('preserves the request and response wire fields without adding defaults', () => {
		const minimal = { text_query: '  lunar calendar  ' };
		const request = { ...minimal, timeout_seconds: 60, limit: 20, include_content: false, extension: null };
		const response = {
			search_results: [{ ...blankSearchResult, text: '', extra: { raw: [] } }],
			extra: null,
		};
		expect(KimiWebSearchRequestSchema.parse(minimal)).toStrictEqual(minimal);
		expect(KimiWebSearchRequestSchema.parse(request)).toStrictEqual(request);
		expect(KimiWebSearchResponseSchema.parse(response)).toStrictEqual(response);
		expect(KimiWebSearchResponseSchema.parse({ search_results: [] })).toStrictEqual({ search_results: [] });
	});

	it.each(
		[
			{},
			{ query: 'example' },
			{ text_query: '' },
			{ text_query: null },
			{ text_query: 'example', timeout_seconds: 0 },
			{ text_query: 'example', timeout_seconds: 61 },
			{ text_query: 'example', limit: 0 },
			{ text_query: 'example', limit: 21 },
			{ text_query: 'example', limit: 1.5 },
			{ text_query: 'example', limit: '5' },
			{ text_query: 'example', include_content: null },
		].map((value) => [value]),
	)('rejects invalid request %j', (value) => {
		expect(KimiWebSearchRequestSchema.safeParse(value).success).toBe(false);
	});

	it('requires the Kimi results array and all documented string fields', () => {
		for (const value of [
			{ results: [] },
			{ search_results: null },
			{ search_results: [{ ...blankSearchResult, content: 'not text' }] },
			{ search_results: [{ ...blankSearchResult, text: null }] },
		]) {
			expect(KimiWebSearchResponseSchema.safeParse(value).success).toBe(false);
		}
	});
});

describe('Kimi standalone Search Pro', () => {
	it('preserves mixed precision dates, empty arrays and nested chunk extensions', () => {
		const request = {
			text_query: 'example',
			sites: [],
			time_window: { start: '2024-02-29', end: '2025', extra: true },
		};
		const response = {
			search_results: [
				{ ...blankSearchResult, chunks: [{ text: '', score: 1.23, metadata: null }] },
				{ ...blankSearchResult, chunks: [] },
			],
		};
		expect(KimiWebSearchProRequestSchema.parse(request)).toStrictEqual(request);
		for (const time_window of [{}, { end: '2024-02' }, { start: '2024-01-01', end: '2024' }]) {
			const value = { text_query: 'example', time_window };
			expect(KimiWebSearchProRequestSchema.parse(value)).toStrictEqual(value);
		}
		expect(KimiWebSearchProResponseSchema.parse(response)).toStrictEqual(response);
		expect(KimiWebSearchProResponseSchema.parse({ search_results: [] })).toStrictEqual({ search_results: [] });
	});

	it('enforces sites and calendar bounds without rewriting time_window', () => {
		for (const options of [
			{ sites: Array(6).fill('example.test') },
			{ sites: [''] },
			{ sites: ['example .test'] },
			{ sites: ['example.test)'] },
			{ sites: null },
			{ time_window: null },
			{ time_window: { start: null } },
			{ time_window: { start: '2025-2' } },
			{ time_window: { start: '2025-02-29' } },
			{ time_window: { start: '2025-02-02', end: '2025-02' } },
		]) {
			expect(KimiWebSearchProRequestSchema.safeParse({ text_query: 'example', ...options }).success).toBe(false);
		}
	});

	it('requires chunks, including numeric score and string text', () => {
		for (const value of [
			{ results: [] },
			{ search_results: [{ ...blankSearchResult, text: 'Basic body' }] },
			{ search_results: [{ ...blankSearchResult, chunks: null }] },
			{ search_results: [{ ...blankSearchResult, chunks: [{ text: 'chunk', score: '1.23' }] }] },
			{ search_results: [{ ...blankSearchResult, chunks: [{ score: 1.23 }] }] },
		]) {
			expect(KimiWebSearchProResponseSchema.safeParse(value).success).toBe(false);
		}
	});
});

describe('Kimi standalone Web Fetch', () => {
	it('preserves URLs, Markdown image placeholders and empty response strings', () => {
		const request = { url: 'HTTPS://EXAMPLE.TEST:443/a%2Fb#c', extra: null };
		const response = {
			url: request.url,
			title: '',
			markdown: 'before\n\n![image1](https://example.test/a.png)\n\nafter',
		};
		expect(KimiWebFetchRequestSchema.parse(request)).toStrictEqual(request);
		expect(KimiWebFetchResponseSchema.parse(response)).toStrictEqual(response);
		const empty = { url: '', title: '', markdown: '', extra: null };
		expect(KimiWebFetchResponseSchema.parse(empty)).toStrictEqual(empty);
	});

	it('requires an explicit HTTP(S) authority and the Markdown field', () => {
		for (const url of ['', null, 'file:///tmp/a', 'https:/example.test', 'https:///page', 'https://?x', 'https://']) {
			expect(KimiWebFetchRequestSchema.safeParse({ url }).success).toBe(false);
		}
		expect(KimiWebFetchResponseSchema.safeParse({ url: '', title: '', content: 'not markdown' }).success).toBe(false);
		expect(KimiWebFetchResponseSchema.safeParse({ url: '', title: '', markdown: null }).success).toBe(false);
	});
});

describe('Kimi Responses web_search slice', () => {
	it('parses the declaration without applying server defaults or converting Pro sites to filters', () => {
		const tool = { type: 'web_search' };
		const configured = {
			...tool,
			filters: { allowed_domains: ['example.test'], extra: null },
			search_content_types: ['text', 'image'],
			image_settings: { max_results: 10, caption: false, extra: [] },
			user_location: null,
		};
		expect(KimiResponsesWebSearchToolSchema.parse(tool)).toStrictEqual(tool);
		expect(KimiResponsesWebSearchToolSchema.parse(configured)).toStrictEqual(configured);
		const extension = { ...tool, sites: ['example.test'] };
		expect(KimiResponsesWebSearchToolSchema.parse(extension)).toStrictEqual(extension);
	});

	it('enforces supported options and does not use OpenAI preview aliases', () => {
		for (const options of [
			{ type: 'web_search_preview' },
			{ filters: { allowed_domains: Array(101).fill('example.test') } },
			{ filters: { allowed_domains: null } },
			{ filters: { blocked_domains: [] } },
			{ blocked_domains: [] },
			{ search_context_size: 'low' },
			{ search_content_types: ['video'] },
			{ image_settings: { max_results: 0 } },
			{ image_settings: { max_results: 11 } },
			{ image_settings: { caption: null } },
		]) {
			expect(KimiResponsesWebSearchToolSchema.safeParse({ type: 'web_search', ...options }).success).toBe(false);
		}
	});

	it('keeps webpage sources separate from optional image results', () => {
		const item = {
			type: 'web_search_call',
			id: 'ws_example',
			status: 'completed',
			action: {
				type: 'search',
				query: 'example',
				sources: [{ type: 'url', url: 'https://example.test/page', title: '', extra: null }],
			},
			results: [
				{
					type: 'image_result',
					image_url: 'https://example.test/img.png',
					thumbnail_url: '',
					source_website_url: 'https://example.test/page',
					extra: [],
				},
			],
		};
		const pending = { type: 'web_search_call', status: 'in_progress' };
		const empty = { type: 'web_search_call', action: { sources: [] }, results: [] };
		for (const value of [item, pending, empty]) {
			expect(KimiResponsesWebSearchCallItemSchema.parse(value)).toStrictEqual(value);
		}
		for (const action of [{ type: 'open_page' }, { sources: item.results }, { sources: null }]) {
			expect(KimiResponsesWebSearchCallItemSchema.safeParse({ ...item, action }).success).toBe(false);
		}
		for (const results of [null, item.action.sources, [{ type: 'text_result' }], [{ caption: null }]]) {
			expect(KimiResponsesWebSearchCallItemSchema.safeParse({ ...item, results }).success).toBe(false);
		}
		expect(KimiResponsesWebSearchIncludeSchema.options).toEqual([
			'web_search_call.action.sources',
			'web_search_call.results',
		]);
	});

	it('recognizes search progress and limits output-item events to search items', () => {
		for (const status of ['in_progress', 'searching', 'completed']) {
			const progress = { type: `response.web_search_call.${status}`, sequence_number: 0, item_id: 'ws_example' };
			expect(KimiResponsesWebSearchEventSchema.parse(progress)).toStrictEqual(progress);
		}
		const output = {
			type: 'response.output_item.done',
			sequence_number: 1,
			output_index: 0,
			item: { type: 'web_search_call', status: 'completed', results: [] },
		};
		expect(KimiResponsesWebSearchEventSchema.parse(output)).toStrictEqual(output);
		expect(KimiResponsesWebSearchEventSchema.safeParse({ ...output, item: { type: 'message' } }).success).toBe(false);
		expect(KimiResponsesWebSearchEventSchema.safeParse({ ...output, item: undefined }).success).toBe(false);
		expect(KimiResponsesWebSearchEventSchema.safeParse({ type: 'response.web_search_call.completed' }).success).toBe(
			false,
		);
	});
});
