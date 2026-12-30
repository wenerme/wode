import { type SecretKey, type SecretOperationOptions, SecretOperationUnsupportedError } from '@wener/common/secret';
import { ConfigSecretNamePattern, type ConfigSecretLookup, type ServiceSecretHostPort } from '@wener/common/service/config';
import { type CliConfig, CliConfigError } from 'common/context';
import type { LocalSecretAccess } from '../commands/secret';
import type { FileCliConfigStore } from './config';
import { assertTrustedNativeCredentialRuntime, hasTrustedNativeCredentialRuntime, isCompiledBun } from './credential-runtime';
import { maxSecretBytes } from './macos-keychain';
import type { NativeSecretStore } from './secrets';

export { hasTrustedNativeCredentialRuntime } from './credential-runtime';

type SecretBackend = Pick<NativeSecretStore, 'get' | 'list'> & Partial<Pick<NativeSecretStore, 'set' | 'delete'>>;
const configSecretService = 'woctl';
type BunSecrets = {
	get(key: SecretKey): Promise<string | null>;
	set?(input: SecretKey & { value: string }): Promise<void>;
	delete?(key: SecretKey): Promise<boolean>;
};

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
		assertTrustedNativeCredentialRuntime(signal);
		if (typeof name !== 'string' || ConfigSecretNamePattern.exec(name)?.[0] !== name) throw new Error('Invalid secret name');
		return { service: configSecretService, name };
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
		async list({ signal } = {}) {
			assertTrustedNativeCredentialRuntime(signal);
			// Bun.secrets does not support enumeration. Never switch to a different backend for one operation.
			if (!native) throw new SecretOperationUnsupportedError('list');
			try {
				const names = await native.list(configSecretService, { signal });
				assertTrustedNativeCredentialRuntime(signal);
				return names;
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
