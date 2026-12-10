import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, rename, rmdir, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { CliUsageError } from '@wener/common/cli';
import {
	ARCHIVE_FILE,
	ARCHIVE_LIMIT,
	FeishuArchiveCapacityError,
	type FeishuArchiveHost,
} from '../commands/feishu-archive';

const absent = (error: unknown) => error instanceof Error && 'code' in error && error.code === 'ENOENT';
const failure = (label: string) => new CliUsageError(`Feishu archive ${label}`);
const owner = (uid: number) => uid === process.getuid?.();

async function readBounded(path: string, signal: AbortSignal, owned = true): Promise<string | undefined> {
	signal.throwIfAborted();
	const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK).catch((error) => {
		if (absent(error)) return undefined;
		throw failure('cannot open a file safely');
	});
	if (!handle) return;
	try {
		const info = await handle.stat();
		if (
			!info.isFile() ||
			info.size > ARCHIVE_LIMIT ||
			(owned && (!owner(info.uid) || info.nlink !== 1 || (info.mode & 0o777) !== 0o600))
		)
			throw failure('requires bounded regular files; archive files must be private (0600)');
		const output: Uint8Array[] = [];
		const chunk = Buffer.alloc(64 * 1024);
		let size = 0;
		for (;;) {
			signal.throwIfAborted();
			const { bytesRead } = await handle.read(chunk, 0, chunk.length);
			if (bytesRead === 0) break;
			size += bytesRead;
			if (size > ARCHIVE_LIMIT) throw failure('file exceeds 32 MiB');
			output.push(Buffer.from(chunk.subarray(0, bytesRead)));
		}
		try {
			return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(output));
		} catch {
			throw failure('file is not UTF-8');
		}
	} finally {
		await handle.close();
	}
}

const ancestor = (dir: string, target: string) => {
	const path = relative(dir, target);
	return path === '' || (!isAbsolute(path) && path !== '..' && !path.startsWith('../'));
};

export function createNativeFeishuArchive(cwd: string): FeishuArchiveHost {
	return {
		async readImport(path, signal) {
			const content = await readBounded(resolve(cwd, path), signal, false);
			if (content === undefined) throw failure('import file does not exist');
			return content;
		},
		async withDirectory(path, { write, create, signal }, run) {
			signal.throwIfAborted();
			const absolute = resolve(cwd, path);
			const parent = await realpath(dirname(absolute)).catch(() => {
				throw failure('parent directory does not exist');
			});
			const directory = join(parent, basename(absolute));
			const lock = join(directory, '.woctl-lock');
			if (!path.trim() || ancestor(directory, await realpath(cwd)) || ancestor(directory, await realpath(homedir())))
				throw failure('requires a dedicated directory, not the home or working directory or an ancestor');
			if (create)
				await mkdir(directory, { mode: 0o700 }).catch((error) => {
					if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST'))
						throw failure('cannot create the directory');
				});
			const info = await lstat(directory).catch(() => {
				throw failure('directory does not exist');
			});
			if (!info.isDirectory() || !owner(info.uid) || (info.mode & 0o777) !== 0o700)
				throw failure('requires a private directory (0700), not a symlink');
			const checkDirectory = async () => {
				const current = await lstat(directory);
				if (
					!current.isDirectory() ||
					current.ino !== info.ino ||
					current.dev !== info.dev ||
					(current.mode & 0o777) !== 0o700
				)
					throw failure('directory changed during the operation');
			};
			if (write)
				await mkdir(lock, { mode: 0o700 }).catch(() => {
					throw failure('is locked by another writer');
				});
			try {
				const entries = await readdir(directory);
				if (!entries.includes(ARCHIVE_FILE) && entries.some((entry) => entry !== '.woctl-lock'))
					throw failure('cannot initialize a non-empty directory');
				return await run({
					async read(name) {
						await checkDirectory();
						return readBounded(join(directory, name), signal);
					},
					async write(name, content) {
						if (!write) throw failure('directory is read-only');
						if (Buffer.byteLength(content) > ARCHIVE_LIMIT) throw new FeishuArchiveCapacityError('byte-limit');
						await checkDirectory();
						const destination = join(directory, name);
						const prior = await lstat(destination).catch((error) => {
							if (!absent(error)) throw error;
						});
						if (prior && (!prior.isFile() || prior.nlink !== 1 || !owner(prior.uid) || (prior.mode & 0o777) !== 0o600))
							throw failure('will not overwrite an unsafe file');
						const temp = join(directory, `.woctl-${randomUUID()}.tmp`);
						signal.throwIfAborted();
						const handle = await open(temp, 'wx', 0o600);
						try {
							try {
								await handle.writeFile(content, { signal });
								await handle.sync();
							} finally {
								await handle.close();
							}
							await checkDirectory();
							signal.throwIfAborted();
							await rename(temp, destination);
						} finally {
							await unlink(temp).catch(() => undefined);
						}
					},
				});
			} finally {
				if (write)
					await checkDirectory()
						.then(() => rmdir(lock))
						.catch(() => undefined);
			}
		},
	};
}
