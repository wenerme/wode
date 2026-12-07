import {
	exchangeFeishuOAuthGrant,
	type FeishuDomain,
	type FeishuOAuthGrant,
	FEISHU_PRINCIPAL_MISMATCH,
	feishuPrincipal,
	getFeishuEndpoints,
} from '@wener/client/feishu/server';
import { z } from 'zod';
import type { FeishuServiceOptions } from './config';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';
import { FeishuCliCommand } from './IFeishuService';

export const FeishuRequestedIdentitySchema = z.enum(['auto', 'user', 'me', 'bot', 'tenant']);
export type FeishuRequestedIdentity = z.infer<typeof FeishuRequestedIdentitySchema>;
export type FeishuIdentity = 'tenant' | 'user';

const token = z.string().regex(/^[A-Za-z0-9._~+/=-]{1,8192}$/u);
/**
 * A saved user grant. Version 2 records the app and brand it was issued for, and is keyed by the stable identity
 * of the connection (context, service, app, brand, endpoint) only; version 1 records are not read.
 */
export const FeishuStoredGrantSchema = z.strictObject({
	version: z.literal(2),
	fingerprint: z.string(),
	appId: z.string().min(1).max(128),
	domain: z.enum(['feishu', 'lark']),
	grant: z.strictObject({
		accessToken: token,
		expiresAt: z.number().int().positive(),
		refreshToken: token.optional(),
		refreshExpiresAt: z.number().int().positive().optional(),
		scopes: z.array(z.string().max(256)).max(500),
		openId: z
			.string()
			.regex(/^ou_[A-Za-z0-9_-]{1,253}$/u)
			.optional(),
	}),
});

/**
 * Who a user grant belongs to: the configuration context and service it was signed in for, the app and the brand
 * (with its endpoint). Nothing else of the configuration takes part, so editing unrelated settings, switching
 * `readOnly` or changing a timeout keeps the grant; another app or brand never sees it.
 */
export interface FeishuConnection {
	context: string;
	service: string;
	appId: string;
	domain: FeishuDomain;
	endpoint: string;
}

export interface FeishuAuthProfile {
	readonly identity: 'user';
	readonly scopes: readonly string[];
	readonly expiresAt: number;
	readonly saved: boolean;
	readonly verified: boolean;
}

/** A host grants this port only to a caller authorized to use the selected account. */
export interface FeishuAuthStore {
	load(connection: FeishuConnection, signal: AbortSignal): Promise<FeishuOAuthGrant | undefined>;
	save(connection: FeishuConnection, grant: FeishuOAuthGrant, signal: AbortSignal): Promise<void>;
	remove(connection: FeishuConnection, signal: AbortSignal): Promise<void>;
	withRefreshLock<T>(connection: FeishuConnection, signal: AbortSignal, run: () => Promise<T>): Promise<T>;
}

export function selectFeishuIdentity(
	requested: FeishuRequestedIdentity,
	supported: readonly string[],
): FeishuIdentity | undefined {
	const kind = requested === 'me' ? 'user' : requested === 'bot' ? 'tenant' : requested;
	if (kind !== 'auto') return supported.includes(kind) ? kind : undefined;
	return supported.includes('tenant') ? 'tenant' : supported.includes('user') ? 'user' : undefined;
}

/**
 * The connection a user grant is keyed by. The app secret's variable is not part of it: the app ID already names
 * the app, and a rotated secret (or a renamed variable) belongs to the same app.
 */
export function createFeishuConnection(input: {
	context?: string;
	service: string;
	options: Pick<FeishuServiceOptions, 'domain'>;
	appId: string;
}): FeishuConnection {
	const { options, appId, service } = input;
	const domain = options.domain;
	return {
		context: input.context ?? 'local',
		service,
		appId,
		domain,
		endpoint: getFeishuEndpoints(domain).apiBaseUrl,
	};
}

export function missingFeishuUserGrant() {
	return new FeishuServiceError(
		FeishuServiceErrorCodes.MissingUserGrant,
		'Feishu user grant is missing or expired; sign in with Feishu OAuth',
	);
}

/** A grant saved before the user was recorded cannot be bound; the fix is a new sign-in, not a new archive. */
export function feishuUnboundUserGrant() {
	return new FeishuServiceError(
		FeishuServiceErrorCodes.UnboundUserGrant,
		`Feishu user grant does not record the signed-in user; run ${FeishuCliCommand} auth login again`,
	);
}

export function feishuPrincipalMismatch() {
	return new FeishuServiceError(FeishuServiceErrorCodes.PrincipalMismatch, FEISHU_PRINCIPAL_MISMATCH);
}

/** The binding key of a user grant; a grant without a recorded `open_id` has none. */
export function feishuGrantPrincipal(
	connection: Pick<FeishuConnection, 'appId'>,
	grant: FeishuOAuthGrant,
): string | undefined {
	return grant.openId ? feishuPrincipal(connection.appId, grant.openId) : undefined;
}

export async function resolveFeishuUserGrant(input: {
	store: FeishuAuthStore;
	connection: FeishuConnection;
	appSecret: () => string;
	fetch: typeof globalThis.fetch;
	signal: AbortSignal;
	rejectedToken?: string;
	forceRefresh?: boolean;
	/** Refuse a grant of any other caller as soon as it is loaded, before a refresh request. */
	principal?: string;
}): Promise<FeishuOAuthGrant> {
	const { store, connection, signal, rejectedToken, forceRefresh, principal } = input;
	const usable = (grant: FeishuOAuthGrant) =>
		!forceRefresh && grant.expiresAt > Date.now() && grant.accessToken !== rejectedToken;
	const load = async () => {
		const grant = await store.load(connection, signal);
		if (!grant) throw missingFeishuUserGrant();
		if (principal !== undefined) {
			const recorded = feishuGrantPrincipal(connection, grant);
			if (recorded === undefined) throw feishuUnboundUserGrant();
			if (recorded !== principal) throw feishuPrincipalMismatch();
		}
		return grant;
	};
	const current = await load();
	if (usable(current)) return current;
	return store.withRefreshLock(connection, signal, async () => {
		const grant = await load();
		if (usable(grant)) return grant;
		if (
			forceRefresh &&
			(grant.accessToken !== current.accessToken || grant.refreshToken !== current.refreshToken) &&
			grant.expiresAt > Date.now()
		)
			return grant;
		if (!grant.refreshToken || (grant.refreshExpiresAt !== undefined && grant.refreshExpiresAt <= Date.now()))
			throw missingFeishuUserGrant();
		const exchanged = await exchangeFeishuOAuthGrant({
			domain: connection.domain,
			appId: connection.appId,
			appSecret: input.appSecret(),
			grant: { refreshToken: grant.refreshToken, refreshExpiresAt: grant.refreshExpiresAt, scopes: grant.scopes },
			fetch: input.fetch,
			signal,
		});
		// A refresh token is issued to the same user, so the recorded open_id carries over.
		const renewed = grant.openId ? { ...exchanged, openId: grant.openId } : exchanged;
		// The old refresh token may already be revoked; finish the atomic save even if the waiter left.
		await store.save(connection, renewed, AbortSignal.timeout(5_000));
		signal.throwIfAborted();
		return renewed;
	});
}
