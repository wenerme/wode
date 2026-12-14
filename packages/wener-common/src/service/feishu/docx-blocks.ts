import { BlockType } from '@wener/client/feishu/document';
import { sha256 } from '@wener/utils';
import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';
import { FEISHU_DOCX_DESCENDANTS_MAX } from './schema/docs';

/**
 * Pure Docx write planning: split converted blocks into descendant batches, estimate them from Markdown for a
 * preview, and derive idempotency tokens. No I/O.
 */

/**
 * Blocks per request the planner aims for, as the old wode-feishu-cli (`TARGET_DESCENDANTS_PER_REQUEST`): a
 * conservative target below the API's 1000-block limit. A top-level block and its subtree are never split.
 */
export const FEISHU_DOCX_BATCH_TARGET = 200;
/**
 * User mentions per request, at most: the limit Feishu documents for one text update (`mention_user`, 100), kept for
 * the descendant API too, where no limit is documented.
 */
export const FEISHU_DOCX_MENTIONS_MAX = 100;

/** The user mentions in a block's text elements. */
function mentionsIn(block: FeishuDocxConvertedBlock): number {
	let count = 0;
	for (const value of Object.values(block)) {
		const elements = value && typeof value === 'object' ? (value as { elements?: unknown }).elements : undefined;
		if (Array.isArray(elements))
			for (const element of elements) if (element && typeof element === 'object' && 'mention_user' in element) count++;
	}
	return count;
}

export type FeishuDocxConvertedBlock = { block_id: string; block_type: number; children?: string[] } & Record<
	string,
	unknown
>;
export interface FeishuDocxBatch {
	childrenId: string[];
	descendants: FeishuDocxConvertedBlock[];
}

/**
 * As the old CLI `cleanBlock`: drop the read-only `parent_id`, keep only the writable table properties (a converted
 * table also carries `cells` and `merge_info`, which the create APIs refuse), and write an image block empty
 * (`image: {}`, as lark-cli creates one before its upload).
 */
function writable(block: FeishuDocxConvertedBlock): FeishuDocxConvertedBlock {
	const { parent_id: _parent, ...rest } = block;
	// An image block is written empty and filled after its upload; the create APIs refuse a token (1770001).
	if (rest.block_type === BlockType.image)
		return {
			block_id: rest.block_id,
			block_type: BlockType.image,
			image: {},
			...(rest.children ? { children: rest.children } : {}),
		};
	if (rest.block_type !== BlockType.table || !rest.table || typeof rest.table !== 'object') return rest;
	const property = ((rest.table as { property?: Record<string, unknown> }).property ?? {}) as Record<string, unknown>;
	const keep = ['row_size', 'column_size', 'column_width', 'header_row', 'header_column'];
	return {
		...rest,
		table: { property: Object.fromEntries(keep.filter((key) => key in property).map((key) => [key, property[key]])) },
	};
}

/** A plan that cannot be written, with a fixed message and before any write. */
const planError = (message: string) => new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message);

/**
 * Group the converted top-level blocks, each with its whole subtree, into batches of about
 * `FEISHU_DOCX_BATCH_TARGET` blocks and at most `FEISHU_DOCX_MENTIONS_MAX` user mentions. The conversion must be a
 * forest: unique block IDs, unique roots, every child present, no block reached twice (shared or cyclic) and none
 * left over. Anything else would drop or repeat content, so it is refused before any write. A subtree larger than
 * the API limit, or with more mentions than one request takes, cannot be written.
 */
export function feishuDocxBatches(convert: {
	first_level_block_ids: readonly string[];
	blocks: readonly FeishuDocxConvertedBlock[];
}): FeishuDocxBatch[] {
	const byId = new Map<string, FeishuDocxConvertedBlock>();
	for (const block of convert.blocks) {
		if (byId.has(block.block_id)) throw planError('The Markdown conversion returned a duplicate block ID');
		byId.set(block.block_id, block);
	}
	const seen = new Set<string>();
	const subtree = (root: string) => {
		const out: FeishuDocxConvertedBlock[] = [];
		const visit = (id: string) => {
			const block = byId.get(id);
			if (!block) throw planError('The Markdown conversion returned an incomplete block tree');
			if (seen.has(id)) throw planError('The Markdown conversion returned a block reached twice');
			seen.add(id);
			out.push(writable(block));
			for (const child of block.children ?? []) visit(child);
		};
		visit(root);
		return out;
	};
	const batches: FeishuDocxBatch[] = [];
	let current: FeishuDocxBatch = { childrenId: [], descendants: [] };
	let mentions = 0;
	for (const id of convert.first_level_block_ids) {
		const blocks = subtree(id);
		if (blocks.length > FEISHU_DOCX_DESCENDANTS_MAX)
			throw planError(
				`A Markdown block converts to more than ${FEISHU_DOCX_DESCENDANTS_MAX} Docx blocks; split it (for example a large table)`,
			);
		const mentioned = blocks.reduce((sum, block) => sum + mentionsIn(block), 0);
		if (mentioned > FEISHU_DOCX_MENTIONS_MAX)
			throw planError(`A Markdown block holds more than ${FEISHU_DOCX_MENTIONS_MAX} user mentions; split it`);
		if (
			current.childrenId.length &&
			(current.descendants.length + blocks.length > FEISHU_DOCX_BATCH_TARGET ||
				mentions + mentioned > FEISHU_DOCX_MENTIONS_MAX)
		) {
			batches.push(current);
			current = { childrenId: [], descendants: [] };
			mentions = 0;
		}
		current.childrenId.push(id);
		mentions += mentioned;
		for (const block of blocks) current.descendants.push(block);
	}
	if (current.childrenId.length) batches.push(current);
	if (seen.size !== byId.size) throw planError('The Markdown conversion returned blocks outside the document tree');
	return batches;
}

/**
 * A rough block count per top-level Markdown block, for a preview that sends nothing: a fenced code block,
 * heading, list item, quote line, rule or paragraph is one block; a table is one block plus a cell and a text
 * block per cell. The server conversion decides the real count.
 */
export function feishuEstimateDocxBlocks(markdown: string): number[] {
	const sizes: number[] = [];
	const lines = markdown.split('\n');
	for (let index = 0; index < lines.length; index++) {
		const line = lines[index]!;
		if (!line.trim()) continue;
		const fence = /^(```|~~~)/u.exec(line)?.[1];
		if (fence) {
			while (index + 1 < lines.length && !lines[index + 1]!.startsWith(fence)) index++;
			index++;
			sizes.push(1);
			continue;
		}
		if (line.trimStart().startsWith('|')) {
			let rows = 0;
			let columns = 0;
			for (; index < lines.length && lines[index]!.trimStart().startsWith('|'); index++) {
				const row = lines[index]!.trim();
				if (/^\|[\s:|-]+\|$/u.test(row)) continue;
				rows++;
				columns = Math.max(columns, row.replace(/^\||\|$/gu, '').split('|').length);
			}
			index--;
			sizes.push(1 + rows * columns * 2);
			continue;
		}
		if (/^\s*(#{1,9}\s|[-*+]\s|\d+[.)]\s|>|(?:[-*_]\s*){3,}$)/u.test(line)) {
			sizes.push(1);
			continue;
		}
		// A paragraph runs until a blank line or another block.
		while (
			index + 1 < lines.length &&
			lines[index + 1]!.trim() &&
			!/^\s*(#|[-*+]\s|\d+[.)]\s|>|\||```|~~~)/u.test(lines[index + 1]!)
		)
			index++;
		sizes.push(1);
	}
	return sizes;
}

/**
 * Flat batches for a surface without a descendant API (the group announcement creates children one level at a
 * time): the conversion must be a forest of single blocks (no nested lists, quotes, callouts or tables), split into
 * runs of at most `size` top-level blocks. Anything nested is refused before any write.
 */
export function feishuFlatDocxBatches(
	convert: { first_level_block_ids: readonly string[]; blocks: readonly FeishuDocxConvertedBlock[] },
	size: number,
): FeishuDocxBatch[] {
	const blocks = feishuDocxBatches(convert).flatMap((batch) => batch.descendants);
	if (blocks.some((block) => block.children?.length))
		throw planError(
			'The Markdown converted to nested blocks (nested lists, quotes, callouts or tables), which this target ' +
				'cannot write; use flat paragraphs, headings, list items and code blocks',
		);
	const batches: FeishuDocxBatch[] = [];
	for (let start = 0; start < blocks.length; start += size) {
		const run = blocks.slice(start, start + size);
		batches.push({ childrenId: run.map((block) => block.block_id), descendants: run });
	}
	return batches;
}

/** The batch count the same grouping would give for estimated block sizes (at least one). */
export function feishuEstimateDocxBatches(sizes: readonly number[]): number {
	let batches = 0;
	let current = 0;
	for (const size of sizes) {
		if (current && current + size > FEISHU_DOCX_BATCH_TARGET) {
			batches++;
			current = 0;
		}
		current += size;
	}
	return Math.max(1, batches + (current ? 1 : 0));
}

/**
 * The idempotency token of one batch with `--idempotency-key`, UUID-shaped (version 8 layout): a digest of the
 * document, the key and the batch number only, so a rerun with the same key sends the same tokens.
 */
export async function feishuDocxClientToken(parts: {
	documentId: string;
	key: string;
	batch: number;
}): Promise<string> {
	const hex = await sha256(`${parts.documentId}\n${parts.key}\n${parts.batch}`, 'hex');
	const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
