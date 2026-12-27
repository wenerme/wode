import { describe, expect, it } from 'vitest';
import { WebSearchRequestSchema } from '../schema';
import {
	decodeBigModelWebFetch,
	decodeBigModelWebSearch,
	decodeDeepSeekWebFetch,
	decodeDeepSeekWebSearch,
	encodeBigModelWebFetch,
	encodeBigModelWebSearch,
	encodeDeepSeekWebFetch,
	encodeDeepSeekWebSearch,
} from './index';

const request = { query: 'cats', limit: 5, offset: 0, content: { text: false } };
const url = 'HTTPS://EXAMPLE.TEST:443/pages/a?key=%2f#part';

describe('pure web adapters', () => {
	it('differentiates two search protocols without inventing defaults or dropping false', () => {
		const deepseek = encodeDeepSeekWebSearch(request);
		const bigmodel = encodeBigModelWebSearch(request);
		expect(deepseek).toEqual({ body: { query: 'cats', count: 5, need_content: false }, diagnostics: [] });
		expect(bigmodel.body).toStrictEqual({ search_query: 'cats', search_engine: 'search_std', search_intent: false, count: 5 });
		expect(bigmodel.diagnostics).toEqual([expect.objectContaining({ field: 'content.text', code: 'unsupported-preference' })]);
		expect(encodeDeepSeekWebSearch({ query: 'cats', originalQuery: 'original', locationHint: '192.0.2.1' }).body)
			.toStrictEqual({ query: 'cats', ori_question: 'original', localization: '192.0.2.1' });
		const from = new Date('2026-01-01');
		expect(WebSearchRequestSchema.parse({ query: 'cats', from }).from).toEqual(from);
	});

	it('decodes snippets separately from full text, filters unusable URLs and keeps usage evidence local', () => {
		const wire = { results: [{
			rerank_score: 0, authority: -1, title: '', url, snippet: 'excerpt', content: '# Full page',
			summary: '', site_name: null, site_icon: null, date: null,
		}] };
		expect(decodeDeepSeekWebSearch({ ...request, raw: true }, wire)).toEqual({
			items: [{ url, title: '', snippet: 'excerpt', text: '# Full page', summary: '', score: 0, scoreKind: 'rerank', metadata: { authority: -1 } }],
			raw: wire,
		});
		const result = decodeBigModelWebSearch(request, {
			request_id: 'fixture', search_result: [{ link: url, title: 'Cats', content: 'Abstract', refer: 'ref_1' }, { title: 'Missing url' }, { link: 'javascript:ignored' }],
		});
		expect(result.items).toStrictEqual([{ url, title: 'Cats', summary: 'Abstract', metadata: { refer: 'ref_1' } }]);
		expect(result).toMatchObject({ requestId: 'fixture', diagnostics: [{ field: 'items', code: 'invalid-result' }] });
		expect(result).not.toHaveProperty('raw');
	});

	it('rejects unsupported constraints with a plain, non-sensitive field diagnostic', () => {
		for (const encode of [encodeDeepSeekWebSearch, encodeBigModelWebSearch]) {
			for (const [field, value] of [['offset', 1], ['safeSearch', 'strict'], ['excludeDomains', ['private.test']]] as const) {
				expect(() => encode({ ...request, [field]: value })).toThrow(expect.objectContaining({
					diagnostic: { field, code: 'unsupported-constraint', reason: expect.any(String) },
				}));
			}
		}
		const providerOptions = { 'bigmodel-web-search': { searchEngine: 'search_pro_sogou' } } as const;
		expect(() => encodeBigModelWebSearch({ ...request, providerOptions })).toThrow(/^limit:/u);
		expect(() => encodeBigModelWebSearch({ ...request, providerOptions, limit: 20, range: 'w', includeDomains: ['test.example'] })).toThrow(/^limit:/u);
		expect(encodeBigModelWebSearch({ query: 'cats', searchIntent: false, range: 'w', includeDomains: ['test.example'] }).body)
			.toStrictEqual({ search_query: 'cats', search_engine: 'search_std', search_intent: false, search_recency_filter: 'oneWeek', search_domain_filter: 'test.example' });
	});

	it('keeps raw request URL and distinguishes omission, explicit false and zero on Fetch', () => {
		expect(encodeDeepSeekWebFetch({ url })).toEqual({ body: { url }, diagnostics: [] });
		expect(encodeBigModelWebFetch({ url })).toEqual({ body: { url }, diagnostics: [] });
		expect(encodeBigModelWebFetch({ url, live: false, retainImages: false, format: 'text' }).body)
			.toStrictEqual({ url, no_cache: false, retain_images: false, return_format: 'text' });
		expect(encodeBigModelWebFetch({ url, maxAgeSeconds: 0 }).body).toStrictEqual({ url, no_cache: true });
		expect(decodeDeepSeekWebFetch({ url }, { title: '', content: '# Result' })).toStrictEqual({ url, title: '', content: '# Result', format: 'markdown' });
		expect(decodeBigModelWebFetch({ url }, { reader_result: { url: 'https://other.test', content: 'result' } }))
			.toStrictEqual({ url, content: 'result' });
		for (const encode of [encodeDeepSeekWebFetch, encodeBigModelWebFetch]) {
			expect(() => encode({ url, main: true })).toThrow(/^main:/u);
			expect(() => encode({ url, main: false })).toThrow(/^main:/u);
			expect(() => encode({ url: 'https://credentials@example.test' })).toThrow(/^url:/u);
			expect(encode({ url, highlights: false }).diagnostics[0]).toMatchObject({ field: 'highlights' });
		}
	});

	it('rejects malformed raw wire URLs rather than repairing them as URL() would', () => {
		const invalid = [' https://example.test/a', 'https:///example.test/a', 'https:example.test/a'];
		for (const url of invalid) {
			for (const encode of [encodeDeepSeekWebFetch, encodeBigModelWebFetch]) expect(() => encode({ url })).toThrow(/^url:/u);
		}
		const body = { title: '', snippet: '', content: '', summary: '', rerank_score: 0, authority: 0, date: null, site_name: null, site_icon: null };
		expect(decodeDeepSeekWebSearch(request, { results: invalid.map((url) => ({ ...body, url })) }).items).toEqual([]);
		expect(decodeBigModelWebSearch(request, { search_result: invalid.map((link) => ({ link })) }).items).toEqual([]);
		expect(encodeDeepSeekWebFetch({ url, metadata: true }).diagnostics).toMatchObject([{ field: 'metadata', code: 'unsupported-preference' }]);
		expect(encodeDeepSeekWebFetch({ url, metadata: false }).diagnostics).toEqual([]);
	});
});
