import { describe, expect, it, vi } from 'vitest';
import { type FetchRequest, FetchServiceCapability } from '../../fetch';
import { ServiceRegistry } from '../../registry';
import { createServiceRuntime, ServiceProviderRegistry } from '../../runtime';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { SearchServiceCapability } from '../../search/ISearchService';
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
		page: { reader_result: { title: 'Trees', content: '# Trees', url: 'https://unrelated.test/', metadata: { keywords: 'trees' } } },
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

	it('rejects dispatch before provider construction or secret lookup', async () => {
		const emit = vi.fn<typeof globalThis.fetch>();
		const create = vi.fn(profile.definition.create);
		const getEnv = vi.fn();
		const runtime = createServiceRuntime({
			context: { services: { chosen: { provider: profile.definition.name, readOnly: true, options: { apiKey: 'env:FIXTURE' } } } },
			providers: new ServiceProviderRegistry([createServiceProviderAdapter({ ...profile.definition, create })]),
			fetch: emit, getEnv,
		});
		try {
			for (const request of [{ query: 'trees', offset: 1 }, { query: 'trees', safeSearch: 'strict' }]) {
				await expect(runtime.call({ params: { service: 'chosen' }, body: { toolName: 'search', input: request } }))
					.rejects.toThrow(request.offset ? /^offset:/u : /^safeSearch:/u);
			}
			expect(create).not.toHaveBeenCalled();
			expect(getEnv).not.toHaveBeenCalled();
			expect(emit).not.toHaveBeenCalled();
		} finally {
			await runtime.close();
		}
	});

	it('decodes against the same validated intent sent on the wire, not mutable caller state', async () => {
		let resolve = (_response: Response) => {};
		const emit = vi.fn<typeof globalThis.fetch>(() => new Promise((done) => { resolve = done; }));
		const config = { provider: profile.definition.name, readOnly: true, options: { apiKey: 'fixture' } };
		const registry = new ServiceRegistry({ context: { services: { chosen: config } }, fetch: emit }).register(profile.definition);
		try {
			const search = await registry.load(SearchServiceCapability, 'chosen');
			const fetch = await registry.load(FetchServiceCapability, 'chosen');
			const query = { query: 'trees', raw: false, limit: 5, content: { text: false } };
			const pending = search.search(query);
			query.query = 'mutable';
			query.raw = true;
			query.content.text = true;
			resolve(Response.json(profile.results));
			expect(JSON.parse(String(emit.mock.lastCall?.[1]?.body))).toStrictEqual(profile.searchBody);
			expect(await pending).not.toHaveProperty('raw');
			const request: FetchRequest = { url, raw: false, metadata: false, format: 'markdown' };
			const page = fetch.fetch(request);
			request.url = 'https://mutated.test';
			request.raw = true;
			request.metadata = true;
			request.format = 'text';
			resolve(Response.json(profile.page));
			expect(JSON.parse(String(emit.mock.lastCall?.[1]?.body))).toMatchObject({ url });
			const result = await page;
			expect(result).toMatchObject({ url, format: 'markdown' });
			expect(result).not.toHaveProperty('raw');
			expect(result).not.toHaveProperty('metadata');
		} finally {
			await registry.close();
		}
	});

	it('cancels an HTTP error response without pulling its body or exposing cleanup failure', async () => {
		const cancel = vi.fn(async () => { throw new Error('private cleanup detail'); });
		const pull = vi.fn();
		const emit = vi.fn<typeof globalThis.fetch>(async () => new Response(
			new ReadableStream({ pull, cancel }, { highWaterMark: 0 }), { status: 403 },
		));
		const config = { provider: profile.definition.name, readOnly: true, options: { apiKey: 'fixture' } };
		const registry = new ServiceRegistry({ context: { services: { chosen: config } }, fetch: emit }).register(profile.definition);
		try {
			const fetch = await registry.load(FetchServiceCapability, 'chosen');
			await expect(fetch.fetch({ url })).rejects.toThrow(`${profile.definition.name} web request failed`);
			expect(cancel).toHaveBeenCalledOnce();
			expect(pull).not.toHaveBeenCalled();
		} finally {
			await registry.close();
		}
	});

	it.each(['response-ready', 'during-cleanup'])('preserves caller cancellation racing HTTP 403 (%s)', async (timing) => {
		const controller = new AbortController();
		const reason = new DOMException('Fixture caller interrupted', 'AbortError');
		const pull = vi.fn();
		const cancel = vi.fn(async () => {
			if (timing === 'during-cleanup') controller.abort(reason);
			throw new Error('private cleanup detail');
		});
		const emit = vi.fn<typeof globalThis.fetch>(async (_, init) => {
			expect(init?.signal).toBe(controller.signal);
			const response = new Response(new ReadableStream({ pull, cancel }, { highWaterMark: 0 }), { status: 403 });
			if (timing === 'response-ready') controller.abort(reason);
			return response;
		});
		const config = { provider: profile.definition.name, readOnly: true, options: { apiKey: 'fixture' } };
		const registry = new ServiceRegistry({ context: { services: { chosen: config } }, fetch: emit }).register(profile.definition);
		try {
			const fetch = await registry.load(FetchServiceCapability, 'chosen');
			await expect(fetch.fetch({ url }, { signal: controller.signal })).rejects.toBe(reason);
			expect(cancel).toHaveBeenCalledOnce();
			expect(pull).not.toHaveBeenCalled();
		} finally {
			await registry.close();
		}
	});
});
