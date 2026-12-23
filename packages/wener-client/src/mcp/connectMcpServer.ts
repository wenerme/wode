import type { FetchLike } from '@wener/utils';

export interface McpServerConfig {
	transport: 'stdio' | 'http';
	command?: string;
	args?: string[];
	env?: Record<string, string>;
	cwd?: string;
	url?: string;
	headers?: Record<string, string>;
	enabled?: boolean;
	timeout?: number;
}
export interface McpClientOptions {
	clientInfo?: { name: string; version: string };
	fetch?: FetchLike;
}
export type ConnectMcpServerOptions = McpClientOptions;

export interface McpTool extends Record<string, unknown> {
	name: string;
	description?: string;
	inputSchema?: Record<string, unknown>;
	annotations?: Record<string, unknown>;
}

export interface McpResource extends Record<string, unknown> {
	uri: string;
	name?: string;
	description?: string;
	mimeType?: string;
}

export interface McpConnection {
	readonly serverInfo?: Record<string, unknown>;
	listTools(signal: AbortSignal): Promise<McpTool[]>;
	listResources(signal: AbortSignal): Promise<McpResource[]>;
	readResource(uri: string, signal: AbortSignal): Promise<unknown>;
	callTool(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
	close(): Promise<void>;
}

export interface JsonRpcResponse {
	jsonrpc?: string;
	id?: string | number;
	result?: any;
	error?: { code?: number; message?: string; data?: unknown };
}

export interface JsonRpcMessage {
	jsonrpc: '2.0';
	id?: number;
	method: string;
	params?: Record<string, unknown>;
}

const PROTOCOL_VERSION = '2025-03-26';

/** Browser-safe MCP connector; use `@wener/client/mcp/node` when stdio transport is required. */
export async function connectMcpServer(
	config: McpServerConfig,
	signal: AbortSignal,
	options: McpClientOptions = {},
): Promise<McpConnection> {
	if (config.enabled === false) throw new Error('MCP server is disabled');
	signal.throwIfAborted();
	if (config.transport === 'http') return connectHttpMcp(config, signal, options);
	throw new Error('MCP stdio transport is unavailable in this runtime; use @wener/client/mcp/node');
}

export class JsonRpcClient {
	private nextId = 1;
	private readonly pending = new Map<number, { resolve: (value: any) => void; reject: (error: unknown) => void }>();
	private closed = false;
	private closing?: Promise<void>;

	constructor(
		private readonly sendMessage: (message: JsonRpcMessage, signal?: AbortSignal) => Promise<void>,
		private readonly closeTransport: () => Promise<void>,
	) {}

	async request(
		method: string,
		params: Record<string, unknown> | undefined,
		signal: AbortSignal,
		timeout?: number,
	): Promise<any> {
		if (this.closed) throw new Error('MCP connection is closed');
		signal.throwIfAborted();
		const id = this.nextId++;
		const message: JsonRpcMessage = { jsonrpc: '2.0', id, method, ...(params ? { params } : {}) };
		let pendingReject: (error: unknown) => void = () => undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const abort = () => {
			this.pending.delete(id);
			const error = signal.reason instanceof Error ? signal.reason : new Error('MCP request cancelled');
			pendingReject(error);
			clearTimeout(timer);
			void this.close().catch(() => undefined);
		};
		const result = new Promise<any>((resolve, reject) => {
			pendingReject = reject;
			this.pending.set(id, { resolve, reject });
		});
		void result.catch(() => undefined);
		signal.addEventListener('abort', abort, { once: true });
		if (timeout)
			timer = setTimeout(() => {
				this.pending.delete(id);
				pendingReject(new Error('MCP request timed out'));
				void this.close().catch(() => undefined);
			}, timeout);
		try {
			await this.sendMessage(message, signal);
			return await result;
		} catch (error) {
			this.pending.delete(id);
			pendingReject(error);
			throw error;
		} finally {
			signal.removeEventListener('abort', abort);
			clearTimeout(timer);
		}
	}

	resolve(message: JsonRpcResponse): void {
		if (typeof message.id !== 'number') return;
		const pending = this.pending.get(message.id);
		if (!pending) return;
		this.pending.delete(message.id);
		if (message.error) pending.reject(new Error(message.error.message ?? 'MCP request failed'));
		else pending.resolve(message.result);
	}

	async notify(method: string, params?: Record<string, unknown>, signal?: AbortSignal): Promise<void> {
		await this.sendMessage({ jsonrpc: '2.0', method, ...(params ? { params } : {}) }, signal);
	}

	rejectAll(error: unknown): void {
		for (const pending of this.pending.values()) pending.reject(error);
		this.pending.clear();
	}

	close(): Promise<void> {
		if (!this.closing) {
			this.closed = true;
			this.rejectAll(new Error('MCP connection closed'));
			this.closing = Promise.resolve().then(this.closeTransport);
		}
		return this.closing;
	}
}

export async function initializeMcpClient(
	client: JsonRpcClient,
	signal: AbortSignal,
	timeout?: number,
	options: McpClientOptions = {},
): Promise<Record<string, unknown>> {
	const result = await client.request(
		'initialize',
		{
			protocolVersion: PROTOCOL_VERSION,
			capabilities: {},
			clientInfo: options.clientInfo ?? { name: '@wener/client', version: '1.0.0' },
		},
		signal,
		timeout,
	);
	await client.notify('notifications/initialized', undefined, signal);
	return result ?? {};
}

export function createMcpConnection(
	client: JsonRpcClient,
	serverInfo: Record<string, unknown> | undefined,
	timeout: number | undefined,
): McpConnection {
	return {
		serverInfo,
		async listTools(signal) {
			const result = await client.request('tools/list', {}, signal, timeout);
			return Array.isArray(result?.tools) ? result.tools : [];
		},
		async listResources(signal) {
			const result = await client.request('resources/list', {}, signal, timeout);
			return Array.isArray(result?.resources) ? result.resources : [];
		},
		readResource(uri, signal) {
			return client.request('resources/read', { uri }, signal, timeout);
		},
		callTool(name, args, signal) {
			return client.request('tools/call', { name, arguments: args }, signal, timeout);
		},
		close: () => client.close(),
	};
}

export async function connectHttpMcp(
	config: McpServerConfig,
	signal: AbortSignal,
	options: McpClientOptions = {},
): Promise<McpConnection> {
	if (config.enabled === false) throw new Error('MCP server is disabled');
	signal.throwIfAborted();
	if (!config.url) throw new Error('MCP HTTP server requires url');
	const fetchImpl = options.fetch ?? globalThis.fetch;
	if (typeof fetchImpl !== 'function') throw new Error('Fetch implementation is unavailable');
	const endpoint = new URL(config.url);
	let sessionId: string | undefined;
	let closed = false;
	const transportController = new AbortController();
	const activeControllers = new Set<AbortController>();
	const activeReaders = new Set<ReadableStreamDefaultReader<Uint8Array>>();
	const headers = new Headers({ accept: 'application/json, text/event-stream' });
	for (const [key, value] of Object.entries(config.headers ?? {})) headers.set(key, value);
	const send = async (message: JsonRpcMessage, callSignal?: AbortSignal): Promise<JsonRpcResponse | undefined> => {
		if (closed || transportController.signal.aborted) throw new Error('MCP connection is closed');
		const effectiveSignal = callSignal ?? signal;
		effectiveSignal.throwIfAborted();
		const controller = new AbortController();
		activeControllers.add(controller);
		const onAbort = () => controller.abort(effectiveSignal.reason);
		const onClose = () => controller.abort(transportController.signal.reason);
		effectiveSignal.addEventListener('abort', onAbort, { once: true });
		transportController.signal.addEventListener('abort', onClose, { once: true });
		const timer = setTimeout(() => controller.abort(new Error('MCP request timed out')), config.timeout ?? 30_000);
		let requestReader: ReadableStreamDefaultReader<Uint8Array> | undefined;
		try {
			const requestHeaders = new Headers(headers);
			if (sessionId) requestHeaders.set('mcp-session-id', sessionId);
			requestHeaders.set('content-type', 'application/json');
			const response = await fetchImpl(endpoint, {
				method: 'POST',
				headers: requestHeaders,
				body: JSON.stringify(message),
				credentials: 'omit',
				signal: controller.signal,
			});
			const nextSession = response.headers.get('mcp-session-id');
			if (nextSession) sessionId = nextSession;
			if (!response.ok) {
				void response.body?.cancel().catch(() => undefined);
				throw new Error(`MCP HTTP ${response.status}`);
			}
			const contentType = response.headers.get('content-type') ?? '';
			if (contentType.includes('text/event-stream') && response.body) {
				return await readSseResponse(response.body, message.id, controller.signal, (reader) => {
					requestReader = reader;
					activeReaders.add(reader);
				});
			}
			const text = await response.text();
			return parseHttpResponse(text, message.id, contentType);
		} finally {
			if (requestReader) activeReaders.delete(requestReader);
			activeControllers.delete(controller);
			effectiveSignal.removeEventListener('abort', onAbort);
			transportController.signal.removeEventListener('abort', onClose);
			clearTimeout(timer);
		}
	};
	const client = new JsonRpcClient(
		async (message, callSignal) => {
			const response = await send(message, callSignal);
			if (response) client.resolve(response);
		},
		async () => {
			closed = true;
			const reason = new Error('MCP connection closed');
			if (!transportController.signal.aborted) transportController.abort(reason);
			for (const controller of activeControllers) controller.abort(reason);
			const readers = [...activeReaders];
			activeReaders.clear();
			await Promise.allSettled(readers.map((reader) => reader.cancel().catch(() => undefined)));
		},
	);
	try {
		const info = await initializeMcpClient(client, signal, config.timeout ?? 30_000, options);
		return createMcpConnection(client, info, config.timeout ?? 30_000);
	} catch (error) {
		await client.close().catch(() => undefined);
		throw error;
	}
}

async function readSseResponse(
	body: ReadableStream<Uint8Array>,
	requestId: number | undefined,
	signal: AbortSignal,
	onReader?: (reader: ReadableStreamDefaultReader<Uint8Array>) => void,
): Promise<JsonRpcResponse | undefined> {
	const reader = body.getReader();
	onReader?.(reader);
	const decoder = new TextDecoder();
	let buffer = '';
	try {
		for (;;) {
			signal.throwIfAborted();
			const chunk = await reader.read();
			signal.throwIfAborted();
			buffer += decoder.decode(chunk.value, { stream: !chunk.done });
			const trailingCarriageReturn = !chunk.done && buffer.endsWith('\r');
			const normalized = (trailingCarriageReturn ? buffer.slice(0, -1) : buffer).replace(/\r\n|\r/gu, '\n');
			buffer = normalized + (trailingCarriageReturn ? '\r' : '');
			for (;;) {
				const boundary = buffer.indexOf('\n\n');
				if (boundary < 0) break;
				const event = buffer.slice(0, boundary);
				buffer = buffer.slice(boundary + 2);
				const response = parseSseEvent(event, requestId);
				if (response) {
					await reader.cancel().catch(() => undefined);
					return response;
				}
			}
			if (chunk.done) break;
		}
		signal.throwIfAborted();
		const response = parseSseEvent(buffer, requestId);
		if (response) return response;
		if (requestId === undefined) return undefined;
		throw new Error('MCP SSE response did not contain the requested message');
	} catch (error) {
		await reader.cancel().catch(() => undefined);
		throw error;
	} finally {
		reader.releaseLock();
	}
}

function parseSseEvent(event: string, requestId: number | undefined): JsonRpcResponse | undefined {
	const data = event
		.split('\n')
		.filter((line) => line.startsWith('data:'))
		.map((line) => line.slice(5).replace(/^ /u, ''))
		.join('\n');
	if (!data || data === '[DONE]') return undefined;
	let response: JsonRpcResponse;
	try {
		response = JSON.parse(data) as JsonRpcResponse;
	} catch {
		return undefined;
	}
	if (!response || typeof response !== 'object') return undefined;
	return requestId === undefined || response.id === requestId ? response : undefined;
}

export function parseHttpResponse(text: string, requestId: number | undefined, contentType = ''): JsonRpcResponse {
	if (!text.trim()) return { jsonrpc: '2.0', id: requestId, result: {} };
	try {
		return JSON.parse(text) as JsonRpcResponse;
	} catch {
		if (!contentType.includes('text/event-stream')) throw new Error('Invalid MCP JSON response');
	}
	const events = text.replace(/\r\n|\r/gu, '\n').split('\n\n');
	for (const event of events) {
		const response = parseSseEvent(event, requestId);
		if (response) return response;
	}
	if (requestId === undefined) return { jsonrpc: '2.0', id: undefined, result: {} };
	throw new Error('MCP SSE response did not contain the requested message');
}
