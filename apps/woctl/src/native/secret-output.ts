import { type BigIntStats, constants } from 'node:fs';
import { access, lstat, open, realpath, unlink } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { isatty } from 'node:tty';
import type { CliSecretOutputHost } from '../secret-output';

export function sameEntry(a: BigIntStats, b: BigIntStats) {
	return a.dev === b.dev && a.ino === b.ino;
}

export function assertOwner(entry: BigIntStats) {
	if (!process.getuid || entry.uid !== BigInt(process.getuid()) || (entry.mode & 0o022n) !== 0n) throw new Error();
}

export async function secureDirectory(path: string) {
	if ((await realpath(path)) !== path) throw new Error();
	const info = await lstat(path, { bigint: true });
	if (!info.isDirectory()) throw new Error();
	assertOwner(info);
	return info;
}

export async function missing(path: string) {
	try {
		await lstat(path);
		return false;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return true;
		throw error;
	}
}

export function createNativeSecretOutput(label: 'Vault' | 'Local'): CliSecretOutputHost {
	const stdoutAllowed = () => process.stdout.isTTY === true && isatty(1);
	return {
		allowSecretStdin: () => process.stdin.isTTY !== true,
		prepareSecretStdout: ({ term }) => {
			if (term?.kind !== 'tty' || term.stdoutIsTTY !== true || !stdoutAllowed()) return undefined;
			return {
				async write(content, { signal }) {
					signal.throwIfAborted();
					if (!stdoutAllowed()) throw new Error(`${label} secret terminal is unavailable`);
					await new Promise<void>((resolve, reject) => {
						const stdout = process.stdout;
						const onError = (error: Error) => {
							stdout.removeListener('error', onError);
							reject(error);
						};
						stdout.once('error', onError);
						try {
							stdout.write(content, (error) => {
								if (error) {
									reject(error);
									// Node reports callback errors before the stream error (for example EPIPE).
									setImmediate(() => stdout.removeListener('error', onError));
								} else {
									stdout.removeListener('error', onError);
									resolve();
								}
							});
						} catch (error) {
							stdout.removeListener('error', onError);
							reject(error);
						}
					});
				},
			};
		},
		async prepareSecretFile(path, { signal }) {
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
							// Do not create a parent. Recheck ownership of the file and directory before passing any bytes.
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
							throw new Error(`${label} secret output failed`);
						}
					},
				};
			} catch {
				throw new Error(`${label} secret output unavailable`);
			}
		},
	};
}
