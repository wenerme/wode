import type { ISecretService } from '@wener/common/secret';
import { type ConfigSecretLookup, ConfigSecretNamePattern, type ServiceSecretHostPort } from '@wener/common/service/config';
import { type CliConfig, CliConfigError } from 'common/context';
import type { FileCliConfigStore } from './config';

declare const __WOCTL_COMPILED__: boolean;
declare const __WOCTL_COMPILED_NO_DOTENV__: boolean;

type SecretReader = Pick<ISecretService, 'get'>;

function isCompiledBun(): boolean {
	return typeof __WOCTL_COMPILED__ !== 'undefined' && __WOCTL_COMPILED__ === true;
}

function isCompiledNoDotenv(): boolean {
	return (
		isCompiledBun() &&
		typeof __WOCTL_COMPILED_NO_DOTENV__ !== 'undefined' &&
		__WOCTL_COMPILED_NO_DOTENV__ === true
	);
}

export function hasTrustedNativeCredentialRuntime(): boolean {
	if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') return false;
	const bun = (globalThis as { Bun?: unknown }).Bun;
	if (!bun) return true;
	if (process.execArgv.some((arg) => /^--env-file(?:=|$)/u.test(arg))) return false;
	if (/(?:^|\s)--env-file(?:=|\s|$)/u.test(process.env.BUN_OPTIONS ?? '')) return false;
	// Compiled binaries can autoload dotenv even with --no-env-file in execArgv.
	// Require the build-time no-dotenv marker and never fall back to the JS runtime check.
	if (isCompiledBun()) return isCompiledNoDotenv();
	// Bun may have loaded project dotenv before the CLI can apply its own trust boundary.
	return process.execArgv.includes('--no-env-file');
}

export function createNativeConfigSecretLookup(store?: ISecretService, bun?: SecretReader): ConfigSecretLookup | undefined {
	if (!hasTrustedNativeCredentialRuntime()) return undefined;
	const runtime = (globalThis as { Bun?: { secrets?: SecretReader } }).Bun;
	const bunReader = bun ?? runtime?.secrets;
	// Compiled binaries externalize koffi, so prefer Bun's built-in Keychain/secret backend when available.
	const preferBun = isCompiledBun() && typeof bunReader?.get === 'function';
	const reader = preferBun ? bunReader : (store ?? bunReader);
	if (typeof reader?.get !== 'function') return undefined;
	const nativeStore = preferBun ? undefined : store;
	return async (name, { signal } = {}) => {
		signal?.throwIfAborted();
		if (typeof name !== 'string' || !ConfigSecretNamePattern.test(name)) throw new Error('Invalid secret name');
		const key = { service: 'woctl', name };
		try {
			return nativeStore ? await nativeStore.get(key, { signal }) : await reader.get(key);
		} catch {
			throw new Error('Local secret lookup failed');
		} finally {
			signal?.throwIfAborted();
		}
	};
}

/** Bind the credential reader to the original snapshot, never project-supplied destination settings. */
export function createNativeServiceSecretPort(
	store: FileCliConfigStore, snapshot: CliConfig, providers: readonly string[], getSecret?: ConfigSecretLookup,
	env: NodeJS.ProcessEnv = process.env,
): ServiceSecretHostPort {
	return {
		async authorizeSecrets({ name, config }) {
			if (!hasTrustedNativeCredentialRuntime()) throw new CliConfigError('Local secrets require a trusted credential runtime');
			await store.assertTrustedSecretService(snapshot, name, config, providers);
			return { getSecret, getEnv: (key) => Object.hasOwn(env, key) ? env[key] : undefined };
		},
	};
}
