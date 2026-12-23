import { exchangeFeishuOAuthGrant, type FeishuDomain, verifyFeishuUserGrant } from '@wener/client/feishu/server';
import { type CliOptions, CliUsageError } from '@wener/common/cli';
import { resolveConfigEnvString } from '@wener/common/service/config';
import { parseFeishuHostOptions } from './feishu-config';
import {
	createFeishuConnection,
	FEISHU_LOGIN_CALLBACK_PATH,
	FEISHU_LOGIN_PORT,
	FEISHU_LOGIN_SCOPES_MAX,
	FEISHU_OFFLINE_ACCESS,
	FEISHU_RECOMMENDED_USER_SCOPES,
	type FeishuAuthProfile,
	type FeishuAuthStore,
	type FeishuLoopbackRedirect,
	isFeishuOAuthScope,
	missingFeishuUserGrant,
	parseFeishuLoopbackRedirect,
	parseFeishuScopes,
	resolveFeishuUserGrant,
} from '@wener/common/service/feishu';
import { selectProviderService } from '@wener/common/service/runtime';
import { optionString, optionStrings, writeCommandOutput } from '../command-utils';
import type { WoctlCommand } from '../createCli';
import { parseFeishuHostIdentity } from './feishu-identity';

export type FeishuAuthorizationHost = (input: {
	domain: FeishuDomain;
	appId: string;
	/** The loopback callback to listen on and send to Feishu, already checked (`parseFeishuLoopbackRedirect`). */
	redirectUri: string;
	scopes: readonly string[];
	timeoutMs: number;
	signal: AbortSignal;
	/** Receives the private, one-shot loopback URL once the listener is ready. */
	manualLaunch?: (url: string) => void;
}) => Promise<{ code: string; redirectUri: string; codeVerifier: string }>;

const REDIRECT_RULE =
	'an http URL on 127.0.0.1, localhost or [::1] with an explicit port and a path (letters, digits and ._~/-), ' +
	'without user info, query or fragment';

const loginOptions = [
	{
		name: 'redirect-uri',
		description:
			`OAuth callback registered for the app, such as http://localhost:9999/callback (${REDIRECT_RULE}); overrides ` +
			'the redirectUri service option',
	},
	{
		name: 'port',
		description: `Port of the default callback http://127.0.0.1:<port>/callback (default ${FEISHU_LOGIN_PORT}); with a redirect URI it must match its port`,
	},
	{ name: 'authorization-timeout', description: 'Seconds to wait for browser consent (default 180)' },
	{
		name: 'scope',
		type: 'string',
		repeatable: true,
		description: 'Request OAuth scopes (repeatable, comma or space separated)',
	},
	{
		name: 'recommend',
		type: 'boolean',
		description:
			'Request the recommended scopes: wode-feishu-cli --recommend, the scopes typed commands need as a user, and offline_access',
	},
	{
		name: 'all',
		type: 'boolean',
		description: 'Request again every scope of the saved grant (fails without one); combines with --scope and --recommend',
	},
	{
		name: 'exclude',
		type: 'string',
		repeatable: true,
		description: 'Leave out these scopes, applied last (repeatable, comma or space separated; offline_access too)',
	},
	{ name: 'offline-access', type: 'boolean', description: 'Request offline_access for refresh tokens' },
	{
		name: 'browser',
		type: 'boolean',
		negatable: true,
		description: 'Open a browser; use --no-browser to show a local URL instead',
	},
	{
		name: 'save',
		type: 'boolean',
		negatable: true,
		description: 'Store the verified grant; use --no-save to skip persistence',
	},
] as const;

function readLoginInteger(options: CliOptions, name: string, fallback: number, max: number): number {
	const raw = optionString(options, name);
	if (raw === undefined) return fallback;
	const value = Number(raw);
	if (!/^\d+$/u.test(raw) || !Number.isSafeInteger(value) || value < 1 || value > max) {
		throw new CliUsageError(`--${name} must be an integer between 1 and ${max}`);
	}
	return value;
}

/**
 * The callback of this login: `--redirect-uri`, else the service's `redirectUri`, else `http://127.0.0.1:<--port or
 * 53682>/callback`. A given `--port` must match the port of whichever redirect URI applies.
 */
function readLoginRedirect(options: CliOptions, configured: string | undefined): FeishuLoopbackRedirect {
	const flag = optionString(options, 'redirect-uri');
	const port = optionString(options, 'port') === undefined ? undefined : readLoginInteger(options, 'port', 0, 65_535);
	const value = flag ?? configured;
	if (value === undefined)
		return parseFeishuLoopbackRedirect(`http://127.0.0.1:${port ?? FEISHU_LOGIN_PORT}${FEISHU_LOGIN_CALLBACK_PATH}`)!;
	const redirect = parseFeishuLoopbackRedirect(value);
	if (!redirect)
		throw new CliUsageError(
			`${flag === undefined ? 'The redirectUri service option' : '--redirect-uri'} must be ${REDIRECT_RULE}`,
		);
	if (port !== undefined && port !== redirect.port)
		throw new CliUsageError(`--port ${port} does not match port ${redirect.port} of the redirect URI`);
	return redirect;
}

/** What the scope options ask for, each scope checked before anything is read. */
function readLoginScopeOptions(options: CliOptions) {
	const scopes = parseFeishuScopes(optionStrings(options, 'scope'));
	const exclude = parseFeishuScopes(optionStrings(options, 'exclude'));
	if ([...scopes, ...exclude].some((scope) => !isFeishuOAuthScope(scope)))
		throw new CliUsageError('Invalid Feishu OAuth scope');
	return {
		scopes,
		exclude,
		recommend: options.recommend === true,
		all: options.all === true,
		offline: options['offline-access'] === true,
	};
}

/**
 * The scopes to request, as wode-feishu-cli built them: the saved grant's with `--all` (or when nothing else is asked
 * for, so signing in again keeps them), the recommended ones with `--recommend`, `--scope`, `--offline-access`, then
 * `--exclude` removed; once each, at most `FEISHU_LOGIN_SCOPES_MAX`.
 */
async function resolveLoginScopes(
	wanted: ReturnType<typeof readLoginScopeOptions>,
	saved: () => Promise<string[] | undefined>,
	notice: (text: string) => void,
	signal: AbortSignal,
): Promise<{ scopes: string[]; reusedSaved: boolean }> {
	const reuse = wanted.all || (!wanted.recommend && !wanted.scopes.length);
	let previous: string[] | undefined;
	if (reuse) {
		try {
			previous = await saved();
		} catch (error) {
			if (signal.aborted) throw error;
			// An unreadable store must not stop a sign-in that replaces it; asked for explicitly, it does.
			if (wanted.all) throw new CliUsageError('The saved Feishu grant cannot be read, so --all has no scopes to request');
			notice('The saved Feishu grant could not be read, so none of its scopes are requested again.');
		}
		if (wanted.all && !previous)
			throw new CliUsageError(
				'--all requests the scopes of the saved Feishu grant, but this service has none; sign in with --scope or --recommend',
			);
	}
	const scopes = new Set<string>([
		...(previous ?? []),
		...(wanted.recommend ? FEISHU_RECOMMENDED_USER_SCOPES : []),
		...wanted.scopes,
	]);
	if (wanted.offline) scopes.add(FEISHU_OFFLINE_ACCESS);
	for (const scope of wanted.exclude) scopes.delete(scope);
	if (scopes.size > FEISHU_LOGIN_SCOPES_MAX)
		throw new CliUsageError(
			`Feishu takes at most ${FEISHU_LOGIN_SCOPES_MAX} OAuth scopes in one sign-in (${scopes.size} requested); leave some out with --exclude`,
		);
	const reusedSaved = !wanted.all && !!previous?.length && !wanted.recommend && !wanted.scopes.length;
	if (reusedSaved)
		notice(
			`Requesting ${scopes.size} scope(s) again from the saved Feishu grant; pass --scope or --recommend to change them.`,
		);
	if (wanted.recommend || wanted.all || reusedSaved)
		notice(
			`Requesting ${scopes.size} Feishu OAuth scope(s). If Feishu shows error 20027, the app has not enabled one of them: enable it in the developer console or leave it out with --exclude.`,
		);
	return { scopes: [...scopes], reusedSaved };
}

/** Scopes requested but not in the grant; offline access counts as granted when a refresh token came with it. */
function notGranted(requested: readonly string[], grant: { scopes: readonly string[]; refreshToken?: string }) {
	const granted = new Set(grant.scopes);
	if (grant.refreshToken) granted.add(FEISHU_OFFLINE_ACCESS);
	return requested.filter((scope) => !granted.has(scope));
}

const verifyOption = {
	name: 'verify',
	type: 'boolean',
	description: 'Also verify the user token with the Feishu user-info API (contacts Feishu)',
} as const;

export function createFeishuAuthCommand(ports: {
	authStore?: FeishuAuthStore;
	authorization?: FeishuAuthorizationHost;
}): WoctlCommand {
	const command = (name: 'login' | 'status' | 'refresh' | 'logout', description: string): WoctlCommand => ({
		name,
		description,
		options: name === 'login' ? loginOptions : name === 'status' ? [verifyOption] : [],
		async run({ options }, context) {
			const { host } = context;
			const store = ports.authStore;
			const authorize = ports.authorization;
			if (name === 'login' && (!authorize || host.runtime))
				throw new CliUsageError('Feishu auth login requires a native local authorization host');
			if (!store || host.runtime) throw new CliUsageError('Feishu auth commands require a local auth host');
			const identity = parseFeishuHostIdentity(options);
			if (identity !== undefined && identity !== 'user')
				throw new CliUsageError('Feishu auth commands manage only the user identity');
			const resolved = context.getConfigContext(options);
			const service = selectProviderService(resolved, {
				provider: 'feishu',
				explicit: optionString(options, 'service'),
				defaults: resolved.defaults,
				resolveProviderName: (value) => context.resolveServiceProvider?.(value) ?? value,
			});
			const config = resolved.services[service];
			const getEnv = host.getEnv ?? ((key: string) => host.env?.[key]);
			const parsed = parseFeishuHostOptions(config.options, getEnv);
			if (!parsed.success)
				throw new CliUsageError(
					parsed.error.issues.some((issue) => issue.path[0] === 'redirectUri')
						? `The redirectUri service option must be ${REDIRECT_RULE}`
						: 'Feishu service configuration is invalid',
				);
			const { appId: id, appSecret: secretInput, timeoutMs } = parsed.data;
			let appId: string | undefined;
			if (id) {
				try {
					appId = resolveConfigEnvString(id, getEnv).trim();
				} catch {
					// Never forward a credential lookup error from the host.
					throw new CliUsageError('Feishu auth requires appId and appSecret');
				}
			}
			if (!appId || !secretInput) throw new CliUsageError('Feishu auth requires appId and appSecret');
			const connection = createFeishuConnection({
				context: resolved.name,
				service,
				options: parsed.data,
				appId,
			});
			const fetch = host.fetch ?? globalThis.fetch.bind(globalThis);
			const appSecret = () => {
				try {
					const value = resolveConfigEnvString(secretInput, getEnv);
					if (value.trim()) return value;
				} catch {
					// Never forward a credential lookup error from the host.
				}
				throw new CliUsageError('Feishu app secret is unavailable');
			};
			if (name === 'login' && authorize) {
				if (!/^[A-Za-z0-9_-]{1,128}$/u.test(appId)) throw new CliUsageError('Invalid Feishu app ID');
				// Every option is checked, and the scopes settled, before the app secret is read or anything listens.
				const redirect = readLoginRedirect(options, parsed.data.redirectUri);
				const timeout = readLoginInteger(options, 'authorization-timeout', 180, 1800);
				const wanted = readLoginScopeOptions(options);
				const stderr = context.stderr;
				const manual = options.browser === false;
				if (manual && !stderr) throw new CliUsageError('--no-browser requires an interactive output channel');
				const local = AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs ?? 30_000)]);
				const { scopes, reusedSaved } = await resolveLoginScopes(
					wanted,
					async () => {
						const saved = await store.load(connection, local);
						if (!saved) return undefined;
						const kept = saved.scopes.filter(
							(scope) => scope !== saved.accessToken && scope !== saved.refreshToken && isFeishuOAuthScope(scope),
						);
						// A refresh token means offline access was granted even when Feishu left it out of the scope list.
						return saved.refreshToken && !kept.includes(FEISHU_OFFLINE_ACCESS) ? [...kept, FEISHU_OFFLINE_ACCESS] : kept;
					},
					(text) => stderr?.(text),
					local,
				);
				const secret = appSecret();
				const grantInput = await authorize({
					domain: connection.domain,
					appId,
					redirectUri: redirect.uri,
					scopes,
					timeoutMs: timeout * 1000,
					signal: context.signal,
					...(manual && stderr
						? { manualLaunch: (url) => stderr(`Open ${url} to authorize Feishu. Do not share this one-time URL.`) }
						: {}),
				});
				// The code is exchanged with the very callback it was issued for, or not at all.
				if (grantInput.redirectUri !== redirect.uri)
					throw new Error('Feishu authorization answered for another redirect URI');
				const signal = AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs ?? 30_000)]);
				signal.throwIfAborted();
				const exchanged = await exchangeFeishuOAuthGrant({
					domain: connection.domain,
					appId,
					appSecret: secret,
					grant: { code: grantInput.code, redirectUri: redirect.uri, codeVerifier: grantInput.codeVerifier },
					fetch,
					signal,
				});
				// The verified open_id is stored with the grant; bound calls compare against it before sending.
				const openId = await verifyFeishuUserGrant({
					domain: connection.domain,
					accessToken: exchanged.accessToken,
					fetch,
					signal,
				});
				const grant = { ...exchanged, openId };
				signal.throwIfAborted();
				const saved = options.save !== false;
				if (saved) await store.withRefreshLock(connection, signal, () => store.save(connection, grant, signal));
				writeCommandOutput(
					{
						identity: 'user',
						expiresAt: grant.expiresAt,
						scopeCount: new Set(grant.scopes).size,
						requestedScopeCount: scopes.length,
						notGrantedScopes: notGranted(scopes, grant),
						reusedSavedScopes: reusedSaved,
						saved,
						verified: true,
					},
					options,
					context,
				);
				return;
			}
			const signal = AbortSignal.any([context.signal, AbortSignal.timeout(timeoutMs ?? 30_000)]);
			if (name === 'logout') {
				await store.withRefreshLock(connection, signal, () => store.remove(connection, signal));
				writeCommandOutput({ identity: 'user', saved: false, verified: false }, options, context);
				return;
			}
			const grant =
				name === 'refresh'
					? await resolveFeishuUserGrant({
							store,
							connection,
							fetch,
							signal,
							forceRefresh: true,
							appSecret,
						})
					: await store.load(connection, signal);
			const verify = name === 'status' && options.verify === true;
			if (!grant) {
				if (verify) throw missingFeishuUserGrant();
				writeCommandOutput({ identity: 'user', saved: false, verified: false }, options, context);
				return;
			}
			// `status` stays local unless --verify asks Feishu; the output never carries tokens or identity values.
			const verified = verify;
			if (verified) {
				if (grant.expiresAt <= Date.now()) throw missingFeishuUserGrant();
				await verifyFeishuUserGrant({ domain: connection.domain, accessToken: grant.accessToken, fetch, signal });
			}
			const output: FeishuAuthProfile = {
				identity: 'user',
				expiresAt: grant.expiresAt,
				saved: true,
				verified,
				scopes: grant.scopes.filter(
					(scope) => scope !== grant.accessToken && scope !== grant.refreshToken && isFeishuOAuthScope(scope),
				),
			};
			writeCommandOutput(output, options, context);
		},
	});
	return {
		name: 'auth',
		description: 'Manage the local Feishu OAuth user grant',
		commands: [
			command('login', 'Authorize and verify a Feishu user with a local browser callback'),
			command('status', 'Show local user grant metadata; --verify also checks it with Feishu'),
			command('refresh', 'Refresh and atomically rotate the local user grant'),
			command('logout', 'Remove the local user grant without contacting Feishu'),
		],
	};
}
