import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, rename, rm, rmdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import {
	type FeishuAuthStore,
	type FeishuConnection,
	FeishuStoredGrantSchema as stored,
} from '@wener/common/service/feishu';

export function createNativeFeishuAuthStore(directory: string): FeishuAuthStore {
	// The stable identity of the connection only; a version-1 file (keyed with the configuration revision) sits
	// under another name and is never read.
	const key = (c: FeishuConnection) =>
		createHash('sha256')
			.update(JSON.stringify(['v2', c.context, c.service, c.appId, c.domain, c.endpoint]))
			.digest('hex');
	const path = (c: FeishuConnection) => join(directory, `${key(c)}.json`);
	async function checkedDirectory(create: boolean) {
		if (create) await mkdir(directory, { recursive: true, mode: 0o700 });
		const info = await lstat(directory);
		if (!info.isDirectory() || (info.mode & 0o777) !== 0o700 || info.uid !== process.getuid?.()) throw storeError();
	}
	return {
		async load(connection, signal) {
			try {
				signal.throwIfAborted();
				await checkedDirectory(false);
				const file = await open(path(connection), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
				try {
					const info = await file.stat();
					if (!info.isFile() || (info.mode & 0o777) !== 0o600 || info.uid !== process.getuid?.() || info.size > 131_072)
						throw storeError();
					const item = stored.parse(JSON.parse(await file.readFile({ encoding: 'utf8', signal })));
					// A grant is used only for the app and brand it was issued for, never another's.
					return item.fingerprint === key(connection) &&
						item.appId === connection.appId &&
						item.domain === connection.domain
						? item.grant
						: undefined;
				} finally {
					await file.close();
				}
			} catch (error) {
				signal.throwIfAborted();
				if (errorCode(error) === 'ENOENT') return undefined;
				throw storeError();
			}
		},
		async save(connection, grant, signal) {
			const file = path(connection);
			const pending = `${file}.${randomUUID()}.tmp`;
			try {
				signal.throwIfAborted();
				const data = stored.parse({
					version: 2,
					fingerprint: key(connection),
					appId: connection.appId,
					domain: connection.domain,
					grant,
				});
				await checkedDirectory(true);
				await writeFile(pending, JSON.stringify(data), { mode: 0o600, flag: 'wx', signal });
				signal.throwIfAborted();
				await rename(pending, file);
			} catch {
				signal.throwIfAborted();
				throw storeError();
			} finally {
				await rm(pending, { force: true }).catch(() => undefined);
			}
		},
		async remove(connection, signal) {
			try {
				signal.throwIfAborted();
				await checkedDirectory(false);
				await rm(path(connection), { force: true });
			} catch (error) {
				signal.throwIfAborted();
				if (errorCode(error) !== 'ENOENT') throw storeError();
			}
		},
		async withRefreshLock(connection, signal, run) {
			const lock = `${path(connection)}.lock`;
			const wait = AbortSignal.any([signal, AbortSignal.timeout(5_000)]);
			let contended = false;
			try {
				wait.throwIfAborted();
				await checkedDirectory(true);
				for (;;) {
					wait.throwIfAborted();
					try {
						await mkdir(lock, { mode: 0o700 });
						break;
					} catch (error) {
						if (errorCode(error) !== 'EEXIST') throw error;
						contended = true;
					}
					await setTimeout(25, undefined, { signal: wait });
				}
			} catch {
				signal.throwIfAborted();
				if (contended && wait.aborted) {
					throw new Error(
						`Timed out waiting for the Feishu auth store lock (${basename(lock)}). ` +
							'If the lock was left behind, stop all processes using this store and verify none can hold the lock. ' +
							'While they are stopped, remove only that empty .lock directory from the local Feishu auth store and retry. ' +
							'Lock age alone does not establish that it is safe to remove.',
					);
				}
				throw new Error('Unable to acquire the Feishu auth store lock');
			}
			try {
				signal.throwIfAborted();
				return await run();
			} finally {
				await rmdir(lock).catch(() => undefined);
			}
		},
	};
}

function storeError() {
	return new Error('Unable to access the local Feishu auth store');
}
function errorCode(error: unknown) {
	return error !== null && typeof error === 'object' && 'code' in error ? error.code : undefined;
}
