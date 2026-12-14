import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describeTerminalImage } from 'common/tui';
import { expect, it } from 'vitest';
import { convertTerminalImageToPng, loadNativeMarkdownImage } from './terminal-image';

const png = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
	'base64',
);
const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

it('resolves against the document folder, with bounded regular file access and no remote or outside-root reads', async () => {
	const directory = await mkdtemp(join(tmpdir(), 'woctl-terminal-image-'));
	try {
		const docs = join(directory, 'docs');
		await mkdir(join(docs, 'assets'), { recursive: true });
		const file = join(docs, 'assets', 'a b.png');
		await writeFile(file, png);
		await writeFile(join(directory, 'outside.png'), png);
		await symlink(join(directory, 'outside.png'), join(docs, 'link.png'));
		await symlink(directory, join(docs, 'elsewhere'));
		const options = {
			cwd: directory,
			source: 'docs/report.md',
			maxBytes: 1024,
			protocol: 'kitty' as const,
			signal: new AbortController().signal,
		};
		const value = await loadNativeMarkdownImage('assets/a%20b.png', options);
		expect(value).toMatchObject({ filename: 'a b.png', mimeType: 'image/png', widthPx: 1, heightPx: 1 });
		expect([...value!.image!.data]).toEqual([...png]);
		expect(await loadNativeMarkdownImage(pathToFileURL(file).href, options)).toMatchObject({ filename: 'a b.png' });
		const meta = await loadNativeMarkdownImage('assets/a%20b.png', { ...options, protocol: null });
		expect(meta?.image).toBeUndefined();
		expect(meta?.widthPx).toBe(1);
		for (const href of [
			'../outside.png',
			'%2e%2e/outside.png',
			'link.png',
			'elsewhere/outside.png',
			'https://example.test/logo.png',
			'//example.test/a.png',
			'data:image/png;base64,AA',
			'assets',
			'missing.png',
			`${pathToFileURL(join(docs, 'assets')).href}/a%0ab.png`,
			`${pathToFileURL(join(docs, 'assets')).href}/a%00b.png`,
			`${pathToFileURL(join(docs, 'assets')).href}/a%1bb.png`,
		]) {
			expect(await loadNativeMarkdownImage(href, options), href).toBeUndefined();
		}
		// Realpath mismatch (e.g. /var vs /private/var on macOS): symlinked document root + file: URL of realpath.
		const docsAlias = join(directory, 'docs-alias');
		await symlink(docs, docsAlias);
		const aliasOptions = { ...options, source: 'docs-alias/report.md' };
		const realFile = await realpath(file);
		const realDocs = await realpath(docs);
		expect(await loadNativeMarkdownImage(pathToFileURL(realFile).href, aliasOptions)).toMatchObject({
			filename: 'a b.png',
		});
		expect(await loadNativeMarkdownImage(pathToFileURL(join(realDocs, 'link.png')).href, aliasOptions)).toBeUndefined();
		expect(
			await loadNativeMarkdownImage(pathToFileURL(join(await realpath(directory), 'outside.png')).href, aliasOptions),
		).toBeUndefined();
		expect(await loadNativeMarkdownImage('assets/a%20b.png', { ...options, maxBytes: png.length - 1 })).toBeUndefined();
		await expect(
			loadNativeMarkdownImage('assets/a%20b.png', { ...options, signal: AbortSignal.abort(new Error('cancelled')) }),
		).rejects.toThrow('cancelled');
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
});

it('converts a valid non-PNG raster for Kitty using the existing decoder', async () => {
	const signal = new AbortController().signal;
	const converted = await convertTerminalImageToPng(gif, signal);
	if (!converted) throw new Error('GIF conversion unavailable');
	// Verify the returned bytes not the source header; the byte representation really changed.
	expect(describeTerminalImage(converted)).toEqual({ mimeType: 'image/png', widthPx: 1, heightPx: 1 });
	expect(await convertTerminalImageToPng(png, signal)).toBe(png);
	expect(await convertTerminalImageToPng(new Uint8Array([1, 2, 3]), signal)).toBeUndefined();
});
