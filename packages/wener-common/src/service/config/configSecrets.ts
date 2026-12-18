import { type ConfigEnvLookup, hasConfigEnvTemplate, resolveConfigEnvString } from './configEnv';
import { CliConfigError } from './configObject';
import type { CliServiceConfig } from './ServiceConfig';

const secretName = '[A-Za-z_][A-Za-z0-9_]{0,127}';
const marker = '${secrets.';
export const ConfigSecretNamePattern = new RegExp(`^${secretName}$`, 'u');
const reference = new RegExp(`^\\$\\{secrets\\.(${secretName})\\}$`, 'u');

export type ConfigSecretLookup = (name: string, options?: { signal?: AbortSignal }) => Promise<string | null>;

/** Provided only by a trusted host after approving a selected connection. */
export interface ConfigCredentialScope {
	getEnv?: ConfigEnvLookup;
	getSecret?: ConfigSecretLookup;
}

export interface ServiceSecretHostPort {
	authorizeSecrets(request: { name: string; config: Readonly<CliServiceConfig> }): Promise<ConfigCredentialScope>;
}

export function configSecretName(value: string): string | undefined {
	const match = reference.exec(value);
	return match?.[0] === value ? match[1] : undefined;
}

type SecretField = readonly string[];

function scan(config: Readonly<CliServiceConfig>, allowed?: readonly SecretField[]): boolean {
	const pending: { value: unknown; path: string[] }[] = [
		{ value: config.baseUrl, path: ['baseUrl'] },
		{ value: config.headers, path: ['headers'] },
		{ value: config.options, path: ['options'] },
	];
	let found = false;
	while (pending.length) {
		const { value, path } = pending.pop()!;
		if (typeof value === 'string' && value.includes(marker)) {
			if (!allowed) return true;
			if (!configSecretName(value) || !allowed.some((field) => field.length === path.length && field.every((key, index) => key === path[index]))) {
				throw new CliConfigError('Local secret references must occupy an entire supported credential field');
			}
			found = true;
		} else if (value && typeof value === 'object') {
			for (const [key, entry] of Object.entries(value)) pending.push({ value: entry, path: [...path, key] });
		}
	}
	return found;
}

/** Detect even malformed references for fail-closed selection and remote admission. No lookups. */
export function hasServiceSecretReference(config: Readonly<CliServiceConfig>): boolean {
	return scan(config);
}

/** A provider must explicitly declare every allowed field. Older providers do not get Keychain access. */
export function assertServiceSecretReferences(config: Readonly<CliServiceConfig>, allowed: readonly SecretField[] = []): boolean {
	const found = scan(config, allowed);
	if (found && config.baseUrl !== undefined && hasConfigEnvTemplate(config.baseUrl))
		throw new CliConfigError('Local secrets require a literal HTTPS service URL or a fixed provider default');
	return found;
}

export async function resolveConfigCredential(value: string, options: ConfigCredentialScope & { signal?: AbortSignal } = {}): Promise<string> {
	const { getEnv, getSecret, signal } = options;
	signal?.throwIfAborted();
	if (!value.includes(marker)) return resolveConfigEnvString(value, getEnv);
	const name = configSecretName(value);
	if (!name) throw new CliConfigError('Local secret references must occupy an entire credential field');
	if (!getSecret) throw new CliConfigError('Local secret lookup is unavailable for this connection');
	let secret: string | null;
	let abort: (() => void) | undefined;
	try {
		const stopped = signal ? new Promise<never>((_, reject) => {
			abort = () => reject(signal.reason);
			signal.addEventListener('abort', abort, { once: true });
		}) : undefined;
		const pending = Promise.resolve().then(() => {
			signal?.throwIfAborted();
			return getSecret(name, { signal });
		});
		secret = await (stopped ? Promise.race([pending, stopped]) : pending);
	} catch {
		signal?.throwIfAborted();
		throw new CliConfigError('Unable to read the configured local secret');
	} finally {
		if (abort) signal?.removeEventListener('abort', abort);
	}
	signal?.throwIfAborted();
	if (typeof secret !== 'string' || !secret.length) throw new CliConfigError('Configured local secret is missing or empty');
	return secret;
}
