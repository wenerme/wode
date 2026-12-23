import { addAbortListener } from 'node:events';
import { createReadStream as nodeCreateReadStream, createWriteStream as nodeCreateWriteStream } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform, type Writable } from 'node:stream';
import { finished, pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { FileSystemError } from '../FileSystemError';
import type {
	CopyOptions,
	CreateReadStreamOptions,
	CreateWriteStreamOptions,
	IFileStat,
	MkdirOptions,
	ReaddirOptions,
	ReadFileOptions,
	RenameOptions,
	RmOptions,
	StatOptions,
	WritableData,
	WriteFileOptions,
} from '../IFileSystem';
import { validateReaddirMaxEntries } from '../readdirLimit';
import { validateReadFileMaxBytes } from '../resourceLimits';
import type { IServerFileSystem } from './IFileSystem';
import { readNodeDirectory, toNodeFileStat } from './nodeFileSystemDirectory';
import {
	assertNodePathHasNoSymlink,
	assertNodePathHasNoSymlinkSync,
	readBoundedNodeFile,
} from './nodeFileSystemLimits';

export type INodeFileSystem = IServerFileSystem & {
	readonly root: string;
	resolvePath(filePath: string): string;
	writeFile(path: string, data: WritableData | Blob | Readable, options?: WriteFileOptions): Promise<void>;
	createReadableStream(filePath: string, options?: CreateReadStreamOptions): ReadableStream;
	createWritableStream(filePath: string, options?: CreateWriteStreamOptions): WritableStream;
};

type NodeFileSystemOptions = {
	root?: string;
	/** Listing only: omit symlinks instead of rejecting the directory. Never follow them. */
	readdirSymlinks?: 'reject' | 'skip';
};

/**
 * Creates a Node.js filesystem adapter that implements the IFileSystem interface
 *
 * A configured root rejects lexical escapes and symlinks observed during each call. The adapter uses
 * pathname-based Node APIs, so the host filesystem namespace must be trusted not to replace path segments
 * concurrently. It is not a sandbox boundary against another same-host process racing rename/symlink changes.
 * @param options Configuration options for the filesystem
 * @param options.root Optional root directory to restrict all operations within
 */
export function createNodeFileSystem(options: NodeFileSystemOptions = {}): INodeFileSystem {
	return new NodeFs(options);
}

type IFS = typeof import('fs/promises');

/**
 * Open lazily: a failed, locked or invalid source must not truncate a target
 * before the first valid write. Unlike Writable.toWeb(), abort/error also waits
 * for the underlying file stream to close (including an outstanding open).
 */
function createNodeWebWriter(
	open: () => Writable,
	{ signal, onUploadProgress }: Pick<WriteFileOptions, 'signal' | 'onUploadProgress'> = {},
) {
	let output: { stream: Writable; completion: Promise<void>; closed: Promise<void> } | undefined;
	let failure: { reason: unknown } | undefined;
	let abortSubscription: Disposable | undefined;
	let loaded = 0;
	let controller: WritableStreamDefaultController | undefined;
	const unsubscribe = () => {
		abortSubscription?.[Symbol.dispose]();
		abortSubscription = undefined;
	};
	const fail = async (reason: unknown) => {
		failure ??= { reason };
		unsubscribe();
		if (output) {
			if (!output.stream.destroyed) output.stream.destroy();
			await output.closed;
		}
		// Abort reasons and thrown values can themselves be thenables. Only
		// await the native cleanup, never assimilate the reason as a promise.
		return failure;
	};
	const reportFailure = async (reason: unknown) => {
		controller?.error((await fail(reason)).reason);
	};
	const checkFailed = () => {
		if (failure) throw failure.reason;
		signal?.throwIfAborted();
	};
	const startOutput = () => {
		checkFailed();
		if (output) return output;
		const stream = open();
		const closed = stream.closed ? Promise.resolve() : new Promise<void>((resolve) => stream.once('close', resolve));
		const completion = finished(stream);
		output = { stream, completion, closed };
		// Propagate asynchronous destination failures even when the source is idle.
		// An intentional destroy preserves the original source/progress/abort error.
		void completion.catch(async (error) => {
			if (!failure) await reportFailure(error);
		});
		return output;
	};
	const writable = new WritableStream({
		start(value) {
			controller = value;
			// A public writer must respond to cancellation even if its source
			// hasn't produced a chunk and the native file has not been opened.
			if (signal) abortSubscription = addAbortListener(signal, () => void reportFailure(signal.reason));
		},
		async write(chunk: unknown) {
			try {
				checkFailed();
				let bytes: Buffer;
				if (typeof chunk === 'string') bytes = Buffer.from(chunk, 'utf8');
				else if (ArrayBuffer.isView(chunk)) bytes = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
				else if (chunk instanceof ArrayBuffer) bytes = Buffer.from(chunk);
				else throw new TypeError('Expected a string or byte buffer in the Web stream');
				loaded += bytes.byteLength;
				onUploadProgress?.({ loaded, total: -1 });
				const { stream } = startOutput();
				await new Promise<void>((resolve, reject) => {
					stream.write(bytes, (error) => (error ? reject(error) : resolve()));
				});
				checkFailed();
			} catch (error) {
				throw (await fail(error)).reason;
			}
		},
		async close() {
			try {
				// A successfully closed empty source is a valid empty-file write.
				const { stream, completion, closed } = startOutput();
				stream.end();
				await completion;
				await closed;
				checkFailed();
				unsubscribe();
			} catch (error) {
				throw (await fail(error)).reason;
			}
		},
		async abort(reason) {
			await fail(reason);
		},
	});
	return { writable, fail };
}

class NodeFs implements IServerFileSystem, INodeFileSystem {
	readonly root: string;
	private readonly fs: IFS;
	private readonly skipSymlinks: boolean;

	constructor({ root, readdirSymlinks, fs = fsp }: NodeFileSystemOptions & { fs?: IFS } = {}) {
		// Normalize the root path if provided
		if (root) {
			this.root = path.resolve(root);
		} else {
			this.root = '';
		}
		this.fs = fs;
		this.skipSymlinks = readdirSymlinks === 'skip';
	}

	// Helper method to handle aborted signals consistently
	private checkAborted(signal?: AbortSignal): void {
		signal?.throwIfAborted();
	}

	/**
	 * Resolves and secures a path by:
	 * 1. Normalizing the path
	 * 2. Prepending the root directory if one is set
	 * 3. Verifying the resulting path is within the root directory
	 *
	 * This prevents path traversal attacks.
	 */
	resolvePath(filePath: string): string {
		// Handle empty paths
		if (!filePath) {
			return this.root || '';
		}

		// Normalize to remove any '..' segments and handle slashes
		const normalizedPath = path.normalize(filePath);

		// If no root is set, just return the normalized path
		if (!this.root) {
			return normalizedPath;
		}

		// Join with root and resolve to absolute path
		const resolvedPath = path.resolve(path.join(this.root, normalizedPath));

		// Security check: ensure the path is within the root directory
		const relative = path.relative(this.root, resolvedPath);
		if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative)) {
			throw new Error(`Security violation: Path ${filePath} attempts to access outside of the root directory`);
		}

		return resolvedPath;
	}

	/**
	 * Removes the root prefix from a path for external representation
	 */
	private stripRoot(fullPath: string): string {
		if (!this.root || !fullPath.startsWith(this.root)) {
			return fullPath;
		}

		// Remove the root prefix and ensure there's a leading slash
		let relativePath = fullPath.substring(this.root.length);
		if (!relativePath) {
			return '/';
		}

		if (!relativePath.startsWith('/') && !relativePath.startsWith('\\')) {
			relativePath = `/${relativePath}`;
		}

		// Normalize to ensure consistent path separators
		return path.normalize(relativePath).replace(/\\/g, '/');
	}

	async readdir(dir: string, options: ReaddirOptions = {}): Promise<IFileStat[]> {
		const { fs } = this;
		const { signal } = options;
		const maxEntries = validateReaddirMaxEntries(options.maxEntries);
		this.checkAborted(signal);

		// Resolve the directory path with security checks
		const resolvedDir = this.resolvePath(dir);
		await this.assertSafePath(resolvedDir);
		return readNodeDirectory({
			dir: resolvedDir,
			fs,
			skipSymlinks: this.skipSymlinks,
			maxEntries,
			options,
			readdir: (path, nextOptions) => this.readdir(path, nextOptions),
			stripRoot: this.root ? (value) => this.stripRoot(value) : undefined,
			throwIfAborted: () => this.checkAborted(signal),
		});
	}

	async stat(filePath: string, options: StatOptions = {}): Promise<IFileStat> {
		const { fs } = this;

		const { signal } = options;
		this.checkAborted(signal);

		const resolvedPath = this.resolvePath(filePath);
		await this.assertSafePath(resolvedPath);

		try {
			const stat = await fs.stat(resolvedPath);
			return toNodeFileStat(resolvedPath, stat, this.root ? (value) => this.stripRoot(value) : undefined);
		} catch (err: any) {
			if (err.code === 'ENOENT') {
				throw new FileSystemError(`File not found: ${filePath}`, 'ENOENT');
			}
			throw err;
		}
	}

	async mkdir(dirPath: string, options: MkdirOptions = {}): Promise<void> {
		const { fs } = this;

		const { recursive = false, signal } = options;
		this.checkAborted(signal);

		const resolvedPath = this.resolvePath(dirPath);
		await this.assertSafePath(resolvedPath, true);
		this.checkAborted(signal);

		try {
			await fs.mkdir(resolvedPath, { recursive });
		} catch (err: any) {
			if (err.code === 'EEXIST' && recursive) {
				// Ignore if directory exists and recursive is true
				return;
			}
			throw err;
		}
	}

	async readFile(path: string, options?: ReadFileOptions & { encoding: 'text' }): Promise<string>;
	async readFile(path: string, options?: ReadFileOptions): Promise<Uint8Array>;
	async readFile(path: string, options: ReadFileOptions = {}): Promise<string | Uint8Array> {
		const { fs } = this;

		const { encoding = 'binary', signal, onDownloadProgress } = options;
		const maxBytes = validateReadFileMaxBytes(options.maxBytes);
		this.checkAborted(signal);

		const resolvedPath = this.resolvePath(path);
		await this.assertSafePath(resolvedPath);
		this.checkAborted(signal);
		if (maxBytes !== undefined) {
			return readBoundedNodeFile({ encoding, fs, maxBytes, onDownloadProgress, path: resolvedPath, signal });
		}

		try {
			// Handle progress reporting if needed
			if (onDownloadProgress) {
				const stat = await fs.stat(resolvedPath);
				const stream = this.createReadStream(path, { signal });

				return new Promise((resolve, reject) => {
					const chunks: Buffer[] = [];
					let loaded = 0;

					stream.on('data', (chunk) => {
						chunks.push(Buffer.from(chunk));
						loaded += chunk.length;
						onDownloadProgress({ loaded, total: stat.size });
					});

					stream.on('end', () => {
						const buffer = Buffer.concat(chunks);
						if (encoding === 'text') {
							resolve(buffer.toString('utf-8'));
						} else {
							resolve(buffer);
						}
					});

					stream.on('error', reject);
				});
			}

			// Standard file reading
			if (encoding === 'text') {
				return await fs.readFile(resolvedPath, { encoding: 'utf-8', signal });
			} else {
				return await fs.readFile(resolvedPath, { signal });
			}
		} catch (err: any) {
			if (err.code === 'ENOENT') {
				throw new Error(`File not found: ${path}`);
			}
			throw err;
		}
	}

	async writeFile(path: string, data: WritableData | Blob | Readable, options: WriteFileOptions = {}): Promise<void> {
		const { fs } = this;

		const { signal, overwrite = true, onUploadProgress } = options;
		this.checkAborted(signal);

		const resolvedPath = this.resolvePath(path);
		await this.assertSafePath(resolvedPath, true);
		// Reject before consuming a source. The final 'wx' still protects against races.
		if (!overwrite && (await this.exists(path))) {
			throw new FileSystemError(`File already exists: ${path}`, 'EEXIST');
		}
		if (data instanceof ReadableStream || data instanceof Blob) {
			const existing = await fs.lstat(resolvedPath).catch((error: NodeJS.ErrnoException) => {
				if (error.code !== 'ENOENT') throw error;
				return undefined;
			});
			if (existing?.isDirectory()) throw new FileSystemError(`Is a directory: ${path}`, 'EISDIR');
		}
		if (data instanceof ReadableStream && data.locked) throw new TypeError('Input stream is locked');

		const directory = this.getDirectoryName(resolvedPath);
		if (directory !== resolvedPath && resolvedPath !== this.root) {
			await this.mkdir(this.stripRoot(directory), { recursive: true, signal });
		}

		this.checkAborted(signal);
		if (data instanceof Blob) data = data.stream();
		if (data instanceof ReadableStream) {
			// A reader may have acquired the lock during mkdir. Recheck before opening with 'w'.
			if (data.locked) throw new TypeError('Input stream is locked');
			// The sink owns signal handling and the native destination lifecycle.
			const sink = createNodeWebWriter(() => this.createWriteStream(path, { overwrite }), {
				signal,
				onUploadProgress,
			});
			try {
				// pipeTo releases both locks. Cancel explicitly afterward so a
				// rejected async source cleanup cannot mask the original write error.
				await data.pipeTo(sink.writable, { preventCancel: true });
			} catch (error) {
				const { reason } = await sink.fail(error);
				if (!data.locked) await data.cancel(reason).catch(() => {});
				throw reason;
			}
			return;
		}
		if (data instanceof Readable) {
			const output = this.createWriteStream(path, { overwrite });
			if (!onUploadProgress) return pipeline(data, output, { signal });
			let loaded = 0;
			const progress = new Transform({
				transform(chunk, _encoding, callback) {
					loaded += chunk.byteLength;
					try {
						onUploadProgress({ loaded, total: -1 });
					} catch (error) {
						callback(error as Error);
						return;
					}
					callback(null, chunk);
				},
			});
			return pipeline(data, progress, output, { signal });
		}
		const content =
			typeof data === 'string'
				? data
				: ArrayBuffer.isView(data)
					? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
					: Buffer.from(data);
		await fs.writeFile(resolvedPath, content, { flag: overwrite ? 'w' : 'wx', signal });
	}

	async rm(path: string, options: RmOptions = {}): Promise<void> {
		const { fs } = this;

		const { recursive = false, force = false, signal } = options;
		this.checkAborted(signal);

		const resolvedPath = this.resolvePath(path);
		if (this.root && resolvedPath === this.root)
			throw new FileSystemError('Cannot remove the filesystem root', 'EBUSY');
		await this.assertSafePath(resolvedPath, force);
		this.checkAborted(signal);

		try {
			await fs.rm(resolvedPath, { recursive, force });
		} catch (err: any) {
			if (!recursive && (err.code === 'ERR_FS_EISDIR' || err.code === 'EISDIR')) {
				await fs.rmdir(resolvedPath).catch((error) => {
					if (!force || error.code !== 'ENOENT') throw error;
				});
				return;
			}
			if (force && err.code === 'ENOENT') {
				return;
			}
			throw err;
		}
	}

	async rename(oldPath: string, newPath: string, options: RenameOptions = {}): Promise<void> {
		const { fs } = this;

		const { signal, overwrite = false } = options;
		this.checkAborted(signal);

		const resolvedOldPath = this.resolvePath(oldPath);
		const resolvedNewPath = this.resolvePath(newPath);
		if (this.root && (resolvedOldPath === this.root || resolvedNewPath === this.root)) {
			throw new FileSystemError('Cannot rename the filesystem root', 'EPERM');
		}
		await this.assertSafePath(resolvedOldPath);
		await this.assertSafePath(resolvedNewPath, true);
		const relative = path.relative(resolvedOldPath, resolvedNewPath);
		if (relative && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)) {
			throw new FileSystemError('Cannot rename a path into its own descendant', 'EINVAL');
		}

		// Check if target exists and overwrite is false
		if (!overwrite) {
			const exists = await this.exists(newPath);
			if (exists) {
				throw new Error(`Destination already exists: ${newPath}`);
			}
		}

		const parent = path.dirname(resolvedNewPath);
		if (parent !== resolvedNewPath) {
			await this.mkdir(this.stripRoot(parent), { recursive: true, signal });
		}
		this.checkAborted(signal);
		try {
			await fs.rename(resolvedOldPath, resolvedNewPath);
		} catch (err: any) {
			if (err.code === 'ENOENT') {
				throw new Error(`Source file not found: ${oldPath}`);
			}
			throw err;
		}
	}

	async exists(path: string): Promise<boolean> {
		const { fs } = this;

		try {
			const resolvedPath = this.resolvePath(path);
			await this.assertSafePath(resolvedPath);
			await fs.access(resolvedPath);
			return true;
		} catch (error) {
			if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ELOOP') throw error;
			return false;
		}
	}

	async copy(src: string, dest: string, options: CopyOptions = {}): Promise<void> {
		const { fs } = this;

		const { signal, overwrite = true, shallow = false } = options;
		this.checkAborted(signal);

		const resolvedSrc = this.resolvePath(src);
		const resolvedDest = this.resolvePath(dest);
		await this.assertSafePath(resolvedSrc);
		await this.assertSafePath(resolvedDest, true);

		// Check if source exists
		try {
			const stat = await fs.stat(resolvedSrc);

			// Check if destination exists and overwrite is false
			if (!overwrite) {
				const exists = await this.exists(dest);
				if (exists) {
					throw new Error(`Destination already exists: ${dest}`);
				}
			}

			// Create parent directory if it doesn't exist
			const parentDir = this.getDirectoryName(resolvedDest);
			await this.mkdir(this.stripRoot(parentDir), { recursive: true });

			// Copy recursively or not based on shallow and if it's a directory
			await fs.cp(resolvedSrc, resolvedDest, {
				recursive: !shallow && stat.isDirectory(),
				force: overwrite,
			});
		} catch (err: any) {
			if (err.code === 'ENOENT') {
				throw new Error(`Source file not found: ${src}`);
			}
			throw err;
		}
	}

	createReadStream(filePath: string, options: CreateReadStreamOptions = {}): Readable {
		this.checkAborted(options.signal);
		const resolvedPath = this.resolvePath(filePath);
		this.assertSafePathSync(resolvedPath);
		const { signal, range } = options;
		return nodeCreateReadStream(resolvedPath, {
			start: range?.start,
			end: range?.end,
			signal,
		});
	}

	createWriteStream(filePath: string, options: CreateWriteStreamOptions = {}): Writable {
		this.checkAborted(options.signal);
		const resolvedPath = this.resolvePath(filePath);
		this.assertSafePathSync(resolvedPath, true);
		return nodeCreateWriteStream(resolvedPath, {
			flags: options.overwrite === false ? 'wx' : 'w',
			signal: options.signal,
		});
	}

	createReadableStream(filePath: string, options?: CreateReadStreamOptions): ReadableStream {
		// Node and DOM declare different BYOB overloads for the same Web Stream.
		return Readable.toWeb(this.createReadStream(filePath, options)) as unknown as ReadableStream;
	}

	createWritableStream(filePath: string, options?: CreateWriteStreamOptions): WritableStream {
		this.checkAborted(options?.signal);
		this.assertSafePathSync(this.resolvePath(filePath), true);
		return createNodeWebWriter(() => this.createWriteStream(filePath, { overwrite: options?.overwrite }), {
			signal: options?.signal,
		}).writable;
	}

	// Helper to extract directory name correctly
	private getDirectoryName(filePath: string): string {
		return path.dirname(filePath);
	}

	private assertSafePath(filePath: string, allowMissing = false): Promise<void> {
		return assertNodePathHasNoSymlink({ allowMissing, fs: this.fs, path: filePath, root: this.root });
	}

	private assertSafePathSync(filePath: string, allowMissing = false): void {
		assertNodePathHasNoSymlinkSync({ allowMissing, path: filePath, root: this.root });
	}

	getUrl(needle: IFileStat | string) {
		if (typeof needle === 'object' && needle?.kind !== 'file') {
			return;
		}
		let path = typeof needle === 'string' ? needle : needle.path;
		if (!path) {
			return;
		}
		// file://
		const resolvedPath = this.resolvePath(path);
		this.assertSafePathSync(resolvedPath);
		return pathToFileURL(resolvedPath).toString();
	}
}
