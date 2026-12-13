import { lstat, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeTerminalImage, type TerminalMarkdownImage } from 'common/tui';
import type { MarkdownImageLoadOptions } from '../terminal-render';
import { openNativeByteSource } from './byte-source';

function inside(root: string, path: string): boolean {
	const rel = relative(root, path);
	return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** Refuse symlinks below the document root, including symlinked intermediate directories. */
async function resolveImagePath(root: string, relativePath: string): Promise<string | undefined> {
	if (!relativePath) return undefined;
	let path = root;
	const parts = relativePath.split(sep);
	for (const [index, part] of parts.entries()) {
		path = resolve(path, part);
		const entry = await lstat(path);
		if (entry.isSymbolicLink() || (index === parts.length - 1 ? !entry.isFile() : !entry.isDirectory()))
			return undefined;
	}
	return path;
}

const ControlChar = /[\u0000-\u001f\u007f-\u009f]/u;

function localPath(href: string): string | undefined {
	if (!href || ControlChar.test(href) || href.startsWith('//') || href.startsWith('\\\\')) return undefined;
	try {
		if (/^file:/iu.test(href)) {
			const url = new URL(href);
			if (url.host || url.search || url.hash) return undefined;
			const path = fileURLToPath(url);
			if (ControlChar.test(path)) return undefined;
			return path;
		}
		if (!isAbsolute(href) && /^[a-z][a-z0-9+.-]*:/iu.test(href)) return undefined;
		const path = decodeURIComponent(href);
		if (ControlChar.test(path) || path.startsWith('//') || path.startsWith('\\\\')) return undefined;
		return path;
	} catch {
		return undefined;
	}
}

/** References are local and confined to the document directory (or cwd for inline/stdin Markdown). */
export async function loadNativeMarkdownImage(
	href: string,
	options: MarkdownImageLoadOptions & { cwd: string },
): Promise<TerminalMarkdownImage | undefined> {
	const name = localPath(href);
	if (name === undefined) return undefined;
	const { signal } = options;
	signal.throwIfAborted();
	try {
		const base = options.source ? dirname(resolve(options.cwd, options.source)) : options.cwd;
		const candidate = resolve(base, name);
		const root = await realpath(base);
		// Accept lexical containment under either the document root or its realpath (e.g. /var vs /private/var on macOS).
		// Always walk components below root with resolveImagePath so no symlinks inside the document tree are followed.
		const rel = inside(base, candidate)
			? relative(base, candidate)
			: inside(root, candidate)
				? relative(root, candidate)
				: undefined;
		if (!rel) return undefined;
		const path = await resolveImagePath(root, rel);
		if (!path) return undefined;
		// The existing byte port uses nonblocking open, no-follow, regular-file check, and reads from one handle.
		const file = await openNativeByteSource(path, signal, { noFollow: true });
		let data: Uint8Array;
		try {
			if (file.size <= 0 || file.size > options.maxBytes) return undefined;
			const currentPath = await realpath(path);
			if (currentPath !== path || !inside(root, currentPath)) return undefined;
			data = await file.read(0, file.size, { signal });
			const current = await file.stat({ signal });
			if (data.byteLength !== file.size || current.size !== file.size || current.version !== file.version)
				return undefined;
		} finally {
			await file.close();
		}
		const info = describeTerminalImage(data, basename(candidate));
		if (!info) return undefined;
		if (info.widthPx * info.heightPx > 16_000_000 || !options.protocol) return info;
		if (options.protocol === 'kitty' && info.mimeType !== 'image/png') {
			const converted = await convertTerminalImageToPng(data, signal);
			if (!converted || converted.byteLength > options.maxBytes) return info;
			return { ...info, image: { data: converted, filename: info.filename } };
		}
		return { ...info, image: { data, filename: info.filename } };
	} catch {
		signal.throwIfAborted();
		return undefined;
	}
}

/** Reuse woctl's already-installed CanvasKit engine for decoded, bounded raster conversion to PNG. */
export async function convertTerminalImageToPng(
	data: Uint8Array,
	signal: AbortSignal,
): Promise<Uint8Array | undefined> {
	signal.throwIfAborted();
	const info = describeTerminalImage(data);
	if (!info || info.widthPx * info.heightPx > 16_000_000) return undefined;
	if (info.mimeType === 'image/png') return data;
	try {
		const { loadCanvasKit } = await import('common/pdf');
		const kit = await loadCanvasKit();
		signal.throwIfAborted();
		const image = kit.MakeImageFromEncoded(data);
		if (!image) return undefined;
		try {
			if (image.width() * image.height() > 16_000_000) return undefined;
			const png = image.encodeToBytes(kit.ImageFormat.PNG, 100);
			signal.throwIfAborted();
			return png ?? undefined;
		} finally {
			image.delete();
		}
	} catch {
		signal.throwIfAborted();
		return undefined;
	}
}
