import type { FetchLike } from '@wener/utils';
import { describe, expect, it, vi } from 'vitest';
import { connectHttpMcp, connectMcpServer as connectBrowserMcpServer, parseHttpResponse } from './index';
import { connectMcpServer } from './node';

function setFetch(fetch: FetchLike) {
	vi.stubGlobal('fetch', fetch);
}

describe('MCP HTTP response parsing', () => {
	it('keeps ordinary JSON containing data: as JSON', () => {
		const response = parseHttpResponse(
			'{"jsonrpc":"2.0","id":1,"result":{"text":"data: value"}}',
			1,
			'application/json',
		);
		expect(response.result.text).toBe('data: value');
	});

	it('groups multiline SSE data and selects the requested response', () => {
		const response = parseHttpResponse(
			': keep-alive\n\n' + 'data: {"jsonrpc":"2.0",\n' + 'data: "id":1,"result":{"ok":true}}\n\n',
			1,
			'text/event-stream',
		);
		expect(response.result.ok).toBe(true);
	});

	it('rejects stdio transport from the browser-safe entrypoint', async () => {
		await expect(
			connectBrowserMcpServer({ transport: 'stdio', command: 'node' }, new AbortController().signal),
		).rejects.toThrow('@wener/client/mcp/node');
	});

	it('cleans up failed HTTP requests without an unhandled rejection', async () => {
		const originalFetch = globalThis.fetch;
		setFetch(async () => new Response('blocked', { status: 500 }));
		try {
			await expect(
				connectMcpServer(
					{ transport: 'http', url: 'https://example.com/mcp', enabled: true },
					new AbortController().signal,
				),
			).rejects.toThrow('MCP HTTP 500');
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it('sends one effective value for case-insensitive HTTP headers and omits ambient credentials', async () => {
		const seen: Headers[] = [];
		const credentials: Array<RequestCredentials | undefined> = [];
		const fetch: FetchLike = async (_input, init) => {
			seen.push(new Headers(init?.headers));
			credentials.push(init?.credentials);
			const { id } = JSON.parse(String(init?.body));
			return Response.json({ jsonrpc: '2.0', id, result: {} }, { headers: { 'Mcp-Session-Id': 'fixture-session' } });
		};
		const connection = await connectHttpMcp(
			{
				transport: 'http',
				url: 'https://example.test/mcp',
				headers: {
					Authorization: 'Bearer first',
					authorization: 'Bearer second',
					'Content-Type': 'text/plain',
					'MCP-Session-ID': 'bootstrap',
				},
			},
			new AbortController().signal,
			{ fetch },
		);
		await connection.close();
		expect(seen.map((headers) => headers.get('authorization'))).toEqual(['Bearer second', 'Bearer second']);
		expect(seen.map((headers) => headers.get('content-type'))).toEqual(['application/json', 'application/json']);
		expect(seen.map((headers) => headers.get('mcp-session-id'))).toEqual(['bootstrap', 'fixture-session']);
		expect(credentials).toEqual(['omit', 'omit']);
	});

	it('returns a matching SSE response before the stream closes and times out a stalled stream', async () => {
		const encoder = new TextEncoder();
		const originalFetch = globalThis.fetch;
		setFetch(async (_input, init) => {
			const body = JSON.parse(String(init?.body));
			const result =
				body.method === 'initialize'
					? { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'fixture', version: '1' } }
					: {};
			return new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(
							encoder.encode(`data: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result })}\r\n\r\n`),
						);
					},
				}),
				{ headers: { 'content-type': 'text/event-stream' } },
			);
		});
		try {
			const connection = await connectMcpServer(
				{ transport: 'http', url: 'https://example.com/mcp', enabled: true, timeout: 100 },
				new AbortController().signal,
			);
			await connection.close();
		} finally {
			globalThis.fetch = originalFetch;
		}

		setFetch(
			async () =>
				new Response(new ReadableStream({ start() {} }), {
					headers: { 'content-type': 'text/event-stream' },
				}),
		);
		try {
			await expect(
				connectMcpServer(
					{ transport: 'http', url: 'https://example.com/mcp', enabled: true, timeout: 20 },
					new AbortController().signal,
				),
			).rejects.toThrow();
		} finally {
			globalThis.fetch = originalFetch;
		}
	});

	it('skips benign non-JSON SSE keepalive/ping frames before the JSON-RPC response', async () => {
		const encoder = new TextEncoder();
		const fetch: FetchLike = async (_input, init) => {
			const body = JSON.parse(String(init?.body));
			if (body.id === undefined) return new Response(null, { status: 202 });
			const result = { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'sse-fixture', version: '1' } };
			return new Response(
				new ReadableStream({
					start(controller) {
						controller.enqueue(encoder.encode('event: ping\ndata: keepalive\n\n'));
						controller.enqueue(encoder.encode('event: endpoint\ndata: /messages\n\n'));
						controller.enqueue(
							encoder.encode(`data: ${JSON.stringify({ jsonrpc: '2.0', id: body.id, result })}\n\n`),
						);
						controller.close();
					},
				}),
				{ headers: { 'content-type': 'text/event-stream' } },
			);
		};
		const connection = await connectHttpMcp(
			{ transport: 'http', url: 'https://example.test/mcp', timeout: 200 },
			new AbortController().signal,
			{ fetch },
		);
		expect(connection.serverInfo).toMatchObject({ serverInfo: { name: 'sse-fixture' } });
		await connection.close();
	});

	it('accepts an empty 202 text/event-stream response for notifications', async () => {
		const fetch: FetchLike = async (_input, init) => {
			const body = JSON.parse(String(init?.body));
			if (body.id === undefined) {
				return new Response(
					new ReadableStream({
						start(controller) {
							controller.close();
						},
					}),
					{ status: 202, headers: { 'content-type': 'text/event-stream' } },
				);
			}
			return Response.json({
				jsonrpc: '2.0',
				id: body.id,
				result: { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'notify-ok', version: '1' } },
			});
		};
		const connection = await connectHttpMcp(
			{ transport: 'http', url: 'https://example.test/mcp', timeout: 200 },
			new AbortController().signal,
			{ fetch },
		);
		expect(connection.serverInfo).toMatchObject({ serverInfo: { name: 'notify-ok' } });
		await connection.close();
	});

	it('closes cleanly during an active SSE stream without masking errors or throwing on cancel failure', async () => {
		let cancelCount = 0;
		const streamStarted = Promise.withResolvers<void>();
		const fetch: FetchLike = async (_input, init) => {
			const body = JSON.parse(String(init?.body));
			if (body.method === 'initialize') {
				return Response.json({ jsonrpc: '2.0', id: body.id, result: { serverInfo: { name: 'fixture' } } });
			}
			if (body.id === undefined) return new Response(null, { status: 202 });
			return new Response(
				new ReadableStream({
					start() {
						streamStarted.resolve();
					},
					cancel() {
						cancelCount += 1;
						return Promise.reject(new Error('cancel failure should not escape'));
					},
				}),
				{ headers: { 'content-type': 'text/event-stream' } },
			);
		};
		const connection = await connectHttpMcp(
			{ transport: 'http', url: 'https://example.test/mcp', timeout: 5_000 },
			new AbortController().signal,
			{ fetch },
		);
		const pending = connection.listTools(new AbortController().signal);
		await streamStarted.promise;
		await expect(connection.close()).resolves.toBeUndefined();
		await expect(pending).rejects.toThrow('MCP connection closed');
		expect(cancelCount).toBeGreaterThanOrEqual(1);
	});

	it('aborts an in-flight HTTP request when its per-call signal aborts', async () => {
		let seenSignal: AbortSignal | undefined;
		const started = Promise.withResolvers<void>();
		const fetch: FetchLike = async (_input, init) => {
			const body = JSON.parse(String(init?.body));
			if (body.method === 'initialize') {
				return Response.json({ jsonrpc: '2.0', id: body.id, result: {} });
			}
			if (body.id === undefined) return new Response(null, { status: 202 });
			seenSignal = init?.signal ?? undefined;
			started.resolve();
			return new Promise<Response>((_resolve, reject) => {
				init?.signal?.addEventListener('abort', () => reject(init.signal!.reason), { once: true });
			});
		};
		const connection = await connectHttpMcp(
			{ transport: 'http', url: 'https://example.test/mcp', timeout: 5_000 },
			new AbortController().signal,
			{ fetch },
		);
		const callController = new AbortController();
		const pending = connection.listTools(callController.signal);
		await started.promise;
		callController.abort(new Error('caller cancelled'));
		await expect(pending).rejects.toThrow('caller cancelled');
		expect(seenSignal?.aborted).toBe(true);
		await connection.close();
	});

	it('cancels a connected stream when an SSE stream never produces a valid response', async () => {
		const originalFetch = globalThis.fetch;
		let cancelled = false;
		setFetch(
			async () =>
				new Response(
					new ReadableStream({
						start(controller) {
							controller.enqueue(new TextEncoder().encode('data: invalid-json\r\n\r\n'));
						},
						cancel() {
							cancelled = true;
						},
					}),
					{ headers: { 'content-type': 'text/event-stream' } },
				),
		);
		try {
			await expect(
				connectMcpServer(
					{ transport: 'http', url: 'https://example.com/mcp', enabled: true, timeout: 100 },
					new AbortController().signal,
				),
			).rejects.toThrow();
			expect(cancelled).toBe(true);
		} finally {
			globalThis.fetch = originalFetch;
		}
	});
});

it.skipIf(process.platform === 'win32')('waits for a trusted stdio server to exit and shares concurrent close', async () => {
	const script = `
		process.on('SIGTERM', () => {});
		require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
			const { id } = JSON.parse(line);
			if (id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: { pid: process.pid } }) + '\\n');
		});
		setInterval(() => {}, 500);
	`;
	const connection = await connectMcpServer({ transport: 'stdio', command: process.execPath, args: ['-e', script] }, AbortSignal.timeout(1_000));
	const pid = Number(connection.serverInfo?.pid);
	const first = connection.close();
	const repeat = connection.close();
	expect(first).toBe(repeat);
	await first;
	expect(() => process.kill(pid, 0)).toThrow(expect.objectContaining({ code: 'ESRCH' }));
});
