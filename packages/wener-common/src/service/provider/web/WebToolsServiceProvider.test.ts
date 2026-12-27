import { describe, expect, it, vi } from 'vitest';
import { FetchServiceCapability } from '../../fetch';
import { ServiceRegistry } from '../../registry';
import { SearchServiceCapability } from '../../search/ISearchService';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { BigModelWebServiceProvider, DeepSeekWebServiceProvider } from './index';

const url = 'https://example.test/forest';
const profiles = [
	{
		definition: DeepSeekWebServiceProvider, searchPath: '/v1/tools/search', fetchPath: '/v1/tools/fetch',
		searchBody: { query: 'trees', count: 5, need_content: false },
		results: { results: [{ title: 'Trees', url, snippet: 'Snippet', summary: '', content: 'Body', rerank_score: 0, authority: 0, date: null, site_name: null, site_icon: null }] },
		page: { title: 'Trees', content: '# Trees' },
	},
	{
		definition: BigModelWebServiceProvider, searchPath: '/api/paas/v4/web_search', fetchPath: '/api/paas/v4/reader',
		searchBody: { search_query: 'trees', search_engine: 'search_std', search_intent: false, count: 5 },
		results: { search_result: [{ title: 'Trees', link: url, content: 'Excerpt' }] },
		page: { reader_result: { title: 'Trees', content: '# Trees', url: 'https://unrelated.test/' } },
	},
];

describe.each(profiles)('$definition.name web provider', (profile) => {
	it('loads both actual capabilities and uses separate native methods and payloads', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
			Response.json(String(url).endsWith(profile.searchPath) ? profile.results : profile.page),
		);
		const config = { provider: profile.definition.name, readOnly: true, baseUrl: 'https://proxy.test/prefix', options: { apiKey: 'fixture-only' } };
		const registry = new ServiceRegistry({ context: { services: { fixture: config } }, fetch });
		registry.register(profile.definition);
		try {
			const search = await registry.load(SearchServiceCapability, 'fixture');
			const reader = await registry.load(FetchServiceCapability, 'fixture');
			const signal = new AbortController().signal;
			expect(await search.search({ query: 'trees', limit: 5, offset: 0, content: { text: false } }, { signal }))
				.toMatchObject({ items: [{ title: 'Trees', url }] });
			expect(await reader.fetch({ url }, { signal })).toMatchObject({ url, content: '# Trees' });
			expect(search.readOnly && reader.readOnly).toBe(true);
			expect(fetch.mock.calls.map(([target, init]) => [target, init?.method, JSON.parse(String(init?.body)), init?.signal, init?.redirect]))
				.toEqual([
					[`https://proxy.test/prefix${profile.searchPath}`, 'POST', profile.searchBody, signal, 'error'],
					[`https://proxy.test/prefix${profile.fetchPath}`, 'POST', { url }, signal, 'error'],
				]);
			expect(new Headers(fetch.mock.calls[0][1]?.headers).get('authorization')).toBe('Bearer fixture-only');
			const adapter = createServiceProviderAdapter(profile.definition);
			for (const tool of Object.values(adapter.tools ?? {})) expect(tool.annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
			expect(Object.keys(adapter.tools ?? {}).sort()).toEqual(['fetch', 'search']);
		} finally {
			await registry.close();
		}
	});

	it('rejects constraints before I/O and sanitizes failed or cancelled wire calls', async () => {
		const controller = new AbortController();
		const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({ error: { message: 'private upstream detail' } }, { status: 400 }));
		const config = { provider: profile.definition.name, readOnly: true, options: { apiKey: 'fixture-only' } };
		const registry = new ServiceRegistry({ context: { services: { fixture: config } }, fetch });
		registry.register(profile.definition);
		try {
			const service = await registry.load(FetchServiceCapability, 'fixture');
			await expect(service.fetch({ url, main: false })).rejects.toThrow(/^main:/u);
			expect(fetch).not.toHaveBeenCalled();
			await expect(service.fetch({ url })).rejects.toThrow(`${profile.definition.name} web request failed`);
			controller.abort();
			await expect(service.fetch({ url }, { signal: controller.signal })).rejects.toThrow(/aborted/iu);
			expect(fetch).toHaveBeenCalledTimes(1);
		} finally {
			await registry.close();
		}
	});
});
