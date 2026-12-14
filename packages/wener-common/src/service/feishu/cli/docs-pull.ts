import {
	FEISHU_MARKDOWN_FORMAT,
	feishuAttachmentLinks,
	feishuMarkdownDigest,
	hasFeishuCommentMarkup,
	updateFeishuMarkdown,
} from '@wener/client/feishu/docs/markdown';
import {
	type ServiceCliInputContext,
	type ServiceCliPaths,
	type ServiceCliWritePolicy,
	serviceCliMissing,
	serviceCliString,
} from '../../cli/ServiceCliDefinition';
import { CliUsageError } from '../../../cli/CliCommand';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import { feishuCommand } from './command';
import { type FeishuBinding, feishuBindCaller } from '../flows/bind';
import { feishuDocxState, feishuEachDocxImage, feishuReadDocxBlocks, feishuRenderDocxBlocks } from '../flows/docx';
import { feishuDocxOfLink } from '../flows/docx-sync';
import { feishuFoldPath, feishuLinkTo, feishuLocalPath, feishuWriteRefused } from './docs-render';
import {
	FEISHU_SYNC_COMMENTS,
	FEISHU_SYNC_FILE_BYTES,
	type FeishuSyncEntry,
	type FeishuSyncResult,
	feishuSyncCollect,
	feishuSyncExitCode,
	feishuSyncMaxPages,
	feishuSyncMaxPagesOption,
	feishuSyncModified,
	feishuSyncPorts,
	feishuSyncReason,
	feishuSyncSources,
	feishuSyncSummary,
	feishuSyncTable,
} from './docs-sync';

/**
 * `docs pull`: Feishu documents into the local Markdown files that name them (or a link or ID into `--out`). It
 * orchestrates its reads (a listing of local files, a wiki lookup, pages and images per file), so no fixed step list
 * fits. A file is changed as a whole or not at all: its body edited since its last pull, or an image beside it that
 * differs from Feishu, skips it unless `--force`. Images are staged beside their final names, the Markdown is written
 * next, and only then are the staged images moved into place; a failure before that leaves every original untouched.
 * An image that was missing is moved in only if still nothing is there; one that differed is replaced only under
 * `--force`, and only a regular file. A local image that cannot be compared (no permission, a folder, a link, even
 * one to identical content) fails the file.
 */

/** `--assets` for a pull: a folder relative to each Markdown file, plain segments only. */
const ASSETS_FOLDER =
	/^(?!\.{1,2}(?:\/|$))[A-Za-z0-9_ -][A-Za-z0-9._ -]*(?:\/(?!\.{1,2}(?:\/|$))[A-Za-z0-9_ -][A-Za-z0-9._ -]*)*$/u;
const COMMENTS = `${FEISHU_SYNC_COMMENTS}, or pass --no-comments to drop the comment reference (the comment sidecar is left as is)`;
/** Cleanup and commit steps get their own bounded time, so a cancelled command still removes or moves its files. */
const SETTLE_MS = 30_000;
const settle = () => AbortSignal.timeout(SETTLE_MS);
/** Local images are compared in slices of this size, never read whole. */
const SLICE = 1024 * 1024;

/**
 * Whether the local file at `path` holds exactly `data`, read in slices through the host's ranged port; `undefined`
 * only when the host reports nothing there (`ENOENT`). The entry is opened without following a link, so a link (one
 * that resolves or not), a folder, or a file that cannot be read fails the file before the Markdown or any final
 * image is written: it is never compared through, nor taken for a missing one.
 */
async function sameAsLocal(context: ServiceCliInputContext, path: string, name: string, data: Uint8Array) {
	let source: Awaited<ReturnType<NonNullable<ServiceCliInputContext['openBytes']>>>;
	try {
		source = await context.openBytes!(`@${path}`, { label: 'Feishu image', noFollow: true });
	} catch (error) {
		if (serviceCliMissing(error)) return undefined;
		const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
		const why = error instanceof CliUsageError ? error.message : typeof code === 'string' ? code : 'cannot be opened';
		throw new ServiceCliInputError(`Cannot compare existing image ${name} (${why}); nothing was written`);
	}
	try {
		if (source.size !== data.byteLength) return false;
		for (let offset = 0; offset < data.byteLength; offset += SLICE) {
			const length = Math.min(SLICE, data.byteLength - offset);
			const slice = await source.read(offset, length);
			if (slice.byteLength !== length) return false;
			for (let index = 0; index < length; index++) if (slice[index] !== data[offset + index]) return false;
		}
		return true;
	} finally {
		await source.close();
	}
}

/** An image staged beside its final name, waiting for the Markdown to be written. */
interface Staged {
	temp: string;
	final: string;
	/** `refuse` where nothing was there when compared (an entry created since fails the move), `replace` under --force. */
	existing: ServiceCliWritePolicy;
}

/**
 * Remove the staged files that are still there, each with its own bounded time (a cancelled command still cleans
 * up). Answers the ones that could not be removed.
 */
async function discard(context: ServiceCliInputContext, staged: readonly Staged[]): Promise<string[]> {
	const left: string[] = [];
	for (const { temp } of staged) {
		try {
			await context.removeFile!(temp, { signal: settle() });
		} catch {
			left.push(temp);
		}
	}
	return left;
}

/**
 * A cancelled pull whose staged files could not all be removed: it still stops the command, and carries both the
 * cancellation and the files left behind.
 */
export class FeishuPullCancelledError extends ServiceCliInputError {
	override name = 'FeishuPullCancelledError';
	constructor(
		readonly reason: unknown,
		readonly pending: readonly string[],
	) {
		super(
			`${reason instanceof Error ? reason.message : 'The command was cancelled'}; cancelled with ${pending.length} staged image file(s) left that could not be removed: ${pending.join(', ')}`,
			{ cause: reason },
		);
	}
}

/**
 * A failure after staging: the cause, plus the staged files that could not be removed (never hiding the cause). A
 * cancellation stays a cancellation, or becomes a {@link FeishuPullCancelledError} when files were left.
 */
function stagedFailure(error: unknown, left: readonly string[], signal?: AbortSignal): unknown {
	if (signal?.aborted) return left.length ? new FeishuPullCancelledError(signal.reason, left) : signal.reason;
	if (!left.length) return error;
	return new ServiceCliInputError(
		`${feishuSyncReason(error)}; ${left.length} staged image file(s) could not be removed: ${left.join(', ')}`,
	);
}

interface PullRun {
	/** Marks this run's staged files, so their names cannot be predicted or collide with another run. */
	stage: string;
	assets?: string;
	force: boolean;
	noComments: boolean;
	limit: number;
	label: string;
	binding: FeishuBinding;
	signal?: AbortSignal;
}

/** Pull one entry; every outcome is a result, only a cancellation escapes. */
async function pullOne(
	client: IFeishuService,
	context: ServiceCliInputContext,
	paths: ServiceCliPaths,
	entry: FeishuSyncEntry,
	run: PullRun,
): Promise<FeishuSyncResult> {
	const { stage, assets, force, noComments, limit, label, binding, signal } = run;
	const result: FeishuSyncResult = { file: entry.display, status: 'failed' };
	if (entry.problem || !entry.link) return { ...result, reason: entry.problem ?? 'has no document' };
	const parsed = entry.parsed;
	if (parsed && hasFeishuCommentMarkup(parsed) && !noComments) return { ...result, reason: COMMENTS };
	const modified = parsed ? await feishuSyncModified(parsed) : undefined;
	if (modified !== undefined) result.localModified = modified;
	if (parsed?.feishu.feishu_doc_revision !== undefined) result.baseRevision = parsed.feishu.feishu_doc_revision;
	if (modified === true && !force)
		return {
			...result,
			status: 'skipped',
			reason: 'the body was edited since it was pulled; pass --force to replace it',
		};
	try {
		// Real paths, resolved once for this file: the Markdown file (its name never followed) and the image folder.
		const real = await paths.file(entry.file);
		const documentId = await feishuDocxOfLink(client, entry.link, binding, signal);
		result.document = documentId;
		const { revision } = await feishuDocxState(client, documentId, binding, signal);
		result.revision = revision;
		// Up to date: the same revision, the body unedited and written in the current format (an older one is rendered
		// again, which only rewrites a body nobody edited).
		if (
			!assets &&
			!force &&
			modified === false &&
			parsed?.feishu.feishu_doc_revision === String(revision) &&
			parsed.feishu.feishu_doc_format === FEISHU_MARKDOWN_FORMAT
		)
			return { ...result, status: 'unchanged' };
		const { blocks } = await feishuReadDocxBlocks(
			client,
			{ documentId, revisionId: revision, limit, label, hint: 'raise --max-pages' },
			binding,
			signal,
		);
		const links = new Map(parsed ? feishuAttachmentLinks(parsed.body) : []);
		// Images are staged one at a time beside their final names (new files only, named with this run's marker);
		// nothing final is touched until the Markdown is written.
		const staged: Staged[] = [];
		let conflicts = 0;
		const abandon = async (error: unknown): Promise<never> => {
			throw stagedFailure(error, await discard(context, staged), signal);
		};
		if (assets) {
			const base = paths.dirname(entry.file);
			const linkFolder = paths.join(base, assets);
			let folder: string;
			try {
				folder = await paths.directory(linkFolder);
			} catch (error) {
				throw feishuWriteRefused(error, `--assets folder ${assets}`);
			}
			const reserved = feishuFoldPath(real);
			try {
				const fetched = await feishuEachDocxImage(
					client,
					blocks,
					{ label, option: '--assets', binding, signal, done: () => 'nothing was written for this file' },
					async (image) => {
						const final = paths.join(folder, image.name);
						if (feishuFoldPath(final) === reserved)
							throw new ServiceCliInputError(
								`The Markdown file is the path of image ${image.name}; choose another --assets folder`,
							);
						links.set(image.token, feishuLinkTo(paths, base, paths.join(linkFolder, image.name)));
						const same = await sameAsLocal(context, final, image.name, image.data);
						if (same === true) return;
						if (same === false) conflicts++;
						// Once a conflict stops this file, the rest are only compared, to report how many differ.
						if (conflicts && !force) return;
						const temp = paths.join(folder, `.${image.name}.${stage}.tmp`);
						try {
							await context.writeBytes!(temp, image.data, { signal, existing: 'refuse' });
						} catch (error) {
							signal?.throwIfAborted();
							throw feishuWriteRefused(error, `staged image ${image.name}`);
						}
						staged.push({ temp, final, existing: same === undefined ? 'refuse' : 'replace' });
					},
				);
				result.images = fetched.count;
			} catch (error) {
				await abandon(error);
			}
			if (conflicts && !force) {
				const left = await discard(context, staged);
				return {
					...result,
					status: 'skipped',
					reason: `${conflicts} image(s) in ${assets} differ from Feishu; nothing was written, pass --force to replace them`,
					...(left.length ? { pending: left } : {}),
				};
			}
		}
		try {
			const markdown = await feishuRenderDocxBlocks(blocks, links);
			const keys = {
				feishu_doc_id: documentId,
				...(entry.url && !parsed?.feishu.feishu_doc_url ? { feishu_doc_url: entry.url } : {}),
				feishu_doc_revision: String(revision),
				feishu_doc_digest: await feishuMarkdownDigest(markdown),
				feishu_doc_format: FEISHU_MARKDOWN_FORMAT,
				...(noComments ? { feishu_comments: undefined } : {}),
			};
			const next = updateFeishuMarkdown(entry.raw ?? '', keys, markdown);
			if (entry.raw !== undefined && next === entry.raw && !staged.length) return { ...result, status: 'unchanged' };
			if (next !== entry.raw) {
				if (entry.raw !== undefined) {
					// The file must still be what was checked: an edit made during the pull is never overwritten.
					const again = await context.readText(`@${entry.file}`, {
						label: 'Feishu Markdown file',
						maxBytes: FEISHU_SYNC_FILE_BYTES,
					});
					if (again !== entry.raw)
						throw new ServiceCliInputError('the file changed while it was pulled; nothing was written');
				}
				// The last point a cancellation stops the pull: past it, the commit runs to the end.
				signal?.throwIfAborted();
				const existing = entry.raw !== undefined || force ? 'replace' : 'refuse';
				try {
					await context.writeBytes!(real, new TextEncoder().encode(next), { existing, signal: settle() });
				} catch (error) {
					throw feishuWriteRefused(
						error,
						'the Markdown file',
						existing === 'refuse' ? '; pull it by its path, or pass --force to replace it' : '',
					);
				}
			}
		} catch (error) {
			await abandon(error);
		}
		// Commit: each staged image is moved over its final name, atomically, with its own bounded time. A move that
		// failed leaves the image out of place (pending); one whose staged name stayed behind is done (leftover).
		const pending: string[] = [];
		const leftover: string[] = [];
		for (const { temp, final, existing } of staged) {
			try {
				const moved = await context.renameFile!(temp, final, { existing, signal: settle() });
				if (moved.sourceLeft) leftover.push(temp);
			} catch {
				pending.push(temp);
			}
		}
		if (pending.length || leftover.length) {
			const notes = [
				...(pending.length
					? [
							`${pending.length} of ${staged.length} image(s) were not moved into place; their staged files are listed in pending`,
						]
					: []),
				...(leftover.length
					? [
							`${leftover.length} image(s) were moved into place but their staged names could not be removed; ` +
								'the files listed in leftover only need deleting',
						]
					: []),
			];
			return {
				...result,
				status: 'partial',
				reason: `the Markdown was updated, but ${notes.join('; and ')}`,
				...(pending.length ? { pending } : {}),
				...(leftover.length ? { leftover } : {}),
			};
		}
		return { ...result, status: 'pulled' };
	} catch (error) {
		if (error instanceof FeishuPullCancelledError) throw error;
		signal?.throwIfAborted();
		return { ...result, status: 'failed', reason: feishuSyncReason(error) };
	}
}

export const feishuDocsPullCommand = feishuCommand(
	['getDocxDocument', 'listDocxBlocks', 'downloadDriveMedia', 'resolveRef'],
	{
		group: 'docs',
		name: 'pull',
		arguments: '<file|folder|link>...',
		description:
			'Pull Feishu documents into local Markdown files named by their frontmatter (feishu_doc_id or feishu_doc_url, ' +
			'as wode-feishu-cli writes), or a link or ID into --out; a body edited since its last pull, or an image that ' +
			'differs, is skipped unless --force; --dry-run only reads the local files and lists the plan',
		examples: [
			{ command: 'woctl feishu docs pull ./notes --assets attachments' },
			{ command: 'woctl feishu docs pull https://acme.feishu.cn/wiki/wikcnXXXX --out notes/plan.md' },
			{ command: 'woctl feishu docs pull ./notes --dry-run --json' },
		],
		options: [
			{ name: 'out', description: 'File (one link or ID ending in .md) or folder for links and IDs' },
			{
				name: 'assets',
				description:
					'Download images into this folder, relative to each Markdown file (attachments matches wode-feishu-cli); ' +
					'an existing image that differs skips the file unless --force; without it, image links in the file are kept',
			},
			{
				name: 'force',
				type: 'boolean',
				description: 'Replace a body edited since its last pull, images that differ, or an existing --out file',
			},
			{
				// Given as --no-comments, the parser's negation of a boolean option.
				name: 'comments',
				type: 'boolean',
				description:
					'With --no-comments, pull a wode-feishu-cli comment-aware file anyway, dropping its feishu_comments reference',
			},
			feishuSyncMaxPagesOption,
			{
				name: 'dry-run',
				type: 'boolean',
				description: 'Only read the local files and list what would be pulled; nothing remote is read',
			},
		],
		requires: [
			{ ports: ['listFiles', 'paths', 'writeBytes'], writePolicies: ['refuse', 'replace'] },
			{ when: ['assets'], ports: ['openBytes', 'removeFile', 'renameFile'] },
		],
		localOptions: ['dry-run'],
		exitCode: feishuSyncExitCode,
		table: feishuSyncTable,
		select: (context) =>
			context.options.assets === undefined
				? ['getDocxDocument', 'listDocxBlocks', 'resolveRef']
				: ['getDocxDocument', 'listDocxBlocks', 'downloadDriveMedia', 'resolveRef'],
		async orchestrate(context, { label, dryRun }) {
			const sources = feishuSyncSources(context);
			const out = feishuLocalPath(serviceCliString(context.options, 'out'), 'out');
			const assets = serviceCliString(context.options, 'assets');
			if (assets !== undefined && !ASSETS_FOLDER.test(assets))
				throw new ServiceCliInputError('--assets must be a folder relative to the Markdown files, such as attachments');
			const force = context.options.force === true;
			const noComments = context.options.comments === false;
			const limit = feishuSyncMaxPages(context);
			const { paths } = feishuSyncPorts(context);
			if (!context.writeBytes) throw new ServiceCliInputError('Host does not support file output');
			if (assets !== undefined && (!context.openBytes || !context.removeFile || !context.renameFile))
				throw new ServiceCliInputError('Host does not support staging image files for --assets');
			const { entries, ignored } = await feishuSyncCollect(context, sources, {
				allowLinks: true,
				...(out === undefined ? {} : { out }),
			});
			const plan = async () => {
				const files: FeishuSyncResult[] = [];
				for (const entry of entries) {
					const base: FeishuSyncResult = { file: entry.display, status: 'planned' };
					if (entry.problem || !entry.link) files.push({ ...base, status: 'failed', reason: entry.problem });
					else if (entry.parsed && hasFeishuCommentMarkup(entry.parsed) && !noComments)
						files.push({ ...base, status: 'failed', reason: COMMENTS });
					else {
						const modified = entry.parsed ? await feishuSyncModified(entry.parsed) : undefined;
						files.push({
							...base,
							...(modified === undefined ? {} : { localModified: modified }),
							...(modified === true && !force
								? { status: 'skipped' as const, reason: 'the body was edited since it was pulled' }
								: {}),
						});
					}
				}
				const links = entries.filter((entry) => entry.source === 'url').length;
				return {
					dryRun: true,
					sources: { files: entries.length - links, links },
					ignored,
					files,
					...feishuSyncSummary(files),
				};
			};
			const invoke = async (client: IFeishuService, { signal }: { signal?: AbortSignal }) => {
				const binding = await feishuBindCaller(client, { signal });
				const files: FeishuSyncResult[] = [];
				const stage = globalThis.crypto.randomUUID();
				const run = { stage, assets, force, noComments, limit, label, binding, signal };
				for (const [index, entry] of entries.entries()) {
					signal?.throwIfAborted();
					files.push(await pullOne(client, context, paths, entry, run));
					context.progress?.(`Feishu ${label}: ${index + 1} of ${entries.length} file(s)`);
				}
				const count = (status: FeishuSyncResult['status']) => files.filter((file) => file.status === status).length;
				return { files, ignored, pulled: count('pulled'), unchanged: count('unchanged'), ...feishuSyncSummary(files) };
			};
			return dryRun ? Object.assign(async () => plan(), { local: plan }) : invoke;
		},
	},
);
