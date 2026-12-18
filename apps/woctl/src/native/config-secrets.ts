import type { ISecretService } from '@wener/common/secret';
import { type ConfigSecretLookup, ConfigSecretNamePattern } from '@wener/common/service/config';

type SecretReader = Pick<ISecretService, 'get'>;

export function hasTrustedNativeCredentialRuntime(): boolean {
	if (process.env.NODE_TLS_REJECT_UNAUTHORIZED === '0') return false;
	const bun = (globalThis as { Bun?: unknown }).Bun;
	// Bun may have loaded project dotenv before the CLI can apply its own trust boundary.
	return !bun || (process.execArgv.includes('--no-env-file') && !process.execArgv.some((arg) => /^--env-file(?:=|$)/u.test(arg)));
}

export function createNativeConfigSecretLookup(store?: ISecretService, bun?: SecretReader): ConfigSecretLookup | undefined {
	if (!hasTrustedNativeCredentialRuntime()) return undefined;
	const runtime = (globalThis as { Bun?: { secrets?: SecretReader } }).Bun;
	const reader = store ?? bun ?? runtime?.secrets;
	if (typeof reader?.get !== 'function') return undefined;
	return async (name, { signal } = {}) => {
		signal?.throwIfAborted();
		if (typeof name !== 'string' || !ConfigSecretNamePattern.test(name)) throw new Error('Invalid secret name');
		const key = { service: 'woctl', name };
		try {
			return store ? await store.get(key, { signal }) : await reader.get(key);
		} catch {
			throw new Error('Local secret lookup failed');
		} finally {
			signal?.throwIfAborted();
		}
	};
}
