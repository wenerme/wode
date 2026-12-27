import type { ServiceProvider } from '@wener/common/service';
import { createExaService } from '@wener/common/service/provider/exa';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { createWebCli } from './web';

const targets = ['https://example.test/a', 'https://example.test/b'];

function fixture(cancelFirstFetch = false) {
	const abort = new AbortController();
	const calls: { provider: string; tool: string; body: Record<string, unknown>; signal: AbortSignal | null | undefined }[] = [];
	const fetch = vi.fn<typeof globalThis.fetch>(async (input, init) => {
		const { host, pathname } = new URL(String(input));
		const provider = host.split('.')[0];
		const tool = pathname.endsWith('search') ? 'search' : 'fetch';
		if (!['deepseek', 'bigmodel'].includes(provider)) throw new Error('Transport escaped the fixture');
		const body = JSON.parse(String(init?.body));
		calls.push({ provider, tool, body, signal: init?.signal });
		if (tool === 'fetch' && cancelFirstFetch) abort.abort();
		if (provider === 'deepseek') {
			if (tool === 'fetch') return Response.json({ title: 'Article', content: '# DeepSeek' });
			return Response.json({ results: targets.map((url) => ({
				url, title: 'Page', snippet: 'Snippet', summary: '', content: '# Full body',
				date: null, site_name: null, site_icon: null, rerank_score: 0, authority: 0,
			})) });
		}
		if (tool === 'fetch') return Response.json({ reader_result: { content: '# BigModel', url: 'https://other.test/' } });
		return Response.json({ request_id: 'fixture', search_result: targets.map((url) => ({ link: url, content: 'Result summary' })) });
	});
	const config = createMemoryCliConfigStore({
		services: [
			{ name: 'discovery', type: 'deepseek', baseUrl: 'https://deepseek.test', options: { apiKey: 'fixture' } },
			{ name: 'reader', type: 'bigmodel', baseUrl: 'https://bigmodel.test', options: { apiKey: 'fixture' } },
		],
		defaults: { search: 'discovery', fetch: 'reader' },
	});
	const io = { signal: abort.signal, stdout: vi.fn(), stderr: vi.fn() };
	const readText = vi.fn(async () => 'stdin query');
	const cli = createWebCli({ config, fetch, readText });
	return { calls, io, readText, run: (line: string) => cli.executeLine(line, io) };
}

describe('actual web CLI with registered vendors', () => {
	it('preserves the existing CSV/value service-first output even with a supplier extension', async () => {
		const url = targets[0];
		const provider: ServiceProvider = {
			name: 'format-fixture', capabilities: ['fetch'], create: () => ({
				async getSchema() { return { tools: { fetch: { inputSchema: {}, annotations: { readOnlyHint: true } } } }; },
				async call() { return { content: 'Page', url, service: 'spoof', raw: 'opaque' }; },
			}),
		};
		const cli = createWebCli({ providers: [provider], config: createMemoryCliConfigStore({ services: [{ name: 'reader', type: provider.name }] }) });
		const io = { signal: new AbortController().signal, stdout: vi.fn() };
		await cli.executeLine(`fetch '${url}' --output csv`, io);
		expect(io.stdout.mock.lastCall![0]).toBe(`service,url,content,raw\nreader,${url},Page,\n`);
		await cli.executeLine(`fetch '${url}' --output value`, io);
		expect(io.stdout.mock.lastCall![0].split('\n').slice(0, 3)).toEqual(['reader', url, 'Page']);
	});

	it('reports explicit legacy unsupported preferences on stderr without turning them into failures', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
			const { host } = new URL(String(input));
			if (host === 'r.jina.ai') return Response.json({ data: { url: targets[1], content: 'Jina content' } });
			if (host === 'example.test') return new Response('Direct content');
			return Response.json({ Heading: 'DDG', AbstractURL: targets[0], AbstractText: 'Summary' });
		});
		const config = createMemoryCliConfigStore({ services: [
			{ name: 'local', type: 'direct' }, { name: 'jina', type: 'jina' }, { name: 'ddg', type: 'ddg' },
		] });
		const cli = createWebCli({ fetch, config });
		const io = { signal: new AbortController().signal, stdout: vi.fn(), stderr: vi.fn() };
		for (const service of ['local', 'jina']) {
			io.stdout.mockClear();
			io.stderr.mockClear();
			await cli.executeLine(`fetch '${targets[0]}' --service ${service} --no-text --summary --highlights --json`, io);
			expect(io.stdout).toHaveBeenCalledOnce();
			const output = JSON.parse(io.stdout.mock.lastCall![0]);
			expect(output.url).toBe(targets[0]);
			expect(output.diagnostics.map(({ field }: { field: string }) => field)).toEqual(['text', 'summary', 'highlights']);
			expect(io.stderr.mock.calls.flat().join('\n')).toMatch(/text:.*\n.*summary:.*\n.*highlights:/u);
		}
		io.stdout.mockClear();
		io.stderr.mockClear();
		await cli.executeLine('search cats --service ddg --summary --no-text --json', io);
		expect(io.stdout).toHaveBeenCalledOnce();
		expect(io.stderr.mock.calls.flat().join('\n')).toContain('content.summary');
		expect(JSON.parse(io.stdout.mock.lastCall![0]).diagnostics).toHaveLength(2);
		const seen = fetch.mock.calls.length;
		await expect(cli.executeLine('search cats --service ddg --safe-search strict --json', io)).rejects.toThrow(/^safeSearch:/u);
		expect(fetch).toHaveBeenCalledTimes(seen);
	});

	it('preserves the legacy Exa CLI profile without putting it in the SDK input defaults', async () => {
		const emit = vi.fn<typeof globalThis.fetch>(async () => Response.json({ results: [] }));
		const options = { apiKey: 'fixture', baseUrl: 'https://exa.test' };
		const config = createMemoryCliConfigStore({ services: [{ name: 'exa-fixture', type: 'exa', baseUrl: options.baseUrl, options: { apiKey: options.apiKey } }] });
		const io = { signal: new AbortController().signal, stdout: vi.fn(), stderr: vi.fn() };
		const cli = createWebCli({ config, fetch: emit });
		await createExaService({ ...options, fetch: emit }).search.search({ query: 'cats', content: { summary: true } });
		await cli.executeLine('search cats --summary --json', io);
		await cli.executeLine('search cats --summary --highlights --max-characters 260 --json', io);
		await cli.executeLine('search cats --no-highlights --json', io);
		const wire = emit.mock.calls.map(([, init]) => JSON.parse(String(init?.body)));
		expect(wire[0]).toStrictEqual({ query: 'cats', numResults: 10, contents: { text: false, highlights: true, summary: true } });
		expect(wire[1]).toStrictEqual({ query: 'cats', type: 'auto', numResults: 10, contents: { text: false, highlights: { maxCharacters: 260 }, summary: true } });
		expect(wire[2]).toStrictEqual(wire[1]);
		expect(wire[3].contents.highlights).toBe(false);
		expect(io.stderr).not.toHaveBeenCalled();
	});

	it.each([
		['discovery', 'deepseek', { query: 'cats', count: 5, need_content: false }],
		['reader', 'bigmodel', { search_query: 'cats', search_engine: 'search_std', search_intent: false, count: 5 }],
	] as const)('search-only through %s neither selects nor calls a fetch tool', async (name, provider, body) => {
		const { run, calls, io } = fixture();
		await run(`search cats --service ${name} --limit 5 --offset 0 --no-content --json`);
		expect(calls).toEqual([{ provider, tool: 'search', body, signal: io.signal }]);
		const output = JSON.parse(io.stdout.mock.lastCall![0]);
		expect(output).toMatchObject({ service: name, offset: 0, results: [{ url: targets[0] }, { url: targets[1] }] });
		if (provider === 'deepseek') {
			expect(output.results[0]).toMatchObject({ text: '# Full body', highlight: 'Snippet', score: 0 });
			expect(io.stderr).not.toHaveBeenCalled();
		} else {
			expect(output.diagnostics[0]).toMatchObject({ field: 'content.text' });
			expect(io.stderr.mock.calls.flat().join(' ')).toContain('content.text');
		}
		expect(io.stdout).toHaveBeenCalledOnce();
	});

	it.each([
		['discovery', 'deepseek', '', {}],
		['reader', 'bigmodel', '--max-age-seconds 0 --no-retain-images --content-format text', { no_cache: true, return_format: 'text', retain_images: false }],
	] as const)('fetch-only through %s does not force an implicit main preference', async (name, provider, flags, extra) => {
		const { run, io, calls } = fixture();
		await run(`fetch '${targets[0]}' --service ${name} ${flags} --json`);
		expect(calls).toEqual([{ provider, tool: 'fetch', body: { url: targets[0], ...extra }, signal: io.signal }]);
		expect(JSON.parse(io.stdout.mock.lastCall![0])).toMatchObject({ service: name, url: targets[0] });
		await expect(run(`fetch '${targets[0]}' --service ${name} --main --json`)).rejects.toThrow(/^main:/u);
		expect(calls).toHaveLength(1);
	});

	it('rejects unsupported explicit intent before stdin or any tool and warns only for explicit enhancements', async () => {
		const { run, calls, io, readText } = fixture();
		await expect(run('search --safe-search strict --json')).rejects.toThrow(/^safeSearch:/u);
		await expect(run('search cats --fetch --fetch-no-main')).rejects.toThrow(/^main:/u);
		expect(calls).toHaveLength(0);
		expect(readText).not.toHaveBeenCalled();
		await run('search cats --summary --json');
		expect(JSON.parse(io.stdout.mock.lastCall![0]).diagnostics.map(({ field }: { field: string }) => field)).toEqual(['content.summary']);
		await run('search cats --summary --highlights --max-characters 260 --json');
		expect(JSON.parse(io.stdout.mock.lastCall![0]).diagnostics.map(({ field }: { field: string }) => field))
			.toEqual(['content.summary', 'content.highlights', 'content.maxCharacters']);
	});

	it('search and fetch select separate read-only services; cancellation stops the sequence', async () => {
		const line = 'search cats --service discovery --fetch-limit 2 --fetch-service reader --json';
		const ok = fixture();
		await ok.run(line);
		expect(ok.calls.map(({ provider, tool }) => `${provider}.${tool}`)).toEqual(['deepseek.search', 'bigmodel.fetch', 'bigmodel.fetch']);
		expect(ok.calls.slice(1).map(({ body }) => body)).toEqual(targets.map((url) => ({ url })));
		expect(JSON.parse(ok.io.stdout.mock.lastCall![0]).fetched.map(({ service, url }: { service: string; url: string }) => [service, url]))
			.toEqual(targets.map((url) => ['reader', url]));
		const cancelled = fixture(true);
		await expect(cancelled.run(line)).rejects.toThrow(/aborted/iu);
		expect(cancelled.calls.map(({ provider, tool }) => `${provider}.${tool}`)).toEqual(['deepseek.search', 'bigmodel.fetch']);
		expect(cancelled.calls.every(({ signal }) => signal === cancelled.io.signal)).toBe(true);
		expect(cancelled.io.stdout).not.toHaveBeenCalled();
	});
});
