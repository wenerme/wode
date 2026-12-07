import { constants } from 'node:fs';
import { type FileHandle, lstat, open } from 'node:fs/promises';
import { CliUsageError } from '@wener/common/cli';
import type { ServiceCliByteSource, ServiceCliByteSourceState } from '@wener/common/service/cli';

const LINK = 'Input is a link';

/** Size and an opaque version (modification and change times in nanoseconds) through the open handle. */
async function state(handle: FileHandle): Promise<ServiceCliByteSourceState & { file: boolean }> {
	const info = await handle.stat({ bigint: true });
	return { file: info.isFile(), size: Number(info.size), version: `${info.mtimeNs}:${info.ctimeNs}` };
}

/**
 * Open a regular file for slice reads. The open never blocks (a FIFO or device would wait for a writer otherwise):
 * it is non-blocking, and the handle's own `fstat` refuses anything but a regular file before any read. The size and
 * version come from that handle, no content is read until asked, and each read checks the signal between chunks.
 * Reads past the end return what is there, so a caller can tell the file shrank. Nothing at the path rejects with
 * the code `ENOENT`.
 *
 * A link at the path is followed, unless `noFollow`: then the open itself refuses it (`O_NOFOLLOW`, so a link put
 * there after any check is refused too), whether or not it resolves, and never as `ENOENT`. Where the platform has
 * no `O_NOFOLLOW`, an `lstat` just before the open stands in, with a gap between the two.
 */
export async function openNativeByteSource(
	path: string,
	signal: AbortSignal,
	options: { noFollow?: boolean } = {},
): Promise<ServiceCliByteSource> {
	signal.throwIfAborted();
	let flags = constants.O_RDONLY | (constants.O_NONBLOCK ?? 0);
	if (options.noFollow) {
		if (constants.O_NOFOLLOW === undefined) {
			const entry = await lstat(path);
			if (entry.isSymbolicLink()) throw new CliUsageError(LINK);
		} else flags |= constants.O_NOFOLLOW;
	}
	let handle: FileHandle;
	try {
		handle = await open(path, flags);
	} catch (error) {
		// A link refused by `O_NOFOLLOW`: `ELOOP` (Linux, macOS) or `EMLINK` (FreeBSD).
		const code = (error as { code?: string }).code;
		if (options.noFollow && (code === 'ELOOP' || code === 'EMLINK')) throw new CliUsageError(LINK);
		throw error;
	}
	let opened: ServiceCliByteSourceState;
	try {
		const info = await state(handle);
		if (!info.file) throw new CliUsageError('Input is not a regular file');
		opened = { size: info.size, version: info.version };
	} catch (error) {
		await handle.close();
		throw error;
	}
	let closed = false;
	const assertOpen = () => {
		if (closed) throw new CliUsageError('Input is closed');
	};
	return {
		...opened,
		async read(offset, length, options) {
			assertOpen();
			if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) || length < 0)
				throw new CliUsageError('Invalid input range');
			const buffer = Buffer.alloc(length);
			let filled = 0;
			while (filled < length) {
				options?.signal?.throwIfAborted();
				const { bytesRead } = await handle.read(buffer, filled, length - filled, offset + filled);
				if (bytesRead === 0) break;
				filled += bytesRead;
			}
			options?.signal?.throwIfAborted();
			return new Uint8Array(buffer.buffer, buffer.byteOffset, filled);
		},
		async stat(options) {
			assertOpen();
			options?.signal?.throwIfAborted();
			const { size, version } = await state(handle);
			return { size, version };
		},
		async close() {
			if (closed) return;
			closed = true;
			await handle.close();
		},
	};
}
