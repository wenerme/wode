import {
	FEISHU_CALLOUT_CHILDREN,
	FEISHU_MARKDOWN_FORMAT,
	FEISHU_MENTION_OPEN_ID,
	feishuCalloutMarker,
	feishuMarkdownDigest,
} from '@wener/client/feishu/docs/markdown';
import { BlockType } from '@wener/client/feishu/document';
import { type FeishuRef, parseFeishuRef } from '@wener/client/feishu/resolve';
import { feishuDocxMarkdown } from '../content';
import type { FeishuDocxBatch } from '../docx-blocks';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { IFeishuService } from '../IFeishuService';
import { FEISHU_DOCX_MARKDOWN_MAX } from '../schema/docs';
import { type FeishuBinding, type FeishuFlowOptions, feishuAsRecord, feishuBindFlow } from './bind';
import {
	FEISHU_PLACEHOLDER_DOCUMENT,
	type FeishuBlockImage,
	type FeishuBlockTarget,
	feishuBlockWriteDetail,
	feishuBlockWriteProgress,
	feishuBlockWriteSteps,
	feishuCheckExtendedMarkdown,
	feishuConvertBlocks,
	feishuDocxSurface,
	feishuEstimateBlockWrite,
} from './blocks';
import {
	FEISHU_DOCX_PAGE_SIZE,
	FEISHU_DOCX_PAGES_DEFAULT,
	FEISHU_DOCX_PAGES_MAX,
	feishuDocxState,
	feishuImageTokens,
	feishuReadDocxBlocks,
	feishuRenderDocxBlocks,
} from './docx';
import { type FeishuImageFile, feishuMarkdownImageFiles } from './images';
import { feishuFollowPages } from './pages';
import { type FeishuFlowPreview, type FeishuPlan, type FeishuPlanRead, feishuRunPlan } from './plan';
import { type FeishuCallOutcome, FeishuFlowInputError } from './report';

/**
 * Pulling a Docx document as Markdown with the baseline a later push checks (its revision and the body's digest),
 * and pushing Markdown back over it: the push replaces the document's content (new blocks first, the old ones deleted
 * last) only from the baseline revision, and only when nothing it would delete is lost unless allowed (blocks Markdown
 * cannot rebuild stop it; inline content it cannot rebuild and comment anchors need `allow`). Frontmatter, files and
 * relative links are the caller's (`docs pull`/`docs push` keep them in local files).
 */

/** A Docx document ID (a token without path characters). */
export const FEISHU_DOCX_ID = /^[A-Za-z0-9_-]{1,256}$/u;

/** A document by docx token, or a wiki node to look up. */
export type FeishuDocxLink = { kind: 'docx'; token: string } | { kind: 'wiki'; ref: string };

/** The document a link or token names: a docx ID, or a wiki node to look up; `undefined` for anything else. */
export function feishuDocxLinkOf(ref: FeishuRef, value: string): FeishuDocxLink | undefined {
	if (!ref.supported || !ref.token) return undefined;
	if (ref.kind === 'wiki')
		return { kind: 'wiki', ref: ref.source === 'url' || ref.source === 'applink' ? value : ref.token };
	if ((ref.kind === 'docx' || ref.kind === 'token') && FEISHU_DOCX_ID.test(ref.token))
		return { kind: 'docx', token: ref.token };
	return undefined;
}

/**
 * The document a link, an applink or a token names (a plain document ID too), or `undefined` when it names no docx or
 * wiki node.
 */
export function feishuDocxLink(value: string): FeishuDocxLink | undefined {
	const text = value.trim();
	const ref = parseFeishuRef(text);
	if (!ref.supported && ref.source === 'token' && FEISHU_DOCX_ID.test(text)) return { kind: 'docx', token: text };
	return feishuDocxLinkOf(ref, text);
}

/** The docx document a link names, as the bound caller: a wiki node is looked up and must hold a docx. */
export async function feishuDocxOfLink(
	client: IFeishuService,
	link: FeishuDocxLink,
	binding: FeishuBinding,
	signal?: AbortSignal,
) {
	if (link.kind === 'docx') return link.token;
	const resolved = await client.resolveRef({ ref: link.ref }, { signal, ...binding });
	const target = resolved.target;
	if (!resolved.resolved || target?.kind !== 'docx' || !FEISHU_DOCX_ID.test(target.token))
		throw new FeishuFlowInputError('The wiki node does not hold a docx document');
	return target.token;
}

/** The body without a first `# <title>` heading equal to the page title (pulled files carry it). */
function withoutTitle(markdown: string, title: string | undefined): string {
	const heading = /^#[ \t]+(.+?)[ \t]*(?:\n|$)/u.exec(markdown);
	if (!title?.trim() || !heading || heading[1]!.trim() !== title.trim()) return markdown;
	return markdown.slice(heading[0].length).replace(/^\n+/u, '');
}

/**
 * Block types a push can rebuild: what a Markdown conversion produces again and `docs pull` renders as Markdown.
 * Anything else in the document would be lost by the overwrite, so it stops the push: files, boards, tables, grids,
 * embedded sheets and bitables, iframes, mind notes, diagrams, chat cards, tasks, OKRs, add-ons, Jira issues, wiki
 * catalogs, views and unsupported blocks. A callout can be rebuilt from a file pulled in the current format (see
 * `rebuildsCallout`). An image block is the exception that a flag can take (`--drop-unsupported-elements`): the
 * Markdown's local images are uploaded as new images, never as the old ones.
 */
const REBUILDABLE: ReadonlySet<number> = new Set([
	BlockType.page,
	BlockType.text,
	BlockType.heading1,
	BlockType.heading2,
	BlockType.heading3,
	BlockType.heading4,
	BlockType.heading5,
	BlockType.heading6,
	BlockType.heading7,
	BlockType.heading8,
	BlockType.heading9,
	BlockType.bullet,
	BlockType.ordered,
	BlockType.code,
	BlockType.quote,
	BlockType.todo,
	BlockType.divider,
	BlockType.quote_container,
]);

/** A block type by its name (`image`), or its number when Feishu has a type this client does not know. */
const typeName = (type: unknown) =>
	typeof type === 'number' && Number.isSafeInteger(type)
		? typeof BlockType[type] === 'string'
			? BlockType[type]
			: `type ${type}`
		: 'unknown';

/** Whether a block anchors a comment: `comment_ids` on the block, or on any text element in it. */
function anchorsComment(value: unknown, depth = 0): boolean {
	if (depth > 8 || value === null || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some((item) => anchorsComment(item, depth + 1));
	for (const [key, field] of Object.entries(value)) {
		if (key === 'comment_ids' && Array.isArray(field) && field.length) return true;
		if (anchorsComment(field, depth + 1)) return true;
	}
	return false;
}

/**
 * The docx document behind the file's link, as the bound account, which must be the one the file was pulled from
 * (`pulled`, its `feishu_doc_id`): a wiki node is looked up, and one that now holds another document (moved or
 * replaced) is refused, so the push never writes over a document the baseline does not describe.
 */
async function pushedDocument(read: FeishuPlanRead, link: FeishuDocxLink, pulled: string): Promise<string> {
	if (link.kind === 'docx') {
		if (link.token !== pulled) throw new FeishuFlowInputError('The file names two different documents');
		return pulled;
	}
	const resolved = await read('resolveRef', { ref: link.ref });
	const target = resolved.target;
	if (!resolved.resolved || target?.kind !== 'docx' || !FEISHU_DOCX_ID.test(target.token))
		throw refused('The wiki node no longer holds a docx document; pull the file again, nothing was written');
	if (target.token !== pulled)
		throw refused(
			'The wiki link now leads to another document than the one the file was pulled from; pull the file again, ' +
				'nothing was written',
		);
	return pulled;
}

/** A refusal found by reading the document, before anything is written. */
const refused = (message: string) =>
	new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message, { dispatched: false });

/** Counts by kind, as `name xN`, sorted by name. */
const tally = (counts: ReadonlyMap<string, number>) =>
	[...counts]
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, count]) => `${name} x${count}`)
		.join(', ');
const count = (counts: Map<string, number>, name: string) => counts.set(name, (counts.get(name) ?? 0) + 1);

/**
 * Block types whose children `docs pull` writes (nested list items, quoted lines). A rebuildable block of another type
 * (a paragraph, heading, code block, quote or divider) with children would lose them, so it stops the push. A
 * callout's children are checked by `rebuildsCallout`.
 */
const NESTING: ReadonlySet<number> = new Set([
	BlockType.page,
	BlockType.bullet,
	BlockType.ordered,
	BlockType.todo,
	BlockType.quote_container,
]);

/** Inline elements Feishu has besides `text_run`; none comes back from Markdown as it was. */
const INLINE_ELEMENTS: ReadonlySet<string> = new Set([
	'mention_user',
	'mention_doc',
	'reminder',
	'equation',
	'file',
	'inline_block',
	'undefined_element',
]);
/** `text_element_style` keys `docs pull` writes as Markdown, and the one the comment check handles. */
const KEPT_STYLES: ReadonlySet<string> = new Set(['bold', 'italic', 'strikethrough', 'inline_code', 'link']);
const STYLE_NAMES: Readonly<Record<string, string>> = {
	underline: 'underline',
	text_color: 'text color',
	background_color: 'background color',
};

/** The `text_element_style` keys set (not `false`, `null` or a link without a URL), `comment_ids` aside. */
function setStyles(style: unknown): Set<string> {
	const set = new Set<string>();
	for (const [key, value] of Object.entries(feishuAsRecord(style))) {
		if (key === 'comment_ids' || value === undefined || value === null || value === false) continue;
		if (key === 'link' && typeof feishuAsRecord(value).url !== 'string') continue;
		set.add(key);
	}
	return set;
}

/**
 * What in a block's inline elements a Markdown round trip would lose, by kind. Only a `text_run` survives, and only
 * with what `docs pull` writes and Feishu converts back: bold, italic, strikethrough, inline code and a link, as
 * `**`, `*`, `~~`, backticks and `[text](url)`; and, from a file pulled in the current format (`rich`), a user
 * mention by open ID without formatting outside code, as `[@ou_…]`. Lost are every other element (a document
 * mention comes back as a plain link, a reminder as its date, an equation as `$…$` text, inline files and blocks not
 * at all), underline and colors (not written), a link with other formatting, inline code with emphasis and a mention
 * with any formatting (written without them), and any formatting or mention inside a code block (written as literal
 * characters).
 */
function lostInline(block: Record<string, unknown>, name: string, lost: Map<string, number>, rich: boolean): number {
	const elements = feishuAsRecord(block[name]).elements;
	if (elements === undefined) return 0;
	let found = 0;
	const add = (kind: string) => {
		count(lost, kind);
		found++;
	};
	if (!Array.isArray(elements)) {
		add('unknown element');
		return found;
	}
	const code = block.block_type === BlockType.code;
	for (const element of elements) {
		const keys = Object.keys(feishuAsRecord(element));
		if (rich && !code && keys.length === 1 && keys[0] === 'mention_user') {
			const mention = feishuAsRecord(feishuAsRecord(element).mention_user);
			const id = mention.user_id;
			if (
				typeof id !== 'string' ||
				!FEISHU_MENTION_OPEN_ID.test(id) ||
				Object.keys(mention).some((key) => key !== 'user_id' && key !== 'text_element_style')
			)
				add('mention_user');
			else if (setStyles(mention.text_element_style).size) add('formatted mention');
			continue;
		}
		if (keys.length !== 1 || keys[0] !== 'text_run') {
			add(keys.length === 1 && INLINE_ELEMENTS.has(keys[0]!) ? keys[0]! : 'unknown element');
			continue;
		}
		const run = feishuAsRecord(feishuAsRecord(element).text_run);
		if (typeof run.content !== 'string') {
			add('unknown element');
			continue;
		}
		const set = setStyles(run.text_element_style);
		const emphasis = set.has('bold') || set.has('italic');
		for (const key of set) if (!KEPT_STYLES.has(key)) add(STYLE_NAMES[key] ?? 'unknown style');
		if (code && [...set].some((key) => KEPT_STYLES.has(key))) add('formatted code text');
		else if (set.has('link') && (emphasis || set.has('strikethrough') || set.has('inline_code'))) add('formatted link');
		else if (set.has('inline_code') && emphasis) add('formatted inline code');
	}
	return found;
}

const incomplete = () =>
	new FeishuServiceError(
		FeishuServiceErrorCodes.OperationFailed,
		'Feishu returned an incomplete block tree (a child block missing, listed twice or in a loop), so what the push ' +
			'would delete cannot be checked; nothing was written',
	);

/** Said with a refusal of mentions or callouts in a file pulled before they could be rebuilt. */
const OLDER_FORMAT =
	'; the file was pulled in a format a push cannot rebuild mentions and callouts from, so pull the document again ' +
	'(docs pull <link> --out <new file> leaves this file as it is)';
/**
 * Every block of the document at `revision`, checked for what the overwrite would lose before anything is written.
 * The blocks must form exactly the page's tree: every child listed once, none missing, no loop and no block outside
 * it; anything else is refused, since the deletion takes whole subtrees. Then, over every block it would delete
 * (all but the page): a block type a push cannot rebuild, or a rebuildable one whose children would be lost, stops
 * it; content Markdown cannot rebuild as it is (remote images, inline elements) and comment anchors are counted for
 * the caller. `rich` is whether the file was pulled in the current Markdown format (mentions and callouts written in
 * a form a write rebuilds).
 */
async function checkBlocks(
	read: FeishuPlanRead,
	request: { documentId: string; revision: number; limit: number; label: string; rich: boolean },
) {
	const { documentId, revision, limit, label, rich } = request;
	const pages = await feishuFollowPages(
		(pageToken) =>
			read('listDocxBlocks', {
				documentId,
				pageSize: FEISHU_DOCX_PAGE_SIZE,
				revisionId: revision,
				...(pageToken ? { pageToken } : {}),
			}) as Promise<Record<string, unknown>>,
		{ limit, itemsKey: 'items', label },
	);
	if (pages.hasMore)
		throw new FeishuFlowInputError(
			`The document has more than ${limit} pages of blocks; raise --max-pages (at most ${FEISHU_DOCX_PAGES_MAX})`,
		);
	const byId = new Map<string, Record<string, unknown>>();
	for (const block of pages.items.map(feishuAsRecord)) {
		const id = block.block_id;
		if (typeof id !== 'string' || byId.has(id)) throw incomplete();
		byId.set(id, block);
	}
	const page = byId.get(documentId);
	if (page?.block_type !== BlockType.page)
		throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu did not return the document page');
	const childrenOf = (block: Record<string, unknown>): string[] => {
		const children = block.children;
		if (children === undefined) return [];
		if (!Array.isArray(children) || children.some((child) => typeof child !== 'string')) throw incomplete();
		return children as string[];
	};
	// The deletion takes each top-level block with its whole subtree: walk them all, each child exactly once.
	const doomed: Record<string, unknown>[] = [];
	const seen = new Set([documentId]);
	const walk = (block: Record<string, unknown>, depth: number) => {
		if (depth > 64) throw incomplete();
		for (const id of childrenOf(block)) {
			const child = byId.get(id);
			if (!child || seen.has(id)) throw incomplete();
			seen.add(id);
			doomed.push(child);
			walk(child, depth + 1);
		}
	};
	walk(page, 0);
	if (seen.size !== byId.size) throw incomplete();
	const top = new Set(childrenOf(page));
	/** Every block below a callout is one a callout holds (the tree is complete and acyclic by now). */
	const holdable = (block: Record<string, unknown>): boolean =>
		childrenOf(block).every((id) => {
			const child = byId.get(id)!;
			return FEISHU_CALLOUT_CHILDREN.has(child.block_type as number) && holdable(child);
		});
	/**
	 * A callout `docs pull` writes in a form a write rebuilds as it is: in a file pulled in the current format (`rich`),
	 * at the top level, with every attribute its marker can hold, and blocks a callout holds (paragraphs, lists, to-dos).
	 */
	const rebuildsCallout = (block: Record<string, unknown>, current: boolean) =>
		current &&
		top.has(block.block_id as string) &&
		feishuCalloutMarker(block.callout).complete &&
		childrenOf(block).length > 0 &&
		holdable(block);
	const lost = new Map<string, number>();
	const inline = new Map<string, number>();
	// What a file pulled in the current format would rebuild, to say when pulling again would help.
	const probe = new Map<string, number>();
	let olderCallouts = 0;
	let anchored = 0;
	let unsupported = 0;
	for (const block of doomed) {
		const type = block.block_type as number;
		const name = typeName(type);
		// A remote image block comes back only as a new image from a local file (one the pull downloaded, say): it is
		// counted as content not rebuilt as it is, so it needs --drop-unsupported-elements.
		if (type === BlockType.image) {
			count(inline, 'image');
			unsupported++;
		} else if (type === BlockType.callout) {
			if (!rebuildsCallout(block, rich)) {
				count(lost, name);
				if (rebuildsCallout(block, true)) olderCallouts++;
			}
		} else if (!REBUILDABLE.has(type)) count(lost, name);
		else if (childrenOf(block).length && !NESTING.has(type)) count(lost, `${name} with nested blocks`);
		else if (lostInline(block, name, inline, rich)) {
			unsupported++;
			if (!rich) lostInline(block, name, probe, true);
		}
		if (anchorsComment(block)) anchored++;
	}
	if (lost.size)
		throw refused(
			`The document holds blocks a push cannot rebuild from Markdown (${tally(lost)}); edit it in Feishu instead, ` +
				`nothing was written${olderCallouts ? OLDER_FORMAT : ''}`,
		);
	const mentions = (counts: Map<string, number>, ...kinds: string[]) =>
		kinds.reduce((sum, kind) => sum + (counts.get(kind) ?? 0), 0);
	return {
		original: childrenOf(page),
		anchored,
		unsupported,
		inline: tally(inline),
		kinds: Object.fromEntries([...inline].sort(([a], [b]) => a.localeCompare(b))),
		// Mentions a file pulled in the current format would rebuild.
		older: !rich && mentions(inline, 'mention_user') > mentions(probe, 'mention_user', 'formatted mention'),
	};
}

/** Every tool a push may call. */
export const FEISHU_DOCX_PUSH_TOOLS = [
	'resolveRef',
	'getDocxDocument',
	'listDocxBlocks',
	'convertDocxMarkdown',
	'getDocxBlock',
	'createDocxBlockDescendants',
	'deleteDocxBlockChildren',
	'uploadDocxImage',
	'replaceDocxImage',
] as const;

export interface FeishuPushDocxPlanInput {
	/** The document the push writes: its docx token, or the wiki node that must still hold it. */
	link: FeishuDocxLink;
	/** The document the baseline describes (a wiki node is refused when it now holds another). */
	documentId: string;
	/** The revision the Markdown was pulled at: a document at any other revision is a conflict. */
	baseRevision: number;
	/** Whether there is anything to write; an unmodified body only checks the revision. */
	modified: boolean;
	/** The tidied Markdown body (see `feishuDocxMarkdown`); unused when unmodified. */
	markdown: string;
	/** Whether mentions and callouts are written in the form a write rebuilds (`docs pull` format 2). */
	rich: boolean;
	images?: readonly FeishuImageFile[];
	/** The mentions and callouts {@link feishuCheckExtendedMarkdown} counted, for a preview. */
	extended?: { mentions?: number; callouts?: number };
	/** Push anyway when blocks it deletes anchor comments, or hold inline content Markdown cannot rebuild. */
	allow?: { dropComments?: boolean; dropElements?: boolean };
	/** Pages of 500 blocks read to check what is deleted. */
	maxPages: number;
	label?: string;
	/** The refusal of a document no longer at the base revision. */
	conflict?(revision: number, base: number, modified: boolean): string;
	/** What a rerun does after a failure, from the batches written and the failing step's outcome. */
	rerun?(written: number, outcome: FeishuCallOutcome): string;
}

/** What a push plan learned while it ran, for its caller's result or report. */
export interface FeishuPushDocxState {
	document?: string;
	/** The document revision read before writing. */
	revision?: number;
	batches: readonly FeishuDocxBatch[];
	placed: readonly FeishuBlockImage[];
	dropped: { anchors: number; elements?: { blocks: number; kinds: Record<string, number>; text: string } };
	target: Extract<FeishuBlockTarget, { kind: 'existing' }>;
}

const conflictMessage = (revision: number, base: number, modified: boolean) =>
	`The document is at revision ${revision}, but the Markdown was pulled at revision ${base}` +
	(modified ? '; pull it again and merge the changes, nothing was written' : '; pull it again');

/**
 * The push as a plan of the shared flow: resolve (a wiki link), check the revision against the baseline (CAS), check
 * every block it would delete (`checkBlocks`, with `allow`), convert, then the overwrite's batches, the checked
 * deletion and the image uploads. An unmodified body builds no steps after the revision check. The preview estimates
 * the batches and reads nothing.
 */
export function feishuPushDocxPlan(input: FeishuPushDocxPlanInput): { plan: FeishuPlan; state: FeishuPushDocxState } {
	const { link, documentId: pulled, baseRevision: base, modified, markdown, rich, maxPages: limit } = input;
	const images = input.images ?? [];
	const label = input.label ?? 'docs push';
	const state: FeishuPushDocxState = {
		...(link.kind === 'docx' ? { document: link.token } : {}),
		batches: [],
		placed: [],
		dropped: { anchors: 0 },
		target: {
			kind: 'existing',
			id: link.kind === 'docx' ? link.token : FEISHU_PLACEHOLDER_DOCUMENT,
			revision: base,
			original: [],
			mode: 'overwrite',
			rerun:
				input.rerun ??
				((written, outcome) =>
					!written && outcome !== 'unknown'
						? 'nothing was written, so the push can be run again'
						: 'the document is past the base revision now, so a rerun stops as a conflict; pull it again first'),
		},
	};
	const plan: FeishuPlan = {
		async build(read) {
			const documentId = await pushedDocument(read, link, pulled);
			state.document = documentId;
			const { document } = await read('getDocxDocument', { documentId });
			const revision = document?.revision_id;
			if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
				throw new FeishuServiceError(
					FeishuServiceErrorCodes.OperationFailed,
					'Feishu did not return the document revision',
				);
			state.revision = revision;
			if (revision !== base) throw refused((input.conflict ?? conflictMessage)(revision, base, modified));
			// Unchanged on both sides: nothing is converted or written.
			if (!modified) return [];
			const body = withoutTitle(markdown, document?.title);
			if (!body)
				throw new FeishuFlowInputError('The body holds only the title heading; docs push does not clear a document');
			const checked = await checkBlocks(read, { documentId, revision, limit, label, rich });
			if (checked.anchored && !input.allow?.dropComments)
				throw refused(
					`${checked.anchored} block(s) the push would delete anchor comments, whose highlights would be lost ` +
						'(the comments stay); pass --drop-comment-anchors to push anyway, nothing was written',
				);
			if (checked.unsupported && !input.allow?.dropElements)
				throw refused(
					`${checked.unsupported} block(s) the push would delete hold content Markdown cannot rebuild as it is ` +
						`(${checked.inline}); pass --drop-unsupported-elements to push anyway, nothing was written` +
						(checked.older ? OLDER_FORMAT : ''),
				);
			state.dropped = {
				anchors: checked.anchored,
				...(checked.unsupported
					? { elements: { blocks: checked.unsupported, kinds: checked.kinds, text: checked.inline } }
					: {}),
			};
			const surface = feishuDocxSurface(documentId, rich);
			const converted = await feishuConvertBlocks(read, body, surface, images);
			state.batches = converted.batches;
			state.placed = converted.images;
			state.target = {
				...state.target,
				id: documentId,
				original: checked.original,
				// The same document, baseline and body give the same client tokens on every run.
				key: `push\n${base}\n${await feishuMarkdownDigest(body)}`,
			};
			return feishuBlockWriteSteps(surface, state.target, state.batches, read, state.placed);
		},
		preview() {
			if (!modified) return { steps: [] };
			const surface = feishuDocxSurface(state.target.id, rich);
			const estimated = feishuEstimateBlockWrite(markdown, surface, images, input.extended);
			return {
				steps: feishuBlockWriteSteps(surface, state.target, estimated.batches, undefined, images, true),
				info: estimated.info,
			};
		},
		progress: (completed, values, outcome) =>
			feishuBlockWriteProgress(
				feishuDocxSurface(state.target.id),
				state.target,
				() => state.batches.length,
				() => state.batches.reduce((sum, batch) => sum + batch.childrenId.length, 0),
				() => state.placed.length,
			)(completed, values, outcome),
		detail: (completed, values) =>
			feishuBlockWriteDetail(state.target, state.batches.length, state.placed.length, completed, values),
	};
	return { plan, state };
}

export interface FeishuPushDocxInput {
	/** The document to replace (a docx token), or `link`: a docx or wiki link that must lead to it. */
	documentId: string;
	link?: string;
	/** The revision the Markdown was pulled at ({@link feishuPullDocx} `revision`): the compare-and-set baseline. */
	baseRevision: number;
	markdown: string;
	/** Mentions `[@ou_…]` and callouts `> [!callout …]` as {@link feishuPullDocx} writes them (default true). */
	rich?: boolean;
	allow?: { dropComments?: boolean; dropElements?: boolean };
	maxPages?: number;
}

export interface FeishuPushDocxResult {
	documentId: string;
	baseRevision: number;
	/** The revision the last write returned. */
	revision: number;
	batches: number;
	/** Top-level blocks replaced. */
	replaced: number;
	dropped: { commentAnchors: number; elements?: { blocks: number; kinds: Record<string, number> } };
	output: unknown;
}

/**
 * Replace a document's content with Markdown pulled at `baseRevision`: refused before any write when the document is
 * at another revision (Feishu itself merges a stale write, so this check is the only guard; an edit between it and the
 * write is not detected), when blocks it would delete cannot be rebuilt from Markdown, or when they hold inline
 * content or comment anchors not in `allow`. The Markdown's images are uploaded, each opened through `ports.source`.
 * A failure partway throws a {@link FeishuFlowError} reporting what was written. A dry run previews the writes.
 */
export async function feishuPushDocx(
	service: IFeishuService,
	input: FeishuPushDocxInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuPushDocxResult | FeishuFlowPreview> {
	const documentId = input.documentId;
	if (!FEISHU_DOCX_ID.test(documentId)) throw new FeishuFlowInputError('The document ID is invalid');
	const link = input.link === undefined ? { kind: 'docx' as const, token: documentId } : feishuDocxLink(input.link);
	if (!link) throw new FeishuFlowInputError('The link must be a docx or wiki link');
	if (!Number.isSafeInteger(input.baseRevision) || input.baseRevision < 0)
		throw new FeishuFlowInputError('The base revision is invalid');
	const tidy = feishuDocxMarkdown(input.markdown);
	if (!tidy.markdown) throw new FeishuFlowInputError('The body is empty; docs push does not clear a document');
	if (tidy.markdown.length > FEISHU_DOCX_MARKDOWN_MAX)
		throw new FeishuFlowInputError('The body is larger than one Feishu Markdown conversion takes (2 MiB)');
	const rich = input.rich !== false;
	const extended = await feishuCheckExtendedMarkdown(
		feishuDocxSurface(FEISHU_PLACEHOLDER_DOCUMENT, rich),
		tidy.markdown,
	);
	const source = options.ports?.source;
	if (tidy.images && !source)
		throw new FeishuFlowInputError(`The Markdown has ${tidy.images} image(s); pass ports.source to read them`);
	const images = tidy.images && source ? await feishuMarkdownImageFiles(tidy.markdown, source, options.signal) : [];
	const { plan, state } = feishuPushDocxPlan({
		link,
		documentId,
		baseRevision: input.baseRevision,
		modified: true,
		markdown: tidy.markdown,
		rich,
		images,
		extended,
		...(input.allow ? { allow: input.allow } : {}),
		maxPages: Math.min(Math.max(1, input.maxPages ?? FEISHU_DOCX_PAGES_DEFAULT), FEISHU_DOCX_PAGES_MAX),
	});
	const run: FeishuPlan = {
		...plan,
		result: (done): FeishuPushDocxResult => ({
			documentId: state.document ?? documentId,
			baseRevision: input.baseRevision,
			revision: Number(done.values.revision),
			batches: state.batches.length,
			replaced: state.target.original.length,
			dropped: {
				commentAnchors: state.dropped.anchors,
				...(state.dropped.elements
					? { elements: { blocks: state.dropped.elements.blocks, kinds: state.dropped.elements.kinds } }
					: {}),
			},
			output: done.output,
		}),
	};
	return (await feishuRunPlan(service, 'docs push', run, FEISHU_DOCX_PUSH_TOOLS, options)) as never;
}

export interface FeishuPulledDocx {
	markdown: string;
	documentId: string;
	revision: number;
	title?: string;
	/** The digest of the Markdown, for the baseline a push compares an edited body with. */
	digest: string;
	/** The Markdown format (mentions and callouts a push rebuilds): record it with the baseline. */
	format: string;
	/** The images the Markdown links, in document order; the blocks are there for `feishuDocxImages`. */
	images: { token: string }[];
	blocks: Record<string, unknown>[];
}

/**
 * Pull a document as Markdown with its push baseline: a docx token, or a docx or wiki link (a wiki node must hold a
 * docx), its revision and title, every page of its blocks at that revision, and the Markdown with images linked by
 * `imageUrl` (their tokens by default). Nothing is written; every read is bound to one caller.
 */
export async function feishuPullDocx(
	service: IFeishuService,
	input: { ref: string; maxPages?: number; imageUrl?(token: string): string },
	options: Omit<FeishuFlowOptions, 'dryRun' | 'ports'> = {},
): Promise<FeishuPulledDocx> {
	const link = feishuDocxLink(input.ref);
	if (!link) throw new FeishuFlowInputError('The reference must be a docx or wiki link or document ID');
	const { signal } = options;
	const call = await feishuBindFlow(service, options);
	const binding = { context: call.context };
	const documentId = await feishuDocxOfLink(service, link, binding, signal);
	const { revision, title } = await feishuDocxState(service, documentId, binding, signal);
	const limit = Math.min(Math.max(1, input.maxPages ?? FEISHU_DOCX_PAGES_DEFAULT), FEISHU_DOCX_PAGES_MAX);
	const { blocks } = await feishuReadDocxBlocks(
		service,
		{ documentId, revisionId: revision, limit, label: 'docs pull', hint: 'raise maxPages' },
		binding,
		signal,
	);
	const tokens = feishuImageTokens(blocks);
	const links = input.imageUrl ? new Map(tokens.map((token) => [token, input.imageUrl!(token)])) : undefined;
	const markdown = await feishuRenderDocxBlocks(blocks, links);
	return {
		markdown,
		documentId,
		revision,
		...(title === undefined ? {} : { title }),
		digest: await feishuMarkdownDigest(markdown),
		format: FEISHU_MARKDOWN_FORMAT,
		images: tokens.map((token) => ({ token })),
		blocks,
	};
}
