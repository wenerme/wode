import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { validateVaultOrigin } from '@wener/client/vault';
import { type ConfigSecretLookup, resolveConfigEnvString } from '@wener/common/service/config';
import { parseVaultServiceOptions, vaultAuthorizationError } from '@wener/common/service/vault';
import { DEFAULT_CONFIG_DIRECTORY } from '../const';
import type { CliVaultHost } from '../services/vault';
import { hasTrustedNativeCredentialRuntime } from './config-secrets';
import type { FileCliConfigStore } from './config';
import { assertOwner, createNativeSecretOutput, missing, sameEntry, secureDirectory } from './secret-output';

/** Recheck the actual documents, not the CLI path or a caller-provided revision. */
export async function assertVaultSources(
	sources: readonly { path: string; revision: string | null }[],
	trustedDirectory = resolve(homedir(), DEFAULT_CONFIG_DIRECTORY),
) {
	const directory = resolve(trustedDirectory);
	if (sources.some(({ path }) => dirname(path) !== directory)) throw new Error();
	const parent = await secureDirectory(directory);
	for (const { path, revision } of sources) {
		if (revision === null) {
			if (!(await missing(path))) throw new Error();
			continue;
		}
		// Follow the native byte-source policy, with ownership checked on the same descriptor as the digest.
		const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
		try {
			const info = await file.stat({ bigint: true });
			assertOwner(info);
			if (!info.isFile() || info.nlink !== 1n) throw new Error();
			const hash = createHash('sha256');
			for await (const chunk of file.createReadStream({ autoClose: false })) hash.update(chunk);
			const current = await lstat(path, { bigint: true });
			if (!sameEntry(info, current) || info.ctimeNs !== current.ctimeNs || hash.digest('hex') !== revision) throw new Error();
		} finally {
			await file.close();
		}
	}
	if (!sameEntry(parent, await secureDirectory(directory))) throw new Error();
}

export function createNativeVaultHost(store: FileCliConfigStore, env: NodeJS.ProcessEnv = process.env, getSecret?: ConfigSecretLookup): CliVaultHost {
	const getEnv = (key: string) => Object.hasOwn(env, key) ? env[key] : undefined;
	return {
		connection: (snapshot) => ({
			async authorize({ name, config }) {
				if (!hasTrustedNativeCredentialRuntime()) {
					throw vaultAuthorizationError('runtime');
				}
				let trusted;
				try {
					trusted = await store.assertTrustedVault(snapshot, name, config);
				} catch {
					throw vaultAuthorizationError('source');
				}
				try {
					if (!trusted.baseUrl) throw new Error();
					const { namespace } = parseVaultServiceOptions(trusted);
					const allowed = validateVaultOrigin(resolveConfigEnvString(trusted.baseUrl, getEnv, { url: true }));
					return { getEnv, getSecret, authorizeOrigin: (origin, targetNamespace) => origin === allowed && targetNamespace === namespace };
				} catch {
					throw vaultAuthorizationError('target');
				}
			},
		}),
		...createNativeSecretOutput('Vault'),
	};
}
