import type { Stats } from 'node:fs';
import path from 'node:path';
import { toStatLocation } from '../base/paths';
import { FileSystemError } from '../FileSystemError';
import type { IFileStat, ReaddirOptions } from '../IFileSystem';
import { assertReaddirEntryLimit } from '../readdirLimit';
import { rejectUnsupportedFileSystemLimit } from '../resourceLimits';

type NodeFsPromises = typeof import('node:fs/promises');

export async function readNodeDirectory(options: {
	dir: string;
	fs: NodeFsPromises;
	maxEntries?: number;
	skipSymlinks: boolean;
	options: ReaddirOptions;
	readdir(dir: string, options: ReaddirOptions): Promise<IFileStat[]>;
	stripRoot?(path: string): string;
	throwIfAborted(): void;
}): Promise<IFileStat[]> {
	const { depth = 1, glob, hidden = true, kind, recursive } = options.options;
	if (options.maxEntries !== undefined) {
		if (glob || recursive || depth > 1 || kind) {
			rejectUnsupportedFileSystemLimit('readdir', 'maxEntries', options.maxEntries);
		}
		return readBoundedNodeDirectory(options, hidden);
	}

	const entries = await options.fs.readdir(options.dir, { withFileTypes: true });
	let results = await Promise.all(
		entries
			.filter((entry) => {
				if (!entry.isSymbolicLink()) return true;
				if (options.skipSymlinks) return false;
				throw symlinkError(path.join(options.dir, entry.name));
			})
			.filter((entry) => hidden || !entry.name.startsWith('.'))
			.filter((entry) => !kind || (kind === 'directory' ? entry.isDirectory() : entry.isFile()))
			.map(async (entry) => {
				options.throwIfAborted();
				const entryPath = path.join(options.dir, entry.name);
				return toNodeFileStat(entryPath, await options.fs.stat(entryPath), options.stripRoot);
			}),
	);

	if (recursive || depth > 1) {
		for (const subdir of results.filter((entry) => entry.kind === 'directory')) {
			options.throwIfAborted();
			const nextDepth = recursive ? Infinity : depth - 1;
			if (nextDepth > 0) {
				results = [...results, ...(await options.readdir(subdir.path, { ...options.options, depth: nextDepth }))];
			}
		}
	}
	if (glob) {
		const { default: micromatch } = await import('micromatch');
		const match = micromatch.matcher(glob);
		results = results.filter((entry) => match(entry.path));
	}
	return results;
}

async function readBoundedNodeDirectory(
	options: Parameters<typeof readNodeDirectory>[0],
	hidden: boolean,
): Promise<IFileStat[]> {
	const entries: IFileStat[] = [];
	let scanned = 0;
	const directory = await options.fs.opendir(options.dir);
	try {
		for await (const entry of directory) {
			options.throwIfAborted();
			// Hidden entries and skipped links still consume the scan budget.
			assertReaddirEntryLimit(++scanned, options.maxEntries, options.dir);
			const entryPath = path.join(options.dir, entry.name);
			if (entry.isSymbolicLink()) {
				if (options.skipSymlinks) continue;
				throw symlinkError(entryPath);
			}
			if (!hidden && entry.name.startsWith('.')) continue;
			const stat = await options.fs.stat(entryPath);
			entries.push(toNodeFileStat(entryPath, stat, options.stripRoot));
		}
	} finally {
		await directory.close().catch(() => undefined);
	}
	return entries;
}

export function toNodeFileStat(fullPath: string, stat: Stats, stripRoot?: (path: string) => string): IFileStat {
	const logicalPath = stripRoot ? stripRoot(fullPath) : fullPath;
	return {
		...(stripRoot ? toStatLocation(logicalPath) : { directory: path.dirname(fullPath), name: path.basename(fullPath) }),
		path: logicalPath,
		kind: stat.isDirectory() ? 'directory' : 'file',
		mtime: stat.mtimeMs,
		size: stat.size,
		meta: {},
	};
}

function symlinkError(filePath: string): FileSystemError {
	return new FileSystemError(`Symbolic links are not allowed: ${filePath}`, 'ELOOP');
}
