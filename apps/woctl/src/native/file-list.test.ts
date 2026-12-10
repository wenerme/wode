import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { listNativeFiles } from './file-list';

let dir: string;
let outside: string;
const options = { ext: ['.md', '.mdx'], skip: ['.git', 'node_modules', 'attachments'], maxFiles: 5000, maxDepth: 32 };
beforeEach(async () => {
	dir = await realpath(await mkdtemp(join(tmpdir(), 'woctl-list-')));
	outside = await realpath(await mkdtemp(join(tmpdir(), 'woctl-list-outside-')));
	await writeFile(join(outside, 'secret.md'), 'x');
});
afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await rm(outside, { recursive: true, force: true });
});

it('walks a folder for Markdown files, sorted, skipping links and the skipped folders', async () => {
	for (const folder of ['a/b', '.git', 'node_modules/x', 'attachments', 'c']) await mkdir(join(dir, folder), { recursive: true });
	for (const file of ['z.md', 'a/one.MD', 'a/b/two.mdx', 'a/b/skip.txt', '.git/x.md', 'node_modules/x/y.md', 'attachments/i.md'])
		await writeFile(join(dir, file), 'x');
	await symlink(outside, join(dir, 'c/linked'));
	await symlink(join(outside, 'secret.md'), join(dir, 'c/link.md'));
	expect(await listNativeFiles(dir, '.', options)).toEqual([
		join(dir, 'a/b/two.mdx'),
		join(dir, 'a/one.MD'),
		join(dir, 'z.md'),
	]);
	// A file the user names is answered as itself, whatever its name.
	expect(await listNativeFiles(dir, 'a/b/skip.txt', options)).toEqual([join(dir, 'a/b/skip.txt')]);
	await expect(listNativeFiles(dir, 'missing', options)).rejects.toThrow('Local path does not exist');
});

it('fails rather than truncate: too many files, or folders nested too deep', async () => {
	for (let index = 0; index < 4; index++) await writeFile(join(dir, `f${index}.md`), 'x');
	await expect(listNativeFiles(dir, '.', { ...options, maxFiles: 3 })).rejects.toThrow(
		'Local folder holds more than 3 matching files',
	);
	await mkdir(join(dir, 'd1/d2/d3'), { recursive: true });
	await expect(listNativeFiles(dir, '.', { ...options, maxDepth: 2 })).rejects.toThrow(
		'Local folder is nested deeper than 2 levels',
	);
	const controller = new AbortController();
	controller.abort(new Error('stopped'));
	await expect(listNativeFiles(dir, '.', { ...options, signal: controller.signal })).rejects.toThrow('stopped');
});
