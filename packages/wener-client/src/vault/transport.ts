import { encodeBody, parseVaultJson, VAULT_MAX_JSON_BYTES } from './json';
import { type VaultClientOptions, VaultError, type VaultJsonObject, type VaultRequestOptions } from './types';

export function validateVaultOrigin(baseUrl: string, options: { allowHttpLoopback?: boolean } = {}): string {
	if (typeof baseUrl !== 'string' || baseUrl.length > 2048 || !/^https?:\/\/[^/?#@%\\\s\p{Cc}]+\/?$/iu.test(baseUrl)) {
		throw new VaultError('invalid-input');
	}
	try {
		const url = new URL(baseUrl);
		if (url.protocol === 'https:') return url.origin;
		if (options.allowHttpLoopback === true && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
			return url.origin;
		}
	} catch {
		// URL errors may contain credentials.
	}
	throw new VaultError('invalid-input');
}

export function pathSegments(path: string): string {
	if (typeof path !== 'string' || path.length > 4096 || /[\\%\p{Cc}]/u.test(path)) throw new VaultError('invalid-input');
	try {
		return path.split('/').map((part) => {
			if (!part || part === '.' || part === '..') throw new VaultError('invalid-input');
			return encodeURIComponent(part);
		}).join('/');
	} catch {
		throw new VaultError('invalid-input');
	}
}

export function encodeVaultKvMount(path: string): string {
	const encoded = pathSegments(path);
	if (/^(?:auth|sys|identity|cubbyhole)(?:\/|$)/iu.test(path)) throw new VaultError('invalid-input');
	return encoded;
}

function timeout(value: number) {
	if (!Number.isSafeInteger(value) || value < 1 || value > 2_147_483_647) throw new VaultError('invalid-input');
	return value;
}

async function readBody(response: Response, signal: AbortSignal) {
	const reader = response.body?.getReader();
	if (!reader) throw new VaultError('invalid-response');
	const cancel = () => { void reader.cancel().catch(() => {}); };
	signal.addEventListener('abort', cancel, { once: true });
	try {
		if (Number(response.headers.get('content-length')) > VAULT_MAX_JSON_BYTES) throw new VaultError('too-large');
		const decoder = new TextDecoder('utf-8', { fatal: true });
		let size = 0;
		let text = '';
		while (!signal.aborted) {
			const { value, done } = await reader.read();
			if (done) return parseVaultJson(text + decoder.decode());
			size += value.byteLength;
			if (size > VAULT_MAX_JSON_BYTES) throw new VaultError('too-large');
			text += decoder.decode(value, { stream: true });
		}
		throw new VaultError('aborted');
	} catch (error) {
		cancel();
		throw error;
	} finally {
		signal.removeEventListener('abort', cancel);
	}
}

interface Request {
	method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
	path: string;
	body?: VaultJsonObject;
	health?: boolean;
	readV2?: boolean;
	cas?: boolean;
	mayPartiallyApply?: boolean;
}

export function createTransport(config: VaultClientOptions) {
	const origin = validateVaultOrigin(config.baseUrl, config);
	const { fetch, getToken, namespace } = config;
	const defaultTimeout = timeout(config.timeoutMs ?? 30_000);
	if (namespace !== undefined) {
		pathSegments(namespace);
		if (!/^[!-~]+$/.test(namespace)) throw new VaultError('invalid-input');
	}
	return async function request<T>(
		req: Request,
		options: VaultRequestOptions = {},
		decode: (body: unknown, status: number) => T,
	): Promise<T> {
		const url = `${origin}/v1/${req.path}`;
		if (url.length > 8192) throw new VaultError('too-large');
		const body = req.body === undefined ? undefined : encodeBody(req.body);
		const ms = timeout(options.timeoutMs ?? defaultTimeout);
		const controller = new AbortController();
		const { signal } = controller;
		const abort = () => controller.abort();
		let timedOut = false;
		let sent = false;
		let status: number | undefined;
		const timer = setTimeout(() => {
			timedOut = true;
			abort();
		}, ms);
		options.signal?.addEventListener('abort', abort, { once: true });
		const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(), { once: true }));
		async function execute() {
			const headers: Record<string, string> = { Accept: 'application/json', 'X-Vault-Request': 'true' };
			if (body) headers['Content-Type'] = req.method === 'PATCH' ? 'application/merge-patch+json' : 'application/json';
			if (!req.health) {
				const token = await getToken?.({ signal });
				if (typeof token !== 'string' || token.length > 8192 || !/^[!-~]+$/.test(token)) throw new VaultError('auth');
				headers['X-Vault-Token'] = token;
				if (namespace) headers['X-Vault-Namespace'] = namespace;
			}
			signal.throwIfAborted();
			sent = true;
			const response = await fetch(url, {
				method: req.method, headers, body, signal, credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer',
			}).catch(() => { throw new VaultError('transport'); });
			if (signal.aborted || response.redirected || response.status < 100 || response.status > 599) {
				void response.body?.cancel().catch(() => {});
				throw new VaultError('transport');
			}
			status = response.status;
			if (status === 204 && req.method !== 'GET') return decode(undefined, status);
			const health = req.health && [429, 472, 473, 474, 501, 503, 530].includes(status);
			if (status !== 200 && !health && !(req.readV2 && status === 404)) {
				if (req.cas && status === 400) {
					const failure = await readBody(response, signal).catch(() => undefined);
					if (failure && typeof failure === 'object' && 'errors' in failure && Array.isArray(failure.errors) &&
						failure.errors.includes('check-and-set parameter did not match the current version')) {
						throw new VaultError('cas-conflict');
					}
				} else void response.body?.cancel().catch(() => {});
				throw new VaultError('http');
			}
			return decode(await readBody(response, signal), status);
		}
		try {
			if (options.signal?.aborted) throw new VaultError('aborted');
			return await Promise.race([execute(), stopped]);
		} catch (error) {
			// A database plugin can fail after performing part of a request. Do not infer that no account was created or changed.
			const rejection = req.mayPartiallyApply ? [401, 403, 405] : [400, 401, 403, 404, 405, 409, 412, 422];
			const outcome = !sent ? 'not-sent' : status && rejection.includes(status) ? 'rejected' : 'unknown';
			const details = { status, outcome } as const;
			if (timedOut) throw new VaultError('timeout', details);
			if (options.signal?.aborted) throw new VaultError('aborted', details);
			if (!sent) throw new VaultError('auth');
			if (error instanceof VaultError && error.kind === 'version-unavailable') throw new VaultError(error.kind, details);
			if (status === 404) throw new VaultError('http', details);
			if (error instanceof VaultError && ['too-large', 'http', 'invalid-json', 'cas-conflict'].includes(error.kind)) {
				throw new VaultError(error.kind, details);
			}
			throw new VaultError(status ? 'invalid-response' : 'transport', details);
		} finally {
			clearTimeout(timer);
			options.signal?.removeEventListener('abort', abort);
		}
	};
}
