import type { SecretKey, SecretOperationOptions } from '@wener/common/secret';
import { ConfigSecretNamePattern, type ConfigSecretLookup, type ServiceSecretHostPort } from '@wener/common/service/config';
import { type CliConfig, CliConfigError } from 'common/context';
import type { LocalSecretAccess } from '../commands/secret';
import type { FileCliConfigStore } from './config';
import { maxSecretBytes } from './macos-keychain';
import type { NativeSecretStore } from './secrets';

declare const __WOCTL_COMPILED__: boolean;
declare const __WOCTL_COMPILED_NO_DOTENV__: boolean;

type SecretBackend = Pick<NativeSecretStore, 'get'> & Partial<Pick<NativeSecretStore, 'set' | 'delete'>>;
type BunSecrets = {
	get(key: SecretKey): Promise<string | null>;
	set?(input: SecretKey & { value: string }): Promise<void>;
	delete?(key: SecretKey): Promise<boolean>;
};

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

/** Commands and config references use the same selected backend and the same fixed namespace. */
export function createNativeConfigSecrets(store?: SecretBackend, bun?: BunSecrets): LocalSecretAccess | undefined {
	if (!hasTrustedNativeCredentialRuntime()) return undefined;
	const runtime = (globalThis as { Bun?: { secrets?: BunSecrets } }).Bun;
	const bunStore = bun ?? runtime?.secrets;
	// Compiled binaries externalize koffi, so prefer Bun's built-in Keychain/secret backend when available.
	const preferBun = isCompiledBun() && typeof bunStore?.get === 'function';
	const native = preferBun ? undefined : store;
	const backend = native ?? bunStore;
	if (typeof backend?.get !== 'function') return undefined;

	function scopedKey(name: string, { signal }: SecretOperationOptions): SecretKey {
		signal?.throwIfAborted();
		if (!hasTrustedNativeCredentialRuntime()) throw new Error('Local secrets require a trusted credential runtime');
		if (typeof name !== 'string' || ConfigSecretNamePattern.exec(name)?.[0] !== name) throw new Error('Invalid secret name');
		return { service: 'woctl', name };
	}

	const access: LocalSecretAccess = {
		async get(name, { signal } = {}) {
			const key = scopedKey(name, { signal });
			try {
				return native ? await native.get(key, { signal }) : await backend.get(key);
			} catch {
				throw new Error('Local secret lookup failed');
			} finally {
				signal?.throwIfAborted();
			}
		},
	};
	// Never fall back per operation: a missing method does not authorize access to another store.
	const set = native ? native.set?.bind(native) : bunStore?.set && ((key: SecretKey, value: string) => bunStore.set!({ ...key, value }));
	if (set) access.set = async (name, value, { signal } = {}) => {
		const key = scopedKey(name, { signal });
		// In some Bun backends an empty value is interpreted as deletion, not an upsert.
		if (typeof value !== 'string' || !value.length || !value.isWellFormed() || Buffer.byteLength(value) > maxSecretBytes)
			throw new Error('Invalid local secret value');
		await set(key, value, { signal });
	};
	const remove = native ? native.delete?.bind(native) : bunStore?.delete && ((key: SecretKey) => bunStore.delete!(key));
	if (remove) access.delete = async (name, { signal } = {}) => remove(scopedKey(name, { signal }), { signal });
	return access;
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
