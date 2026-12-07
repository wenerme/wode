import type { FetchLike } from '@wener/utils';
import { getFeishuEndpoints } from './endpoints';
import { INVALID_JSON, parseContentDispositionFilename, readBounded, readFeishuResponseJson } from './body';
import { failure, FEISHU_TOKEN_INVALID_CODES, FeishuOpenApiError, FeishuPlannedRequest, safeTransport } from './errors';
import type { FeishuRoute } from './path';
import { FEISHU_PRINCIPAL_MISMATCH, feishuPrincipal, PRINCIPAL_ID } from './principal';
import {
	FEISHU_MAX_RESOURCE_BYTES,
	type FeishuCallOptions,
	type FeishuCallRequest,
	type FeishuOpenApiClientOptions,
	type FeishuRecord,
	type FeishuRequestParams,
	type FeishuResource,
	type FeishuUserTokenProvider,
	type FeishuWhoami,
	isRecord,
} from './types';

const TOKEN_REFRESH_WINDOW_MS = 5 * 60 * 1000;

/** Wait for a shared promise while letting this caller's own signal abort only its own wait. */
function waitFor<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
	if (!signal) return promise;
	signal.throwIfAborted();
	return new Promise<T>((resolve, reject) => {
		const onAbort = () => reject(signal.reason);
		signal.addEventListener('abort', onAbort, { once: true });
		promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
	});
}

interface TokenExchange {
	promise: Promise<string>;
	controller: AbortController;
	waiters: number;
	settled: boolean;
}

/** A domain request: its path and route always come from one {@link feishuRoute} call. */
export type FeishuDomainRequest = Omit<FeishuCallRequest, 'path' | 'route'> & FeishuRoute;

/**
 * Narrow request surface handed to the domain APIs. Each call resolves the bearer for the attempt,
 * enforces a bound principal, retries an invalid token once for GET/HEAD, and reads bounded bodies.
 */
export interface FeishuTransport {
	/** The `data` object of a successful `{code: 0}` envelope (an empty object when absent). */
	json(request: FeishuDomainRequest, options: FeishuCallOptions): Promise<FeishuRecord>;
	/** The full successful envelope. */
	envelope(request: FeishuDomainRequest, options: FeishuCallOptions): Promise<FeishuRecord>;
	/** A bounded binary download; `trustAttachment` keeps an attached JSON file instead of parsing it as an error. */
	download(
		request: FeishuDomainRequest,
		limit: number | undefined,
		options: FeishuCallOptions,
		trustAttachment?: boolean,
	): Promise<FeishuResource>;
}

/** Base of the domain APIs; each holds only the transport. */
export abstract class FeishuApiBase {
	constructor(protected readonly transport: FeishuTransport) {}
}

/**
 * Token sources, request execution and the identity probe shared by every Feishu domain API.
 * Tenant tokens are cached in memory; the caller owns user token persistence. Every call, including
 * the token exchange, uses the injected fetch and the caller's signal.
 */
export class FeishuOpenApiCore {
	readonly #appId?: string;
	readonly #appSecret?: string;
	readonly #userToken?: FeishuUserTokenProvider;
	readonly #fetch: FetchLike;
	readonly #baseUrl: string;
	readonly #now: () => number;
	readonly #preview: boolean = false;
	#planned?: FeishuCallRequest;
	#token?: { value: string; expiresAt: number };
	#exchange?: TokenExchange;
	protected readonly transport: FeishuTransport = {
		json: (request, options) => this.#json(request, options),
		envelope: (request, options) => this.#envelope(request, options),
		download: (request, limit, options, trustAttachment) => this.#download(request, limit, options, trustAttachment),
	};

	constructor(options: FeishuOpenApiClientOptions) {
		const { fetch = globalThis.fetch, now = Date.now, domain } = options;
		const endpoints = getFeishuEndpoints(domain);
		let baseUrl: string = endpoints.apiBaseUrl;
		if (options.authKind === 'preview') {
			this.#preview = true;
		} else if (options.authKind === 'user') {
			this.#appId = options.appId;
			this.#userToken = options.getUserAccessToken;
		} else {
			if (!options.appId || !options.appSecret) throw new FeishuOpenApiError('Feishu appId and appSecret are required');
			this.#appId = options.appId;
			this.#appSecret = options.appSecret;
			if (options.baseUrl !== undefined) {
				const legacyBase = options.baseUrl.endsWith('/') ? options.baseUrl : `${options.baseUrl}/`;
				const supported = domain === undefined ? [baseUrl, getFeishuEndpoints('lark').apiBaseUrl] : [baseUrl];
				if (!supported.includes(legacyBase))
					throw new FeishuOpenApiError('Feishu API base URL must match a supported brand endpoint');
				baseUrl = legacyBase;
			}
		}
		this.#fetch = fetch;
		this.#baseUrl = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
		this.#now = now;
	}

	/** The first request a preview client refused to send; always undefined on other clients. */
	get plannedRequest(): FeishuCallRequest | undefined {
		return this.#planned;
	}

	/**
	 * Cached in memory and refreshed five minutes before expiry; never persisted.
	 * Concurrent callers share one in-flight exchange. Each caller's signal aborts only its own
	 * wait; the exchange itself is aborted once every waiting caller has gone away.
	 */
	async getTenantAccessToken(options: FeishuCallOptions = {}): Promise<string> {
		if (this.#userToken) throw new FeishuOpenApiError('Tenant token is unavailable on a Feishu user client');
		if (this.#preview) throw new FeishuOpenApiError('Tenant token is unavailable on a Feishu preview client');
		const cached = this.#token;
		if (cached && cached.expiresAt - TOKEN_REFRESH_WINDOW_MS > this.#now()) return cached.value;
		options.signal?.throwIfAborted();
		let exchange = this.#exchange;
		if (!exchange) {
			const controller = new AbortController();
			const entry: TokenExchange = { controller, waiters: 0, settled: false, promise: undefined as never };
			entry.promise = this.#requestToken(controller.signal).finally(() => {
				entry.settled = true;
				if (this.#exchange === entry) this.#exchange = undefined;
			});
			// Waiters observe the outcome; an abandoned exchange must not raise an unhandled rejection.
			entry.promise.catch(() => undefined);
			this.#exchange = exchange = entry;
		}
		const entry = exchange;
		entry.waiters++;
		try {
			return await waitFor(entry.promise, options.signal);
		} finally {
			entry.waiters--;
			if (entry.waiters === 0 && !entry.settled) {
				if (this.#exchange === entry) this.#exchange = undefined;
				entry.controller.abort(options.signal?.reason);
			}
		}
	}

	/** Drop the cached token if it is still the given value. */
	#invalidate(token: string): void {
		if (this.#token?.value === token) this.#token = undefined;
	}

	async #requestToken(signal: AbortSignal): Promise<string> {
		const prefix = 'Feishu tenant token request failed';
		const response = await safeTransport(prefix, signal, () =>
			this.#fetch(new URL('auth/v3/tenant_access_token/internal', this.#baseUrl).toString(), {
				method: 'POST',
				headers: { 'content-type': 'application/json; charset=utf-8' },
				body: JSON.stringify({ app_id: this.#appId, app_secret: this.#appSecret }),
				redirect: 'error',
				signal,
			}),
		);
		const body = await safeTransport(prefix, signal, () => readFeishuResponseJson(response, signal), true);
		const record = isRecord(body) ? body : {};
		if (!response.ok || record.code !== 0) throw failure(prefix, response.status, body);
		const value = record.tenant_access_token;
		if (typeof value !== 'string' || !value) throw new FeishuOpenApiError('Feishu tenant token response is invalid');
		const expire = typeof record.expire === 'number' && record.expire > 0 ? record.expire : 0;
		this.#token = { value, expiresAt: this.#now() + expire * 1000 };
		return value;
	}

	#url(path: string, query?: FeishuCallRequest['query']): URL {
		let url: URL;
		let base: URL;
		const invalidPath = () => new FeishuOpenApiError('Feishu OpenAPI path must be relative to the API base URL');
		try {
			base = new URL(this.#baseUrl);
			url = new URL(path, base);
		} catch {
			throw invalidPath();
		}
		// A path must not redirect the bearer token to another origin or outside the API root.
		if (url.origin !== base.origin || url.username || url.password || !url.pathname.startsWith(base.pathname)) {
			throw invalidPath();
		}
		for (const [key, value] of Object.entries(query ?? {})) {
			if (value === undefined) continue;
			if (Array.isArray(value)) for (const entry of value) url.searchParams.append(key, String(entry));
			else url.searchParams.set(key, String(value));
		}
		return url;
	}

	/**
	 * The bearer for one attempt and the principal it belongs to. A bound principal is compared before
	 * any request: for tenant tokens against the configured app, for user tokens by the token provider
	 * against the grant it returns.
	 */
	async #bearer(options: FeishuCallOptions, rejectedToken?: string): Promise<{ token: string; principal?: string }> {
		const appId = this.#appId;
		const mismatch = () => new FeishuOpenApiError(FEISHU_PRINCIPAL_MISMATCH);
		if (!this.#userToken) {
			const principal = appId ? feishuPrincipal(appId, appId) : undefined;
			if (options.principal !== undefined && principal !== options.principal) throw mismatch();
			return { token: await this.getTenantAccessToken(options), principal };
		}
		const result = await this.#userToken({ signal: options.signal, rejectedToken, principal: options.principal });
		const user = typeof result === 'string' ? { accessToken: result } : result;
		const principal = appId && user.openId ? feishuPrincipal(appId, user.openId) : undefined;
		if (options.principal !== undefined && principal !== options.principal) throw mismatch();
		return { token: user.accessToken, principal };
	}

	/**
	 * Send with the bearer for this attempt and let `handle` read the response. When `handle` reports a
	 * token-invalid code, the cached token is dropped and a GET/HEAD (or idempotent) request is retried exactly once.
	 */
	async #call<T>(
		request: FeishuCallRequest,
		options: FeishuCallOptions,
		handle: (response: Response, principal: string | undefined) => Promise<T>,
	): Promise<T> {
		const url = this.#url(request.path, request.query);
		// A size-only body describes content that is not here; only a preview may carry it.
		if (request.formPreview && !this.#preview) throw new FeishuOpenApiError('Feishu upload content is missing');
		// A preview stops after validating the route, before any bearer, credential or fetch. The first
		// planned request is also kept, so a caller can tell when an operation swallowed the signal.
		if (this.#preview) {
			this.#planned ??= request;
			throw new FeishuPlannedRequest(request);
		}
		let rejectedToken: string | undefined;
		for (let attempt = 0; ; attempt++) {
			const { token, principal } = await this.#bearer(options, rejectedToken);
			options.signal?.throwIfAborted();
			const prefix = 'Feishu OpenAPI request failed';
			try {
				const response = await safeTransport(prefix, options.signal, () => {
					const headers: Record<string, string> = { authorization: `Bearer ${token}` };
					let body = request.form ?? request.text;
					if (body === undefined && request.json !== undefined) {
						headers['content-type'] = 'application/json; charset=utf-8';
						body = JSON.stringify(request.json);
					}
					return this.#fetch(url.toString(), {
						method: request.method,
						headers,
						body,
						redirect: 'error',
						signal: options.signal,
					});
				});
				return await safeTransport(prefix, options.signal, () => handle(response, principal), true);
			} catch (error) {
				if (
					error instanceof FeishuOpenApiError &&
					error.code !== undefined &&
					FEISHU_TOKEN_INVALID_CODES.has(error.code)
				) {
					this.#invalidate(token);
					const replayable = ['GET', 'HEAD'].includes(request.method) || request.idempotent === true;
					if (attempt === 0 && options.retryOnInvalidToken !== false && replayable) {
						rejectedToken = token;
						continue;
					}
				}
				throw error;
			}
		}
	}

	/** Full `{code, msg, data}` envelope of a successful JSON call. */
	async #envelope(request: FeishuCallRequest, options: FeishuCallOptions): Promise<FeishuRecord> {
		return this.#call(request, options, async (response) => {
			const body = await readFeishuResponseJson(response, options.signal);
			const record = isRecord(body) ? body : undefined;
			if (!response.ok || !record || record.code !== 0)
				throw failure('Feishu OpenAPI request failed', response.status, body);
			return record;
		});
	}

	async #json(request: FeishuCallRequest, options: FeishuCallOptions): Promise<FeishuRecord> {
		const record = await this.#envelope(request, options);
		return isRecord(record.data) ? record.data : {};
	}

	/**
	 * Report the effective caller. A tenant token is issued for the configured self-built app;
	 * a user token is resolved to the signed-in user's `open_id` through `authen/v1/user_info`.
	 */
	async whoami(options: FeishuCallOptions = {}): Promise<FeishuWhoami> {
		const invalid = () => new FeishuOpenApiError('Feishu identity response is invalid');
		const appId = this.#appId;
		if (!appId || !PRINCIPAL_ID.test(appId))
			throw new FeishuOpenApiError('Feishu app ID is required to report the identity');
		if (!this.#userToken) {
			const { principal } = await this.#bearer(options);
			return { identity: 'tenant', appId, principalId: appId, principal: principal! };
		}
		// The live open_id must match the one recorded with the grant used for this probe, so whoami
		// reports exactly the key a bound call compares.
		return this.#call({ method: 'GET', path: 'authen/v1/user_info' }, options, async (response, bound) => {
			const body = await readFeishuResponseJson(response, options.signal);
			const record = isRecord(body) ? body : undefined;
			if (!response.ok || !record || record.code !== 0)
				throw failure('Feishu OpenAPI request failed', response.status, body);
			const openId = isRecord(record.data) ? record.data.open_id : undefined;
			if (typeof openId !== 'string' || !PRINCIPAL_ID.test(openId) || !openId.startsWith('ou_') || openId.length === 3)
				throw invalid();
			const principal = feishuPrincipal(appId, openId);
			if (bound !== undefined && bound !== principal) throw new FeishuOpenApiError(FEISHU_PRINCIPAL_MISMATCH);
			return { identity: 'user', appId, principalId: openId, principal };
		});
	}

	/**
	 * Generic OpenAPI passthrough with the shared tenant token. JSON responses return the full
	 * envelope (non-zero `code` throws); `text/*` returns a string; anything else a bounded Blob.
	 */
	async request(params: FeishuRequestParams, options: FeishuCallOptions = {}): Promise<unknown> {
		const method = (params.method ?? (params.body !== undefined ? 'POST' : 'GET')).toUpperCase();
		const hasBody = params.body !== undefined && method !== 'GET' && method !== 'HEAD';
		const request: FeishuCallRequest = {
			method,
			path: params.path,
			// A raw path may embed identifiers, so a preview does not echo it.
			route: '<redacted>',
			query: params.query,
			callerKeys: { json: true, query: true },
			...(hasBody ? (typeof params.body === 'string' ? { text: params.body } : { json: params.body }) : {}),
		};
		return this.#call(request, options, async (response) => {
			const contentType = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() ?? '';
			if (contentType.includes('json')) {
				const body = await readFeishuResponseJson(response, options.signal);
				if (body === INVALID_JSON) throw failure('Feishu OpenAPI returned invalid JSON', response.status, undefined);
				const record = isRecord(body) ? body : undefined;
				if (!response.ok || (record && typeof record.code === 'number' && record.code !== 0)) {
					throw failure('Feishu OpenAPI request failed', response.status, body);
				}
				return body;
			}
			if (!response.ok) {
				await response.body?.cancel().catch(() => undefined);
				throw failure('Feishu OpenAPI request failed', response.status, undefined);
			}
			const bytes = await readBounded(response, FEISHU_MAX_RESOURCE_BYTES, options.signal);
			if (contentType.startsWith('text/')) return new TextDecoder().decode(bytes);
			return new Blob([new Uint8Array(bytes)], contentType ? { type: contentType } : undefined);
		});
	}

	#download(
		request: FeishuCallRequest,
		limit: number | undefined,
		options: FeishuCallOptions,
		trustAttachment = false,
	): Promise<FeishuResource> {
		const maxBytes = Math.min(limit ?? FEISHU_MAX_RESOURCE_BYTES, FEISHU_MAX_RESOURCE_BYTES);
		if (!Number.isSafeInteger(maxBytes) || maxBytes < 1)
			throw new FeishuOpenApiError('Feishu download size limit is invalid');
		return this.#call(request, options, async (response) => {
			const contentType = response.headers.get('content-type')?.split(';')[0]?.trim() || undefined;
			const disposition = response.headers.get('content-disposition');
			if (!response.ok)
				throw failure(
					'Feishu resource download failed',
					response.status,
					await readFeishuResponseJson(response, options.signal),
				);
			const data = await readBounded(response, maxBytes, options.signal);
			if (contentType === 'application/json' && !(trustAttachment && /^attachment\b/iu.test(disposition ?? ''))) {
				// A JSON body is an error only when it is a Feishu envelope with a non-zero code;
				// otherwise it is the resource itself (e.g. an attached .json file).
				let body: unknown;
				try {
					body = JSON.parse(new TextDecoder().decode(data));
				} catch {
					body = undefined;
				}
				if (isRecord(body) && typeof body.code === 'number' && body.code !== 0) {
					throw failure('Feishu resource download failed', response.status, body);
				}
			}
			const filename = parseContentDispositionFilename(disposition);
			return { data, ...(contentType ? { contentType } : {}), ...(filename ? { filename } : {}) };
		});
	}
}
