import { CliUsageError } from '@wener/common/cli';
import type { ISecretService, SecretKey } from '@wener/common/secret';
import { optionString, writeCommandOutput } from '../command-utils';
import type { WoctlCommand } from '../createCli';

export interface TelegramMtprotoCredentials {
	apiId: number;
	apiHash: string;
}

export interface TelegramMtprotoIdentity {
	id: string;
	username?: string;
	firstName?: string;
	lastName?: string;
}

export interface TelegramMtprotoAuthPorts {
	secrets: ISecretService;
	client: {
		login(input: TelegramMtprotoCredentials & {
			signal: AbortSignal;
			onQr(url: string): Promise<void>;
			password(): Promise<string>;
		}): Promise<{ session: string; identity: TelegramMtprotoIdentity }>;
		whoami(input: TelegramMtprotoCredentials & { session: string; signal: AbortSignal }): Promise<TelegramMtprotoIdentity>;
	};
	terminal: {
		isInteractive(): boolean;
		showQr(url: string, signal: AbortSignal): Promise<void>;
		password(signal: AbortSignal): Promise<string>;
	};
}

const profileOption = { name: 'profile', description: 'Local credential profile (default: default)' } as const;
const unconfirmedSession = 'Telegram authorized a device, but local session storage was not confirmed. Check the local profile and terminate any unwanted session under Settings > Devices in Telegram.';
const unconfirmedAuthorization = 'If you scanned the code, Telegram may have authorized a device. Check Settings > Devices in Telegram for any unwanted session.';

function validCredentials(apiId: unknown, apiHash: unknown): apiId is number {
	return typeof apiId === 'number' && Number.isInteger(apiId) && apiId > 0 && apiId <= 0x7fff_ffff
		&& typeof apiHash === 'string' && /^[a-f0-9]{32}$/iu.test(apiHash);
}

function validSession(session: unknown): session is string {
	return typeof session === 'string' && session.length > 0 && session.length <= 8192;
}

function decodeProfile(value: string): TelegramMtprotoCredentials & { session: string } {
	try {
		const data = JSON.parse(value);
		if (data?.version === 1 && validCredentials(data.apiId, data.apiHash) && validSession(data.session)) {
			return { apiId: data.apiId, apiHash: data.apiHash, session: data.session };
		}
	} catch {/* Never propagate parser output containing a credential. */}
	throw new CliUsageError('Invalid Telegram profile in the credential store');
}

export function createTelegramMtprotoCommand(ports?: TelegramMtprotoAuthPorts): WoctlCommand {
	const operation = (name: 'login' | 'status' | 'forget' | 'whoami', description: string): WoctlCommand => ({
		name,
		description,
		options: name === 'login' ? [profileOption, { name: 'timeout', description: 'Login timeout in seconds (default: 180)' }]
			: name === 'forget' ? [profileOption, { name: 'yes', type: 'boolean', description: 'Confirm removal of the local session' }]
				: [profileOption],
		async run({ options }, context) {
			if (!ports || context.host.runtime) throw new CliUsageError('Telegram MTProto requires a local host with an OS credential store');
			const profile = optionString(options, 'profile') ?? 'default';
			if (!/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/u.test(profile)) throw new CliUsageError('Invalid Telegram profile name');
			const { signal } = context;
			const key: SecretKey = { service: 'woctl.telegram.mtproto', name: profile };
			if (name === 'forget') {
				if (options.yes !== true) throw new CliUsageError('Removing a local Telegram session requires --yes');
				const removed = await ports.secrets.delete(key, { signal });
				writeCommandOutput({ profile, removed }, options, context);
				return;
			}
			if (name === 'login') {
				if (!ports.terminal.isInteractive()) throw new CliUsageError('Telegram QR login requires an interactive terminal on stdin and stderr');
				const timeout = optionString(options, 'timeout') ?? '180';
				if (!/^\d{1,3}$/u.test(timeout) || Number(timeout) < 1 || Number(timeout) > 600)
					throw new CliUsageError('--timeout must be an integer between 1 and 600');
				const getEnv = context.host.getEnv ?? ((key: string) => context.host.env?.[key]);
				const rawId = getEnv('TELEGRAM_API_ID');
				const apiId = Number(rawId);
				const apiHash = getEnv('TELEGRAM_API_HASH');
				if (!rawId || !/^\d{1,10}$/u.test(rawId) || !apiHash || !validCredentials(apiId, apiHash))
					throw new CliUsageError('Set TELEGRAM_API_ID and TELEGRAM_API_HASH to your Telegram application credentials');
				if (await ports.secrets.get(key, { signal }) !== null)
					throw new CliUsageError('Telegram profile already exists; use whoami or choose another --profile');
				const deadline = AbortSignal.timeout(Number(timeout) * 1000);
				const interaction = new AbortController();
				const loginSignal = AbortSignal.any([signal, deadline, interaction.signal]);
				let displayedQr = false;
				let result: Awaited<ReturnType<TelegramMtprotoAuthPorts['client']['login']>>;
				try {
					loginSignal.throwIfAborted();
					result = await ports.client.login({
						apiId, apiHash, signal: loginSignal,
						onQr: async (url) => {
							await ports.terminal.showQr(url, loginSignal);
							displayedQr = true;
						},
						password: () => ports.terminal.password(loginSignal),
					});
				} catch {
					if (displayedQr) context.stderr?.(unconfirmedAuthorization);
					signal.throwIfAborted();
					if (deadline.aborted) throw new CliUsageError('Telegram QR login timed out');
					throw new CliUsageError('Telegram QR login failed');
				} finally {
					interaction.abort();
				}
				if (signal.aborted || deadline.aborted || !validSession(result.session)) throw new CliUsageError(unconfirmedSession);
				try {
					await ports.secrets.create(key, JSON.stringify({ version: 1, apiId, apiHash, session: result.session }), { signal });
				} catch {
					throw new CliUsageError(unconfirmedSession);
				}
				writeCommandOutput({ profile, stored: true, identity: result.identity }, options, context);
				return;
			}
			const value = await ports.secrets.get(key, { signal });
			if (name === 'status') {
				if (value !== null) decodeProfile(value);
				writeCommandOutput({ profile, stored: value !== null }, options, context);
				return;
			}
			if (value === null) throw new CliUsageError('No Telegram session for this profile; run woctl tg auth login');
			const credentials = decodeProfile(value);
			try {
				const identity = await ports.client.whoami({ ...credentials, signal });
				writeCommandOutput(identity, options, context);
			} catch {
				signal.throwIfAborted();
				throw new CliUsageError('Unable to verify the stored Telegram session');
			}
		},
	});
	return {
		name: 'tg',
		description: 'Use a Telegram account through MTProto',
		commands: [
			{ name: 'auth', description: 'Sign in and inspect local Telegram sessions', commands: [
				operation('login', 'Sign in by scanning a QR code in the Telegram app'),
				operation('status', 'Check whether a local Telegram session is stored (no network)'),
				operation('forget', 'Remove the local session without revoking the device in Telegram'),
			] },
			operation('whoami', 'Verify the stored Telegram session and show its account'),
		],
	};
}
