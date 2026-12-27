import type { FetchLike } from '@wener/utils';
import { describe, expect, it, vi } from 'vitest';
import { DuckDuckGoClient, type DuckDuckGoClientError } from './index';

describe('DuckDuckGoClient', () => {
	it('uses the free Instant Answer API when it returns results', async () => {
		const calls: string[] = [];
		const client = new DuckDuckGoClient({
			fetch: async (input) => {
				calls.push(String(input));
				return new Response(
					JSON.stringify({
						Heading: 'OpenAI',
						AbstractText: 'OpenAI is an AI research organization.',
						AbstractURL: 'https://en.wikipedia.org/wiki/OpenAI',
						RelatedTopics: [
							{ FirstURL: 'https://duckduckgo.com/OpenAI', Text: 'OpenAI Topic', Result: '<a>OpenAI Topic</a>' },
						],
					}),
					{ status: 200, headers: { 'content-type': 'application/json' } },
				);
			},
		});

		const response = await client.search('openai', { count: 2 });

		expect(calls).toHaveLength(1);
		expect(calls[0]).toContain('api.duckduckgo.com');
		expect(response.source).toBe('instant-answer');
		expect(response.results).toEqual([
			expect.objectContaining({
				title: 'OpenAI',
				url: 'https://en.wikipedia.org/wiki/OpenAI',
				snippet: 'OpenAI is an AI research organization.',
			}),
			expect.objectContaining({ title: 'OpenAI Topic', url: 'https://duckduckgo.com/OpenAI' }),
		]);
	});

	it('treats empty instant answer bodies as no results before html fallback', async () => {
		const calls: string[] = [];
		const client = new DuckDuckGoClient({
			fetch: async (input) => {
				calls.push(String(input));
				if (calls.length === 1) {
					return new Response('', { status: 202, headers: { 'content-type': 'application/x-javascript' } });
				}
				return new Response(
					'<div class="result"><a class="result__a" href="https://example.com/empty">Empty Fallback</a></div>',
					{
						status: 200,
						headers: { 'content-type': 'text/html' },
					},
				);
			},
		});

		const response = await client.search('empty');

		expect(calls).toHaveLength(2);
		expect(response.source).toBe('html');
		expect(response.results[0]).toMatchObject({ title: 'Empty Fallback', url: 'https://example.com/empty' });
	});

	it('passes offset to html search instead of Instant Answer', async () => {
		const calls: string[] = [];
		const client = new DuckDuckGoClient({
			fetch: async (input) => {
				calls.push(String(input));
				return new Response(
					'<div class="result"><a class="result__a" href="https://example.com/page2">Page 2</a></div>',
					{
						status: 200,
						headers: { 'content-type': 'text/html' },
					},
				);
			},
		});

		const response = await client.search('example', { count: 10, offset: 20 });

		expect(calls).toHaveLength(1);
		expect(calls[0]).toContain('html.duckduckgo.com');
		expect(calls[0]).toContain('s=20');
		expect(response.results[0]).toMatchObject({ title: 'Page 2', url: 'https://example.com/page2' });
	});

	it('falls back to html search and extracts result links', async () => {
		const calls: string[] = [];
		const client = new DuckDuckGoClient({
			fetch: async (input) => {
				calls.push(String(input));
				if (calls.length === 1) {
					return new Response(JSON.stringify({ Results: [], RelatedTopics: [] }), {
						status: 200,
						headers: { 'content-type': 'application/json' },
					});
				}
				return new Response(
					[
						'<div class="result results_links">',
						'<a class="result__a" href="/l/?uddg=https%3A%2F%2Fexample.com%2Fa">Example &amp; Result</a>',
						'<a class="result__snippet">Example snippet &amp; detail</a>',
						'</div>',
					].join(''),
					{ status: 200, headers: { 'content-type': 'text/html' } },
				);
			},
		});

		const response = await client.search('example', { count: 1 });

		expect(calls).toHaveLength(2);
		expect(calls[1]).toContain('html.duckduckgo.com');
		expect(new URL(calls[1]).searchParams.has('df')).toBe(false);
		expect(response.source).toBe('html');
		expect(response.results).toEqual([
			expect.objectContaining({
				title: 'Example & Result',
				url: 'https://example.com/a',
				snippet: 'Example snippet & detail',
			}),
		]);
	});

	it.each(['d', 'w', 'm', 'y'])('routes an explicit %s date filter around Instant Answer', async (range) => {
		const fetch = vi.fn<FetchLike>(async () => new Response('', { headers: { 'content-type': 'text/html' } }));
		const client = new DuckDuckGoClient({ fetch });
		await expect(client.search('example', { count: 1, range, offset: 2 })).resolves.toMatchObject({ source: 'html' });
		expect(fetch).toHaveBeenCalledOnce();
		const target = new URL(String(fetch.mock.calls[0][0]));
		expect(target.hostname).toBe('html.duckduckgo.com');
		expect(target.searchParams.get('df')).toBe(range);
		expect(target.searchParams.get('s')).toBe('2');
	});

	it('does not fall back to an unfiltered request when an explicit range is unknown', async () => {
		const fetch = vi.fn<FetchLike>();
		const client = new DuckDuckGoClient({ fetch });
		for (const range of ['past-year', 'W']) {
			await expect(client.search({ query: 'example', range })).rejects.toThrow(/^range:/u);
			await expect(client.htmlSearch('example', 1, range)).rejects.toThrow(/^range:/u);
		}
		expect(fetch).not.toHaveBeenCalled();
	});

	it('keeps the native empty-range sentinel on the unfiltered Instant Answer path', async () => {
		const fetch = vi.fn<FetchLike>(async () => Response.json({ Heading: 'Fixture', AbstractURL: 'https://example.test/' }));
		const client = new DuckDuckGoClient({ fetch });
		await expect(client.search({ query: 'example', range: '' })).resolves.toMatchObject({ source: 'instant-answer' });
		expect(fetch).toHaveBeenCalledOnce();
		const target = new URL(String(fetch.mock.calls[0][0]));
		expect(target.hostname).toBe('api.duckduckgo.com');
		expect(target.searchParams.has('df')).toBe(false);
	});

	it('omits df for the native empty sentinel in a direct HTML search', async () => {
		const fetch = vi.fn<FetchLike>(async () => new Response('', { headers: { 'content-type': 'text/html' } }));
		const client = new DuckDuckGoClient({ fetch });
		await expect(client.htmlSearch('example', 1, '', 0)).resolves.toMatchObject({ source: 'html' });
		expect(fetch).toHaveBeenCalledOnce();
		const target = new URL(String(fetch.mock.calls[0][0]));
		expect(target.hostname).toBe('html.duckduckgo.com');
		expect(target.searchParams.has('df')).toBe(false);
	});

	it('deduplicates html results by canonical URL', async () => {
		const client = new DuckDuckGoClient({
			fetch: async (input) => {
				if (String(input).includes('api.duckduckgo.com')) {
					return new Response(JSON.stringify({ Results: [], RelatedTopics: [] }), {
						status: 200,
						headers: { 'content-type': 'application/json' },
					});
				}
				return new Response(
					[
						'<div class="result"><a class="result__a" href="https://example.com/a">First</a></div>',
						'<div class="result"><a class="result__a" href="https://example.com/a?ref=ddg">Duplicate</a></div>',
						'<div class="result"><a class="result__a" href="https://example.com/b">Second</a></div>',
					].join(''),
					{ status: 200, headers: { 'content-type': 'text/html' } },
				);
			},
		});

		const response = await client.search('dedupe', { count: 10 });

		expect(response.results.map((item) => item.url)).toEqual(['https://example.com/a', 'https://example.com/b']);
	});

	it('throws DuckDuckGoClientError with response details', async () => {
		const client = new DuckDuckGoClient({
			fetch: async () => new Response('blocked', { status: 403, statusText: 'Forbidden' }),
		});

		await expect(client.instantAnswer('blocked')).rejects.toMatchObject({
			name: 'DuckDuckGoClientError',
			status: 403,
			message: expect.stringContaining('403'),
		} satisfies Partial<DuckDuckGoClientError>);
	});

	it('rejects an already aborted search before fetch even with a timeout', async () => {
		const fetch = vi.fn<FetchLike>();
		const reason = new Error('cancelled');
		const client = new DuckDuckGoClient({ fetch, timeout: 1000 });
		await expect(client.search('example', { signal: AbortSignal.abort(reason) })).rejects.toBe(reason);
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each([0, 20])('propagates cancellation during fetch for offset %i and clears timeout', async (offset) => {
		vi.useFakeTimers();
		try {
			const controller = new AbortController();
			const reason = new Error('cancelled');
			const fetch = vi.fn<FetchLike>(async (_input, init) => {
				controller.abort(reason);
				expect(init?.signal?.reason).toBe(reason);
				throw new Error('transport failure after cancellation');
			});
			const client = new DuckDuckGoClient({ fetch, timeout: 1000 });
			await expect(client.search({ query: 'example', offset, signal: controller.signal })).rejects.toBe(reason);
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});

	it('preserves the same signal on HTML fallback', async () => {
		const controller = new AbortController();
		const fetch = vi
			.fn<FetchLike>()
			.mockResolvedValueOnce(Response.json({}))
			.mockResolvedValueOnce(new Response('<a class="result__a" href="https://example.com">Example</a>'));
		const client = new DuckDuckGoClient({ fetch });
		await expect(client.search('example', { signal: controller.signal })).resolves.toMatchObject({ source: 'html' });
		expect(fetch.mock.calls.map(([, init]) => init?.signal)).toEqual([controller.signal, controller.signal]);
	});

	it('keeps abort reason during response parsing and does not fall back', async () => {
		const controller = new AbortController();
		const reason = new Error('cancelled while parsing');
		const response = Response.json({});
		vi.spyOn(response, 'text').mockImplementation(async () => {
			controller.abort(reason);
			throw new Error('body read failed');
		});
		const fetch = vi.fn<FetchLike>(async () => response);
		const client = new DuckDuckGoClient({ fetch, timeout: 1000 });
		await expect(client.search('example', { signal: controller.signal })).rejects.toBe(reason);
		expect(fetch).toHaveBeenCalledTimes(1);
	});

	it('aborts an in-flight search on timeout and cleans the timer', async () => {
		vi.useFakeTimers();
		try {
			const fetch = vi.fn<FetchLike>(
				async (_input, init) =>
					new Promise((_resolve, reject) => {
						init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
					}),
			);
			const client = new DuckDuckGoClient({ fetch, timeout: 25 });
			const result = expect(client.search('example')).rejects.toMatchObject({ name: 'AbortError' });
			await vi.advanceTimersByTimeAsync(25);
			await result;
			expect(fetch).toHaveBeenCalledTimes(1);
			expect(vi.getTimerCount()).toBe(0);
		} finally {
			vi.useRealTimers();
		}
	});
});
