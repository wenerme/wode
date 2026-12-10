import {
	FEISHU_MARKDOWN_FORMAT,
	feishuFrontmatterProblem,
	feishuMarkdownDigest,
	hasFeishuCommentMarkup,
	readFeishuMarkdown,
	rewriteFeishuMarkdownLinks,
} from '@wener/client/feishu/docs/markdown';
import { isFeishuLink, parseFeishuRef } from '@wener/client/feishu/resolve';
import { CliUsageError } from '../../../cli/CliCommand';
import type { CliTable } from '../../../cli/render/CliTable';
import { type ServiceCliInputContext, type ServiceCliPaths, serviceCliMissing } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuDocxMarkdown } from '../content';
import { FeishuCliCommand } from '../IFeishuService';
import { FEISHU_DOCX_MARKDOWN_MAX } from '../schema/docs';
import { feishuAsRecord } from '../flows/bind';
import { FEISHU_PLACEHOLDER_DOCUMENT, feishuCheckExtendedMarkdown, feishuDocxSurface } from '../flows/blocks';
import { FEISHU_DOCX_ID, FEISHU_DOCX_PUSH_TOOLS, feishuPushDocxPlan } from '../flows/docx-sync';
import type { FeishuImageFile } from '../flows/images';
import type { FeishuPlan, FeishuPlanDone } from '../flows/plan';
import { feishuCommand } from './command';
import { feishuLocalImages } from './docs-images';
import {
	FEISHU_SYNC_COMMENTS,
	FEISHU_SYNC_FILE_BYTES,
	FEISHU_SYNC_KEYS,
	feishuSyncFrontmatterLink,
	feishuSyncMaxPages,
	feishuSyncMaxPagesOption,
} from './docs-sync';

/**
 * `docs push <file>`: one local Markdown file into the Feishu document its frontmatter names, replacing the
 * document's content (the overwrite of `docs write`: the new blocks are written first, the old ones deleted last). It
 * is the flow layer's push plan (`flows/docx-sync.ts`: the revision check, the block checks, the overwrite), so every
 * read and write is gated, bound to one account and reported step by step; the file, its frontmatter, links and the
 * reported baseline stay here.
 *
 * A push needs the baseline a pull records (`feishu_doc_revision`, `feishu_doc_digest`). A body still equal to it
 * writes nothing; a document no longer at the baseline revision, or a wiki link now leading to another document, is a
 * conflict. Before anything is written, the document's blocks at that revision are checked: an incomplete block tree
 * or a block a Markdown conversion cannot rebuild stops the push, and so do inline content it cannot rebuild and
 * comment anchors in what would be deleted, unless `--drop-unsupported-elements` and `--drop-comment-anchors`.
 * User mentions and callouts count as rebuildable only from a file pulled in the current Markdown format
 * (`feishu_doc_format`, see `@wener/client/feishu/docs/markdown` `extensions.ts`), which writes them so a write
 * rebuilds them; the write marks them before the conversion and rebuilds them before anything is written. A file in an
 * older format is sent without reading them: its `[@ou_…]` and `[!callout …]` stay text (`formatNote` says so).
 * Once every write is confirmed, report the new baseline rather than replacing a file the editor may have saved.
 */

/** Linked local Markdown files read for their frontmatter, and how much of each is read. */
const LINKED_MAX = 200;
const LINKED_HEAD = 64 * 1024;
const REVISION = /^\d{1,15}$/u;
/** A link target a Markdown link can hold as written. */
const LINK_URL = /^https:\/\/[^\s()<>"'`\\]+$/u;
/** Links are the user's own: resolved as written, they may name files anywhere, and their documents' URLs are sent. */
const LINKS_NOTE =
	'relative links are resolved from the file as written (following links on the way) and may name files outside ' +
	'its folder; the documents those files record are linked in what is sent';
/**
 * Said with every real or planned push: Feishu itself guards nothing. On a real tenant (2026-11-28) a block write at a
 * stale `document_revision_id` (and at one past the latest) was accepted and merged into the latest revision.
 */
const REVISION_NOTE =
	'Feishu does not refuse a write at a stale revision (it merges it into the latest), so the push checks the ' +
	'revision itself before writing and again before deleting; an edit made between a check and the write after it ' +
	'is not detected';

export interface FeishuPushResult {
	file: string;
	status: 'planned' | 'unchanged' | 'pushed' | 'partial';
	document?: string;
	/** The revision the file was pulled at. */
	baseRevision: string;
	/** The document's revision now: after the push, the one the last write returned. */
	revision?: number;
	localModified: boolean;
	/** Batches written (or, in a plan, estimated). */
	batches?: number;
	/** Top-level blocks the push replaced. */
	replaced?: number;
	/** Blocks with comment anchors that were deleted under `--drop-comment-anchors`. */
	droppedCommentAnchors?: number;
	/**
	 * Inline content Markdown cannot rebuild, replaced under `--drop-unsupported-elements`: the blocks that held it and
	 * how many of each kind (`mention_user`, `underline` …), as the refusal counts them.
	 */
	droppedElements?: { blocks: number; kinds: Record<string, number> };
	/** What was dropped, in the words of the refusals it overrode (the table shows it). */
	dropped?: string;
	/**
	 * Relative links to local Markdown files rewritten to their documents, or kept (no document recorded), with how
	 * they were resolved.
	 */
	links?: { rewritten: number; kept: number; note: string };
	/** Push does not edit the source file. */
	baseline?: 'not-updated';
	/** The digest to record for the local body used in the push. */
	digest?: string;
	reason?: string;
	note?: string;
	/**
	 * Said when a file pulled in an older format (without `feishu_doc_format: "2"`) holds mention or callout syntax: it
	 * was sent as text, and pulling the document again makes mentions and callouts round-trip.
	 */
	formatNote?: string;
}

/** Read the source snapshot whole within the sync bound and never through a link. */
async function readFile(context: ServiceCliInputContext, path: string): Promise<string> {
	let source: Awaited<ReturnType<NonNullable<ServiceCliInputContext['openBytes']>>>;
	try {
		source = await context.openBytes!(`@${path}`, { label: 'Feishu Markdown file', noFollow: true });
	} catch (error) {
		if (serviceCliMissing(error)) throw new ServiceCliInputError('The Markdown file does not exist');
		throw new ServiceCliInputError(
			`Cannot read the Markdown file${error instanceof CliUsageError ? `: ${error.message}` : ''}`,
		);
	}
	try {
		if (source.size > FEISHU_SYNC_FILE_BYTES) throw new ServiceCliInputError('The Markdown file is larger than 4 MiB');
		const data = await source.read(0, source.size);
		if (data.byteLength !== source.size) throw new ServiceCliInputError('The Markdown file changed while it was read');
		try {
			return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
		} catch {
			throw new ServiceCliInputError('The Markdown file is not valid UTF-8');
		}
	} finally {
		await source.close();
	}
}

/**
 * The document a linked local Markdown file records, from the start of the file only: its `feishu_doc_url` (a docx
 * or wiki link), else a docx link built from its `feishu_doc_id` on `base`, as wode-feishu-cli did. A file that is
 * missing or cannot be read, or records neither, gives `undefined`.
 */
async function linkedUrl(context: ServiceCliInputContext, path: string, base: string): Promise<string | undefined> {
	let source: Awaited<ReturnType<NonNullable<ServiceCliInputContext['openBytes']>>>;
	try {
		source = await context.openBytes!(`@${path}`, { label: 'Feishu Markdown file' });
	} catch {
		return undefined;
	}
	try {
		const head = await source.read(0, Math.min(source.size, LINKED_HEAD));
		const { feishu } = readFeishuMarkdown(new TextDecoder().decode(head));
		const url = feishu.feishu_doc_url;
		if (url && LINK_URL.test(url) && isFeishuLink(url)) {
			const ref = parseFeishuRef(url);
			if (ref.supported && ref.token && (ref.kind === 'docx' || ref.kind === 'wiki')) return url;
		}
		const id = feishu.feishu_doc_id;
		return id && FEISHU_DOCX_ID.test(id) ? `${base}/docx/${id}` : undefined;
	} catch {
		return undefined;
	} finally {
		await source.close().catch(() => undefined);
	}
}

/**
 * Relative links to local Markdown files, rewritten to the documents those files record. Images, anchors, absolute
 * paths, external links and code are never touched; a link to a file that records no document stays as written.
 */
async function rewriteLinks(
	context: ServiceCliInputContext,
	paths: ServiceCliPaths,
	file: string,
	body: string,
): Promise<{ text: string; links: { rewritten: number; kept: number; note: string } }> {
	const wanted = new Set<string>();
	rewriteFeishuMarkdownLinks(body, (path) => {
		if (/\.mdx?$/iu.test(path)) wanted.add(path);
		return undefined;
	});
	if (wanted.size > LINKED_MAX)
		throw new ServiceCliInputError(`The file links to more than ${LINKED_MAX} local Markdown files`);
	const base = context.serviceConfig?.domain === 'lark' ? 'https://larksuite.com' : 'https://feishu.cn';
	const urls = new Map<string, string | undefined>();
	for (const path of wanted) urls.set(path, await linkedUrl(context, paths.join(paths.dirname(file), path), base));
	const links = { rewritten: 0, kept: 0, note: LINKS_NOTE };
	const text = rewriteFeishuMarkdownLinks(body, (path) => {
		if (!urls.has(path)) return undefined;
		const url = urls.get(path);
		if (url) links.rewritten++;
		else links.kept++;
		return url;
	});
	return { text, links };
}

/** Said with a push of such a file whose body holds mention or callout syntax. */
const OLDER_SYNTAX =
	'The file was pulled in an older format (without feishu_doc_format: "2"), so any [@ou_...] and [!callout ...] in ' +
	'it were sent as text; pull the document again to push mentions and callouts';

const pushTable = (value: unknown): CliTable => {
	const result = feishuAsRecord(value) as Partial<FeishuPushResult>;
	return {
		kind: 'list',
		headers: ['file', 'status', 'document', 'baseRevision', 'revision', 'dropped', 'reason'],
		rows: [
			[
				result.file,
				result.status,
				result.document,
				result.baseRevision,
				result.revision,
				result.dropped,
				result.reason,
			],
		],
	};
};

export const feishuDocsPushCommand = feishuCommand(FEISHU_DOCX_PUSH_TOOLS, {
	group: 'docs',
	name: 'push',
	argument: 'file',
	description:
		'Replace the Feishu document a pulled Markdown file names with its body (new blocks are written before the old ' +
		'ones are deleted), then report the new baseline without changing the file; a body unchanged since its pull writes nothing, a ' +
		'document changed since is a conflict, and blocks Markdown cannot rebuild, inline content it cannot rebuild ' +
		'(unless --drop-unsupported-elements) or comment anchors (unless --drop-comment-anchors) stop it before any ' +
		'write; relative links to local Markdown files are resolved as written; mentions and callouts come back from a file ' +
		'pulled in the current format (feishu_doc_format); --dry-run only plans from the local file (docs diff compares ' +
		'with Feishu)',
	examples: [
		{ command: 'woctl feishu docs push notes/plan.md --dry-run --json' },
		{ command: 'woctl feishu docs push notes/plan.md --yes --confirm-high-risk --json' },
	],
	options: [
		{
			name: 'drop-comment-anchors',
			type: 'boolean',
			description:
				'Push even when blocks it deletes anchor comments; the comments stay, their highlights in the text are lost',
		},
		{
			name: 'drop-unsupported-elements',
			type: 'boolean',
			description:
				'Push even when blocks it deletes hold content Markdown cannot rebuild as it is (images, mentions with ' +
				'formatting or from a file pulled in an older format, reminders, equations, inline files, underline, colors); ' +
				'an image comes back only as a new upload of a local file the Markdown links, the rest as the text docs pull ' +
				'wrote or not at all',
		},
		feishuSyncMaxPagesOption,
	],
	requires: [{ ports: ['paths', 'openBytes'] }],
	exitCode: (value) => ((value as { status?: unknown } | undefined)?.status === 'partial' ? 1 : 0),
	table: pushTable,
	async steps(context): Promise<FeishuPlan> {
		if (context.args.length !== 1) throw new ServiceCliInputError('Give one Markdown file to push');
		const source = context.args[0]!.trim();
		if (!source || /[\u0000-\u001f\u007f]/u.test(source))
			throw new ServiceCliInputError('The file must be a local path');
		if (isFeishuLink(source))
			throw new ServiceCliInputError('docs push takes a local Markdown file; pull the document into one first');
		const { paths, openBytes } = context;
		if (!paths || !openBytes) throw new ServiceCliInputError('Host does not support pushing local files');
		const limit = feishuSyncMaxPages(context);
		const dropAnchors = context.options['drop-comment-anchors'] === true;
		const dropElements = context.options['drop-unsupported-elements'] === true;
		const label = 'docs push';

		// Everything local first: the file, its frontmatter and baseline, and (when it was edited) the body to send.
		const real = await paths.file(source);
		const raw = await readFile(context, real);
		const parsed = readFeishuMarkdown(raw);
		if (hasFeishuCommentMarkup(parsed)) throw new ServiceCliInputError(`Cannot push the file: ${FEISHU_SYNC_COMMENTS}`);
		const problem = feishuFrontmatterProblem(parsed, FEISHU_SYNC_KEYS);
		if (problem) throw new ServiceCliInputError(`Cannot push the file: ${problem}`);
		const link = feishuSyncFrontmatterLink(context, parsed);
		if (typeof link === 'string') throw new ServiceCliInputError(`Cannot push the file: it ${link}`);
		// A pull records the document ID next to the revision and digest: all three are the baseline.
		const baseRevision = parsed.feishu.feishu_doc_revision;
		const pulled = parsed.feishu.feishu_doc_id;
		if (baseRevision === undefined || parsed.feishu.feishu_doc_digest === undefined || pulled === undefined)
			throw new ServiceCliInputError(
				'The file has no pull baseline (feishu_doc_id, feishu_doc_revision and feishu_doc_digest); pull it first ' +
					`with: ${FeishuCliCommand} docs pull <file>`,
			);
		if (!FEISHU_DOCX_ID.test(pulled)) throw new ServiceCliInputError('feishu_doc_id is not a document ID');
		if (!REVISION.test(baseRevision)) throw new ServiceCliInputError('feishu_doc_revision is not a document revision');
		const base = Number(baseRevision);
		// Mentions and callouts come back only from a body pulled in the current format, which writes them so.
		const rich = parsed.feishu.feishu_doc_format === FEISHU_MARKDOWN_FORMAT;
		const digest = await feishuMarkdownDigest(parsed.body);
		const modified = digest !== parsed.feishu.feishu_doc_digest;
		let markdown = '';
		let links: FeishuPushResult['links'];
		let images: FeishuImageFile[] = [];
		let extended: { mentions?: number; callouts?: number } = {};
		let formatNote: string | undefined;
		if (modified) {
			const rewritten = await rewriteLinks(context, paths, real, parsed.body);
			const tidy = feishuDocxMarkdown(rewritten.text);
			if (!tidy.markdown) throw new ServiceCliInputError('The body is empty; docs push does not clear a document');
			if (tidy.markdown.length > FEISHU_DOCX_MARKDOWN_MAX)
				throw new ServiceCliInputError('The body is larger than one Feishu Markdown conversion takes (2 MiB)');
			markdown = tidy.markdown;
			// Mentions and callouts it cannot read exactly as written stop it here, before anything remote. A file pulled in
			// an older format may hold their syntax as plain text (written unescaped), so it is sent as text.
			extended = await feishuCheckExtendedMarkdown(feishuDocxSurface(FEISHU_PLACEHOLDER_DOCUMENT, rich), markdown);
			if (!rich && /\[@ou_[0-9a-f]{20,40}\]|\[!callout/iu.test(markdown)) formatNote = OLDER_SYNTAX;
			// Local images, relative to the file: checked now (size only), read when each is uploaded.
			if (tidy.images) images = await feishuLocalImages(context, markdown, (host) => host.dirname(real));
			if (rewritten.links.rewritten || rewritten.links.kept) links = rewritten.links;
		}

		const result: FeishuPushResult = {
			file: source,
			status: 'planned',
			...(link.kind === 'docx' ? { document: link.token } : {}),
			baseRevision,
			localModified: modified,
		};
		const { plan: write, state } = feishuPushDocxPlan({
			link,
			documentId: pulled,
			baseRevision: base,
			modified,
			markdown,
			rich,
			images,
			extended,
			allow: { dropComments: dropAnchors, dropElements },
			maxPages: limit,
			label,
			conflict: (revision, base, modified) =>
				modified
					? `The document is at revision ${revision}, but the file was pulled at revision ${base}, and both ` +
						`changed; compare with: ${FeishuCliCommand} docs diff <file>, nothing was written`
					: `The document is at revision ${revision}, but the file was pulled at revision ${base}; the file is ` +
						`unchanged, so pull it with: ${FeishuCliCommand} docs pull <file>`,
			// A rerun after anything was written finds the document past the baseline: a conflict, never a second write.
			rerun: (written, outcome) =>
				!written && outcome !== 'unknown'
					? 'nothing was written and the file is unchanged, so the push can be run again'
					: "the file's baseline was not updated, so a rerun stops as a conflict; compare with docs diff and " +
						'pull the file again before pushing',
		});
		/** The result as the plan left it: the document it resolved and the revision it read go where they always did. */
		const current = (): FeishuPushResult => ({
			...result,
			...(state.document === undefined ? {} : { document: state.document }),
			...(state.revision === undefined ? {} : { revision: state.revision }),
		});
		const summary = (): FeishuPushResult => {
			const { batches, target, dropped } = state;
			return {
				...current(),
				...(batches.length ? { batches: batches.length, replaced: target.original.length } : {}),
				...(dropped.anchors ? { droppedCommentAnchors: dropped.anchors } : {}),
				...(dropped.elements
					? { droppedElements: { blocks: dropped.elements.blocks, kinds: dropped.elements.kinds } }
					: {}),
				...(dropped.anchors || dropped.elements
					? {
							dropped: [
								...(dropped.anchors ? [`${dropped.anchors} block(s) with comment anchors`] : []),
								...(dropped.elements
									? [
											`${dropped.elements.blocks} block(s) with content Markdown cannot rebuild as it is (${dropped.elements.text})`,
										]
									: []),
							].join('; '),
						}
					: {}),
				...(links ? { links } : {}),
				...(formatNote ? { formatNote } : {}),
			};
		};
		/** Report the baseline of the snapshot sent, never one re-read after the remote writes. */
		const reportBaseline = (done: FeishuPlanDone, interruption?: string) => {
			const revision = Number(done.values.revision);
			return {
				...summary(),
				status: interruption ? 'partial' : 'pushed',
				revision,
				baseline: 'not-updated',
				digest,
				reason:
					`Feishu now holds the pushed body at revision ${revision}; the source file was not changed` +
					`${interruption ? ` (${interruption})` : ''}. Review any local edits, then record ` +
					`feishu_doc_revision: "${revision}" and feishu_doc_digest: ${digest}, or compare with docs diff and pull it again`,
				note: REVISION_NOTE,
			} satisfies FeishuPushResult;
		};
		const plan = (): string[] =>
			modified
				? [
						...(link.kind === 'wiki' ? ['resolve-wiki'] : []),
						'check-revision',
						'check-blocks',
						'convert',
						'write-blocks',
						'delete-previous-blocks',
						...(images.length ? ['upload-images'] : []),
						'report-baseline',
					]
				: [...(link.kind === 'wiki' ? ['resolve-wiki'] : []), 'check-revision'];

		return {
			...write,
			preview() {
				// A typed preview names no user content: not the file, not the document it records.
				const info = {
					status: 'planned',
					baseRevision,
					localModified: modified,
					plan: plan(),
					note:
						'Nothing remote was read: the revision, the blocks and comment anchors are checked when it is pushed; ' +
						`${FeishuCliCommand} docs diff <file> compares with Feishu now`,
					revisionNote: REVISION_NOTE,
					...(links ? { links } : {}),
					...(formatNote ? { formatNote } : {}),
				};
				const previewed = write.preview();
				return { steps: previewed.steps, info: { ...info, ...previewed.info } };
			},
			progress(completed, values, outcome) {
				const text = write.progress!(completed, values, outcome);
				// Past the last batch the writer names no rerun; the baseline still was not recorded.
				return completed >= state.batches.length ? `${text}; the file's baseline was not updated` : text;
			},
			finalize: {
				async run(done) {
					if (!done.steps) return { ...current(), status: 'unchanged' } satisfies FeishuPushResult;
					// The host has no atomic compare-and-replace contract. Never write back to the source.
					return reportBaseline(done);
				},
				skipped: reportBaseline,
			},
		};
	},
});
