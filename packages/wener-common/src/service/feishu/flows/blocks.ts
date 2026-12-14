import { FeishuMarkdownError, feishuMarkdownExtensions } from '@wener/client/feishu/docs/markdown';
import { BlockType } from '@wener/client/feishu/document';
import { z } from 'zod';
import { feishuDocxMarkdown } from '../content';
import {
	type FeishuDocxBatch,
	feishuDocxBatches,
	feishuDocxClientToken,
	feishuEstimateDocxBatches,
	feishuEstimateDocxBlocks,
	feishuFlatDocxBatches,
} from '../docx-blocks';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { FeishuDocxMediaTokenSchema } from '../schema/docs';
import { type FeishuFlowOptions, feishuAsRecord } from './bind';
import { type FeishuImageFile, feishuMarkdownImageFiles } from './images';
import { feishuFollowPages } from './pages';
import {
	type FeishuFlowPreview,
	type FeishuPlan,
	type FeishuPlanRead,
	type FeishuProduced,
	type FeishuStep,
	feishuRunPlan,
	feishuStep,
} from './plan';
import { type FeishuCallOutcome, FeishuFlowInputError, feishuParseFlowInput } from './report';

/**
 * Markdown into block targets (a Docx document, a group announcement): the server converts (a read), the blocks
 * are grouped into batches for the target's create API and appended in order, each at the revision the previous
 * write returned; with `--idempotency-key` each batch carries a `client_token` derived from the target, the key and
 * the batch number. Overwrite writes the new blocks first and deletes the old ones last, only when the latest
 * revision and block list show no one else edited. A target supplies only its surface (`FeishuBlockSurface`).
 *
 * Local images (a Docx document only): the conversion returns each Markdown image as an empty image block, in
 * document order; the batches write them empty, and once every batch (and an overwrite's deletion) is done, each
 * image is uploaded with its real block as `parent_node` and set on it with `replace_image`, as lark-cli and the old
 * wode-feishu-cli do. A failure among those reports the document as written with the images still missing.
 */

/** An idempotency key: printable ASCII without spaces; it is hashed, never sent or echoed. */
export const FEISHU_IDEMPOTENCY_KEY = z.string().regex(/^[\x21-\x7e]{1,128}$/u);
export const FEISHU_BLOCK_REVISION = z.string().regex(/^\d{1,15}$/u);
export const FEISHU_BLOCK_WRITE_MODES = ['append', 'overwrite'] as const;
export type FeishuBlockWriteMode = (typeof FEISHU_BLOCK_WRITE_MODES)[number];

export const feishuRevisionText = (value: unknown) => (typeof value === 'number' ? String(value) : undefined);

/** Where converted blocks go: a Docx document, or the upgraded announcement of a chat. */
export interface FeishuBlockSurface {
	/** `document` or `announcement`, for messages. */
	noun: string;
	/** How a conversion is split for this surface's create API. */
	batches(converted: FeishuConverted): FeishuDocxBatch[];
	/** The batch count a preview expects, from the Markdown alone. */
	estimate(markdown: string): number;
	/**
	 * The current revision and the top-level blocks: at that same revision before writing, or the latest blocks for
	 * the check before deleting (`latest`).
	 */
	state(read: FeishuPlanRead, latest?: boolean): Promise<{ revision: number; children: readonly string[] }>;
	/** The step that writes one batch; `confirmed` receives the IDs of the top-level blocks it created, in order. */
	createStep(batch: FeishuDocxBatch, step: FeishuBlockStep): FeishuStep;
	/** The step that deletes the first `count` top-level blocks. */
	deleteStep(count: number, step: FeishuBlockStep): FeishuStep;
	/** Whether its image blocks can take uploaded media (`uploadDocxImage` and `replaceDocxImage`: a Docx document). */
	uploadsImages?: boolean;
	/**
	 * Whether it reads user mentions (`[@ou_…]`) and callouts (`> [!callout …]`) as `docs pull` writes them (a Docx
	 * document): they are marked before the conversion and rebuilt after it, before any write.
	 */
	extendedMarkdown?: boolean;
}
type FeishuConverted = { first_level_block_ids: string[]; blocks: FeishuDocxBatch['descendants'] };

/** What the shared writer gives a surface for one step. */
export interface FeishuBlockStep {
	label: string;
	uses: string[];
	/** The resource ID (a created document's comes from the create step). */
	id(values: Readonly<Record<string, string>>): string;
	/** The revision to write at: the one read before writing, then the one the previous step returned. */
	revision(values: Readonly<Record<string, string>>): number;
	/** The `client_token` of this step, with `--idempotency-key`. */
	token(values: Readonly<Record<string, string>>): Promise<{ clientToken?: string }>;
	/**
	 * Top-level blocks before this step: the original ones and the new ones written so far. A block a batch reports
	 * that was already there (an idempotent replay of a batch a previous run wrote, answered from Feishu's cache) is
	 * not counted twice.
	 */
	at(): number;
	confirmed(ids: readonly (string | undefined)[]): void;
	check?(values: Readonly<Record<string, string>>): Promise<void>;
	/** More values the step hands on: the real IDs of the image blocks this batch created. */
	extra?: readonly FeishuProduced[];
	/**
	 * The one mapping of a batch's answer from temporary to real block IDs (`block_id_relations`), checked and kept per
	 * answer: a surface reads the IDs it confirms from it, as the image steps and the check before deleting do. It
	 * throws when the mapping is ambiguous; a surface calls it as the step's `verify`, so the flow stops right there.
	 */
	relations(output: unknown): ReadonlyMap<string, string>;
}

/** A local image placed on the converted image block it belongs to (`tempId`, absent in a preview). */
export interface FeishuBlockImage extends FeishuImageFile {
	tempId?: string;
}

/** Where the batches go: an existing resource read before writing, or the document a create step produced. */
export type FeishuBlockTarget =
	| {
			kind: 'existing';
			id: string;
			revision: number;
			original: readonly string[];
			mode: FeishuBlockWriteMode;
			key?: string;
			/**
			 * What a rerun does after a failure, when the caller knows better than the key alone (a push refuses a rerun
			 * once anything was written): from the batches written and the failing step's outcome.
			 */
			rerun?: (written: number, outcome: FeishuCallOutcome) => string;
	  }
	| { kind: 'created' };

/** Stop before deleting: nothing is removed, and the message says what is there now. */
const changed = (noun: string) =>
	new FeishuServiceError(
		FeishuServiceErrorCodes.OperationFailed,
		`the ${noun} changed after the new blocks were written, so nothing was deleted`,
	);

/** A block ID handed from a batch to the image steps; the stand-in only fits the input schema. */
const BLOCK_ID = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u);
const blockValue = (index: number) => `image_block_${index}`;
const tokenValue = (index: number) => `image_${index}`;
/** A batch answer whose block mapping cannot be trusted: the batch was written, nothing after it is sent. */
const ambiguous = (what: string) =>
	new FeishuServiceError(
		FeishuServiceErrorCodes.OperationFailed,
		`the batch was written, but Feishu answered with an ambiguous block mapping (${what}), so nothing more was sent`,
	);

/**
 * The real IDs Feishu gave the blocks one batch wrote, from its `block_id_relations`, as one mapping: a temporary ID
 * listed twice (with the same or another real ID), a real ID given to two temporary ones, or an image block of the
 * batch left out (`images`) makes it ambiguous, and nothing that depends on it may run. A top-level block left out
 * stays unknown (the check before deleting then deletes nothing).
 */
export function feishuBlockRelations(output: unknown, images: readonly string[] = []): ReadonlyMap<string, string> {
	const relations = feishuAsRecord(output).block_id_relations;
	if (relations !== undefined && !Array.isArray(relations)) throw ambiguous('block_id_relations is not a list');
	const mapping = new Map<string, string>();
	const real = new Set<string>();
	for (const relation of relations ?? []) {
		const { temporary_block_id: from, block_id: to } = feishuAsRecord(relation);
		if (typeof from !== 'string' || typeof to !== 'string') continue;
		if (mapping.has(from)) throw ambiguous('a temporary block ID listed twice');
		if (real.has(to)) throw ambiguous('a block ID given twice');
		mapping.set(from, to);
		real.add(to);
	}
	if (images.some((id) => !mapping.has(id))) throw ambiguous('an image block left out');
	return mapping;
}
const revisionOf = {
	name: 'revision',
	format: FEISHU_BLOCK_REVISION,
	read: (output: unknown) => feishuRevisionText((output as { document_revision_id?: unknown }).document_revision_id),
	placeholder: '0',
} as const;

/**
 * The batch steps for a target, then, for overwrite, the deletion of the original top-level blocks. The deletion
 * first checks that the latest revision is the one the last batch returned (no one else edited since) and that the
 * latest page holds exactly the old blocks followed by the new ones, both in order.
 *
 * Then, for each image (a surface that uploads them), its upload and `replace_image`: the batch that wrote the empty
 * image block hands its real ID on, the upload reads the file only when it is sent, and `replace_image` sets the
 * returned token at the latest revision (`-1`, as lark-cli and the old CLI do: an upload is not a document edit
 * the chain could have seen). A `preview` uses stand-ins and the image sizes, reading no file.
 */
export function feishuBlockWriteSteps(
	surface: FeishuBlockSurface,
	target: FeishuBlockTarget,
	batches: readonly FeishuDocxBatch[],
	read?: FeishuPlanRead,
	images: readonly FeishuBlockImage[] = [],
	preview = false,
): FeishuStep[] {
	if (images.length && !surface.uploadsImages)
		throw new FeishuFlowInputError(`The ${surface.noun} cannot hold uploaded images`);
	const created = target.kind === 'created';
	const id = (values: Readonly<Record<string, string>>) => (created ? values.document_id! : target.id);
	const key = created ? undefined : target.key;
	const token = (batch: number) => async (values: Readonly<Record<string, string>>) =>
		key ? { clientToken: await feishuDocxClientToken({ documentId: id(values), key, batch }) } : {};
	const original = created ? [] : target.original;
	const known = new Set(original);
	// The real IDs of the new top-level blocks, in order, as each batch is confirmed.
	const written: (string | undefined)[] = [];
	const chain = (index: number) => (values: Readonly<Record<string, string>>) =>
		index || created ? Number(values.revision) : (target as { revision: number }).revision;
	const steps: FeishuStep[] = batches.map((batch, index) => {
		const inBatch = new Set(batch.descendants.map((block) => block.block_id));
		const own = images.filter((image) => image.tempId !== undefined && inBatch.has(image.tempId));
		// One mapping per answer, built once: the confirmed top-level IDs and every image block ID come from it.
		const kept = new WeakMap<object, ReadonlyMap<string, string>>();
		const relations = (output: unknown) => {
			const key = output !== null && typeof output === 'object' ? output : undefined;
			const cached = key && kept.get(key);
			if (cached) return cached;
			const mapping = feishuBlockRelations(
				output,
				own.map((image) => image.tempId!),
			);
			if (key) kept.set(key, mapping);
			return mapping;
		};
		const extra = own.map(
			(image): FeishuProduced => ({
				name: blockValue(image.index),
				format: BLOCK_ID,
				read: (output) => relations(output).get(image.tempId!),
				placeholder: 'placeholder_block',
			}),
		);
		return surface.createStep(batch, {
			label: `batch ${index + 1} of ${batches.length}`,
			uses: [...(created ? ['document_id'] : []), ...(index || created ? ['revision'] : [])],
			id,
			revision: chain(index),
			token: token(index + 1),
			at: () => original.length + written.filter((value) => value === undefined || !known.has(value)).length,
			confirmed: (ids) => {
				for (const value of ids) written.push(value);
			},
			relations,
			...(extra.length ? { extra } : {}),
		});
	});
	if (target.kind === 'existing' && target.mode === 'overwrite' && (target.original.length > 0 || !read)) {
		steps.push(
			surface.deleteStep(Math.max(original.length, 1), {
				label: 'delete the previous blocks',
				uses: ['revision'],
				id,
				// The revision the check below confirmed is the latest.
				revision: (values) => Number(values.revision),
				token: token(batches.length + 1),
				at: () => 0,
				confirmed: () => undefined,
				relations: () => new Map(),
				async check(values) {
					const latest = await surface.state(read!, true);
					if (latest.revision !== Number(values.revision)) throw changed(surface.noun);
					const expected = [...original, ...written];
					if (
						written.some((value) => value === undefined) ||
						latest.children.length !== expected.length ||
						expected.some((value, index) => latest.children[index] !== value)
					)
						throw changed(surface.noun);
				},
			}),
		);
	}
	const imageToken = (index: number) => async (values: Readonly<Record<string, string>>) =>
		key
			? { clientToken: await feishuDocxClientToken({ documentId: id(values), key: `${key}\nimage`, batch: index }) }
			: {};
	for (const image of images) {
		const { index } = image;
		const block = (values: Readonly<Record<string, string>>) =>
			preview ? 'placeholder_block' : values[blockValue(index)]!;
		const uses = [...(created ? ['document_id'] : []), ...(preview ? [] : [blockValue(index)])];
		steps.push(
			feishuStep({
				tool: 'uploadDocxImage',
				label: `upload image ${index} of ${images.length}`,
				uses,
				// The file is read right before its upload, never while the plan is checked.
				deferInput: !preview,
				input: async (values) => ({
					documentId: id(values),
					blockId: block(values),
					fileName: image.name,
					...(preview ? { dryRun: true as const, byteLength: image.size } : { file: await image.read() }),
				}),
				produces: {
					name: tokenValue(index),
					format: FeishuDocxMediaTokenSchema,
					read: (output) => (output as { file_token?: unknown }).file_token,
					placeholder: 'placeholder_token',
				},
			}),
			feishuStep({
				tool: 'replaceDocxImage',
				label: `place image ${index} of ${images.length}`,
				uses: [...uses, tokenValue(index)],
				input: async (values) => ({
					documentId: id(values),
					blockId: block(values),
					token: values[tokenValue(index)]!,
					revisionId: -1,
					...(await imageToken(index)(values)),
				}),
				produces: revisionOf,
			}),
		);
	}
	return steps;
}

/** At most this many image block IDs are named in a report; the rest are counted. */
const IMAGE_BLOCKS_NAMED = 10;

/**
 * What the confirmed steps did, for a failure partway: the batches written, where, and what a rerun does. With
 * `images`, a failure among the image steps reports the document as written and names the image blocks still empty;
 * one before them says no image was uploaded.
 */
export function feishuBlockWriteProgress(
	surface: FeishuBlockSurface,
	target: FeishuBlockTarget,
	batches: () => number,
	newBlocks: () => number,
	images: () => number = () => 0,
) {
	const blocks = feishuBlockProgress(surface, target, batches, newBlocks);
	return (completed: number, values: Readonly<Record<string, string>>, outcome: FeishuCallOutcome) => {
		const total = batches();
		const count = images();
		const deletes = target.kind === 'existing' && target.mode === 'overwrite' && target.original.length > 0 ? 1 : 0;
		if (!count) return blocks(completed, values, outcome);
		if (completed < total + deletes)
			return `${blocks(completed, values, outcome)}; none of the ${count} image(s) were uploaded`;
		const done = completed - total - deletes;
		const placed = Math.floor(done / 2);
		const next = placed + 1;
		const empty: string[] = [];
		for (let index = next; index <= count; index++) {
			const id = values[blockValue(index)];
			if (id) empty.push(id);
		}
		const named =
			empty.length > IMAGE_BLOCKS_NAMED
				? `${empty.slice(0, IMAGE_BLOCKS_NAMED).join(', ')} and ${empty.length - IMAGE_BLOCKS_NAMED} more`
				: empty.join(', ');
		const where =
			target.kind === 'created'
				? `created document ${values.document_id}; ${wrote(total, total)}`
				: `${wrote(total, total)} to ${surface.noun} ${target.id}${deletes ? ' and deleted the previous blocks' : ''}`;
		const unknown =
			outcome !== 'unknown'
				? ''
				: done % 2
					? `; whether image ${next} was placed is unknown`
					: `; image ${next} may have been uploaded`;
		const remedy =
			target.kind === 'existing' && target.rerun
				? ''
				: '; insert them in Feishu (a rerun writes the whole content again)';
		return (
			`${where}; ${placed} of ${count} image(s) are in place and ${count - placed} are not` +
			`${named ? ` (empty image block(s) ${named})` : ''}${unknown}${remedy}`
		);
	};
}

/** The report for the batch steps and an overwrite's deletion. */
function feishuBlockProgress(
	surface: FeishuBlockSurface,
	target: FeishuBlockTarget,
	batches: () => number,
	newBlocks: () => number,
) {
	return (completed: number, values: Readonly<Record<string, string>>, outcome: FeishuCallOutcome) => {
		const total = batches();
		if (target.kind === 'created') {
			if (!completed)
				return outcome === 'unknown'
					? 'whether the document was created is unknown; rerunning may create another document'
					: 'no document was created';
			return `created document ${values.document_id}; ${wrote(Math.min(completed - 1, total), total)}; rerunning will create another document`;
		}
		const where = `${wrote(Math.min(completed, total), total)} to ${surface.noun} ${target.id}`;
		const rerun = target.rerun
			? target.rerun(Math.min(completed, total), outcome)
			: !target.key
				? 'rerunning will write the content again'
				: target.mode === 'append'
					? 'rerunning with the same --idempotency-key skips the batches already written'
					: // The batches written now count as old blocks for a rerun, whose layout check then stops before deleting.
						'a rerun with the same --idempotency-key skips the batches already written but deletes nothing, ' +
						'so the cleanup is manual';
		if (target.mode === 'append') return `${where}; ${rerun}`;
		const previous = target.original.length;
		if (completed < total) return `${where}; the previous blocks were kept; ${rerun}`;
		if (outcome === 'unknown')
			return `${where}; whether the ${previous} previous block(s) were deleted is unknown, check the ${surface.noun}`;
		return (
			`${where}; the new content is in place and the ${previous} previous block(s) were kept, so the ${surface.noun} ` +
			`needs manual cleanup (${newBlocks()} new top-level block(s))`
		);
	};
}
const wrote = (written: number, total: number) =>
	written ? `wrote batches 1..${written} of ${total}` : `wrote none of ${total} batches`;

/** Blocks whose content needs an upload after creation other than images (a file, a board); none is written. */
const UPLOADED_BLOCKS: ReadonlySet<number> = new Set([BlockType.file, BlockType.board]);

/** A source as compared with what the conversion lists: percent-decoded, without a leading `./`. */
const plainSource = (value: string) => {
	let text = value.trim();
	try {
		text = decodeURIComponent(text);
	} catch {
		// Compared as written.
	}
	return text.replace(/^\.\//u, '');
};
/** Whether a listed source is this image's destination, with its escapes resolved or as written. */
const sameImage = (url: string, image: FeishuImageFile) =>
	plainSource(url) === plainSource(image.src) || plainSource(url) === plainSource(image.written);

/**
 * The mentions and callouts of Markdown for a surface that reads them, checked before anything remote is read (a
 * marker it cannot read exactly is refused here, with a fixed message): their counts, for a preview.
 */
export async function feishuCheckExtendedMarkdown(
	surface: FeishuBlockSurface,
	markdown: string,
): Promise<{ mentions?: number; callouts?: number }> {
	if (!surface.extendedMarkdown) return {};
	try {
		const { mentions, callouts } = await feishuMarkdownExtensions(markdown);
		return { ...(mentions ? { mentions } : {}), ...(callouts ? { callouts } : {}) };
	} catch (error) {
		if (error instanceof FeishuMarkdownError) throw new FeishuFlowInputError(error.message);
		throw error;
	}
}

/**
 * Convert on the server and group the result for the surface. This is the guarantee against dropped or misplaced
 * images: the conversion returns Markdown images as image blocks with an empty token, listed in
 * `block_id_to_image_urls` with their sources (as the old wode-feishu-cli relies on). Those blocks, in document
 * order, must be exactly the local `images` in their order, and where Feishu lists a block's source it must be that
 * image's path; otherwise the write stops here, before anything is written. A surface that cannot take uploaded
 * images refuses any. Other uploaded blocks (files, boards), oversized, malformed or (for a flat surface) nested
 * trees stop here too. On a surface that reads them, mentions and callouts are marked before the conversion and
 * rebuilt from it; a marker that did not come back exactly where it was put stops the write too.
 */
export async function feishuConvertBlocks(
	read: FeishuPlanRead,
	markdown: string,
	surface: FeishuBlockSurface,
	images: readonly FeishuImageFile[] = [],
): Promise<{ batches: FeishuDocxBatch[]; images: FeishuBlockImage[] }> {
	const refuse = (error: unknown) =>
		error instanceof FeishuMarkdownError
			? new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, error.message, { dispatched: false })
			: error;
	let extensions: Awaited<ReturnType<typeof feishuMarkdownExtensions>> | undefined;
	try {
		if (surface.extendedMarkdown) extensions = await feishuMarkdownExtensions(markdown);
	} catch (error) {
		throw refuse(error);
	}
	const answer = await read('convertDocxMarkdown', { markdown: extensions?.markdown ?? markdown });
	let converted: typeof answer;
	try {
		converted = extensions ? extensions.restore(answer) : answer;
	} catch (error) {
		throw refuse(error);
	}
	const byId = new Map(converted.blocks.map((block) => [block.block_id, block]));
	const order: string[] = [];
	const seen = new Set<string>();
	const visit = (id: string, depth: number) => {
		const block = byId.get(id);
		if (!block || seen.has(id) || depth > 64) return;
		seen.add(id);
		if (block.block_type === BlockType.image) order.push(id);
		for (const child of block.children ?? []) visit(child, depth + 1);
	};
	for (const id of converted.first_level_block_ids) visit(id, 0);
	const listed = (converted as { block_id_to_image_urls?: unknown }).block_id_to_image_urls;
	const sources = new Map<string, string>();
	if (Array.isArray(listed))
		for (const item of listed) {
			const { block_id: id, image_url: url } = feishuAsRecord(item);
			if (typeof id === 'string' && typeof url === 'string') sources.set(id, url);
		}
	const count = Math.max(
		order.length,
		converted.blocks.filter((block) => block.block_type === BlockType.image).length,
		Array.isArray(listed) ? listed.length : 0,
	);
	if (count && !surface.uploadsImages)
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.InvalidInput,
			`The ${surface.noun} cannot hold Markdown images (${count}); remove them`,
		);
	if (order.length !== images.length)
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.InvalidInput,
			`Feishu converted ${order.length} image(s) but the Markdown lists ${images.length} local image(s); nothing was written`,
		);
	if (count !== order.length)
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.InvalidInput,
			'Feishu listed images the conversion did not place in the document; nothing was written',
		);
	// Where Feishu lists the sources, every image block must have one and it must be that image's destination; only
	// without any listed source does the order alone pair them (every destination was read unambiguously).
	if (sources.size) {
		if (order.some((id) => !sources.has(id)))
			throw new FeishuServiceError(
				FeishuServiceErrorCodes.InvalidInput,
				'Feishu listed the sources of only some converted images; nothing was written',
			);
		for (const [index, id] of order.entries())
			if (!sameImage(sources.get(id)!, images[index]!))
				throw new FeishuServiceError(
					FeishuServiceErrorCodes.InvalidInput,
					'Feishu converted the Markdown images in another order or to other sources than they are written; ' +
						'nothing was written',
				);
	}
	const uploaded = converted.blocks.filter((block) => UPLOADED_BLOCKS.has(block.block_type)).length;
	if (uploaded)
		throw new FeishuServiceError(
			FeishuServiceErrorCodes.InvalidInput,
			`Feishu docs cannot write ${uploaded} converted block(s) that need an upload (file or board)`,
		);
	const batches = surface.batches(converted as FeishuConverted);
	if (!batches.length)
		throw new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, 'The Markdown converted to no Docx blocks');
	return { batches, images: order.map((tempId, index) => ({ ...images[index]!, tempId })) };
}

/**
 * The plan for writing Markdown into an existing resource: convert, read its revision and top-level blocks at that
 * revision, then the batch steps (and for overwrite the checked deletion). A preview estimates the batches and
 * reads nothing.
 */
export function feishuBlockWritePlan(
	surface: FeishuBlockSurface,
	resource: {
		id: string;
		mode: FeishuBlockWriteMode;
		key?: string;
		markdown: string;
		images?: readonly FeishuImageFile[];
		/** The mentions and callouts {@link feishuCheckExtendedMarkdown} counted, for a preview. */
		extended?: { mentions?: number; callouts?: number };
	},
): FeishuPlan {
	let target: Extract<FeishuBlockTarget, { kind: 'existing' }> = {
		kind: 'existing',
		id: resource.id,
		revision: -1,
		original: [],
		mode: resource.mode,
		...(resource.key === undefined ? {} : { key: resource.key }),
	};
	let batches: readonly FeishuDocxBatch[] = [];
	let placed: readonly FeishuBlockImage[] = [];
	const images = resource.images ?? [];
	return {
		async build(read) {
			const converted = await feishuConvertBlocks(read, resource.markdown, surface, images);
			batches = converted.batches;
			placed = converted.images;
			const initial = await surface.state(read);
			target = { ...target, revision: initial.revision, original: initial.children };
			return feishuBlockWriteSteps(surface, target, batches, read, placed);
		},
		preview() {
			const estimated = feishuEstimateBlockWrite(resource.markdown, surface, images, resource.extended);
			return {
				steps: feishuBlockWriteSteps(surface, target, estimated.batches, undefined, images, true),
				info: estimated.info,
			};
		},
		progress: (completed, values, outcome) =>
			feishuBlockWriteProgress(
				surface,
				target,
				() => batches.length,
				() => batches.reduce((sum, batch) => sum + batch.childrenId.length, 0),
				() => placed.length,
			)(completed, values, outcome),
		detail: (completed, values) => feishuBlockWriteDetail(target, batches.length, placed.length, completed, values),
	};
}

/**
 * The facts of a block write that stopped after `completed` steps, for a caller that resumes or cleans up: the
 * batches written, whether an overwrite deleted the previous blocks, the images placed and the image blocks still
 * empty, and the latest revision a step returned.
 */
export function feishuBlockWriteDetail(
	target: FeishuBlockTarget,
	total: number,
	images: number,
	completed: number,
	values: Readonly<Record<string, string>>,
): Record<string, unknown> {
	const created = target.kind === 'created';
	const creates = created ? 1 : 0;
	const deletes = target.kind === 'existing' && target.mode === 'overwrite' && target.original.length > 0 ? 1 : 0;
	const written = Math.max(0, Math.min(completed - creates, total));
	const done = Math.max(0, completed - creates - total - deletes);
	const placed = Math.floor(done / 2);
	const empty: string[] = [];
	for (let index = placed + 1; index <= images; index++) {
		const id = values[blockValue(index)];
		if (id) empty.push(id);
	}
	return {
		...(created ? (values.document_id ? { documentId: values.document_id } : {}) : { id: target.id }),
		batches: { written, total },
		...(deletes ? { deleted: completed > creates + total } : {}),
		...(images ? { images: { placed, total: images, empty } } : {}),
		...(values.revision ? { revision: Number(values.revision) } : {}),
	};
}

/**
 * A preview: batches estimated from the Markdown, nothing converted or read; local images count with the sizes
 * checked when they were found (their content is never read), and mentions and callouts as counted (`extended`).
 */
export function feishuEstimateBlockWrite(
	markdown: string,
	surface: FeishuBlockSurface,
	images: readonly FeishuImageFile[] = [],
	extended: { mentions?: number; callouts?: number } = {},
) {
	const count = surface.estimate(markdown);
	return {
		batches: Array.from({ length: count }, () => ({
			childrenId: ['placeholder_block'],
			descendants: [{ block_id: 'placeholder_block', block_type: BlockType.text }],
		})),
		info: {
			estimated: true,
			batches: count,
			...(images.length
				? { images: { count: images.length, bytes: images.reduce((sum, image) => sum + image.size, 0) } }
				: {}),
			...extended,
		},
	};
}

export const FEISHU_DOCX_DOCUMENT_ID = z.string().regex(/^[A-Za-z0-9_-]{1,256}$/u);
/** Placeholder that fits the document ID format; it only stands in for validation and previews. */
export const FEISHU_PLACEHOLDER_DOCUMENT = 'placeholder_document_id';

const docxRevision = {
	name: 'revision',
	format: FEISHU_BLOCK_REVISION,
	read: (output: unknown) => feishuRevisionText((output as { document_revision_id?: unknown }).document_revision_id),
	placeholder: '0',
} as const;

/**
 * A Docx document: descendant batches of about 200 blocks appended at the end, and the document revision with its
 * page block's children (the page block's ID is the document ID). It takes uploaded images, and mentions and callouts
 * as `docs pull` writes them unless `extended` is false (a push of a file pulled in an older format sends them as text).
 */
export const feishuDocxSurface = (documentId: string, extended = true): FeishuBlockSurface => ({
	noun: 'document',
	uploadsImages: true,
	extendedMarkdown: extended,
	batches: (converted) => feishuDocxBatches(converted),
	estimate: (markdown) => feishuEstimateDocxBatches(feishuEstimateDocxBlocks(markdown)),
	async state(read, latest) {
		const document = await read('getDocxDocument', { documentId });
		const revision = document.document?.revision_id;
		if (typeof revision !== 'number' || !Number.isInteger(revision) || revision < 0)
			throw new FeishuServiceError(
				FeishuServiceErrorCodes.OperationFailed,
				'Feishu did not return the document revision',
			);
		const page = await read('getDocxBlock', { documentId, blockId: documentId, revisionId: latest ? -1 : revision });
		return { revision, children: page.block.children ?? [] };
	},
	createStep: (batch, step) =>
		feishuStep({
			tool: 'createDocxBlockDescendants',
			label: step.label,
			uses: step.uses,
			input: async (values) => ({
				documentId: step.id(values),
				blockId: step.id(values),
				childrenId: batch.childrenId,
				descendants: batch.descendants,
				// -1 appends at the end: a rerun with the same key then resumes after the batches already written.
				index: -1,
				revisionId: step.revision(values),
				...(await step.token(values)),
			}),
			// One checked mapping of the answer: the top-level IDs the check before deleting compares and the image block
			// IDs the uploads target all come from it; an ambiguous one stops the flow before any of them.
			verify: (output) => void step.relations(output),
			produces: step.extra?.length ? [docxRevision, ...step.extra] : docxRevision,
			confirmed: (output) => {
				const mapping = step.relations(output);
				step.confirmed(batch.childrenId.map((id) => mapping.get(id)));
			},
		}),
	deleteStep: (count, step) =>
		feishuStep({
			tool: 'deleteDocxBlockChildren',
			label: step.label,
			uses: step.uses,
			input: async (values) => ({
				documentId: step.id(values),
				blockId: step.id(values),
				startIndex: 0,
				endIndex: count,
				revisionId: step.revision(values),
				...(await step.token(values)),
			}),
			produces: docxRevision,
			...(step.check ? { check: step.check } : {}),
		}),
});

export const feishuCreateDocxStep = (title: string, folderToken: string | undefined, chain: boolean) =>
	feishuStep({
		tool: 'createDocxDocument',
		label: 'create the document',
		input: () => ({ title, folderToken }),
		...(chain
			? {
					produces: [
						{
							name: 'document_id',
							format: FEISHU_DOCX_DOCUMENT_ID,
							read: (output: unknown) => (output as { document?: { document_id?: unknown } }).document?.document_id,
							placeholder: FEISHU_PLACEHOLDER_DOCUMENT,
						},
						{
							name: 'revision',
							format: FEISHU_BLOCK_REVISION,
							read: (output: unknown) =>
								feishuRevisionText((output as { document?: { revision_id?: unknown } }).document?.revision_id),
							placeholder: '0',
						},
					],
				}
			: {}),
	});

const ANNOUNCEMENT_PAGE_SIZE = 500;
/** Pages of announcement blocks read before writing or deleting, as the old wode-feishu-cli bounds its sync. */
const PAGES_MAX = 20;
/** Stands in for the page block in a preview; a real plan uses the one the listing returns. */
const PLACEHOLDER_PAGE = 'placeholder_page_block';

const planError = (message: string) => new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, message);
const announcementRevision = {
	name: 'revision',
	format: z.string().regex(/^\d{1,15}$/u),
	read: (output: unknown) => {
		const value = (output as { revision_id?: unknown }).revision_id;
		return typeof value === 'number' ? String(value) : undefined;
	},
	placeholder: '0',
} as const;

/** The announcement of one chat; its page block is learned from the listing, so the surface keeps it once read. */
export function feishuAnnouncementSurface(chatId: string): FeishuBlockSurface {
	let pageId = PLACEHOLDER_PAGE;
	return {
		noun: 'announcement',
		batches: (converted) => feishuFlatDocxBatches(converted, s.FEISHU_ANNOUNCEMENT_CHILDREN_MAX),
		estimate: (markdown) =>
			Math.max(1, Math.ceil(feishuEstimateDocxBlocks(markdown).length / s.FEISHU_ANNOUNCEMENT_CHILDREN_MAX)),
		async state(read, latest) {
			const meta = await read('getChatAnnouncement', { chatId });
			if (meta.announcement_type !== undefined && meta.announcement_type !== 'docx')
				throw new FeishuServiceError(
					FeishuServiceErrorCodes.InvalidInput,
					'The chat has a legacy (non-docx) announcement, which this command cannot write',
				);
			const revision = meta.revision_id;
			if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
				throw planError('Feishu did not return the announcement revision');
			// Every page through the shared page follower, as the plan's bound account: a missing or repeated cursor is a
			// protocol error, not the end of the list.
			const listed = await feishuFollowPages(
				(pageToken) =>
					read('listChatAnnouncementBlocks', {
						chatId,
						pageSize: ANNOUNCEMENT_PAGE_SIZE,
						revisionId: latest ? -1 : revision,
						...(pageToken ? { pageToken } : {}),
					}),
				{ limit: PAGES_MAX, itemsKey: 'items', label: 'announcement blocks' },
			);
			if (listed.hasMore) throw planError(`The announcement has more than ${PAGES_MAX} pages of blocks`);
			const roots = (listed.items as { block_id?: string; block_type?: number; children?: string[] }[]).filter(
				(item) => item.block_type === BlockType.page,
			);
			if (roots.length > 1) throw planError('The announcement returned more than one page block');
			const root = roots[0];
			if (!root?.block_id) throw planError('The announcement has no page block');
			pageId = root.block_id;
			return { revision, children: root.children ?? [] };
		},
		createStep: (batch, step) =>
			feishuStep({
				tool: 'createChatAnnouncementBlocks',
				label: step.label,
				uses: step.uses,
				input: async (values) => ({
					chatId,
					blockId: pageId,
					// The API assigns IDs and takes no nesting; the batches are flat, so only the content goes.
					children: batch.descendants.map(({ block_id: _id, children: _children, ...block }) => block),
					// After the blocks already there: the explicit end of the page, as the API documents no -1 here.
					index: step.at(),
					revisionId: step.revision(values),
					...(await step.token(values)),
				}),
				produces: announcementRevision,
				confirmed: (output) => {
					const created = (output as { children?: unknown }).children;
					const ids = Array.isArray(created) ? created.map((child) => (child as { block_id?: unknown })?.block_id) : [];
					step.confirmed(
						batch.childrenId.map((_, index) => (typeof ids[index] === 'string' ? (ids[index] as string) : undefined)),
					);
				},
			}),
		deleteStep: (count, step) =>
			feishuStep({
				tool: 'deleteChatAnnouncementBlocks',
				label: step.label,
				uses: step.uses,
				input: async (values) => ({
					chatId,
					blockId: pageId,
					startIndex: 0,
					endIndex: count,
					revisionId: step.revision(values),
					...(await step.token(values)),
				}),
				produces: announcementRevision,
				...(step.check ? { check: step.check } : {}),
			}),
	};
}

/**
 * A new Docx document, then (with Markdown) its content: the create step hands the document ID and revision to the
 * batches. A preview estimates the batches from the Markdown. Images are not uploaded into a new document (write them
 * after it exists).
 */
export function feishuCreateDocxPlan(request: {
	title: string;
	folderToken?: string;
	markdown: string;
	/** The mentions and callouts {@link feishuCheckExtendedMarkdown} counted, for a preview. */
	extended?: { mentions?: number; callouts?: number };
}): FeishuPlan {
	const { title, folderToken: folder, markdown, extended } = request;
	const surface = feishuDocxSurface(FEISHU_PLACEHOLDER_DOCUMENT);
	const target: FeishuBlockTarget = { kind: 'created' };
	let batches: readonly FeishuDocxBatch[] = [];
	return {
		async build(read) {
			batches = (await feishuConvertBlocks(read, markdown, surface)).batches;
			return [feishuCreateDocxStep(title, folder, true), ...feishuBlockWriteSteps(surface, target, batches)];
		},
		preview() {
			const estimated = feishuEstimateBlockWrite(markdown, surface, [], extended);
			return {
				steps: [
					feishuCreateDocxStep(title, folder, true),
					...feishuBlockWriteSteps(surface, target, estimated.batches),
				],
				info: estimated.info,
			};
		},
		progress: feishuBlockWriteProgress(
			surface,
			target,
			() => batches.length,
			() => 0,
		),
		detail: (completed, values) => feishuBlockWriteDetail(target, batches.length, 0, completed, values),
	};
}

/** Every tool a Markdown write into a Docx document may call (with `deleteDocxBlockChildren` to overwrite). */
export const FEISHU_DOCX_WRITE_TOOLS = [
	'convertDocxMarkdown',
	'getDocxDocument',
	'getDocxBlock',
	'createDocxBlockDescendants',
	'uploadDocxImage',
	'replaceDocxImage',
] as const;
/** Every tool a Markdown write into a chat announcement may call (with `deleteChatAnnouncementBlocks` to overwrite). */
export const FEISHU_ANNOUNCEMENT_WRITE_TOOLS = [
	'convertDocxMarkdown',
	'getChatAnnouncement',
	'listChatAnnouncementBlocks',
	'createChatAnnouncementBlocks',
] as const;
export const FEISHU_DOCX_CREATE_TOOLS = [
	'createDocxDocument',
	'convertDocxMarkdown',
	'createDocxBlockDescendants',
] as const;

/** Where Markdown goes: an existing Docx document, a new one, or the upgraded announcement of a chat. */
export type FeishuMarkdownTarget =
	| { docx: string }
	| { create: { title: string; folderToken?: string } }
	| { announcement: string };

export interface FeishuWriteMarkdownInput {
	target: FeishuMarkdownTarget;
	markdown: string;
	/** `append` (default) or `overwrite` (new blocks first, the old ones deleted after a layout check). */
	mode?: FeishuBlockWriteMode;
	/** Makes a rerun send the same per-batch `client_token`, so Feishu can skip batches already written. */
	idempotencyKey?: string;
}

export interface FeishuWriteMarkdownResult {
	/** The document written (the new one for `create`), or the chat whose announcement was written. */
	documentId?: string;
	chatId?: string;
	/** The revision the last step returned. */
	revision?: number;
	/** The last step's answer, with what each step produced (`steps`). */
	output: unknown;
}

/**
 * Write Markdown into a Docx document (append or overwrite), a new document, or a chat announcement: Feishu converts
 * it, the blocks go in batches chained by revision, an overwrite deletes the previous blocks only after a layout
 * check, and (a Docx document only) the Markdown's images are uploaded into their blocks, each opened by its
 * destination through `ports.source`. Every call is bound to one caller. A failure partway throws a
 * {@link FeishuFlowError} whose report says what was written (`detail`: batches, deletion, images placed and the image
 * blocks still empty). A dry run estimates the batches and previews the requests.
 */
export async function feishuWriteMarkdown(
	service: IFeishuService,
	input: FeishuWriteMarkdownInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuWriteMarkdownResult | FeishuFlowPreview> {
	const { target } = input;
	const mode = input.mode ?? 'append';
	const key = input.idempotencyKey;
	if (key !== undefined && !FEISHU_IDEMPOTENCY_KEY.safeParse(key).success)
		throw new FeishuFlowInputError('The idempotency key must be 1 to 128 printable ASCII characters without spaces');
	const { markdown, images: count } = feishuDocxMarkdown(input.markdown);
	if (!markdown) throw new FeishuFlowInputError('Feishu Markdown must not be empty');
	if ('create' in target) {
		if (count)
			throw new FeishuFlowInputError(
				`A new document cannot upload Markdown images (${count}); create it, then write the Markdown into it`,
			);
		const extended = await feishuCheckExtendedMarkdown(feishuDocxSurface(FEISHU_PLACEHOLDER_DOCUMENT), markdown);
		const plan = withResult(feishuCreateDocxPlan({ ...target.create, markdown, extended }), {});
		return (await feishuRunPlan(service, 'docs create', plan, FEISHU_DOCX_CREATE_TOOLS, options)) as never;
	}
	if ('announcement' in target) {
		if (count)
			throw new FeishuFlowInputError(`A chat announcement cannot upload Markdown images (${count}); remove them`);
		const plan = withResult(
			feishuBlockWritePlan(feishuAnnouncementSurface(target.announcement), {
				id: target.announcement,
				mode,
				...(key === undefined ? {} : { key }),
				markdown,
			}),
			{ chatId: target.announcement },
		);
		const tools = [
			...FEISHU_ANNOUNCEMENT_WRITE_TOOLS,
			...(mode === 'overwrite' ? (['deleteChatAnnouncementBlocks'] as const) : []),
		];
		return (await feishuRunPlan(service, 'chat update-announcement', plan, tools, options)) as never;
	}
	const documentId = feishuParseFlowInput(FEISHU_DOCX_DOCUMENT_ID, target.docx);
	const source = options.ports?.source;
	if (count && !source)
		throw new FeishuFlowInputError(`The Markdown has ${count} image(s); pass ports.source to read them`);
	const images = count && source ? await feishuMarkdownImageFiles(markdown, source, options.signal) : [];
	const surface = feishuDocxSurface(documentId);
	const plan = withResult(
		feishuBlockWritePlan(surface, {
			id: documentId,
			mode,
			...(key === undefined ? {} : { key }),
			markdown,
			images,
			extended: await feishuCheckExtendedMarkdown(surface, markdown),
		}),
		{ documentId },
	);
	const tools = [...FEISHU_DOCX_WRITE_TOOLS, ...(mode === 'overwrite' ? (['deleteDocxBlockChildren'] as const) : [])];
	return (await feishuRunPlan(service, 'docs write', plan, tools, options)) as never;
}

/** A write plan whose result is the written resource and its latest revision, from what the steps produced. */
const withResult = (plan: FeishuPlan, ids: { documentId?: string; chatId?: string }): FeishuPlan => ({
	...plan,
	result: (done): FeishuWriteMarkdownResult => ({
		...ids,
		...(done.values.document_id ? { documentId: done.values.document_id } : {}),
		...(done.values.revision ? { revision: Number(done.values.revision) } : {}),
		output: done.output,
	}),
});
