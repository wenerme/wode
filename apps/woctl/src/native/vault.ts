import { createHash } from 'node:crypto';
import { type BigIntStats, constants } from 'node:fs';
import { access, lstat, open, realpath, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve, sep } from 'node:path';
import { isatty } from 'node:tty';
import { validateVaultOrigin } from '@wener/client/vault';
import { type ConfigSecretLookup, resolveConfigEnvString } from '@wener/common/service/config';
import { parseVaultServiceOptions } from '@wener/common/service/vault';
import { DEFAULT_CONFIG_DIRECTORY } from '../const';
import type { CliVaultHost } from '../services/vault';
import { hasTrustedNativeCredentialRuntime } from './config-secrets';
import type { FileCliConfigStore } from './config';

function sameEntry(a: BigIntStats, b: BigIntStats) {
	return a.dev === b.dev && a.ino === b.ino;
}

function assertOwner(entry: BigIntStats) {
	if (!process.getuid || entry.uid !== BigInt(process.getuid()) || (entry.mode & 0o022n) !== 0n) throw new Error();
}

async function secureDirectory(path: string) {
	if ((await realpath(path)) !== path) throw new Error();
	const info = await lstat(path, { bigint: true });
	if (!info.isDirectory()) throw new Error();
	assertOwner(info);
	return info;
}

async function missing(path: string) {
	try {
		await lstat(path);
		return false;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
		throw error;
	}
}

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

const prepareSecretFile: NonNullable<CliVaultHost['prepareSecretFile']> = async (path, { signal }) => {
	try {
		signal.throwIfAborted();
		if (!path.trim() || path.trim() === '-' || path.endsWith(sep) || ['.', '..'].includes(path.split(sep).at(-1)!)) {
			throw new Error();
		}
		const target = resolve(path);
		const directory = dirname(target);
		const parent = await secureDirectory(directory);
		await access(directory, constants.W_OK | constants.X_OK);
		if (!(await missing(target))) throw new Error();
		signal.throwIfAborted();
		return {
			async write(content, { signal }) {
				let owned: BigIntStats | undefined;
				try {
					if (!sameEntry(parent, await secureDirectory(directory))) throw new Error();
					signal.throwIfAborted();
					// Unlike writeNativeFile, never recreate a missing parent. Recheck after open before passing any bytes.
					const file = await open(target, constants.O_CREAT | constants.O_EXCL | constants.O_WRONLY | constants.O_NOFOLLOW, 0o600);
					try {
						owned = await file.stat({ bigint: true });
						assertOwner(owned);
						if (!owned.isFile() || owned.nlink !== 1n || (owned.mode & 0o777n) !== 0o600n ||
							!sameEntry(parent, await secureDirectory(directory)) || !sameEntry(owned, await lstat(target, { bigint: true }))) {
							throw new Error();
						}
						await file.writeFile(content, { signal });
						signal.throwIfAborted();
					} finally {
						await file.close();
					}
				} catch {
					if (owned) {
						const current = await lstat(target, { bigint: true }).catch(() => undefined);
						if (current && sameEntry(owned, current)) await unlink(target).catch(() => undefined);
					}
					throw new Error('Vault secret output failed');
				}
			},
		};
	} catch {
		throw new Error('Vault secret output unavailable');
	}
};

export function createNativeVaultHost(store: FileCliConfigStore, env: NodeJS.ProcessEnv = process.env, getSecret?: ConfigSecretLookup): CliVaultHost {
	const getEnv = (key: string) => Object.hasOwn(env, key) ? env[key] : undefined;
	return {
		connection: (snapshot) => ({
			async authorize({ name, config }) {
				if (!hasTrustedNativeCredentialRuntime()) {
					throw new Error('Vault connection not authorized: untrusted credential runtime');
				}
				const trusted = await store.assertTrustedVault(snapshot, name, config);
				try {
					if (!trusted.baseUrl) throw new Error();
					const { namespace } = parseVaultServiceOptions(trusted);
					const allowed = validateVaultOrigin(resolveConfigEnvString(trusted.baseUrl, getEnv, { url: true }));
					return { getEnv, getSecret, authorizeOrigin: (origin, targetNamespace) => origin === allowed && targetNamespace === namespace };
				} catch {
					throw new Error('Vault connection not authorized: invalid HTTPS origin or namespace');
				}
			},
		}),
		prepareSecretFile,
		allowSecretStdout: ({ term }) => term?.kind === 'tty' && term.stdoutIsTTY === true && process.stdout.isTTY === true && isatty(1),
	};
}
