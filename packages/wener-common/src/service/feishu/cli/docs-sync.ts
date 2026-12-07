import {
	type FeishuMarkdownFile,
	FeishuMarkdownError,
	feishuFrontmatterProblem,
	feishuMarkdownDigest,
	readFeishuMarkdown,
} from '@wener/client/feishu/docs/markdown';
import { type FeishuRef, isFeishuLink, parseFeishuRef } from '@wener/client/feishu/resolve';
import { CliUsageError } from '../../../cli/CliCommand';
import type { CliTable } from '../../../cli/render/CliTable';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuServiceError } from '../errors';
import { FEISHU_DOCX_PAGES_DEFAULT, FEISHU_DOCX_PAGES_MAX } from '../flows/docx';
import { FEISHU_DOCX_ID, type FeishuDocxLink, feishuDocxLinkOf } from '../flows/docx-sync';
import { feishuInteger } from './input';
import { feishuAssertBrand } from './ref';

/**
 * What `docs pull` (`docs-pull.ts`), `docs diff` (`docs-diff.ts`) and `docs push` (`docs-push.ts`) share: collecting local Markdown files and the
 * document each one names, compatible with the files wode-feishu-cli wrote (`feishu_doc_id`, `feishu_doc_url` with
 * a wiki URL first), the per-file result and its table, and the exit status of a batch.
 *
 * A pull records `feishu_doc_revision` and `feishu_doc_digest` (the body as pulled, digested losslessly) next to the
 * document keys, and never overwrites a body edited since: the next pull compares the local body's digest with it.
 * It also records `feishu_doc_format`, the Markdown format of the body (mentions and callouts a push can rebuild).
 */

/** Files collected under one folder, and nesting, at most; beyond is an error, never a partial pull. */
const FILES_MAX = 5000;
const DEPTH_MAX = 32;
const SKIP = ['.git', 'node_modules', 'attachments'];
const MARKDOWN = ['.md', '.mdx'];
/** Bytes read from one Markdown file. */
export const FEISHU_SYNC_FILE_BYTES = 4 * 1024 * 1024;
/** The frontmatter keys a sync reads or writes; they must each be written once, on one line. */
export const FEISHU_SYNC_KEYS = [
	'feishu_doc_id',
	'feishu_doc_url',
	'feishu_doc_revision',
	'feishu_doc_digest',
	'feishu_doc_format',
];
export const FEISHU_SYNC_COMMENTS = 'it was pulled with comments by wode-feishu-cli; keep using wode-feishu-cli for it';

/** One local file a command works on. */
export interface FeishuSyncEntry {
	/** Host path (resolved). */
	file: string;
	/** As the user spelled it: the source given, or the folder given and the path below it. */
	display: string;
	source: 'file' | 'url';
	raw?: string;
	parsed?: FeishuMarkdownFile;
	link?: FeishuDocxLink;
	/** The URL to record for a link source. */
	url?: string;
	/** A local reason the file cannot be worked on. */
	problem?: string;
}

export interface FeishuSyncResult {
	file: string;
	status: 'planned' | 'pulled' | 'unchanged' | 'skipped' | 'failed' | 'partial' | 'changed' | 'same';
	document?: string;
	revision?: number;
	baseRevision?: string;
	localModified?: boolean | 'unknown';
	reason?: string;
	images?: number;
	/** Staged image files left behind (a commit that did not finish, or a cleanup that could not remove them). */
	pending?: string[];
	/** Staged names of images already moved into place that could not be removed; the same files, only to delete. */
	leftover?: string[];
	diff?: string;
}

/** A source names a document when it is a link, or a bare token without path characters. */
function remoteSource(source: string): FeishuRef | undefined {
	if (isFeishuLink(source)) return parseFeishuRef(source);
	if (/[./\\]/u.test(source)) return undefined;
	const ref = parseFeishuRef(source);
	return ref.kind === 'docx' || ref.kind === 'wiki' || ref.kind === 'token' ? ref : undefined;
}

/**
 * The document a file's frontmatter names, as wode-feishu-cli read it: a wiki `feishu_doc_url` first, then
 * `feishu_doc_id`, then a docx `feishu_doc_url`. A URL of the other brand is refused for this file.
 */
export function feishuSyncFrontmatterLink(
	context: ServiceCliInputContext,
	parsed: FeishuMarkdownFile,
): FeishuDocxLink | string {
	const { feishu_doc_url: url, feishu_doc_id: id } = parsed.feishu;
	const ref = url ? parseFeishuRef(url) : undefined;
	if (ref?.kind === 'wiki') {
		feishuAssertBrand(context, ref.brand);
		return feishuDocxLinkOf(ref, url!) ?? 'feishu_doc_url is not a usable wiki link';
	}
	if (id) return FEISHU_DOCX_ID.test(id) ? { kind: 'docx', token: id } : 'feishu_doc_id is not a document ID';
	if (ref?.kind === 'docx') {
		feishuAssertBrand(context, ref.brand);
		return feishuDocxLinkOf(ref, url!) ?? 'feishu_doc_url is not a usable document link';
	}
	return url ? 'feishu_doc_url is not a Feishu docx or wiki link' : 'has no feishu_doc_id or feishu_doc_url';
}

/** A fixed reason for a failure of one file; upstream text never appears (service errors carry fixed messages). */
export function feishuSyncReason(error: unknown): string {
	if (
		error instanceof FeishuServiceError ||
		error instanceof ServiceCliInputError ||
		error instanceof CliUsageError ||
		error instanceof FeishuMarkdownError
	)
		return error.message;
	return 'the file could not be processed';
}

/** Host ports both commands need, checked by the host before any service access. */
export function feishuSyncPorts(context: ServiceCliInputContext) {
	const { listFiles, paths } = context;
	if (!listFiles || !paths) throw new ServiceCliInputError('Host does not support listing local files');
	return { listFiles, paths };
}

/** A folder as the user spelled it, then a path below it with `/` separators. */
const below = (folder: string, path: string) => (path ? `${folder.replace(/[\\/]+$/u, '')}/${path}` : folder);

/**
 * The files of all sources, in order: each local file is read and its frontmatter parsed now, before any remote
 * call. A folder contributes only files whose frontmatter has a document key; a file named directly always counts.
 */
export async function feishuSyncCollect(
	context: ServiceCliInputContext,
	sources: readonly string[],
	options: { out?: string; allowLinks: boolean },
): Promise<{ entries: FeishuSyncEntry[]; ignored: number }> {
	const { listFiles, paths } = feishuSyncPorts(context);
	const entries: FeishuSyncEntry[] = [];
	let ignored = 0;
	const remotes = sources.filter((source) => remoteSource(source) !== undefined).length;
	for (const [index, source] of sources.entries()) {
		const ref = remoteSource(source);
		if (ref) {
			if (!options.allowLinks)
				throw new ServiceCliInputError(
					`Source ${index + 1} is a link or ID; docs diff compares local files, pull it first`,
				);
			const out = options.out;
			if (out === undefined) throw new ServiceCliInputError('--out is required to pull a link or document ID');
			if (ref.kind === 'wiki' || ref.kind === 'docx') feishuAssertBrand(context, ref.brand);
			const link = feishuDocxLinkOf(ref, source.trim());
			if (!link) throw new ServiceCliInputError(`Source ${index + 1} must be a docx or wiki link or ID`);
			const name = `${link.kind === 'docx' ? link.token : ref.token}.md`;
			const single = remotes === 1 && /\.mdx?$/iu.test(out);
			const file = single ? paths.resolve(out) : paths.join(paths.resolve(out), name);
			const url =
				ref.host && ref.token ? `https://${ref.host}/${ref.kind === 'wiki' ? 'wiki' : 'docx'}/${ref.token}` : undefined;
			if (entries.some((entry) => entry.file === file))
				throw new ServiceCliInputError(`Source ${index + 1} pulls into a file another source already names`);
			entries.push({
				file,
				display: single ? out : below(out, name),
				source: 'url',
				link,
				...(url ? { url } : {}),
			});
			continue;
		}
		const named = paths.resolve(source);
		const files = await listFiles(source, { ext: MARKDOWN, skip: SKIP, maxFiles: FILES_MAX, maxDepth: DEPTH_MAX });
		for (const file of files) {
			// A file reached through two sources is worked on once, under its first spelling.
			if (entries.some((entry) => entry.file === file)) continue;
			if (entries.length >= FILES_MAX)
				throw new ServiceCliInputError(`More than ${FILES_MAX} Markdown files were given`);
			const display = file === named ? source : below(source, paths.relative(named, file));
			const entry: FeishuSyncEntry = { file, display, source: 'file' };
			try {
				entry.raw = await context.readText(`@${file}`, {
					label: 'Feishu Markdown file',
					maxBytes: FEISHU_SYNC_FILE_BYTES,
				});
				entry.parsed = readFeishuMarkdown(entry.raw);
				const keys = entry.parsed.keys;
				// Files in a folder without a document key are not part of the sync; a file named directly is.
				if (file !== named && !keys.feishu_doc_id && !keys.feishu_doc_url) {
					ignored++;
					continue;
				}
				const problem = feishuFrontmatterProblem(entry.parsed, FEISHU_SYNC_KEYS);
				const link = problem ?? feishuSyncFrontmatterLink(context, entry.parsed);
				if (typeof link === 'string') entry.problem = link;
				else entry.link = link;
			} catch (error) {
				entry.problem = feishuSyncReason(error);
			}
			entries.push(entry);
		}
	}
	return { entries, ignored };
}

/** Whether the body was edited since it was pulled: `unknown` for a file without a recorded digest. */
export async function feishuSyncModified(parsed: FeishuMarkdownFile): Promise<boolean | 'unknown'> {
	const recorded = parsed.feishu.feishu_doc_digest;
	if (recorded === undefined) return 'unknown';
	return (await feishuMarkdownDigest(parsed.body)) !== recorded;
}

export const feishuSyncSummary = (files: readonly FeishuSyncResult[]) => {
	const count = (status: FeishuSyncResult['status']) => files.filter((file) => file.status === status).length;
	return { failed: count('failed'), skipped: count('skipped'), partial: count('partial') };
};

export function feishuSyncTable(value: unknown): CliTable {
	const files = ((value as { files?: FeishuSyncResult[] })?.files ?? []) as FeishuSyncResult[];
	return {
		kind: 'list',
		headers: ['file', 'status', 'document', 'revision', 'baseRevision', 'localModified', 'reason'],
		rows: files.map((file) => [
			file.file,
			file.status,
			file.document,
			file.revision,
			file.baseRevision,
			file.localModified === undefined ? undefined : String(file.localModified),
			file.reason,
		]),
		emptyMessage: 'No Feishu Markdown files',
	};
}

/** Exit status 1 when any file failed, was skipped or only partly committed; the results are printed either way. */
export const feishuSyncExitCode = (value: unknown) => {
	const counts = (value ?? {}) as { failed?: number; skipped?: number; partial?: number };
	return (counts.failed ?? 0) + (counts.skipped ?? 0) + (counts.partial ?? 0) > 0 ? 1 : 0;
};

export const feishuSyncSources = (context: ServiceCliInputContext) => {
	const sources = context.args.map((value) => value.trim()).filter(Boolean);
	if (!sources.length) throw new ServiceCliInputError('Give at least one Markdown file, folder, link or document ID');
	if (sources.some((value) => /[\u0000-\u001f\u007f]/u.test(value)))
		throw new ServiceCliInputError('A source must not contain control characters');
	return sources;
};

export const feishuSyncMaxPages = (context: ServiceCliInputContext) =>
	feishuInteger(context.options, 'max-pages', 1, FEISHU_DOCX_PAGES_MAX) ?? FEISHU_DOCX_PAGES_DEFAULT;
export const feishuSyncMaxPagesOption = {
	name: 'max-pages',
	description: `Pages of 500 blocks to read per document, 1..${FEISHU_DOCX_PAGES_MAX} (default ${FEISHU_DOCX_PAGES_DEFAULT})`,
};
