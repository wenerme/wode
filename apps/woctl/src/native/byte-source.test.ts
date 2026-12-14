import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, symlink, truncate, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openNativeByteSource } from './byte-source';

let dir: string;
beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), 'woctl-bytes-'));
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
});

it('opens a file without reading it and reads exact slices, short only where the file ends', async () => {
	const path = join(dir, 'a.bin');
	await writeFile(path, Uint8Array.from({ length: 10 }, (_, index) => index));
	const signal = new AbortController().signal;
	const source = await openNativeByteSource(path, signal);
	expect(source.size).toBe(10);
	expect([...(await source.read(2, 3))]).toEqual([2, 3, 4]);
	expect([...(await source.read(8, 4))]).toEqual([8, 9]);
	// A file that shrinks after it was opened reads short, so a caller can tell.
	await truncate(path, 5);
	expect([...(await source.read(4, 4))]).toEqual([4]);
	await source.close();
	await source.close();
	await expect(source.read(0, 1)).rejects.toThrow('Input is closed');
});

it('refuses directories, bad ranges and cancelled reads', async () => {
	const signal = new AbortController().signal;
	await expect(openNativeByteSource(dir, signal)).rejects.toThrow('Input is not a regular file');
	const path = join(dir, 'b.bin');
	await writeFile(path, new Uint8Array(4));
	const source = await openNativeByteSource(path, signal);
	await expect(source.read(-1, 1)).rejects.toThrow('Invalid input range');
	const controller = new AbortController();
	controller.abort(new Error('stopped'));
	await expect(source.read(0, 1, { signal: controller.signal })).rejects.toThrow('stopped');
	await expect(openNativeByteSource(path, controller.signal)).rejects.toThrow('stopped');
	await source.close();
});

it('reports a new version through the open handle after an append, a truncation or a rewrite in place', async () => {
	const path = join(dir, 'c.bin');
	await writeFile(path, new Uint8Array(8));
	await utimes(path, 1_000, 1_000);
	const source = await openNativeByteSource(path, new AbortController().signal);
	expect(await source.stat()).toEqual({ size: 8, version: source.version });
	// Same length, new content: only the version tells.
	await writeFile(path, new Uint8Array(8).fill(1));
	await utimes(path, 2_000, 2_000);
	const rewritten = await source.stat();
	expect(rewritten.size).toBe(8);
	expect(rewritten.version).not.toBe(source.version);
	await writeFile(path, new Uint8Array(9), { flag: 'a' });
	expect((await source.stat()).size).toBe(17);
	await source.close();
});

/** `mkfifo` exists on macOS and Linux; elsewhere the case is skipped. */
const fifo = (() => {
	try {
		execFileSync('mkfifo', ['--help'], { stdio: 'ignore' });
		return true;
	} catch (error) {
		// BSD mkfifo exits non-zero on --help but exists.
		return (error as { code?: string }).code !== 'ENOENT';
	}
})();
it.skipIf(!fifo)('refuses a FIFO at once instead of waiting for a writer', async () => {
	const path = join(dir, 'pipe');
	execFileSync('mkfifo', [path]);
	await expect(openNativeByteSource(path, new AbortController().signal)).rejects.toThrow('Input is not a regular file');
});

it('follows a link by default, as ranged uploads always have: nothing at its end is ENOENT', async () => {
	const signal = new AbortController().signal;
	await writeFile(join(dir, 'target.bin'), new Uint8Array([7, 8]));
	await symlink(join(dir, 'target.bin'), join(dir, 'link.bin'));
	const source = await openNativeByteSource(join(dir, 'link.bin'), signal);
	expect([...(await source.read(0, 2))]).toEqual([7, 8]);
	await source.close();
	await expect(openNativeByteSource(join(dir, 'missing.bin'), signal)).rejects.toMatchObject({ code: 'ENOENT' });
	await symlink(join(dir, 'gone.bin'), join(dir, 'dangling.bin'));
	await expect(openNativeByteSource(join(dir, 'dangling.bin'), signal)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('refuses any link under noFollow, never as ENOENT, and still opens a regular file', async () => {
	const signal = new AbortController().signal;
	const noFollow = { noFollow: true };
	await writeFile(join(dir, 'target.bin'), new Uint8Array([7, 8]));
	await symlink(join(dir, 'target.bin'), join(dir, 'link.bin'));
	await symlink(join(dir, 'gone.bin'), join(dir, 'dangling.bin'));
	for (const name of ['link.bin', 'dangling.bin']) {
		const error = await openNativeByteSource(join(dir, name), signal, noFollow).catch((error: unknown) => error);
		expect(error).toMatchObject({ message: 'Input is a link' });
		expect((error as { code?: string }).code).toBeUndefined();
	}
	await expect(openNativeByteSource(dir, signal, noFollow)).rejects.toThrow('Input is not a regular file');
	await expect(openNativeByteSource(join(dir, 'missing.bin'), signal, noFollow)).rejects.toMatchObject({
		code: 'ENOENT',
	});
	const source = await openNativeByteSource(join(dir, 'target.bin'), signal, noFollow);
	expect([...(await source.read(0, 2))]).toEqual([7, 8]);
	await source.close();
});
