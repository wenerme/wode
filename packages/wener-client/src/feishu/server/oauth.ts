import type { FetchLike } from '@wener/utils';
import { readFeishuResponseJson } from './body';
import { FeishuOpenApiError } from './errors';
import { type FeishuDomain, getFeishuEndpoints } from './endpoints';

/** Sensitive OAuth material; never use this object as a tool or command output. */
export interface FeishuOAuthGrant {
	accessToken: string;
	expiresAt: number;
	refreshToken?: string;
	refreshExpiresAt?: number;
	scopes: string[];
	/** The signed-in user's `open_id`, recorded when the grant was verified and kept across refreshes. */
	openId?: string;
}

/** Authorization URLs contain session parameters and must not be logged. */
export function createFeishuAuthorizationUrl(options: {
	domain: FeishuDomain;
	appId: string;
	redirectUri: string;
	state: string;
	codeChallenge: string;
	scopes: readonly string[];
}): URL {
	const url = new URL('/open-apis/authen/v1/authorize', getFeishuEndpoints(options.domain).accountsOrigin);
	url.search = new URLSearchParams({
		client_id: options.appId,
		redirect_uri: options.redirectUri,
		response_type: 'code',
		state: options.state,
		code_challenge: options.codeChallenge,
		code_challenge_method: 'S256',
		...(options.scopes.length ? { scope: options.scopes.join(' ') } : {}),
	}).toString();
	return url;
}

export async function exchangeFeishuOAuthGrant(options: {
	domain: FeishuDomain;
	appId: string;
	appSecret: string;
	grant:
		| { refreshToken: string; refreshExpiresAt?: number; scopes?: readonly string[] }
		| { code: string; redirectUri: string; codeVerifier?: string };
	fetch: FetchLike;
	signal?: AbortSignal;
	now?: () => number;
}): Promise<FeishuOAuthGrant> {
	const { domain, appId, appSecret, grant, fetch, signal } = options;
	const refresh = 'refreshToken' in grant;
	const prefix = refresh ? 'Feishu OAuth refresh failed' : 'Feishu OAuth code exchange failed';
	let response: Response;
	let value: unknown;
	try {
		response = await fetch(new URL('authen/v2/oauth/token', getFeishuEndpoints(domain).apiBaseUrl).href, {
			method: 'POST',
			redirect: 'error',
			signal,
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({
				client_id: appId,
				client_secret: appSecret,
				...(refresh
					? { grant_type: 'refresh_token', refresh_token: grant.refreshToken }
					: {
							grant_type: 'authorization_code',
							code: grant.code,
							redirect_uri: grant.redirectUri,
							code_verifier: grant.codeVerifier,
						}),
			}),
		});
		value = await readFeishuResponseJson(response, signal);
	} catch {
		signal?.throwIfAborted();
		throw new FeishuOpenApiError(prefix);
	}
	const body = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
	const rawCode = typeof body.code === 'string' && /^\d{1,10}$/u.test(body.code) ? Number(body.code) : body.code;
	const code = typeof rawCode === 'number' && Number.isSafeInteger(rawCode) ? rawCode : undefined;
	const expires = positiveSeconds(body.expires_in);
	const token = (value: unknown) =>
		typeof value === 'string' && /^[A-Za-z0-9._~+/=-]{1,8192}$/u.test(value) ? value : undefined;
	const accessToken = token(body.access_token);
	const issuedRefreshToken = token(body.refresh_token);
	if (
		!response.ok ||
		code !== 0 ||
		!accessToken ||
		!expires ||
		(body.token_type !== undefined && body.token_type !== 'Bearer') ||
		(refresh && body.refresh_token !== undefined && !issuedRefreshToken)
	) {
		throw new FeishuOpenApiError(`${prefix} (HTTP ${response.status}${code === undefined ? '' : `, code=${code}`})`, {
			status: response.status,
			code,
		});
	}
	const now = (options.now ?? Date.now)();
	const refreshToken = issuedRefreshToken ?? (refresh ? grant.refreshToken : undefined);
	const refreshExpires = positiveSeconds(body.refresh_token_expires_in);
	const refreshExpiresAt =
		issuedRefreshToken && refreshExpires
			? now + refreshExpires * 1000
			: refresh && refreshToken === grant.refreshToken
				? grant.refreshExpiresAt
				: undefined;
	return {
		accessToken,
		expiresAt: now + expires * 1000,
		...(refreshToken ? { refreshToken, refreshExpiresAt } : {}),
		scopes:
			typeof body.scope === 'string'
				? body.scope
						.split(/\s+/u)
						.filter(
							(scope) =>
								scope.length <= 256 &&
								(scope === 'offline_access' ||
									scope === 'user_profile' ||
									/^[A-Za-z][\w.-]*(?::[\w.-]+)+$/u.test(scope)),
						)
						.slice(0, 500)
				: refresh && body.scope === undefined
					? [...(grant.scopes ?? [])]
					: [],
	};
}

function positiveSeconds(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 31_536_000
		? value
		: undefined;
}

/**
 * A read-only OAuth identity probe, deliberately outside the business/raw request surface.
 * Returns the user's `open_id`, which the caller stores with the grant.
 */
export async function verifyFeishuUserGrant(options: {
	domain: FeishuDomain;
	accessToken: string;
	fetch: FetchLike;
	signal: AbortSignal;
}): Promise<string> {
	const { domain, accessToken, fetch, signal } = options;
	try {
		const response = await fetch(new URL('authen/v1/user_info', getFeishuEndpoints(domain).apiBaseUrl).href, {
			headers: { authorization: `Bearer ${accessToken}` },
			redirect: 'error',
			signal,
		});
		const body = (await readFeishuResponseJson(response, signal)) as {
			code?: unknown;
			data?: { open_id?: unknown };
		} | null;
		const openId = body?.data?.open_id;
		if (response.ok && body?.code === 0 && typeof openId === 'string' && /^ou_[A-Za-z0-9_-]{1,253}$/u.test(openId))
			return openId;
	} catch {
		signal.throwIfAborted();
	}
	throw new FeishuOpenApiError('Feishu user verification failed');
}
