/**
 * Feishu Document Block to Markdown converter.
 *
 * Standalone module — no third-party dependencies, pure functions, zero side effects.
 * Input: flat array of blocks from docx.documentBlock.list() API.
 * Output: formatted Markdown string.
 *
 * @module feishu-docx-markdown
 */

import { BlockType } from '../../document';
import {
	feishuCalloutMarker,
	feishuEscapeMarkdownText,
	type FeishuInlinePart,
	feishuJoinInlineMarkdown,
} from './extensions';

// ---- Public API ----

export interface ConvertOptions {
	/** Convert image token to a downloadable URL. Defaults to `![](token)` */
	imageTokenToUrl?: (token: string) => string;
	/** Convert file token to a downloadable URL */
	fileTokenToUrl?: (token: string) => string;
	/** Include document title from the page block. Default: true */
	includeTitle?: boolean;
	/**
	 * Include block IDs as HTML comments for agent-driven editing.
	 * When enabled, each block is prefixed with `<!-- block:BLOCK_ID -->`.
	 * Images/files use block_id in alt text / reference for easy identification.
	 */
	includeBlockId?: boolean;
	/**
	 * Pre-resolved context data for enriching block rendering.
	 * Populated externally (e.g. via API calls) before calling the converter.
	 * Keys are entity IDs (task_id, user_id), values are display info.
	 */
	entityInfo?: Record<string, EntityInfo>;
}

export interface EntityInfo {
	/** Display label (task summary, user name, etc.) */
	label?: string;
	/** Link URL */
	href?: string;
	/** Extra metadata (e.g. completed, due date) */
	[key: string]: unknown;
}

/**
 * Convert an array of Feishu document blocks to a Markdown string.
 *
 * @param blocks - Flat array of blocks from `client.docx.documentBlock.list()`
 * @param options - Conversion options
 * @returns Formatted Markdown string
 */
export function buildMarkdownFromDocBlock(blocks: FeishuMarkdownBlock[], options?: ConvertOptions): string {
	const opts: Required<ConvertOptions> = {
		imageTokenToUrl: options?.imageTokenToUrl ?? ((token) => token),
		fileTokenToUrl: options?.fileTokenToUrl ?? ((token) => token),
		includeTitle: options?.includeTitle ?? true,
		includeBlockId: options?.includeBlockId ?? false,
		entityInfo: options?.entityInfo ?? {},
	};

	const blockMap = buildBlockMap(blocks);
	const pageBlock = blocks.find((b) => b.block_type === BlockType.page);
	if (!pageBlock) return '';

	const lines: string[] = [];

	// Render page title
	let pageTitleText = '';
	if (opts.includeTitle) {
		pageTitleText = renderElements(getBlockTextData(pageBlock)?.elements, opts).trim();
		if (pageTitleText) {
			if (opts.includeBlockId) {
				lines.push(`<!-- block:${pageBlock.block_id} -->`);
			}
			lines.push(`# ${pageTitleText}`);
			lines.push('');
		}
	}

	// Render top-level children in order
	const children = pageBlock.children || [];
	const rendered: RenderedBlock[] = [];
	let orderedCounter = 0;
	for (let i = 0; i < children.length; i++) {
		const child = blockMap.get(children[i]);
		if (!child) continue;

		// Skip first heading if it duplicates the page title
		if (i === 0 && pageTitleText && child.block_type === BlockType.heading1) {
			const h1Text = renderElements(getBlockTextData(child)?.elements, opts).trim();
			if (h1Text === pageTitleText) continue;
		}

		// Track ordered list numbering
		if (child.block_type === BlockType.ordered) {
			orderedCounter++;
		} else {
			orderedCounter = 0;
		}

		const text = renderBlock(child, blockMap, opts, 0, orderedCounter);
		if (text) {
			rendered.push({ block: child, text });
		}
	}

	const head = lines.length ? `${lines.join('\n')}\n` : '';
	return `${`${head}${joinBlocks(rendered, opts)}`.replace(/\n{3,}/g, '\n\n').trim()}\n`;
}

/** A block and its rendered Markdown (ending with a line break). */
interface RenderedBlock {
	block: FeishuMarkdownBlock;
	text: string;
}

const LIST_ITEMS: ReadonlySet<number> = new Set([BlockType.bullet, BlockType.ordered, BlockType.todo]);
/** Whether a block's own text holds a user mention. */
const holdsMention = (block: FeishuMarkdownBlock) =>
	getBlockTextData(block)?.elements?.some((element) => element.mention_user) ?? false;

/**
 * Blocks rendered one after another, as a document body: one blank line apart, except neighbouring list items, which
 * stay one tight list. A list item holding a user mention stands apart from its neighbours by blank lines, so a write
 * reads it as a paragraph of its own (`extensions.ts` needs each one that holds a mention to convert to one block).
 * With block IDs (`includeBlockId`) every block stands apart.
 */
function joinBlocks(rendered: readonly RenderedBlock[], opts: Required<ConvertOptions>): string {
	const tight = (previous: FeishuMarkdownBlock, current: FeishuMarkdownBlock) =>
		!opts.includeBlockId &&
		LIST_ITEMS.has(previous.block_type) &&
		LIST_ITEMS.has(current.block_type) &&
		!holdsMention(previous) &&
		!holdsMention(current);
	let out = '';
	for (const [index, entry] of rendered.entries()) {
		if (index && !tight(rendered[index - 1]!.block, entry.block)) out += '\n';
		out += entry.text;
	}
	return out;
}

/** Child blocks rendered as a document body of their own (a callout's), numbered lists counted as at the top. */
function renderBody(
	children: readonly string[],
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
): string {
	const rendered: RenderedBlock[] = [];
	let orderedCounter = 0;
	for (const id of children) {
		const child = blockMap.get(id);
		if (!child) continue;
		orderedCounter = child.block_type === BlockType.ordered ? orderedCounter + 1 : 0;
		const text = renderBlock(child, blockMap, opts, 0, orderedCounter);
		if (text) rendered.push({ block: child, text });
	}
	return joinBlocks(rendered, opts)
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

// ---- Code Language Map ----

const CODE_LANG_MAP: Record<number, string> = {
	1: 'text',
	2: 'abap',
	3: 'ada',
	4: 'apache',
	5: 'apex',
	6: 'assembly',
	7: 'bash',
	8: 'csharp',
	9: 'cpp',
	10: 'c',
	11: 'cobol',
	12: 'css',
	13: 'coffeescript',
	14: 'd',
	15: 'dart',
	16: 'delphi',
	17: 'django',
	18: 'dockerfile',
	19: 'erlang',
	20: 'fortran',
	21: 'foxpro',
	22: 'go',
	23: 'groovy',
	24: 'html',
	25: 'htmlbars',
	26: 'http',
	27: 'haskell',
	28: 'json',
	29: 'java',
	30: 'javascript',
	31: 'julia',
	32: 'kotlin',
	33: 'latex',
	34: 'lisp',
	35: 'logo',
	36: 'lua',
	37: 'matlab',
	38: 'makefile',
	39: 'markdown',
	40: 'nginx',
	41: 'objectivec',
	42: 'openedge-abl',
	43: 'php',
	44: 'perl',
	45: 'postscript',
	46: 'powershell',
	47: 'prolog',
	48: 'protobuf',
	49: 'python',
	50: 'r',
	51: 'rpg',
	52: 'ruby',
	53: 'rust',
	54: 'sas',
	55: 'scss',
	56: 'sql',
	57: 'scala',
	58: 'scheme',
	59: 'scratch',
	60: 'shell',
	61: 'swift',
	62: 'thrift',
	63: 'typescript',
	64: 'vbscript',
	65: 'vb',
	66: 'xml',
	67: 'yaml',
	68: 'cmake',
	69: 'diff',
	70: 'gherkin',
	71: 'graphql',
	72: 'glsl',
	73: 'properties',
	74: 'solidity',
	75: 'toml',
};

// ---- Types (minimal, matching Feishu API response shape) ----

/**
 * What the conversion takes: a block whose `parent_id` may be missing, since the conversion walks `children` and
 * never reads it. `FeishuBlock` keeps the API shape.
 */
export interface FeishuMarkdownBlock {
	block_id: string;
	block_type: number;
	parent_id?: string;
	children?: string[];
	// Each block type has its own data field
	page?: FeishuTextData;
	text?: FeishuTextData;
	heading1?: FeishuTextData;
	heading2?: FeishuTextData;
	heading3?: FeishuTextData;
	heading4?: FeishuTextData;
	heading5?: FeishuTextData;
	heading6?: FeishuTextData;
	heading7?: FeishuTextData;
	heading8?: FeishuTextData;
	heading9?: FeishuTextData;
	bullet?: FeishuTextData;
	ordered?: FeishuTextData;
	code?: FeishuTextData;
	quote?: FeishuTextData;
	todo?: FeishuTextData;
	callout?: { background_color?: number; border_color?: number; text_color?: number; emoji_id?: string };
	divider?: Record<string, never>;
	file?: { token?: string; name?: string; view_type?: number };
	grid?: { column_size: number };
	grid_column?: { width_ratio?: number };
	iframe?: { component?: { type?: number; url?: string } };
	image?: { token?: string; width?: number; height?: number; align?: number };
	table?: {
		cells?: string[];
		property: {
			row_size: number;
			column_size: number;
			column_width?: number[];
			merge_info?: Array<{ row_span?: number; col_span?: number }>;
		};
	};
	table_cell?: Record<string, never>;
	view?: { view_type?: number };
	quote_container?: Record<string, never>;
	board?: { token?: string; align?: number };
	sheet?: { token?: string };
	bitable?: { token?: string };
	mindnote?: { token?: string };
	task?: { task_id?: string };
	add_ons?: { component_id?: string; component_type_id?: string; record?: string };
	[key: string]: unknown;
}

/** A block as the API returns it; every block but the root page has a parent. */
export interface FeishuBlock extends FeishuMarkdownBlock {
	parent_id: string;
}

export interface FeishuTextData {
	elements?: FeishuTextElement[];
	style?: {
		align?: number;
		done?: boolean;
		folded?: boolean;
		language?: number;
		wrap?: boolean;
	};
}

export interface FeishuTextElement {
	text_run?: {
		content: string;
		text_element_style?: FeishuTextElementStyle;
	};
	mention_user?: {
		user_id: string;
		text_element_style?: FeishuTextElementStyle;
	};
	mention_doc?: {
		token: string;
		obj_type: number;
		url: string;
		title?: string;
		text_element_style?: FeishuTextElementStyle;
	};
	reminder?: {
		create_user_id: string;
		is_whole_day?: boolean;
		expire_time: number;
		text_element_style?: FeishuTextElementStyle;
	};
	equation?: {
		content: string;
		text_element_style?: FeishuTextElementStyle;
	};
	file?: {
		file_token?: string;
		source_block_id?: string;
		text_element_style?: FeishuTextElementStyle;
	};
	inline_block?: {
		block_id?: string;
		text_element_style?: FeishuTextElementStyle;
	};
}

export interface FeishuTextElementStyle {
	bold?: boolean;
	italic?: boolean;
	strikethrough?: boolean;
	underline?: boolean;
	inline_code?: boolean;
	text_color?: number;
	background_color?: number;
	link?: { url?: string };
	comment_ids?: string[];
}

// ---- Internal: Block ID annotation ----

/** Prefix content with block ID comment when includeBlockId is enabled */
function annotateBlock(blockId: string, content: string, opts: Required<ConvertOptions>): string {
	if (!opts.includeBlockId || !content.trim()) return content;
	return `<!-- block:${blockId} -->\n${content}`;
}

// ---- Internal: Block Map ----

function buildBlockMap(blocks: FeishuMarkdownBlock[]): Map<string, FeishuMarkdownBlock> {
	const map = new Map<string, FeishuMarkdownBlock>();
	for (const block of blocks) {
		map.set(block.block_id, block);
	}
	return map;
}

// ---- Internal: Get text data from a block by its type ----

function getBlockTextData(block: FeishuMarkdownBlock): FeishuTextData | undefined {
	const type = block.block_type;
	if (type === BlockType.page) return block.page;
	if (type === BlockType.text) return block.text;
	if (type === BlockType.heading1) return block.heading1;
	if (type === BlockType.heading2) return block.heading2;
	if (type === BlockType.heading3) return block.heading3;
	if (type === BlockType.heading4) return block.heading4;
	if (type === BlockType.heading5) return block.heading5;
	if (type === BlockType.heading6) return block.heading6;
	if (type === BlockType.heading7) return block.heading7;
	if (type === BlockType.heading8) return block.heading8;
	if (type === BlockType.heading9) return block.heading9;
	if (type === BlockType.bullet) return block.bullet;
	if (type === BlockType.ordered) return block.ordered;
	if (type === BlockType.code) return block.code;
	if (type === BlockType.quote) return block.quote;
	if (type === BlockType.todo) return block.todo;
	return undefined;
}

// ---- Internal: Render inline elements with styles ----

/**
 * Inline elements as Markdown. Outside code (`code`, a code block's text), text that a write would read as a mention or
 * a callout marker is escaped, per element and again once joined (`feishuJoinInlineMarkdown`: text split across runs
 * must not read as one either), and so is a `(` right after a mention (which would make it a link); a user mention is
 * `[@open_id]` (`extensions.ts`), or `[@name]` with `entityInfo`.
 */
function renderElements(
	elements: FeishuTextElement[] | undefined,
	opts: Required<ConvertOptions>,
	code = false,
): string {
	if (!elements || elements.length === 0) return '';

	const parts: FeishuInlinePart[] = [];
	let afterMention = false;
	const push = (text: string, kind: FeishuInlinePart['kind'] = 'text') => {
		parts.push({ text: afterMention && !code && text.startsWith('(') ? `\\${text}` : text, kind });
		afterMention = kind === 'mention';
	};
	// Text a write reads back as text (not for code); a destination too, where an escape is read the same.
	const escape = (text: string) => (code ? text : feishuEscapeMarkdownText(text));
	for (const el of elements) {
		if (el.text_run) {
			const { content: raw, text_element_style: style } = el.text_run;
			if (!raw) continue;
			const content = style?.inline_code ? raw : escape(raw);
			let text = content;

			// Apply inline styles
			if (style?.inline_code) {
				text = `\`${text}\``;
			} else {
				if (style?.bold && style?.italic) text = `***${text}***`;
				else if (style?.bold) text = `**${text}**`;
				else if (style?.italic) text = `*${text}*`;
			}
			// Strikethrough wraps around everything including code
			if (style?.strikethrough) text = `~~${text}~~`;

			if (style?.link?.url) {
				const url = decodeURIComponent(style.link.url);
				push(`[${content}](${escape(url)})`, 'syntax');
			} else push(text, style?.inline_code ? 'code' : 'text');
		} else if (el.mention_doc) {
			const { title, url, token } = el.mention_doc;
			const displayTitle = escape(title || token);
			const decodedUrl = url ? decodeURIComponent(url) : '';
			if (decodedUrl) push(`[${displayTitle}](${escape(decodedUrl)})`, 'syntax');
			else push(displayTitle);
		} else if (el.mention_user) {
			const userId = el.mention_user.user_id;
			const userInfo = opts.entityInfo[`user:${userId}`];
			// Format: [@name] or [@user_id] — detectable on push for round-trip
			push(`[@${userInfo?.label || userId}]`, 'mention');
		} else if (el.equation) {
			push(`$${escape(el.equation.content)}$`);
		} else if (el.reminder) {
			const date = new Date(el.reminder.expire_time);
			push(el.reminder.is_whole_day ? date.toLocaleDateString() : date.toLocaleString());
		} else if (el.file) {
			if (el.file.file_token) {
				push(`[file](${escape(opts.fileTokenToUrl(el.file.file_token))})`, 'syntax');
			}
		}
	}

	// Joined, text across elements must not read as a mention or a callout marker either (not in a code block).
	return code ? parts.map((part) => part.text).join('') : feishuJoinInlineMarkdown(parts);
}

// ---- Internal: Render a single block ----

function renderBlock(
	block: FeishuMarkdownBlock,
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
	indent: number,
	orderedIndex?: number,
): string {
	const type = block.block_type;
	const prefix = '  '.repeat(indent);
	const bid = block.block_id;

	// --- Headings ---
	if (type >= BlockType.heading1 && type <= BlockType.heading9) {
		const level = type - BlockType.heading1 + 1;
		const text = renderElements(getBlockTextData(block)?.elements, opts).trim();
		if (!text) return '';
		return annotateBlock(bid, `${'#'.repeat(level)} ${text}\n`, opts);
	}

	// --- Text paragraph ---
	if (type === BlockType.text) {
		const text = renderElements(block.text?.elements, opts);
		if (!text.trim()) return '';
		return annotateBlock(bid, `${prefix}${text}\n`, opts);
	}

	// --- Bullet list ---
	if (type === BlockType.bullet) {
		const text = renderElements(block.bullet?.elements, opts);
		let result = `${prefix}- ${text}\n`;
		result += renderChildren(block, blockMap, opts, indent + 1);
		return annotateBlock(bid, result, opts);
	}

	// --- Ordered list ---
	if (type === BlockType.ordered) {
		const text = renderElements(block.ordered?.elements, opts);
		const num = orderedIndex || 1;
		let result = `${prefix}${num}. ${text}\n`;
		result += renderChildrenWithOrder(block, blockMap, opts, indent + 1);
		return annotateBlock(bid, result, opts);
	}

	// --- Code block ---
	if (type === BlockType.code) {
		const textData = block.code;
		const text = renderElements(textData?.elements, opts, true);
		const lang = CODE_LANG_MAP[textData?.style?.language || 1] || '';
		return annotateBlock(bid, `\`\`\`${lang}\n${text}\n\`\`\`\n`, opts);
	}

	// --- Quote ---
	if (type === BlockType.quote) {
		const text = renderElements(block.quote?.elements, opts);
		return annotateBlock(bid, `> ${text}\n`, opts);
	}

	// --- Quote container ---
	if (type === BlockType.quote_container) {
		const children = block.children || [];
		const lines: string[] = [];
		for (const childId of children) {
			const child = blockMap.get(childId);
			if (child) {
				const rendered = renderBlock(child, blockMap, opts, 0).trim();
				if (rendered) {
					// Prefix each line with >
					for (const line of rendered.split('\n')) {
						lines.push(`> ${line}`);
					}
				}
			}
		}
		return annotateBlock(bid, lines.join('\n') + '\n', opts);
	}

	// --- Todo ---
	if (type === BlockType.todo) {
		const textData = block.todo;
		const text = renderElements(textData?.elements, opts);
		const checked = textData?.style?.done ? 'x' : ' ';
		let result = `${prefix}- [${checked}] ${text}\n`;
		result += renderChildren(block, blockMap, opts, indent + 1);
		return annotateBlock(bid, result, opts);
	}

	// --- Callout: a quote whose first line is its marker, then its blocks as a body (extensions.ts) ---
	if (type === BlockType.callout) {
		const { marker } = feishuCalloutMarker(block.callout);
		const body = renderBody(block.children || [], blockMap, opts);
		const lines = [`> ${marker}`, ...(body ? body.split('\n').map((line) => (line ? `> ${line}` : '>')) : [])];
		return annotateBlock(bid, lines.join('\n') + '\n', opts);
	}

	// --- Divider ---
	if (type === BlockType.divider) {
		return annotateBlock(bid, '---\n', opts);
	}

	// --- Image ---
	if (type === BlockType.image) {
		const token = block.image?.token;
		if (!token) return '';
		const alt = opts.includeBlockId ? bid : '';
		return annotateBlock(bid, `![${alt}](${opts.imageTokenToUrl(token)})\n`, opts);
	}

	// --- File ---
	if (type === BlockType.file) {
		const name = block.file?.name || 'file';
		const token = block.file?.token;
		if (!token) return annotateBlock(bid, `[${name}]\n`, opts);
		return annotateBlock(bid, `[${name}](${opts.fileTokenToUrl(token)})\n`, opts);
	}

	// --- Iframe / Embed ---
	if (type === BlockType.iframe) {
		const url = block.iframe?.component?.url;
		if (!url) return '';
		return annotateBlock(bid, `[embed](${decodeURIComponent(url)})\n`, opts);
	}

	// --- Table ---
	if (type === BlockType.table) {
		return annotateBlock(bid, renderTable(block, blockMap, opts), opts);
	}

	// --- Table cell (should only be rendered inside table) ---
	if (type === BlockType.table_cell) {
		return '';
	}

	// --- Grid (columns layout — render children sequentially) ---
	if (type === BlockType.grid || type === BlockType.grid_column) {
		return annotateBlock(bid, renderChildren(block, blockMap, opts, indent), opts);
	}

	// --- View (container for files etc.) ---
	if (type === BlockType.view) {
		return annotateBlock(bid, renderChildren(block, blockMap, opts, indent), opts);
	}

	// --- AddOns (e.g. Mermaid addon) ---
	if (type === BlockType.add_ons) {
		const addOns = block.add_ons;
		if (addOns?.record) {
			try {
				const record = JSON.parse(addOns.record);
				if (record.data && typeof record.data === 'string') {
					// Mermaid addon: component_type_id starts with blk_631fefbb
					const isMermaid = addOns.component_type_id?.startsWith('blk_631fefbb');
					const lang = isMermaid ? 'mermaid' : 'text';
					return annotateBlock(bid, `\`\`\`${lang}\n${record.data}\n\`\`\`\n`, opts);
				}
			} catch {}
		}
		return annotateBlock(bid, `[插件](${addOns?.component_type_id || 'addon'})\n`, opts);
	}

	// --- Embedded blocks (Board, Sheet, Bitable, Mindnote) ---
	// When nested as children of list items, render as indented sub-items.
	{
		const embeddedLabel =
			type === BlockType.board
				? '画板'
				: type === BlockType.sheet
					? '电子表格'
					: type === BlockType.bitable
						? '多维表格'
						: type === BlockType.mindnote
							? '思维笔记'
							: undefined;
		if (embeddedLabel) {
			const embeddedToken =
				type === BlockType.board
					? block.board?.token
					: type === BlockType.sheet
						? block.sheet?.token
						: type === BlockType.bitable
							? block.bitable?.token
							: block.mindnote?.token;
			const bullet = indent > 0 ? `${prefix}- ` : '';
			return annotateBlock(
				bid,
				embeddedToken ? `${bullet}[${embeddedLabel}](${embeddedToken})\n` : `${bullet}[${embeddedLabel}]\n`,
				opts,
			);
		}
	}

	// --- Task ---
	if (type === BlockType.task) {
		const taskId = block.task?.task_id;
		const bullet = indent > 0 ? `${prefix}- ` : '';
		if (taskId) {
			const info = opts.entityInfo[`task:${taskId}`];
			const taskUrl = info?.href || `https://applink.feishu.cn/client/todo/detail?guid=${taskId}`;
			const label = info?.label || '任务';
			return annotateBlock(bid, `${bullet}[${label}](${taskUrl})\n`, opts);
		}
		return annotateBlock(bid, `${bullet}[任务]\n`, opts);
	}

	// --- Fallback: try to extract text from any text-like data ---
	const textData = getBlockTextData(block);
	if (textData?.elements) {
		const text = renderElements(textData.elements, opts);
		if (text.trim()) return annotateBlock(bid, `${prefix}${text}\n`, opts);
	}

	// Render children if present
	if (block.children?.length) {
		return annotateBlock(bid, renderChildren(block, blockMap, opts, indent), opts);
	}

	return '';
}

// ---- Internal: Render children of a block ----

/** Render children with ordered list tracking */
function renderChildrenWithOrder(
	block: FeishuMarkdownBlock,
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
	indent: number,
): string {
	const children = block.children || [];
	if (children.length === 0) return '';

	const parts: string[] = [];
	let orderedCounter = 0;
	for (const childId of children) {
		const child = blockMap.get(childId);
		if (!child) continue;
		if (child.block_type === BlockType.ordered) {
			orderedCounter++;
		} else {
			orderedCounter = 0;
		}
		const rendered = renderBlock(child, blockMap, opts, indent, orderedCounter);
		if (rendered) parts.push(rendered);
	}
	return parts.join('');
}

function renderChildren(
	block: FeishuMarkdownBlock,
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
	indent: number,
): string {
	const children = block.children || [];
	if (children.length === 0) return '';

	const parts: string[] = [];
	for (const childId of children) {
		const child = blockMap.get(childId);
		if (child) {
			const rendered = renderBlock(child, blockMap, opts, indent);
			if (rendered) parts.push(rendered);
		}
	}
	return parts.join('');
}

// ---- Internal: Table rendering ----

function renderTable(
	block: FeishuMarkdownBlock,
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
): string {
	const tableData = block.table;
	if (!tableData?.property) return '';

	const { row_size, column_size } = tableData.property;
	const cells = tableData.cells || [];

	if (row_size === 0 || column_size === 0 || cells.length === 0) return '';

	// Build 2D table: cells are in row-major order
	const rows: string[][] = [];
	for (let r = 0; r < row_size; r++) {
		const row: string[] = [];
		for (let c = 0; c < column_size; c++) {
			const cellId = cells[r * column_size + c];
			if (cellId) {
				const cellBlock = blockMap.get(cellId);
				if (cellBlock) {
					row.push(renderTableCellContent(cellBlock, blockMap, opts));
				} else {
					row.push('');
				}
			} else {
				row.push('');
			}
		}
		rows.push(row);
	}

	// Escape pipes in cell content
	const escaped = rows.map((row) => row.map((cell) => cell.replace(/\|/g, '\\|').replace(/\n/g, ' ')));

	const lines: string[] = [];

	// Header row
	if (escaped.length > 0) {
		lines.push(`| ${escaped[0].join(' | ')} |`);
		lines.push(`| ${escaped[0].map(() => '---').join(' | ')} |`);
	}

	// Data rows
	for (let i = 1; i < escaped.length; i++) {
		lines.push(`| ${escaped[i].join(' | ')} |`);
	}

	lines.push('');
	return lines.join('\n');
}

function renderTableCellContent(
	cellBlock: FeishuMarkdownBlock,
	blockMap: Map<string, FeishuMarkdownBlock>,
	opts: Required<ConvertOptions>,
): string {
	const children = cellBlock.children || [];
	if (children.length === 0) return '';

	const parts: string[] = [];
	for (const childId of children) {
		const child = blockMap.get(childId);
		if (!child) continue;

		const textData = getBlockTextData(child);
		if (textData?.elements) {
			const text = renderElements(textData.elements, opts).trim();
			if (text) parts.push(text);
		} else if (child.block_type === BlockType.image && child.image?.token) {
			parts.push(`![](${opts.imageTokenToUrl(child.image.token)})`);
		}
	}

	return parts.join(' ');
}
