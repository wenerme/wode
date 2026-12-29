import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChatConfig } from '../server/schema';
import { createChatHandler } from './handler';

describe('Chat Handler', () => {
	const config: ChatConfig = {
		models: [
			{
				name: 'test-model',
				baseUrl: 'http://127.0.0.1:31235',
				adapter: 'openai',
			},
			{
				name: 'qwen*',
				baseUrl: 'http://127.0.0.1:31235',
				adapter: 'openai',
			},
		],
	};

	const app = createChatHandler({ config });

	describe('models endpoint', () => {
		it('should list configured models', async () => {
			const res = await app.request('/v1/models');
			expect(res.status).toBe(200);

			const data = await res.json();
			expect(data.object).toBe('list');
			expect(data.data).toHaveLength(2);
			expect(data.data.map((m: any) => m.id)).toContain('test-model');
			expect(data.data.map((m: any) => m.id)).toContain('qwen*');
		});

		const source = {
			name: 'alpha/*',
			baseUrl: 'https://alpha.invalid/proxy/v1/',
			fetchUpstreamModels: true,
			apiKey: 'test-only',
			headers: { 'X-Tenant': 'demo' },
		};
		const endpoint = 'https://alpha.invalid/proxy/v1/models';

		afterEach(() => {
			vi.restoreAllMocks();
			vi.unstubAllGlobals();
		});

		function mockPages(...pages: unknown[]) {
			const request = vi.fn(async (_url: string, _init: RequestInit) => {
				const page = pages.shift();
				if (page instanceof Error) throw page;
				return page instanceof Response ? page : Response.json(page ?? { data: [] });
			});
			vi.stubGlobal('fetch', request);
			return request;
		}

		async function list(models: ChatConfig['models'] = [source], query = 'fetch=true') {
			const handler = createChatHandler({ config: { models } });
			const res = await handler.request(`/v1/models?${query}`);
			expect(res.status).toBe(200);
			return (await res.json()) as { object: string; data: Array<{ id: string }> };
		}

		it('requires both fetch flags and a base URL', async () => {
			const request = mockPages();
			await list([source], 'limit=1');
			await list([
				{ ...source, fetchUpstreamModels: false },
				{ name: 'local', fetchUpstreamModels: true },
			]);
			expect(request).not.toHaveBeenCalled();
		});

		it('keeps the legacy single request and model defaults', async () => {
			const request = mockPages({ object: 'list', data: [{ id: 'remote' }] });
			const { data } = await list();
			expect(request.mock.calls.map(([url]) => url)).toEqual([endpoint]);
			expect(data[1]).toMatchObject({ id: 'remote', object: 'model', owned_by: 'alpha' });
		});

		it('uses only the upstream cursor, keeps headers and returns one unpaged list', async () => {
			const request = mockPages(
				{ data: [{ id: 'x' }], has_more: true, last_id: 'a/b+c&d=?#' },
				{ data: [{ id: 'y' }], has_more: true, last_id: 'second' },
				{ data: [{ id: 'z' }], has_more: false, last_id: 'z' },
			);
			const result = await list([source], 'fetch=true&after=client&limit=1&order=asc');
			expect(request.mock.calls.map(([url]) => url)).toEqual([
				endpoint,
				`${endpoint}?after=a%2Fb%2Bc%26d%3D%3F%23`,
				`${endpoint}?after=second`,
			]);
			for (const [, init] of request.mock.calls) {
				expect(init.headers).toMatchObject({ Authorization: 'Bearer test-only', 'X-Tenant': 'demo' });
			}
			expect(Object.keys(result).sort()).toEqual(['data', 'object']);
			expect(result.object).toBe('list');
			expect(result.data.map((m) => m.id)).toEqual([source.name, 'x', 'y', 'z']);
		});

		it.each([undefined, null, '', '  ', 7])('stops on unusable last_id %j', async (last_id) => {
			const request = mockPages({ data: [{ id: 'x' }], has_more: true, last_id });
			expect((await list()).data.map((m) => m.id)).toEqual([source.name, 'x']);
			expect(request).toHaveBeenCalledTimes(1);
		});

		it.each([
			{ data: [], has_more: true, last_id: 'x' },
			{ data: {}, has_more: true, last_id: 'x' },
			{ data: [{ id: 'x' }], has_more: 'true', last_id: 'x' },
		])('does not follow malformed pages %j', async (page) => {
			const request = mockPages(page);
			await list();
			expect(request).toHaveBeenCalledTimes(1);
		});

		it('keeps valid rows and stops before reusing a cursor in a cycle', async () => {
			const request = mockPages(
				{ data: [{ id: 'x' }], has_more: true, last_id: 'a' },
				{ data: [{ id: 'y' }], has_more: true, last_id: 'b' },
				{ data: [{ id: 'z' }], has_more: true, last_id: 'a' },
			);
			expect((await list()).data.map((m) => m.id)).toEqual([source.name, 'x', 'y', 'z']);
			expect(request).toHaveBeenCalledTimes(3);
		});

		it('prefers configured metadata and the first upstream row across pages and sources', async () => {
			const request = mockPages(
				{ data: [null, {}, { id: 'local' }, { id: 'x', owned_by: 'first' }], has_more: true, last_id: 'x' },
				{ data: [{ id: 'x' }], has_more: true, last_id: 'next' },
				{ data: [{ id: 'y' }, { id: 'y' }] },
				{ data: [{ id: 'x' }], has_more: true, last_id: 'x' },
				{ data: [{ id: 'z' }] },
			);
			const { data } = await list([
				source,
				{ name: 'local', contextWindow: 4096 },
				{ ...source, name: 'beta/*', baseUrl: 'https://beta.invalid' },
			]);
			expect(data.map((m) => m.id).sort()).toEqual(['alpha/*', 'beta/*', 'local', 'x', 'y', 'z']);
			expect(data.find((m) => m.id === 'local')).toMatchObject({ owned_by: 'mcps', context_window: 4096 });
			expect(data.find((m) => m.id === 'x')).toMatchObject({ owned_by: 'first' });
			expect(request.mock.calls[4][0]).toBe('https://beta.invalid/v1/models?after=x');
		});

		it.each([Response.json({}, { status: 400 }), new Error('offline'), new Response('{')])(
			'keeps earlier results and continues with the next source after failure %#',
			async (failure) => {
				const request = mockPages({ data: [{ id: 'x' }], has_more: true, last_id: 'x' }, failure, {
					data: [{ id: 'y' }],
				});
				const { data } = await list([source, { ...source, name: 'beta', baseUrl: 'https://beta.invalid' }]);
				expect(data.map((m) => m.id).sort()).toEqual(['alpha/*', 'beta', 'x', 'y']);
				expect(request.mock.calls.map(([url]) => url)).toEqual([
					endpoint,
					`${endpoint}?after=x`,
					'https://beta.invalid/v1/models',
				]);
			},
		);

		it('counts failed requests against the shared limit while retaining local models', async () => {
			const request = mockPages(...Array.from({ length: 33 }, () => new Response(null, { status: 503 })));
			const models = Array.from({ length: 33 }, (_, i) => ({ ...source, name: `provider-${i}` }));
			expect((await list(models)).data).toHaveLength(33);
			expect(request).toHaveBeenCalledTimes(32);
		});

		it('uses one deadline across pages and sources, without sleeping', async () => {
			const deadline = new AbortController();
			const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal);
			const request = mockPages()
				.mockResolvedValueOnce(Response.json({ data: [{ id: 'x' }], has_more: true, last_id: 'x' }))
				.mockImplementationOnce(async () => {
					deadline.abort();
					throw new Error('timeout');
				});
			const result = await list([source, { ...source, name: 'beta' }]);
			expect(timeout).toHaveBeenCalledWith(10_000);
			expect(timeout).toHaveBeenCalledTimes(1);
			expect(request).toHaveBeenCalledTimes(2);
			expect(request.mock.calls[1][1].signal).toBe(request.mock.calls[0][1].signal);
			expect(request.mock.calls[1][1].signal?.aborted).toBe(true);
			expect(result.data.map((m) => m.id)).toEqual([source.name, 'x', 'beta']);
		});

		it('does not start discovery for an already cancelled request', async () => {
			const request = mockPages();
			const handler = createChatHandler({ config: { models: [source] } });
			await handler.request('/v1/models?fetch=true', { signal: AbortSignal.abort() });
			expect(request).not.toHaveBeenCalled();
		});

		it('bounds endless unique cursors per source and per incoming request, including page one', async () => {
			const request = mockPages(
				...Array.from({ length: 40 }, (_, i) => ({ data: [{ id: `m${i}` }], has_more: true, last_id: `m${i}` })),
			);
			const sources = Array.from({ length: 5 }, (_, i) => ({
				...source,
				name: `s${i}`,
				baseUrl: `https://s${i}.invalid`,
			}));
			const { data } = await list(sources);
			expect(request).toHaveBeenCalledTimes(32);
			expect(request.mock.calls[8][0]).toBe('https://s1.invalid/v1/models');
			expect(data).toHaveLength(32 + sources.length);
			expect(data).toContainEqual(expect.objectContaining({ id: 's4' }));
			await list();
			expect(request).toHaveBeenCalledTimes(40);
		});
	});

	describe('chat completions validation', () => {
		it('should reject requests without model', async () => {
			const res = await app.request('/v1/chat/completions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					messages: [{ role: 'user', content: 'Hello' }],
				}),
			});
			expect(res.status).toBe(400);
		});

		it('should reject requests without messages', async () => {
			const res = await app.request('/v1/chat/completions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'test-model',
				}),
			});
			expect(res.status).toBe(400);
		});

		it('should reject unconfigured model', async () => {
			const res = await app.request('/v1/chat/completions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'unknown-model',
					messages: [{ role: 'user', content: 'Hello' }],
				}),
			});
			expect(res.status).toBe(404);

			const data = await res.json();
			expect(data.error.code).toBe('model_not_found');
		});

		it('should match wildcard model patterns', async () => {
			// This will fail at upstream request, but it should pass model resolution
			const res = await app.request('/v1/chat/completions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'qwen3-vl-8b-instruct',
					messages: [{ role: 'user', content: 'Hello' }],
				}),
			});
			// Should not be 404 (model found), but might be 500 (upstream error in test env)
			expect(res.status).not.toBe(404);
		});
	});

	describe('anthropic messages validation', () => {
		it('should reject requests without required fields', async () => {
			const res = await app.request('/v1/messages', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					model: 'test-model',
					messages: [{ role: 'user', content: 'Hello' }],
					// missing max_tokens
				}),
			});
			expect(res.status).toBe(400);
		});
	});
});

// Integration tests that require network access
describe.skip('Chat Handler Integration', () => {
	const config: ChatConfig = {
		models: [
			{
				name: 'qwen*',
				baseUrl: 'http://127.0.0.1:31235',
				adapter: 'openai',
			},
		],
	};

	const app = createChatHandler({ config });

	it('should complete chat with local model', async () => {
		const res = await app.request('/v1/chat/completions', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				model: 'qwen3-vl-8b-instruct',
				messages: [{ role: 'user', content: 'Say hello in one word' }],
				max_tokens: 50,
			}),
		});

		expect(res.status).toBe(200);
		const data = await res.json();
		expect(data.object).toBe('chat.completion');
		expect(data.choices).toHaveLength(1);
		expect(data.choices[0].message.role).toBe('assistant');
		expect(data.choices[0].message.content).toBeTruthy();
	}, 30000);
});
