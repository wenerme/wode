export interface MediaConnection {
	baseUrl?: string;
	apiKey?: string;
	headers?: HeadersInit;
	timeout?: number;
	fetch?: typeof globalThis.fetch;
	readOnly?: boolean;
}

export class MediaHttpError extends Error {
	constructor(readonly status: number) {
		super(`Media API rejected the request (HTTP ${status})`);
	}
}

function mediaHeaders(source?: HeadersInit, apiKey?: string, accept?: string): Headers {
	try {
		const headers = new Headers(source);
		if (apiKey !== undefined) headers.set('authorization', `Bearer ${apiKey}`);
		if (!/^Bearer [^\s]+$/iu.test(headers.get('authorization') ?? '')) throw new Error();
		headers.set('content-type', 'application/json');
		if (accept) headers.set('accept', accept);
		return headers;
	} catch {
		throw new TypeError('Invalid media service authentication or headers');
	}
}

export function normalizeMediaBase(value: string): string {
	try {
		if (!/^https:\/\/[^/?#\\\s]+/i.test(value) || /[\\?#\s]/u.test(value)) throw new Error();
		const base = new URL(value);
		if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) throw new Error();
		return base.href.endsWith('/') ? base.href : `${base.href}/`;
	} catch {
		throw new TypeError('Invalid media service endpoint');
	}
}

export function mediaTransport(options: MediaConnection, base: string) {
	const emit = options.fetch ?? globalThis.fetch;
	const headers = mediaHeaders(options.headers, options.apiKey);
	const timeout = options.timeout;
	if (timeout !== undefined && (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647)) throw new TypeError('Invalid media service request timeout');
	return async (name: string, method: 'POST' | 'GET', options: { body?: object; signal?: AbortSignal; stream?: boolean }) => {
		options.signal?.throwIfAborted();
		const deadline = timeout === undefined ? undefined : AbortSignal.timeout(timeout);
		const signal = options.signal && deadline ? AbortSignal.any([options.signal, deadline]) : (options.signal ?? deadline);
		const target = new URL(name.slice(1), base);
		const requestHeaders = mediaHeaders(headers, undefined, options.stream ? 'text/event-stream' : 'application/json');
		const response = await emit(target.href, {
			method, headers: requestHeaders, body: options.body && JSON.stringify(options.body), signal, redirect: 'error',
		});
		if (!response.ok) {
			try { void response.body?.cancel().catch(() => {}); } catch { /* preserve the HTTP error */ }
			throw new MediaHttpError(response.status);
		}
		return response;
	};
}
