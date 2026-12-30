import { type BigIntStats, constants, write as writeFd } from 'node:fs';
import { access, lstat, open, realpath, unlink } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { isatty } from 'node:tty';
import type { CliSecretOutputHost, LocalSecretOutputHost, SecretSink } from '../secret-output';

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

function prepareNativeSecretStdout(allowed: () => boolean, stopOnAbort?: () => never): SecretSink | undefined {
	if (!allowed()) return undefined;
	return {
		async write(content, { signal }) {
			signal.throwIfAborted();
			if (!allowed()) throw new Error('Secret stdout is unavailable');
			await new Promise<void>((resolve, reject) => {
				const stdout = process.stdout;
				const onAbort = () => stopOnAbort?.();
				const onError = (error: unknown) => {
					signal.removeEventListener('abort', onAbort);
					stdout.removeListener('error', onError);
					reject(error);
				};
				stdout.once('error', onError);
				if (stopOnAbort) signal.addEventListener('abort', onAbort, { once: true });
				try {
					stdout.write(content, (error) => {
						signal.removeEventListener('abort', onAbort);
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
					onError(error);
				}
			});
		},
	};
}

export interface NativeSecretStdoutOwner {
	stopOnAbort(): never;
	interrupt(): void;
}

const interruptSignals = ['SIGINT', 'SIGTERM'] as const;

function ownsInterruptHandlers(interrupt: () => void) {
	return interruptSignals.every((name) => {
		const registered = process.listeners(name);
		return registered.length === 1 && registered[0] === interrupt;
	});
}

function interruptOwnedTerminalWrite(owner: NativeSecretStdoutOwner): void {
	// The signal which cancelled this command may already have consumed its once-listener.
	if (interruptSignals.some((name) => process.listeners(name).some((handler) => handler !== owner.interrupt))) owner.stopOnAbort();
	for (const name of interruptSignals) process.removeListener(name, owner.interrupt);
	// process.exit can wait for an in-flight native fs write. Default SIGINT terminates the
	// owning process even when a TTY has stopped draining. Already-written bytes cannot be taken back.
	let sent = false;
	try { sent = process.kill(process.pid, 'SIGINT'); } catch { /* fall back to the process owner's stop hook */ }
	if (!sent) owner.stopOnAbort();
}

function prepareNativeMaskedStdout(owner: NativeSecretStdoutOwner): SecretSink | undefined {
	const isPosixTerminal = () => process.platform !== 'win32' && isatty(1);
	if (!isPosixTerminal()) return prepareNativeSecretStdout(() => process.stdout.writable && !isPosixTerminal(), owner.stopOnAbort);
	if (!ownsInterruptHandlers(owner.interrupt)) return undefined;
	return {
		async write(content, { signal }) {
			signal.throwIfAborted();
			if (!isPosixTerminal() || !ownsInterruptHandlers(owner.interrupt)) throw new Error('Secret terminal is unavailable');
			const abort = () => interruptOwnedTerminalWrite(owner);
			signal.addEventListener('abort', abort, { once: true });
			try {
				// process.stdout.write can block JS on POSIX TTYs, including when a signal was already queued.
				let offset = 0;
				while (offset < content.length) {
					signal.throwIfAborted();
					const written = await new Promise<number>((resolve, reject) => {
						writeFd(1, content, offset, content.length - offset, null, (error, count) => error ? reject(error) : resolve(count));
					});
					if (written <= 0) throw new Error('Secret terminal write failed');
					offset += written;
				}
			} finally {
				signal.removeEventListener('abort', abort);
			}
		},
	};
}

export function createNativeLocalSecretOutput(owner?: NativeSecretStdoutOwner): LocalSecretOutputHost {
	const output = createNativeSecretOutput('Local');
	// A full pipe may never drain. Offer these ports only to the process entry that can end an
	// unfinished write on cancellation, without destroying stdout of an embedding application.
	if (!owner) return output;
	return {
		...output,
		prepareSecretMaskedStdout: () => prepareNativeMaskedStdout(owner),
		prepareSecretRawStdout: ({ term }) => term?.stdoutIsTTY === true ? undefined
			: prepareNativeSecretStdout(() => process.stdout.isTTY !== true && !isatty(1), owner.stopOnAbort),
	};
}

export function createNativeSecretOutput(label: 'Vault' | 'Local'): CliSecretOutputHost {
	return {
		allowSecretStdin: () => process.stdin.isTTY !== true,
		prepareSecretStdout: ({ term }) => term?.kind !== 'tty' || term.stdoutIsTTY !== true ? undefined
			: prepareNativeSecretStdout(() => process.stdout.isTTY === true && isatty(1)),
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
