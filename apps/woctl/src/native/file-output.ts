import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { type FileHandle, link, lstat, mkdir, open, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { CliUsageError } from '@wener/common/cli';
import type {
	ServiceCliPaths,
	ServiceCliRenameOptions,
	ServiceCliRenameResult,
	ServiceCliWriteOptions,
	ServiceCliWritePolicy,
} from '@wener/common/service/cli';

const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const EXISTS = 'Output file already exists';
const NOT_A_FILE = 'Output path is a link or not a regular file';

/** The write policies this file system keeps. */
export const NATIVE_WRITE_POLICIES: readonly ServiceCliWritePolicy[] = ['refuse', 'replace'];

/** The steps that touch the disk, replaceable in tests to inject failures. */
export interface NativeFileSteps {
	write(handle: FileHandle, content: Uint8Array, signal: AbortSignal): Promise<void>;
	/** Closing may report a deferred write error (a full disk, a network file system); it counts as a failed write. */
	close(handle: FileHandle): Promise<void>;
	rename(from: string, to: string): Promise<void>;
}
const DISK: NativeFileSteps = {
	write: (handle, content, signal) => handle.writeFile(content, { signal }),
	close: (handle) => handle.close(),
	rename: (from, to) => rename(from, to),
};

/** Remove what this write created; a failed cleanup never hides the error that caused it. */
const discard = (path: string) => unlink(path).catch(() => undefined);

/**
 * Create `path` only if nothing is there; the final component is never followed, so a planted link fails too. A
 * write that fails partway (a full disk, a cancellation) or whose close fails removes the incomplete file it
 * created; the first error is the one reported.
 */
async function createNew(path: string, content: Uint8Array, signal: AbortSignal, steps: NativeFileSteps) {
	let handle: FileHandle;
	try {
		handle = await open(path, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | NOFOLLOW, 0o600);
	} catch (error) {
		const code = (error as { code?: string }).code;
		if (code === 'EEXIST') throw new CliUsageError(EXISTS);
		if (code === 'ELOOP' || code === 'EISDIR') throw new CliUsageError(NOT_A_FILE);
		throw error;
	}
	let failure: { error: unknown } | undefined;
	try {
		await steps.write(handle, content, signal);
	} catch (error) {
		failure = { error };
	}
	try {
		await steps.close(handle);
	} catch (error) {
		failure ??= { error };
	}
	if (failure) {
		await discard(path);
		throw failure.error;
	}
}

/**
 * Write a file under an existing-entry policy. `refuse` creates it exclusively. `replace` refuses a link or a
 * non-regular file, writes a new temporary file beside it exclusively and renames it over the target: a rename
 * replaces the directory entry and never follows a link, so a link planted in between is replaced, not written
 * through. On any failure the temporary file is removed and the original is left as it was.
 */
export async function writeNativeFile(
	path: string,
	content: Uint8Array,
	options: { signal: AbortSignal } & Omit<ServiceCliWriteOptions, 'signal'>,
	steps: NativeFileSteps = DISK,
): Promise<void> {
	const { signal } = options;
	signal.throwIfAborted();
	const destination = resolve(path);
	await mkdir(dirname(destination), { recursive: true });
	if (!options.existing) {
		await writeFile(destination, content, { mode: 0o600, signal });
		return;
	}
	if (options.existing === 'refuse') return createNew(destination, content, signal, steps);
	const current = await lstat(destination).catch((error: { code?: string }) => {
		if (error.code === 'ENOENT') return undefined;
		throw error;
	});
	if (current && (current.isSymbolicLink() || !current.isFile())) throw new CliUsageError(NOT_A_FILE);
	const temporary = join(dirname(destination), `.${basename(destination)}.${randomUUID()}.tmp`);
	await createNew(temporary, content, signal, steps);
	try {
		signal.throwIfAborted();
		await steps.rename(temporary, destination);
	} catch (error) {
		await discard(temporary);
		throw error;
	}
}

/** The real path of the deepest existing folder of `path`, with the rest appended as given. */
async function realFolder(path: string): Promise<string> {
	try {
		return await realpath(path);
	} catch (error) {
		if ((error as { code?: string }).code !== 'ENOENT') throw error;
		const parent = dirname(path);
		if (parent === path) throw error;
		return join(await realFolder(parent), basename(path));
	}
}

/**
 * Paths over the Node file system, relative to `cwd`. `directory` follows a link the user named, once; `file` resolves
 * the folder and keeps the name as given. Node has no `openat`, so a folder swapped for a link after this is not
 * caught; the files themselves are still only created exclusively or replaced by rename.
 */
export function createNativePaths(cwd: string): ServiceCliPaths {
	const file = async (path: string) => {
		const target = resolve(cwd, path);
		return join(await realFolder(dirname(target)), basename(target));
	};
	return {
		resolve: (path) => resolve(cwd, path),
		join: (folder, name) => join(folder, name),
		dirname: (path) => dirname(path),
		relative: (from, to) => relative(from, to).split(sep).join('/'),
		async directory(path) {
			const target = resolve(cwd, path);
			await mkdir(target, { recursive: true }).catch((error: { code?: string }) => {
				if (error.code === 'EEXIST' || error.code === 'ENOTDIR') throw new CliUsageError('Path is not a folder');
				throw error;
			});
			const real = await realpath(target);
			if (!(await stat(real)).isDirectory()) throw new CliUsageError('Path is not a folder');
			return real;
		},
		file,
		async newFile(path) {
			const target = await file(path);
			try {
				await lstat(target);
			} catch (error) {
				if ((error as { code?: string }).code === 'ENOENT') return target;
				throw error;
			}
			throw new CliUsageError(EXISTS);
		},
	};
}

/** Remove one regular file; a link, a folder or anything else is refused, a missing file is not an error. */
export async function removeNativeFile(path: string, options: { signal: AbortSignal }): Promise<void> {
	options.signal.throwIfAborted();
	const target = resolve(path);
	const current = await lstat(target).catch((error: { code?: string }) => {
		if (error.code === 'ENOENT') return undefined;
		throw error;
	});
	if (!current) return;
	if (current.isSymbolicLink() || !current.isFile()) throw new CliUsageError(NOT_A_FILE);
	await unlink(target);
}

/**
 * Atomically move a regular file (never a link) to `to` under an existing-entry policy.
 *
 * - `refuse` hard-links the source at `to` and then unlinks the source: `link` fails with `EEXIST` when anything is
 *   there (a dangling link included), so it never overwrites, even an entry created after the caller checked. A file
 *   system without hard links fails the move, leaving the source. If the source cannot be unlinked afterwards, the
 *   move still happened: the result says `sourceLeft`, the source naming the same file as the target.
 * - `replace` refuses a link or a non-regular file at `to`, then renames over it. The check and the rename are two
 *   steps (Node has no `renameat2`); a rename replaces the directory entry and never follows a link put there in
 *   between.
 */
export async function renameNativeFile(
	from: string,
	to: string,
	options: { signal: AbortSignal } & Omit<ServiceCliRenameOptions, 'signal'>,
	steps: { unlink(path: string): Promise<void> } = { unlink },
): Promise<ServiceCliRenameResult> {
	options.signal.throwIfAborted();
	const source = resolve(from);
	const target = resolve(to);
	const current = await lstat(source);
	if (current.isSymbolicLink() || !current.isFile()) throw new CliUsageError(NOT_A_FILE);
	if (options.existing === 'refuse') {
		try {
			await link(source, target);
		} catch (error) {
			if ((error as { code?: string }).code === 'EEXIST') throw new CliUsageError(EXISTS);
			throw error;
		}
		try {
			await steps.unlink(source);
		} catch {
			return { sourceLeft: true };
		}
		return {};
	}
	const existing = await lstat(target).catch((error: { code?: string }) => {
		if (error.code === 'ENOENT') return undefined;
		throw error;
	});
	if (existing && (existing.isSymbolicLink() || !existing.isFile())) throw new CliUsageError(NOT_A_FILE);
	await rename(source, target);
	return {};
}
