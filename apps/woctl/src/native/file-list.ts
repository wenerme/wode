import { readdir, stat } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { CliUsageError } from '@wener/common/cli';
import type { ServiceCliListFilesOptions } from '@wener/common/service/cli';

/**
 * List files for a command. A file the user names is answered as itself (a link the user named is followed, once).
 * A folder is walked depth first: links inside it are never followed, names in `skip` are never entered, and only
 * regular files with one of `ext` are collected. More than `maxFiles` matches, or folders nested deeper than
 * `maxDepth`, fail the whole listing; nothing is truncated.
 */
export async function listNativeFiles(cwd: string, path: string, options: ServiceCliListFilesOptions): Promise<string[]> {
	const { ext, skip, maxFiles, maxDepth, signal } = options;
	signal?.throwIfAborted();
	const root = resolve(cwd, path);
	const info = await stat(root).catch((error: { code?: string }) => {
		if (error.code === 'ENOENT') throw new CliUsageError('Local path does not exist');
		throw error;
	});
	if (info.isFile()) return [root];
	if (!info.isDirectory()) throw new CliUsageError('Local path is not a file or folder');
	const wanted = new Set(ext.map((value) => value.toLowerCase()));
	const skipped = new Set(skip);
	const found: string[] = [];
	const visit = async (folder: string, depth: number): Promise<void> => {
		if (depth > maxDepth) throw new CliUsageError(`Local folder is nested deeper than ${maxDepth} levels`);
		const entries = await readdir(folder, { withFileTypes: true });
		entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
		for (const entry of entries) {
			signal?.throwIfAborted();
			if (entry.isSymbolicLink() || skipped.has(entry.name)) continue;
			const full = join(folder, entry.name);
			if (entry.isDirectory()) await visit(full, depth + 1);
			else if (entry.isFile() && wanted.has(extname(entry.name).toLowerCase())) {
				found.push(full);
				if (found.length > maxFiles) throw new CliUsageError(`Local folder holds more than ${maxFiles} matching files`);
			}
		}
	};
	await visit(root, 0);
	return found.sort();
}
