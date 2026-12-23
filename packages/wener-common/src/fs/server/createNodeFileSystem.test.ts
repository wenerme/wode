import { getEventListeners } from 'node:events';
import {
	close as nativeClose,
	createWriteStream as nativeWriteStream,
	open as nativeOpen,
	write as nativeWrite,
} from 'node:fs';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import {
	createOverlayFileSystem,
	FileSystemErrorCode,
	isReadableStreamFileSystem,
	isStreamableFileSystem,
	isWatchableFileSystem,
	isWritableStreamFileSystem,
} from '@wener/common/fs';
import { utf8ByteLength } from '@wener/common/fs/just-bash';
import { createNodeFileSystem } from '@wener/common/fs/node';
import { beforeEach, expect, it, vi } from 'vitest';

let fs: ReturnType<typeof createNodeFileSystem>;

beforeEach(async () => {
	const root = await mkdtemp(join(tmpdir(), 'node-fs-'));
	fs = createNodeFileSystem({ root });
	return () => rm(root, { recursive: true, force: true });
});

it('supports Web streams, Blob, ranges and nested rename without recursive directory deletion', async () => {
	await fs.writeFile('/a', new Blob(['abcdef']));
	await fs.rename('/a', '/new/dir/b');
	await expect(fs.rm('/new/dir')).rejects.toMatchObject({ code: 'ENOTEMPTY' });
	const stream = fs.createReadableStream('/new/dir/b', { range: { start: 1, end: 3 } });
	await stream.pipeTo(fs.createWritableStream('/a'));
	expect(await fs.readFile('/a', { encoding: 'text' })).toBe('bcd');
	await fs.rm('/new/dir/b');
	await fs.rm('/new/dir');
	expect(await fs.exists('/new/dir')).toBe(false);
});

it('bounds scanned entries while excluding hidden files from listings', async () => {
	await fs.writeFile('/.private', 'hidden');
	await fs.writeFile('/photo.jpg', 'visible');
	const options = { depth: 1, recursive: false, hidden: false };
	expect(await fs.readdir('/', { ...options, maxEntries: 2 })).toMatchObject([{ name: 'photo.jpg', directory: '/' }]);
	await expect(fs.readdir('/', { ...options, maxEntries: 1 })).rejects.toMatchObject({ code: 'EOVERFLOW' });
	for (const filter of [{ recursive: true }, { depth: 2 }, { glob: '*.jpg' }, { kind: 'file' as const }]) {
		await expect(fs.readdir('/', { ...filter, maxEntries: 1 })).rejects.toMatchObject({ code: 'ENOTSUP' });
	}
});

it('keeps root metadata logical and glob matching usable in Node ESM', async () => {
	expect(await fs.stat('/')).toMatchObject({ path: '/', directory: '', name: '' });
	expect(await createNodeFileSystem().stat(fs.root)).toMatchObject({
		path: fs.root,
		directory: dirname(fs.root),
		name: basename(fs.root),
	});
	await fs.writeFile('/doc.txt', 'doc');
	await fs.writeFile('/src.ts', 'src');
	expect(await fs.readdir('/', { glob: '**/*.ts' })).toMatchObject([{ path: '/src.ts', directory: '/' }]);
	await expect(fs.rename('/doc.txt', '/', { overwrite: true })).rejects.toMatchObject({ code: 'EPERM' });
	await expect(fs.rename('/', '/nested/root')).rejects.toMatchObject({ code: 'EPERM' });
	expect(await fs.exists('/nested')).toBe(false);
});

it('can omit links during enumeration without allowing traversal or bypassing limits', async () => {
	await fs.writeFile('/plain', 'data');
	await symlink('plain', join(fs.root, 'link'));
	await expect(fs.readdir('/')).rejects.toMatchObject({ code: 'ELOOP' });
	const shell = createNodeFileSystem({ root: fs.root, readdirSymlinks: 'skip' });
	expect(await shell.readdir('/')).toMatchObject([{ name: 'plain' }]);
	expect(await shell.readdir('/', { maxEntries: 2 })).toMatchObject([{ name: 'plain' }]);
	await expect(shell.readdir('/', { maxEntries: 1 })).rejects.toMatchObject({ code: 'EOVERFLOW' });
	await expect(shell.readFile('/link')).rejects.toMatchObject({ code: 'ELOOP' });
	await expect(shell.writeFile('/link', 'other')).rejects.toMatchObject({ code: 'ELOOP' });
	expect(() => shell.createReadableStream('/link')).toThrow(/Symbolic links/);
	expect(() => shell.createWritableStream('/link')).toThrow(/Symbolic links/);
	await symlink('.', join(fs.root, 'alias'));
	await expect(shell.rename('/plain', '/alias/nested/file')).rejects.toMatchObject({ code: 'ELOOP' });
});

it('rejects locked Web input before opening an existing file for writing', async () => {
	await fs.writeFile('/existing', 'original');
	const input = new ReadableStream();
	const reader = input.getReader();
	try {
		await expect(fs.writeFile('/missing/child', input)).rejects.toThrow(/locked/);
		expect(await fs.exists('/missing')).toBe(false);
		await expect(fs.writeFile('/existing', input)).rejects.toThrow(/locked/);
		expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('original');
	} finally {
		reader.releaseLock();
	}
});

it.each([false, true])('cancels idle Web input and releases the reader (progress: %s)', async (progress) => {
	const controller = new AbortController();
	const cancel = vi.fn();
	const input = new ReadableStream({ cancel });
	const write = fs.writeFile('/idle', input, {
		signal: controller.signal,
		onUploadProgress: progress ? vi.fn() : undefined,
	});
	await vi.waitFor(() => expect(input.locked).toBe(true));
	controller.abort();
	await expect(write).rejects.toMatchObject({ name: 'AbortError' });
	expect(cancel).toHaveBeenCalledOnce();
	expect(input.locked).toBe(false);
});

it('waits for asynchronous input cancellation before a progress write settles', async () => {
	const controller = new AbortController();
	const cleanup = Promise.withResolvers<void>();
	const cancel = vi.fn(() => cleanup.promise);
	const input = new ReadableStream({ cancel });
	const settled = vi.fn();
	const write = fs.writeFile('/pending', input, { signal: controller.signal, onUploadProgress: vi.fn() });
	void write.then(settled, settled);
	await vi.waitFor(() => expect(input.locked).toBe(true));
	controller.abort();
	try {
		await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(settled).not.toHaveBeenCalled();
	} finally {
		cleanup.resolve();
	}
	await expect(write).rejects.toMatchObject({ name: 'AbortError' });
	expect(input.locked).toBe(false);
});

it('also waits for asynchronous cancel when progress aborts inside the first sink write', async () => {
	await fs.writeFile('/existing', 'original');
	const signal = new AbortController();
	const cleanup = Promise.withResolvers<void>();
	const cancel = vi.fn(() => cleanup.promise);
	const source = new ReadableStream({
		start(c) {
			c.enqueue('你');
		},
		cancel,
	});
	const write = fs.writeFile('/existing', source, { signal: signal.signal, onUploadProgress: () => signal.abort() });
	const settled = vi.fn();
	void write.then(settled, settled);
	try {
		await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(settled).not.toHaveBeenCalled();
		expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('original');
	} finally {
		cleanup.resolve();
	}
	await expect(write).rejects.toMatchObject({ name: 'AbortError' });
	expect(source.locked).toBe(false);
});

it('propagates source errors, counts bytes and rejects aborted writes', async () => {
	const error = new Error('source failed');
	const source = new Readable({
		read() {
			this.destroy(error);
		},
	});
	await expect(fs.writeFile('/broken', source)).rejects.toBe(error);
	const onUploadProgress = vi.fn();
	await fs.writeFile('/web', new Blob(['你好']).stream(), { onUploadProgress });
	expect(onUploadProgress).toHaveBeenLastCalledWith({ loaded: 6, total: -1 });
	await fs.writeFile('/node', Readable.from(['你', '好!']), { onUploadProgress });
	expect(onUploadProgress).toHaveBeenLastCalledWith({ loaded: 7, total: -1 });
	const controller = new AbortController();
	const cancel = vi.fn();
	const input = new ReadableStream({
		start(c) {
			c.enqueue(new Uint8Array([1]));
		},
		cancel,
	});
	const write = fs.writeFile('/abort', input, {
		signal: controller.signal,
		onUploadProgress: () => controller.abort(),
	});
	await expect(write).rejects.toMatchObject({ name: 'AbortError' });
	expect(cancel).toHaveBeenCalledOnce();
	expect(input.locked).toBe(false);
});

it.each([false, true])('unlocks Web input on source and target failures (progress: %s)', async (progress) => {
	const onUploadProgress = progress ? vi.fn() : undefined;
	const error = new Error('source failed');
	const source = new ReadableStream({ start: (controller) => controller.error(error) });
	await fs.writeFile('/broken', 'original');
	await expect(fs.writeFile('/broken', source, { onUploadProgress })).rejects.toBe(error);
	expect(source.locked).toBe(false);
	expect(await fs.readFile('/broken', { encoding: 'text' })).toBe('original');
	await fs.mkdir('/directory');
	const cancel = vi.fn();
	const idle = new ReadableStream({ cancel });
	// Preflight can reject a directory without taking ownership of an idle input.
	await expect(fs.writeFile('/directory', idle, { onUploadProgress })).rejects.toMatchObject({ code: 'EISDIR' });
	expect(cancel).not.toHaveBeenCalled();
	expect(idle.locked).toBe(false);
	// Fail the actual native open after the preflight, not just the path check.
	const open = vi
		.spyOn(fs, 'createWriteStream')
		.mockImplementationOnce(() => nativeWriteStream(fs.resolvePath('/directory')));
	const target = new ReadableStream({
		start(c) {
			c.enqueue(Uint8Array.of(1));
		},
		cancel,
	});
	await expect(fs.writeFile('/target', target, { onUploadProgress })).rejects.toMatchObject({ code: 'EISDIR' });
	expect(cancel).toHaveBeenCalledOnce();
	expect(target.locked).toBe(false);
	expect(open.mock.results[0].value.closed).toBe(true);
});

it.each([false, true])('rejects invalid Web chunks without a pending native file (progress: %s)', async (progress) => {
	const onUploadProgress = progress ? vi.fn() : undefined;
	await fs.writeFile('/existing', 'original');
	const open = vi.spyOn(fs, 'createWriteStream');
	const bad = new ReadableStream({
		start(c) {
			c.enqueue({ invalid: true });
			c.close();
		},
	});
	await expect(fs.writeFile('/existing', bad, { onUploadProgress })).rejects.toThrow(/string or byte buffer/);
	expect(bad.locked).toBe(false);
	expect(open).not.toHaveBeenCalled();
	expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('original');
	const midStream = new ReadableStream({
		start(c) {
			c.enqueue(Uint8Array.of(65));
			c.enqueue({});
			c.close();
		},
	});
	await expect(fs.writeFile('/existing', midStream, { onUploadProgress })).rejects.toThrow(/string or byte buffer/);
	expect(midStream.locked).toBe(false);
	const writable = open.mock.results.at(-1)?.value;
	expect(writable?.closed).toBe(true);
	await fs.writeFile('/existing', 'recovered');
	expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('recovered');
});

it('counts UTF-8 Web string bytes and does not truncate before a first progress callback succeeds', async () => {
	const progress = vi.fn();
	const source = () =>
		new ReadableStream({
			start(c) {
				c.enqueue('你');
				c.close();
			},
		});
	await fs.writeFile('/text', source(), { onUploadProgress: progress });
	expect(progress).toHaveBeenCalledWith({ loaded: 3, total: -1 });
	expect(await fs.readFile('/text', { encoding: 'text' })).toBe('你');
	const error = new Error('progress failed');
	const open = vi.spyOn(fs, 'createWriteStream');
	await expect(
		fs.writeFile('/text', source(), {
			onUploadProgress: () => {
				throw error;
			},
		}),
	).rejects.toBe(error);
	expect(open).not.toHaveBeenCalled();
	expect(await fs.readFile('/text', { encoding: 'text' })).toBe('你');
	await fs.writeFile('/text', new ReadableStream({ start: (c) => c.close() }));
	expect(await fs.readFile('/text', { encoding: 'text' })).toBe('');
});

it('a directly created Web writer aborts without opening an unwritten target', async () => {
	await fs.writeFile('/existing', 'original');
	const open = vi.spyOn(fs, 'createWriteStream');
	const controller = new AbortController();
	const writer = fs.createWritableStream('/existing', { signal: controller.signal }).getWriter();
	await writer.abort(new Error('not needed'));
	writer.releaseLock();
	expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
	expect(open).not.toHaveBeenCalled();
	expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('original');
});

it('aborts an idle public Web pipe using only the sink signal and detaches the listener', async () => {
	const controller = new AbortController();
	const reason = new Error('stop idle write');
	const cancel = vi.fn();
	const source = new ReadableStream({ cancel });
	const open = vi.spyOn(fs, 'createWriteStream');
	const write = source.pipeTo(fs.createWritableStream('/idle', { signal: controller.signal }));
	const rejected = expect(write).rejects.toBe(reason);
	controller.abort(reason);
	await rejected;
	expect(cancel).toHaveBeenCalledExactlyOnceWith(reason);
	expect(source.locked).toBe(false);
	expect(open).not.toHaveBeenCalled();
	expect(await fs.exists('/idle')).toBe(false);
	expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0);
});

it.each([false, true])('does not await or unwrap arbitrary abort reasons (public stream: %s)', async (publicStream) => {
	const rejected = Promise.reject(new Error('not an I/O error'));
	void rejected.catch(() => {});
	for (const reason of [Promise.withResolvers<never>().promise, Promise.resolve('stop'), rejected]) {
		const signal = new AbortController();
		const cancel = vi.fn();
		const source = new ReadableStream({ cancel });
		const write = publicStream
			? source.pipeTo(fs.createWritableStream('/idle', { signal: signal.signal }))
			: fs.writeFile('/idle', source, { signal: signal.signal });
		// Capture the rejection as data without assimilating a thenable reason.
		const result = write.then(
			() => ({ ok: true }),
			(reason: unknown) => ({ ok: false, reason }),
		);
		await vi.waitFor(() => expect(source.locked).toBe(true));
		signal.abort(reason);
		const actual = await result;
		expect(actual.ok).toBe(false);
		expect('reason' in actual && actual.reason).toBe(reason);
		expect(cancel).toHaveBeenCalledExactlyOnceWith(reason);
		expect(source.locked).toBe(false);
		expect(getEventListeners(signal.signal, 'abort')).toHaveLength(0);
	}
	expect(await fs.exists('/idle')).toBe(false);
});

it('detaches a public Web writer signal on successful close and on abort after a valid write', async () => {
	const signal = new AbortController();
	const writer = fs.createWritableStream('/complete', { signal: signal.signal }).getWriter();
	await writer.write('complete');
	await writer.close();
	expect(getEventListeners(signal.signal, 'abort')).toHaveLength(0);
	const active = new AbortController();
	const start = vi.spyOn(fs, 'createWriteStream');
	const next = fs.createWritableStream('/partial', { signal: active.signal }).getWriter();
	await next.write('partial');
	const rejected = expect(next.closed).rejects.toBeInstanceOf(DOMException);
	active.abort();
	await rejected;
	expect(start.mock.results[0].value.closed).toBe(true);
	expect(getEventListeners(active.signal, 'abort')).toHaveLength(0);
});

it.each(['progress', 'open', 'abort'] as const)(
	'preserves the %s error when asynchronous source cleanup rejects',
	async (mode) => {
		const cleanup = Promise.withResolvers<void>();
		const signal = new AbortController();
		const progressError = new Error('progress failed');
		const cancel = vi.fn(async (_reason: unknown) => {
			await cleanup.promise;
			throw new Error('cancel failed');
		});
		const source = new ReadableStream({
			start(c) {
				if (mode !== 'abort') c.enqueue('source');
			},
			cancel,
		});
		await fs.writeFile('/target', 'original');
		await fs.mkdir('/directory');
		const open = vi.spyOn(fs, 'createWriteStream');
		if (mode === 'open') open.mockImplementationOnce(() => nativeWriteStream(fs.resolvePath('/directory')));
		const write = fs.writeFile('/target', source, {
			signal: signal.signal,
			onUploadProgress:
				mode === 'progress'
					? () => {
							throw progressError;
						}
					: undefined,
		});
		const settled = vi.fn();
		void write.then(settled, settled);
		try {
			if (mode === 'abort') {
				await vi.waitFor(() => expect(source.locked).toBe(true));
				signal.abort();
			}
			await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
			await new Promise<void>((resolve) => setImmediate(resolve));
			expect(settled).not.toHaveBeenCalled();
		} finally {
			cleanup.resolve();
		}
		const [reason] = cancel.mock.calls[0];
		await expect(write).rejects.toBe(reason);
		if (mode === 'progress') expect(reason).toBe(progressError);
		else if (mode === 'abort') expect(reason).toBe(signal.signal.reason);
		else expect(reason).toMatchObject({ code: 'EISDIR' });
		if (mode === 'open') expect(open.mock.results[0].value.closed).toBe(true);
		else expect(open).not.toHaveBeenCalled();
		expect(source.locked).toBe(false);
		expect(getEventListeners(signal.signal, 'abort')).toHaveLength(0);
		expect(await fs.readFile('/target', { encoding: 'text' })).toBe('original');
	},
);

it('waits for a delayed native open and close after Web abort before returning', async () => {
	await fs.writeFile('/existing', 'original');
	const started = Promise.withResolvers<void>();
	const release = Promise.withResolvers<void>();
	const closed = vi.fn();
	const signal = new AbortController();
	const native = vi.spyOn(fs, 'createWriteStream').mockImplementation((file, options) =>
		nativeWriteStream(fs.resolvePath(file), {
			flags: options?.overwrite === false ? 'wx' : 'w',
			signal: options?.signal,
			fs: {
				open: ((path, flags, mode, callback) => {
					started.resolve();
					void release.promise.then(() => nativeOpen(path, flags, mode, callback));
				}) as typeof nativeOpen,
				write: nativeWrite,
				close(fd, callback) {
					nativeClose(fd, (error) => {
						closed();
						callback(error);
					});
				},
			},
		}),
	);
	const cancel = vi.fn();
	const source = new ReadableStream({
		start(c) {
			c.enqueue(Uint8Array.of(1));
		},
		cancel,
	});
	const settled = vi.fn();
	const write = fs.writeFile('/existing', source, { signal: signal.signal });
	void write.then(settled, settled);
	try {
		await started.promise;
		signal.abort();
		await new Promise<void>((resolve) => setImmediate(resolve));
		expect(settled).not.toHaveBeenCalled();
		expect(closed).not.toHaveBeenCalled();
	} finally {
		release.resolve();
	}
	await expect(write).rejects.toMatchObject({ name: 'AbortError' });
	expect(cancel).toHaveBeenCalledOnce();
	expect(source.locked).toBe(false);
	expect(closed).toHaveBeenCalledOnce();
	expect(native.mock.results[0].value.closed).toBe(true);
	native.mockRestore();
	await fs.writeFile('/existing', 'recovered');
	expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('recovered');
});

it('never removes the configured root or creates a descendant during invalid rename', async () => {
	for (const root of ['/', '/a/..', '/.']) {
		for (const options of [{}, { force: true }, { recursive: true, force: true }]) {
			await expect(fs.rm(root, options)).rejects.toMatchObject({ code: 'EBUSY' });
		}
	}
	expect(await fs.exists('/')).toBe(true);
	await fs.mkdir('/a');
	await fs.writeFile('/a/file', 'kept');
	await expect(fs.rename('/a', '/a/new/b')).rejects.toMatchObject({ code: 'EINVAL' });
	expect(await fs.exists('/a/new')).toBe(false);
	expect(await fs.readFile('/a/file', { encoding: 'text' })).toBe('kept');
	await fs.rename('/a', '/ab');
	expect(await fs.exists('/ab/file')).toBe(true);
	const unrestricted = createNodeFileSystem();
	await fs.mkdir('/empty');
	await unrestricted.rm(fs.resolvePath('/empty'));
	expect(await fs.exists('/empty')).toBe(false);
});

it('never clobbers existing data with overwrite:false or pre-aborted writes', async () => {
	await fs.writeFile('/existing', 'original');
	const pull = vi.fn();
	const cancel = vi.fn();
	const web = new ReadableStream({ pull, cancel }, { highWaterMark: 0 });
	const node = Readable.from(['node']);
	for (const input of ['text', new Blob(['web']), node, web]) {
		await expect(fs.writeFile('/existing', input, { overwrite: false })).rejects.toMatchObject({
			name: 'FileSystemError',
			code: 'EEXIST',
			message: 'File already exists: /existing',
		});
	}
	expect(pull).not.toHaveBeenCalled();
	expect(cancel).not.toHaveBeenCalled();
	expect(web.locked).toBe(false);
	expect(node.readableDidRead).toBe(false);
	// Simulate another writer winning between the precheck and the exclusive open.
	vi.spyOn(fs, 'exists').mockResolvedValueOnce(false);
	await expect(fs.writeFile('/existing', 'race', { overwrite: false })).rejects.toMatchObject({ code: 'EEXIST' });
	const signal = AbortSignal.abort();
	await expect(fs.writeFile('/existing', 'new', { signal })).rejects.toBe(signal.reason);
	await expect(fs.readFile('/existing', { signal })).rejects.toBe(signal.reason);
	expect(() => fs.createWritableStream('/existing', { signal })).toThrow(signal.reason);
	expect(await fs.readFile('/existing', { encoding: 'text' })).toBe('original');
});

it('exposes public guards and lets Overlay stream from Node lower into Node upper', async () => {
	expect(FileSystemErrorCode.EFBIG).toBe('EFBIG');
	expect(utf8ByteLength('你好')).toBe(6);
	expect(isReadableStreamFileSystem(fs)).toBe(true);
	expect(isWritableStreamFileSystem(fs)).toBe(true);
	expect(isWatchableFileSystem(fs)).toBe(false);
	await fs.mkdir('/lower');
	await fs.mkdir('/upper');
	const lower = createNodeFileSystem({ root: fs.resolvePath('/lower') });
	const upper = createNodeFileSystem({ root: fs.resolvePath('/upper') });
	await lower.writeFile('/source', 'abcdef');
	const overlay = createOverlayFileSystem({ lower, upper });
	if (!isStreamableFileSystem(overlay)) throw new Error('Expected a streamable overlay');
	await overlay
		.createReadableStream('/source', { range: { start: 2, end: 4 } })
		.pipeTo(overlay.createWritableStream('/out'));
	expect(await upper.readFile('/out', { encoding: 'text' })).toBe('cde');
	expect(await lower.exists('/out')).toBe(false);
});
