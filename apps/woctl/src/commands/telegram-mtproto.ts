import {
	type getTelegramMtprotoIdentity,
	type loginTelegramMtproto,
	type TelegramMtprotoCredentials,
	TelegramMtprotoError,
	type TelegramMtprotoPasswordPrompt,
	type TelegramMtprotoProxy,
} from '@wener/client/telegram/mtproto';
import { type CliOptions, CliUsageError } from '@wener/common/cli';
import type { ISecretService, SecretKey } from '@wener/common/secret';
import { ServiceCliYesOption, serviceCliInteger, serviceCliRequireYes } from '@wener/common/service/cli';
import { optionString, writeCommandOutput } from '../command-utils';
import type { CliExecution, WoctlCommand } from '../createCli';

export interface TelegramMtprotoAuthPorts {
	secrets: Pick<ISecretService, 'get' | 'create' | 'delete'>;
	client: {
		login(
			input: Parameters<typeof loginTelegramMtproto>[0] & { signal: AbortSignal },
		): ReturnType<typeof loginTelegramMtproto>;
		whoami(
			input: Parameters<typeof getTelegramMtprotoIdentity>[0] & { signal: AbortSignal },
		): ReturnType<typeof getTelegramMtprotoIdentity>;
	};
	terminal: {
		isInteractive(): boolean;
		showQr(url: string, expiresAt: number, signal: AbortSignal): Promise<void>;
		clearQr?(): void;
		password(prompt: TelegramMtprotoPasswordPrompt, signal: AbortSignal): Promise<string>;
	};
}

export class TelegramMtprotoInputCancelled extends Error {}

const profileOption = { name: 'profile', description: 'Local credential profile (default: default)' } as const;
const proxyOption = {
	name: 'proxy',
	description: 'HTTP, HTTPS or SOCKS5 proxy URL without credentials, or direct; defaults to TELEGRAM_PROXY_URL if set',
} as const;
const verifyOption = {
	name: 'verify',
	description: 'Connect to Telegram to verify the stored session',
	type: 'boolean',
} as const;
const unconfirmedSession =
	'Telegram authorized a device, but local session storage was not confirmed. Check the local profile and terminate any unwanted session under Settings > Devices in Telegram.';
const unconfirmedAuthorization =
	'If you scanned the code, Telegram may have authorized a device. Check Settings > Devices in Telegram for any unwanted session.';

function validCredentials(apiId: unknown, apiHash: unknown): apiId is number {
	return (
		typeof apiId === 'number' &&
		Number.isInteger(apiId) &&
		apiId > 0 &&
		apiId <= 0x7fff_ffff &&
		typeof apiHash === 'string' &&
		/^[a-f0-9]{32}$/iu.test(apiHash)
	);
}

function validSession(session: unknown): session is string {
	return typeof session === 'string' && session.length <= 8192 && session.trim().length > 0;
}

function decodeProfile(value: string): (TelegramMtprotoCredentials & { session: string }) | undefined {
	try {
		const data = JSON.parse(value);
		if (data?.version === 1 && validCredentials(data.apiId, data.apiHash) && validSession(data.session))
			return { apiId: data.apiId, apiHash: data.apiHash, session: data.session };
	} catch {
		/* Never propagate parser output containing a credential. */
	}
	return undefined;
}

function getEnv(context: CliExecution, name: string): string | undefined {
	return context.host.getEnv ? context.host.getEnv(name) : context.host.env?.[name];
}

function readProxy(options: CliOptions, context: CliExecution): TelegramMtprotoProxy | undefined {
	const flag = optionString(options, 'proxy');
	const raw = flag ?? getEnv(context, 'TELEGRAM_PROXY_URL');
	if (raw === undefined || (flag === undefined && raw === '') || raw === 'direct') return undefined;
	try {
		if (raw.length > 2048 || /[\p{Cc}\s\\]/u.test(raw) || !/^(?:https?|socks5|mtproxy):\/\//iu.test(raw))
			throw new Error();
		const url = new URL(raw);
		const type = url.protocol.slice(0, -1);
		const host = url.hostname.replace(/^\[|\]$/gu, '');
		const port = Number(url.port || (type === 'https' ? 443 : type === 'http' ? 80 : type === 'socks5' ? 1080 : 0));
		if (!host || !port || (url.pathname && url.pathname !== '/') || url.hash) throw new Error();
		if (type === 'mtproxy') {
			// URLSearchParams would interpret a literal Base64 '+' as a space.
			const encodedSecret = /^\?secret=([^&]+)$/u.exec(url.search)?.[1];
			if (flag !== undefined || url.username || url.password || !encodedSecret) throw new Error();
			const secret = decodeURIComponent(encodedSecret);
			if (!/^[\w+/=-]{16,512}$/u.test(secret)) throw new Error();
			return { type, host, port, secret };
		}
		if (type !== 'http' && type !== 'https' && type !== 'socks5') throw new Error();
		if (url.search || (flag !== undefined && (url.username || url.password)) || (!url.username && url.password))
			throw new Error();
		const username = decodeURIComponent(url.username);
		const password = decodeURIComponent(url.password);
		if (/[\p{Cc}]/u.test(username + password) || (type !== 'socks5' && username.includes(':'))) throw new Error();
		return { type, host, port, ...(username && { username, password }) };
	} catch {
		throw new CliUsageError(
			'Invalid Telegram proxy. Use --proxy with a credential-free HTTP, HTTPS or SOCKS5 URL, or TELEGRAM_PROXY_URL for an authenticated proxy or MTProxy.',
		);
	}
}

async function login(ports: TelegramMtprotoAuthPorts, key: SecretKey, options: CliOptions, context: CliExecution) {
	if (!ports.terminal.isInteractive())
		throw new CliUsageError('Telegram QR login requires an interactive terminal on stdin and stderr');
	const timeout = serviceCliInteger(options, 'timeout', { max: 600 }) ?? 180;
	const rawId = getEnv(context, 'TELEGRAM_API_ID');
	const apiId = Number(rawId);
	const apiHash = getEnv(context, 'TELEGRAM_API_HASH');
	if (!rawId || !/^\d{1,10}$/u.test(rawId) || !apiHash || !validCredentials(apiId, apiHash))
		throw new CliUsageError('Set TELEGRAM_API_ID and TELEGRAM_API_HASH to your Telegram application credentials');
	const proxy = readProxy(options, context);
	const { signal } = context;
	if ((await ports.secrets.get(key, { signal })) !== null)
		throw new CliUsageError('Telegram profile already exists; use whoami or choose another --profile');
	const deadline = AbortSignal.timeout(timeout * 1_000);
	const interaction = new AbortController();
	const loginSignal = AbortSignal.any([signal, deadline, interaction.signal]);
	let displayedQr = false;
	let result: Awaited<ReturnType<TelegramMtprotoAuthPorts['client']['login']>>;
	context.log('debug', proxy ? `Connecting to Telegram via ${proxy.type}` : 'Connecting to Telegram directly');
	try {
		loginSignal.throwIfAborted();
		result = await ports.client.login({
			apiId,
			apiHash,
			signal: loginSignal,
			proxy,
			onQr: async (url, expiresAt) => {
				await ports.terminal.showQr(url, expiresAt, loginSignal);
				displayedQr = true;
			},
			password: async (prompt) => {
				try {
					return await ports.terminal.password(prompt, loginSignal);
				} catch (error) {
					if (error instanceof TelegramMtprotoInputCancelled) interaction.abort(error);
					throw error;
				}
			},
		});
	} catch (error) {
		ports.terminal.clearQr?.();
		if (displayedQr) context.stderr?.(unconfirmedAuthorization);
		signal.throwIfAborted();
		if (interaction.signal.reason instanceof TelegramMtprotoInputCancelled) {
			context.stderr?.('Command cancelled');
			return { exitCode: 130 };
		}
		if (deadline.aborted)
			throw new Error(
				displayedQr
					? 'Telegram QR login timed out'
					: 'Timed out before a Telegram QR code could be displayed; check network access and proxy settings',
			);
		if (error instanceof TelegramMtprotoError) throw error;
		throw new Error('Telegram QR login failed');
	} finally {
		interaction.abort();
		ports.terminal.clearQr?.();
	}
	// A returned session is already authorized; the login deadline does not govern storage.
	if (signal.aborted || !validSession(result.session)) throw new Error(unconfirmedSession);
	try {
		await ports.secrets.create(key, JSON.stringify({ version: 1, apiId, apiHash, session: result.session }), {
			signal,
		});
	} catch {
		throw new Error(unconfirmedSession);
	}
	writeCommandOutput({ profile: key.name, stored: true, identity: result.identity }, options, context);
	return undefined;
}

export function createTelegramMtprotoCommand(ports?: TelegramMtprotoAuthPorts): WoctlCommand {
	const operation = (name: 'login' | 'status' | 'forget' | 'whoami', description: string): WoctlCommand => ({
		name,
		description,
		offline: true, // Local profile selection does not need a service configuration, even when verifying online.
		options:
			name === 'login'
				? [{ name: 'timeout', description: 'Login timeout in seconds (default: 180)' }, proxyOption]
				: name === 'forget'
					? [ServiceCliYesOption]
					: name === 'status'
						? [verifyOption, proxyOption]
						: [proxyOption],
		async run({ options }, context) {
			if (!ports || context.host.runtime)
				throw new CliUsageError('Telegram MTProto requires a local macOS host with a Keychain backend');
			const profile = optionString(options, 'profile') ?? 'default';
			if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(profile)) throw new CliUsageError('Invalid Telegram profile name');
			const { signal } = context;
			const key: SecretKey = { service: 'woctl.telegram.mtproto', name: profile };
			if (name === 'forget') {
				serviceCliRequireYes(options, 'Removing a local Telegram session');
				const removed = await ports.secrets.delete(key, { signal });
				writeCommandOutput({ profile, removed }, options, context);
				return;
			}
			if (name === 'login') return login(ports, key, options, context);
			const local = name === 'status' && options.verify !== true;
			if (local && options.proxy !== undefined) throw new CliUsageError('auth status --proxy requires --verify');
			const proxy = local ? undefined : readProxy(options, context);
			const value = await ports.secrets.get(key, { signal });
			const credentials = value === null ? undefined : decodeProfile(value);
			if (local) {
				writeCommandOutput(
					value === null ? { profile, stored: false } : { profile, stored: true, valid: Boolean(credentials) },
					options,
					context,
				);
				return;
			}
			if (value === null) throw new CliUsageError('No Telegram session for this profile; run woctl tg auth login');
			if (!credentials) throw new CliUsageError('Invalid Telegram profile in the credential store');
			try {
				const identity = await ports.client.whoami({ ...credentials, signal, proxy });
				writeCommandOutput(
					name === 'status' ? { profile, stored: true, valid: true, verified: true, identity } : identity,
					options,
					context,
				);
			} catch (error) {
				signal.throwIfAborted();
				if (error instanceof TelegramMtprotoError) throw error;
				throw new Error('Unable to verify the stored Telegram session');
			}
			return undefined;
		},
	});
	return {
		name: 'tg',
		description: 'Use a Telegram account through MTProto',
		offline: true,
		options: [profileOption],
		commands: [
			{
				name: 'auth',
				description: 'Sign in and inspect local Telegram sessions',
				offline: true,
				commands: [
					operation('login', 'Sign in by scanning a QR code in the Telegram app'),
					operation('status', 'Check a local Telegram session; only --verify connects to Telegram'),
					operation('forget', 'Remove the local session without revoking the device in Telegram; requires --yes'),
				],
			},
			operation('whoami', 'Verify the stored Telegram session and show its account'),
		],
	};
}
