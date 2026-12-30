import type { ISecretService, SecretKey, SecretOperationOptions } from '@wener/common/secret';
import { assertTrustedNativeCredentialRuntime } from './credential-runtime';
import { bindMacosKeychain, type MacosKeychain, maxSecretBytes, maxSecretKeyBytes } from './macos-keychain';

export interface NativeSecretStore extends ISecretService {
	set(key: SecretKey, value: string, options?: SecretOperationOptions): Promise<void>;
}

const unavailable = () => new Error('The in-process macOS Keychain backend is unavailable; reinstall woctl with optional dependencies.');

function validString(value: unknown, limit: number): value is string {
	return typeof value === 'string' && value.length <= limit && value.isWellFormed() && Buffer.byteLength(value) <= limit;
}

function validateKeyPart(field: unknown): void {
	if (!validString(field, maxSecretKeyBytes) || !field.length || field.includes('\0'))
		throw new Error('Invalid macOS Keychain key');
}

async function loadKeychain(): Promise<MacosKeychain> {
	const { default: koffi } = await import('koffi');
	return bindMacosKeychain(koffi);
}

export function createNativeSecretService(load: () => Promise<MacosKeychain> = loadKeychain): NativeSecretStore | undefined {
	if (process.platform !== 'darwin') return undefined;
	let backend: Promise<MacosKeychain> | undefined;
	async function access<T>(signal: AbortSignal | undefined, invoke: (keychain: MacosKeychain) => T): Promise<T> {
		signal?.throwIfAborted();
		backend ??= Promise.resolve().then(load).catch(() => {
			backend = undefined;
			throw unavailable();
		});
		const keychain = await backend;
		signal?.throwIfAborted();
		return invoke(keychain);
	}
	function accessKey<T>(source: SecretKey, signal: AbortSignal | undefined, invoke: (keychain: MacosKeychain, key: SecretKey) => T): Promise<T> {
		signal?.throwIfAborted();
		const key = { service: source?.service, name: source?.name };
		validateKeyPart(key.service);
		validateKeyPart(key.name);
		return access(signal, (keychain) => invoke(keychain, key));
	}
	return {
		async get(key, { signal } = {}) {
			return accessKey(key, signal, (keychain, checked) => keychain.get(checked));
		},
		async list(service, { signal } = {}) {
			assertTrustedNativeCredentialRuntime(signal);
			validateKeyPart(service);
			return access(signal, (keychain) => {
				// The lazy native import can yield before entering Security.framework.
				assertTrustedNativeCredentialRuntime(signal);
				return keychain.list(service);
			});
		},
		async create(key, value, { signal } = {}) {
			if (!validString(value, maxSecretBytes)) throw new Error('Invalid macOS Keychain value');
			return accessKey(key, signal, (keychain, checked) => keychain.create(checked, value));
		},
		async set(key, value, { signal } = {}) {
			if (!validString(value, maxSecretBytes) || !value.length) throw new Error('Invalid macOS Keychain value');
			return accessKey(key, signal, (keychain, checked) => keychain.set(checked, value));
		},
		async delete(key, { signal } = {}) {
			return accessKey(key, signal, (keychain, checked) => keychain.delete(checked));
		},
	};
}
