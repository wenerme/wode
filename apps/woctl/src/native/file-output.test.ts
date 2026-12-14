import { mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createNativePaths, type NativeFileSteps, removeNativeFile, renameNativeFile, writeNativeFile } from './file-output';

let dir: string;
let outside: string;
const signal = new AbortController().signal;
const bytes = (text: string) => new TextEncoder().encode(text);
const read = (path: string) => readFile(path, 'utf8');
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'woctl-out-'));
	// Real paths: on macOS the temporary folder itself sits behind a link.
	dir = await realpath(dir);
	outside = await realpath(await mkdtemp(join(tmpdir(), 'woctl-outside-')));
	await writeFile(join(outside, 'target'), 'outside');
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await rm(outside, { recursive: true, force: true });
});

it('creates a new file only: an existing file, a link (dangling or not) or a folder is refused untouched', async () => {
	await writeNativeFile(join(dir, 'sub/new.png'), bytes('a'), { signal, existing: 'refuse' });
	expect(await read(join(dir, 'sub/new.png'))).toBe('a');
	await expect(writeNativeFile(join(dir, 'sub/new.png'), bytes('b'), { signal, existing: 'refuse' })).rejects.toThrow(
		'Output file already exists',
	);
	expect(await read(join(dir, 'sub/new.png'))).toBe('a');
	await symlink(join(outside, 'target'), join(dir, 'link.png'));
	await symlink(join(outside, 'missing'), join(dir, 'dangling.png'));
	await mkdir(join(dir, 'folder.png'));
	for (const name of ['link.png', 'dangling.png', 'folder.png'])
		await expect(writeNativeFile(join(dir, name), bytes('x'), { signal, existing: 'refuse' })).rejects.toThrow(
			'Output file already exists',
		);
	expect(await read(join(outside, 'target'))).toBe('outside');
	expect(await readdir(outside)).toEqual(['target']);
});

it('replaces a regular file in one step and refuses links and folders, leaving no temporary file', async () => {
	await writeFile(join(dir, 'a.md'), 'old');
	await writeNativeFile(join(dir, 'a.md'), bytes('new'), { signal, existing: 'replace' });
	expect(await read(join(dir, 'a.md'))).toBe('new');
	await writeNativeFile(join(dir, 'fresh.md'), bytes('first'), { signal, existing: 'replace' });
	expect(await read(join(dir, 'fresh.md'))).toBe('first');
	await symlink(join(outside, 'target'), join(dir, 'link.md'));
	await mkdir(join(dir, 'folder.md'));
	for (const name of ['link.md', 'folder.md'])
		await expect(writeNativeFile(join(dir, name), bytes('x'), { signal, existing: 'replace' })).rejects.toThrow(
			'Output path is a link or not a regular file',
		);
	expect(await read(join(outside, 'target'))).toBe('outside');
	expect((await readdir(dir)).filter((name) => name.endsWith('.tmp'))).toEqual([]);
});

it('keeps the plain write without a policy, and answers paths with / separators', async () => {
	await writeFile(join(dir, 'p.bin'), 'old');
	await writeNativeFile(join(dir, 'p.bin'), bytes('new'), { signal });
	expect(await read(join(dir, 'p.bin'))).toBe('new');
	const paths = createNativePaths(dir);
	expect(paths.resolve('a/b.md')).toBe(join(dir, 'a/b.md'));
	expect(paths.relative(join(dir, 'docs'), join(dir, 'assets/x.png'))).toBe('../assets/x.png');
	expect(paths.join(join(dir, 'assets'), 'x.png')).toBe(join(dir, 'assets', 'x.png'));
	expect(paths.dirname(join(dir, 'docs/n.md'))).toBe(join(dir, 'docs'));
});

it('resolves a linked assets folder to its real target once, creating a missing one, and refuses a file', async () => {
	const paths = createNativePaths(dir);
	await symlink(outside, join(dir, 'shots'));
	expect(await paths.directory('shots')).toBe(outside);
	expect(await paths.directory('fresh/assets')).toBe(join(dir, 'fresh/assets'));
	await writeFile(join(dir, 'plain'), 'x');
	await expect(paths.directory('plain')).rejects.toThrow('Path is not a folder');
	// A file's real path: its folder resolved (as far as it exists), its own name never followed.
	expect(await paths.file('shots/a.png')).toBe(join(outside, 'a.png'));
	expect(await paths.file('missing/deeper/n.md')).toBe(join(dir, 'missing/deeper/n.md'));
	await symlink(join(outside, 'target'), join(dir, 'linked.md'));
	expect(await paths.file('linked.md')).toBe(join(dir, 'linked.md'));
});

it('removes what a failed write created and never touches the original', async () => {
	const full: NativeFileSteps = {
		async write(handle, content) {
			await handle.write(content.subarray(0, 1));
			throw Object.assign(new Error('no space left on device'), { code: 'ENOSPC' });
		},
		close: (handle) => handle.close(),
		rename: async () => undefined,
	};
	await expect(writeNativeFile(join(dir, 'new.png'), bytes('abc'), { signal, existing: 'refuse' }, full)).rejects.toThrow(
		'no space left',
	);
	await writeFile(join(dir, 'keep.md'), 'original');
	await expect(writeNativeFile(join(dir, 'keep.md'), bytes('new'), { signal, existing: 'replace' }, full)).rejects.toThrow(
		'no space left',
	);
	const renameFails: NativeFileSteps = {
		write: (handle, content) => handle.writeFile(content),
		close: (handle) => handle.close(),
		rename: async () => {
			throw Object.assign(new Error('rename failed'), { code: 'EXDEV' });
		},
	};
	await expect(
		writeNativeFile(join(dir, 'keep.md'), bytes('new'), { signal, existing: 'replace' }, renameFails),
	).rejects.toThrow('rename failed');
	// A cancellation between the write and the rename leaves the original as well.
	const controller = new AbortController();
	const cancelling: NativeFileSteps = {
		async write(handle, content) {
			await handle.writeFile(content);
			controller.abort(new Error('stopped'));
		},
		close: (handle) => handle.close(),
		rename: async () => {
			throw new Error('must not rename after a cancellation');
		},
	};
	await expect(
		writeNativeFile(join(dir, 'keep.md'), bytes('new'), { signal: controller.signal, existing: 'replace' }, cancelling),
	).rejects.toThrow('stopped');
	expect(await read(join(dir, 'keep.md'))).toBe('original');
	expect((await readdir(dir)).sort()).toEqual(['keep.md']);
});

it('treats a failing close as a failed write: the new file or the temporary file is removed, the original kept', async () => {
	const closeFails: NativeFileSteps = {
		write: (handle, content) => handle.writeFile(content),
		async close(handle) {
			await handle.close();
			throw Object.assign(new Error('deferred write error'), { code: 'EIO' });
		},
		rename: async () => {
			throw new Error('must not rename after a failed close');
		},
	};
	await expect(
		writeNativeFile(join(dir, 'new.png'), bytes('abc'), { signal, existing: 'refuse' }, closeFails),
	).rejects.toThrow('deferred write error');
	await writeFile(join(dir, 'keep.md'), 'original');
	await expect(
		writeNativeFile(join(dir, 'keep.md'), bytes('new'), { signal, existing: 'replace' }, closeFails),
	).rejects.toThrow('deferred write error');
	// The write error is reported even when closing fails too.
	const bothFail: NativeFileSteps = {
		...closeFails,
		async write() {
			throw new Error('write failed first');
		},
	};
	await expect(
		writeNativeFile(join(dir, 'other.png'), bytes('abc'), { signal, existing: 'refuse' }, bothFail),
	).rejects.toThrow('write failed first');
	expect(await read(join(dir, 'keep.md'))).toBe('original');
	expect((await readdir(dir)).sort()).toEqual(['keep.md']);
});

it('removes a regular file only, never through a link, and ignores a missing one', async () => {
	await writeFile(join(dir, 'a.png'), 'x');
	await removeNativeFile(join(dir, 'a.png'), { signal });
	expect(await readdir(dir)).toEqual([]);
	await removeNativeFile(join(dir, 'a.png'), { signal });
	await symlink(join(outside, 'target'), join(dir, 'link.png'));
	await mkdir(join(dir, 'folder.png'));
	for (const name of ['link.png', 'folder.png'])
		await expect(removeNativeFile(join(dir, name), { signal })).rejects.toThrow('Output path is a link or not a regular file');
	expect(await read(join(outside, 'target'))).toBe('outside');
});

it('renames under replace over a regular file only, refusing a link or a folder there', async () => {
	await writeFile(join(dir, 'new.tmp'), 'new');
	await writeFile(join(dir, 'a.png'), 'old');
	await renameNativeFile(join(dir, 'new.tmp'), join(dir, 'a.png'), { signal, existing: 'replace' });
	expect(await read(join(dir, 'a.png'))).toBe('new');
	await renameNativeFile(join(dir, 'a.png'), join(dir, 'b.png'), { signal, existing: 'replace' });
	expect(await readdir(dir)).toEqual(['b.png']);
	await writeFile(join(dir, 'next.tmp'), 'next');
	await symlink(join(outside, 'target'), join(dir, 'link.png'));
	await symlink(join(outside, 'gone'), join(dir, 'dangling.png'));
	await mkdir(join(dir, 'folder.png'));
	for (const name of ['link.png', 'dangling.png', 'folder.png'])
		await expect(
			renameNativeFile(join(dir, 'next.tmp'), join(dir, name), { signal, existing: 'replace' }),
		).rejects.toThrow('Output path is a link or not a regular file');
	expect(await read(join(outside, 'target'))).toBe('outside');
	expect(await read(join(dir, 'next.tmp'))).toBe('next');
	await symlink(join(outside, 'target'), join(dir, 'source.tmp'));
	await expect(
		renameNativeFile(join(dir, 'source.tmp'), join(dir, 'c.png'), { signal, existing: 'replace' }),
	).rejects.toThrow('Output path is a link or not a regular file');
});

it('renames under refuse only where nothing is there, never overwriting', async () => {
	await writeFile(join(dir, 'new.tmp'), 'new');
	await renameNativeFile(join(dir, 'new.tmp'), join(dir, 'a.png'), { signal, existing: 'refuse' });
	expect(await read(join(dir, 'a.png'))).toBe('new');
	expect(await readdir(dir)).toEqual(['a.png']);
	await writeFile(join(dir, 'next.tmp'), 'next');
	await symlink(join(outside, 'target'), join(dir, 'link.png'));
	await symlink(join(outside, 'gone'), join(dir, 'dangling.png'));
	await mkdir(join(dir, 'folder.png'));
	for (const name of ['a.png', 'link.png', 'dangling.png', 'folder.png'])
		await expect(
			renameNativeFile(join(dir, 'next.tmp'), join(dir, name), { signal, existing: 'refuse' }),
		).rejects.toThrow('Output file already exists');
	expect(await read(join(dir, 'a.png'))).toBe('new');
	expect(await read(join(outside, 'target'))).toBe('outside');
	expect(await read(join(dir, 'next.tmp'))).toBe('next');
	await expect(readFile(join(outside, 'gone'))).rejects.toMatchObject({ code: 'ENOENT' });
});

it('reports a refuse move whose source name could not be removed as done, the source left behind', async () => {
	await writeFile(join(dir, 'new.tmp'), 'new');
	const unlinkFails = { unlink: async () => Promise.reject(new Error('Device busy')) };
	const moved = await renameNativeFile(join(dir, 'new.tmp'), join(dir, 'a.png'), { signal, existing: 'refuse' }, unlinkFails);
	expect(moved).toEqual({ sourceLeft: true });
	expect(await read(join(dir, 'a.png'))).toBe('new');
	expect(await read(join(dir, 'new.tmp'))).toBe('new');
	expect(await readdir(dir)).toEqual(['a.png', 'new.tmp']);
	await writeFile(join(dir, 'next.tmp'), 'next');
	expect(await renameNativeFile(join(dir, 'next.tmp'), join(dir, 'b.png'), { signal, existing: 'refuse' })).toEqual({});
	expect(await renameNativeFile(join(dir, 'b.png'), join(dir, 'a.png'), { signal, existing: 'replace' })).toEqual({});
	expect(await readdir(dir)).toEqual(['a.png', 'new.tmp']);
});
