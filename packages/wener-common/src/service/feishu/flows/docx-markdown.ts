import { buildMarkdownFromDocBlock, type FeishuMarkdownBlock } from '@wener/client/feishu/docs/markdown';
import { BlockType } from '@wener/client/feishu/document';
import { FeishuFlowInputError } from './report';

/**
 * The fields the conversion walks: an ID, a numeric type and child IDs. Type-specific payloads are read
 * defensively by the converter, and any failure there becomes the fixed error below.
 */
function isWalkableBlock(block: Readonly<Record<string, unknown>>): block is FeishuMarkdownBlock {
	const { block_id: id, block_type: type, children } = block;
	return (
		typeof id === 'string' &&
		typeof type === 'number' &&
		(children === undefined || (Array.isArray(children) && children.every((child) => typeof child === 'string')))
	);
}

/**
 * Render a document's blocks as Markdown. `maxBlocks` bounds the input (one page of 500 by default; an export of
 * several pages raises it), and `imageUrl` maps an image token to the link written for it (the token itself by
 * default).
 */
export function renderDocxMarkdown(
	input: readonly Record<string, unknown>[],
	options: { maxBlocks?: number; imageUrl?: (token: string) => string } = {},
): string {
	const invalid = () =>
		new FeishuFlowInputError('Docx blocks are not suitable for Markdown conversion; use raw block output');
	if (input.length > (options.maxBlocks ?? 500)) throw invalid();
	const blocks = new Map<string, readonly string[]>();
	const referenced = new Set<string>();
	let cells = 0;
	const walkable: FeishuMarkdownBlock[] = [];
	for (const block of input) {
		if (!isWalkableBlock(block)) throw invalid();
		walkable.push(block);
		const { block_id: id, children = [], table } = block;
		if (blocks.has(id) || children.length > input.length) throw invalid();
		for (const child of children) {
			if (referenced.has(child)) throw invalid();
			referenced.add(child);
		}
		blocks.set(id, children);
		if (block.block_type === BlockType.table && table && typeof table === 'object' && 'property' in table) {
			const dimensions = table.property as { row_size?: unknown; column_size?: unknown } | undefined;
			const rows = dimensions?.row_size;
			const columns = dimensions?.column_size;
			if (
				typeof rows !== 'number' ||
				typeof columns !== 'number' ||
				!Number.isSafeInteger(rows) ||
				!Number.isSafeInteger(columns) ||
				rows < 1 ||
				columns < 1 ||
				(cells += rows * columns) > 10_000
			)
				throw invalid();
		}
	}
	// The existing converter walks nested children recursively. Reject cycles and deep trees first.
	const visited = new Set<string>();
	function visit(id: string, depth: number) {
		if (depth > 64 || visited.has(id)) throw invalid();
		visited.add(id);
		for (const child of blocks.get(id) ?? []) visit(child, depth + 1);
	}
	for (const id of blocks.keys()) if (!referenced.has(id)) visit(id, 0);
	if ([...blocks.keys()].some((id) => !visited.has(id))) throw invalid();
	try {
		return buildMarkdownFromDocBlock(walkable, options.imageUrl ? { imageTokenToUrl: options.imageUrl } : undefined);
	} catch {
		throw invalid();
	}
}
