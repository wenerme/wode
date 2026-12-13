import type { TerminalCapabilities, TerminalImageProtocol } from '@wener/common/cli/terminalCapabilities';
import { getAnsiStyle, stripAnsi } from '@wener/utils/ansi';
import { render as drawMermaid, toAnsi } from 'lovely-mermaid';
import { Marked, type Token, type Tokens } from 'marked';
import stringWidth from 'string-width';
import wrapAnsi from 'wrap-ansi';
import { renderLatex } from './latex';
import { LatexMarkdownExtensions, type LatexToken } from './latex-markdown';
import { stripMarkdownComments } from './markdown-comments';
import {
	describeTerminalImage,
	formatTerminalImageFallback,
	renderTerminalImage,
	type TerminalImage,
	type TerminalImageFallback,
	type TerminalImageInfo,
} from './terminal-image';

export type TerminalMarkdownLinkMode = 'auto' | 'always' | 'never';
export type TerminalMarkdownImageMode = 'auto' | 'always' | 'never' | TerminalImageProtocol;

export interface TerminalMarkdownImage extends TerminalImageInfo {
	/** Already resolved by the host. May be absent for a metadata-only fallback. */
	image?: TerminalImage;
}

export interface RenderTerminalMarkdownOptions {
	width?: number;
	/** Explicit only: the renderer never reads process, environment variables, or a terminal stream. */
	color?: boolean;
	link?: TerminalMarkdownLinkMode;
	capabilities?: Pick<TerminalCapabilities, 'images' | 'hyperlinks' | 'trueColor'>;
	image?: TerminalMarkdownImageMode;
	fallback?: TerminalImageFallback;
	imageWidth?: number;
	imageHeight?: number;
	upscale?: boolean;
	/** Host-supplied data only; the renderer never follows image references itself. */
	images?: ReadonlyMap<string, TerminalMarkdownImage>;
}

interface RenderContext {
	width: number;
	color: boolean;
	link: TerminalMarkdownLinkMode;
	options: RenderTerminalMarkdownOptions;
	protocol: TerminalImageProtocol | null;
	/** Per-render placement budget, including repeated references to the same image. */
	imageBudget: { bytes: number; placements: number };
	style: ReturnType<typeof getAnsiStyle>;
}

export const MaxTerminalMarkdownImageBytes = 16 * 1024 * 1024;
export const MaxTerminalMarkdownImages = 64;
const UnsafeLinkScheme = /^(?:javascript|data|vbscript):/iu;
const EscapeSequence = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[P_^X][^\x1b]*(?:\x1b\\))/gu;
const MaxMermaidSourceLength = 64 * 1024;
const markdownParser = new Marked()
	.setOptions({ gfm: true, breaks: false })
	.use({ extensions: LatexMarkdownExtensions });

function normalizeWidth(width: number | undefined): number {
	return width !== undefined && Number.isFinite(width) ? Math.max(20, Math.floor(width)) : 80;
}

function stripTerminalControls(text: string): string {
	return stripAnsi(text.replace(EscapeSequence, ''))
		.replace(/\r\n?/gu, '\n')
		.replace(/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/gu, '');
}

function visibleWidth(value: string): number {
	return stringWidth(value.replace(EscapeSequence, ''));
}

function wrapText(value: string, width: number): string {
	return !value.includes('\t') && value.split('\n').every((line) => visibleWidth(line) <= width)
		? value
		: wrapAnsi(value, Math.max(1, width), { hard: true });
}

function fitMath(source: string, width: number, display: boolean): string | undefined {
	const rendered = renderLatex(source, { display });
	if (rendered === undefined || (!display && rendered.includes('\n'))) return undefined;
	return rendered.split('\n').every((line) => visibleWidth(line) <= width) ? rendered : undefined;
}

function safeHref(href: string): string | undefined {
	const value = href.trim();
	if (!value || UnsafeLinkScheme.test(value) || /[\u0000-\u001f\u007f-\u009f]/u.test(value)) return undefined;
	return value;
}

function osc8(text: string, href: string): string {
	return `\x1b]8;;${href}\x1b\\${text}\x1b]8;;\x1b\\`;
}

function useHyperlinks(context: RenderContext): boolean {
	return (
		context.color &&
		context.link !== 'never' &&
		(context.link === 'always' || context.options.capabilities?.hyperlinks === true)
	);
}

function hyperlinkHref(href: string): string | undefined {
	const value = safeHref(href);
	// Preserve relative/unknown-scheme links as visible text, but do not ask a terminal to activate arbitrary URI handlers.
	return value && /^(?:https?|mailto|file):/iu.test(value) ? value : undefined;
}

export function selectTerminalImageProtocol(
	options: Pick<RenderTerminalMarkdownOptions, 'image' | 'capabilities'>,
): TerminalImageProtocol | null {
	if (options.image === 'never') return null;
	if (options.image === 'kitty' || options.image === 'iterm2') return options.image;
	return options.capabilities?.images ?? (options.image === 'always' ? 'kitty' : null);
}

function imageFallback(token: Tokens.Image, context: RenderContext): string {
	const info = context.options.images?.get(token.href);
	return formatTerminalImageFallback(
		{
			href: safeHref(token.href) ?? '',
			alt: token.text,
			title: token.title ?? undefined,
			filename: info?.filename,
			mimeType: info?.mimeType,
			dimensions: info,
		},
		context.options.fallback,
	);
}

/** Only images occupying their own top-level paragraph can be placed without disturbing table/text layout. */
function imageParagraph(tokens: Token[] | undefined): Tokens.Image | undefined {
	const content = tokens?.filter((token) => token.type !== 'text' || token.text.trim() !== '');
	return content?.length === 1 && content[0].type === 'image' ? (content[0] as Tokens.Image) : undefined;
}

function markdownTokens(source: string): Token[] {
	return markdownParser.lexer(stripTerminalControls(stripMarkdownComments(source)));
}

/** Collect references from the same parsed grammar as rendering; code fences are never treated as images. */
export function collectTerminalMarkdownImages(source: string, options: { anonymousOnly?: boolean } = {}): string[] {
	const refs = new Set<string>();
	for (const token of markdownTokens(source)) {
		if (token.type !== 'paragraph') continue;
		const image = imageParagraph(token.tokens);
		if (image && (!options.anonymousOnly || !image.text.trim()) && isLocalMarkdownImageReference(image.href))
			refs.add(image.href);
	}
	return [...refs];
}

/** Remote URLs are references only, never an image-load request. The host also confines local paths. */
function isLocalMarkdownImageReference(href: string): boolean {
	const value = href.trim();
	if (!value || /[\u0000-\u001f\u007f-\u009f]/u.test(value) || value.startsWith('//') || value.startsWith('\\\\'))
		return false;
	if (/^file:/iu.test(value)) {
		try {
			const url = new URL(value);
			return !url.host && !url.pathname.startsWith('//');
		} catch {
			return false;
		}
	}
	return /^[a-z]:[\\/]/iu.test(value) || !/^[a-z][a-z0-9+.-]*:/iu.test(value);
}

function renderImageParagraph(token: Tokens.Image, context: RenderContext): string {
	const fallback = () => wrapText(imageFallback(token, context), context.width);
	const entry = context.options.images?.get(token.href);
	if (!context.protocol || !entry?.image || !isLocalMarkdownImageReference(token.href)) return fallback();
	if (context.imageBudget.placements <= 0 || entry.image.data.byteLength > context.imageBudget.bytes) return fallback();
	const info = describeTerminalImage(entry.image.data, entry.image.filename);
	const rendered =
		info &&
		renderTerminalImage(entry.image.data, info, {
			protocol: context.protocol,
			maxWidthCells: Math.min(context.width, context.options.imageWidth ?? context.width),
			maxHeightCells: context.options.imageHeight ?? 40,
			upscale: context.options.upscale,
		});
	if (!rendered) return fallback();
	context.imageBudget.bytes -= entry.image.data.byteLength;
	context.imageBudget.placements--;
	return rendered.sequence;
}

function inline(tokens: Token[] | undefined, context: RenderContext): string {
	if (!tokens) return '';
	return tokens.map((token) => renderInline(token, context)).join('');
}

function renderInline(token: Token, context: RenderContext): string {
	switch (token.type) {
		case 'text':
			return token.tokens ? inline(token.tokens, context) : token.text;
		case 'escape':
			return token.text;
		case 'strong':
			return context.style.bold(inline(token.tokens, context));
		case 'em':
			return context.style.italic(inline(token.tokens, context));
		case 'del':
			return context.style.strikethrough(inline(token.tokens, context));
		case 'codespan':
			return context.style.cyan(token.text);
		case 'latex': {
			const math = token as LatexToken;
			return fitMath(math.text, context.width, false) ?? math.raw;
		}
		case 'br':
			return '\n';
		case 'checkbox':
			return token.checked ? '[x] ' : '[ ] ';
		case 'link': {
			const href = safeHref(token.href);
			const text = inline(token.tokens, context) || token.text || href || '';
			if (!href) return text;
			const styled = context.style.blue.underline(text);
			const target = useHyperlinks(context) ? hyperlinkHref(href) : undefined;
			if (target) return osc8(styled, target);
			if (stripAnsi(text) === href) return styled;
			return `${styled} (${context.style.blue(href)})`;
		}
		case 'image':
			return imageFallback(token as Tokens.Image, context);
		case 'html':
			// GFM table cells represent paragraph/line breaks with inline HTML.
			return /^<br\s*\/?>$/iu.test(token.text) ? '\n' : token.text.replace(/<[^>]*>/gu, '');
		default:
			return 'text' in token && typeof token.text === 'string' ? token.text : '';
	}
}

function prefixLines(value: string, first: string, rest: string): string {
	return value
		.split('\n')
		.map((line, index) => `${index === 0 ? first : rest}${line}`)
		.join('\n');
}

function renderList(token: Tokens.List, context: RenderContext): string {
	return token.items
		.map((item, index) => {
			const marker = item.task
				? item.checked
					? '[x] '
					: '[ ] '
				: token.ordered
					? `${Number(token.start || 1) + index}. `
					: '- ';
			const body = renderBlocks(item.tokens, {
				...context,
				width: Math.max(1, context.width - marker.length),
			}).trimEnd();
			return prefixLines(body, marker, ' '.repeat(marker.length));
		})
		.join('\n');
}

/** Keep short columns at their natural width and share the rest among longer columns. */
function distributeWidths(natural: number[], available: number): number[] | undefined {
	const total = (widths: readonly number[]) => widths.reduce((sum, width) => sum + width, 0);
	if (total(natural) <= available) return natural;
	// Allow at least two columns for a full-width grapheme in cells which need it.
	if (total(natural.map((width) => Math.min(2, width))) > available) return undefined;
	let low = 2;
	let high = available;
	while (low < high) {
		const cap = Math.ceil((low + high) / 2);
		if (natural.reduce((sum, width) => sum + Math.min(width, cap), 0) <= available) low = cap;
		else high = cap - 1;
	}
	const widths = natural.map((width) => Math.min(width, low));
	let remaining = available - total(widths);
	for (let index = 0; index < widths.length && remaining > 0; index++) {
		if (widths[index] >= natural[index]) continue;
		widths[index]++;
		remaining--;
	}
	return widths;
}

function padCell(value: string, width: number, align: Tokens.Table['align'][number]): string {
	const space = Math.max(0, width - visibleWidth(value));
	const left = align === 'right' ? space : align === 'center' ? Math.floor(space / 2) : 0;
	return `${' '.repeat(left)}${value}${' '.repeat(space - left)}`;
}

function renderTable(token: Tokens.Table, context: RenderContext): string {
	const count = token.header.length;
	if (!count) return '';
	const available = context.width - count * 3 - 1;
	const natural = Array<number>(count).fill(1);
	const cells = [token.header, ...token.rows].map((row) =>
		row.map((cell, index) => {
			const text = (cell.tokens ? inline(cell.tokens, context) : cell.text).replace(/\t/gu, '    ');
			for (const line of text.split('\n')) natural[index] = Math.max(natural[index], visibleWidth(line));
			return text;
		}),
	);
	const widths = distributeWidths(natural, available);
	if (!widths) return token.raw.trimEnd();
	const rows = cells.map((row) =>
		widths.map((width, index) => wrapAnsi(row[index] ?? '', width, { hard: true }).split('\n')),
	);
	// An indivisible grapheme can be wider than its column. Do not draw a broken grid or truncate the cell.
	if (rows.some((row) => row.some((lines, index) => lines.some((line) => visibleWidth(line) > widths[index]))))
		return token.raw.trimEnd();
	const rules = widths.map((width) => '─'.repeat(width + 2));
	const border = (left: string, joint: string, right: string) =>
		context.style.dim(`${left}${rules.join(joint)}${right}`);
	const vertical = context.style.dim('│');
	const lines = [border('┌', '┬', '┐')];
	for (const [rowIndex, row] of rows.entries()) {
		if (rowIndex > 0) lines.push(border('├', '┼', '┤'));
		const height = row.reduce((max, column) => Math.max(max, column.length), 1);
		for (let lineIndex = 0; lineIndex < height; lineIndex++) {
			const parts = row.map((column, index) => {
				const text = padCell(column[lineIndex] ?? '', widths[index], token.align[index]);
				return rowIndex === 0 ? context.style.bold(text) : text;
			});
			lines.push(`${vertical} ${parts.join(` ${vertical} `)} ${vertical}`);
		}
	}
	lines.push(border('└', '┴', '┘'));
	return lines.join('\n');
}

function renderCode(token: Tokens.Code, context: RenderContext): string {
	const language = token.lang?.trim().split(/\s+/u, 1)[0]?.toLowerCase();
	if (language === 'latex' || language === 'tex')
		return fitMath(token.text, context.width, true) ?? token.raw.trimEnd();
	if (language !== 'mermaid') return token.text;
	const fallback = (reason: string) =>
		`${token.raw.trimEnd()}\n${context.style.dim(`Mermaid diagram not rendered: ${reason}`)}`;
	if (token.text.length > MaxMermaidSourceLength) return fallback('source exceeds rendering size limit');
	let art: ReturnType<typeof drawMermaid>;
	try {
		art = drawMermaid(token.text);
	} catch {
		return fallback('could not render diagram');
	}
	if (!art) return fallback('unsupported or invalid diagram');
	// Unlike a streaming transcript, this renderer has the complete block. Never hide dropped statements.
	if (art.warnings.length) {
		const suffix = art.warnings.length > 1 ? ` (+${art.warnings.length - 1} more)` : '';
		return fallback(`${art.warnings[0]}${suffix}`);
	}
	const width = art.plain.reduce((max, line) => Math.max(max, visibleWidth(line)), art.width);
	if (width > context.width) return fallback(`needs ${width} columns, ${context.width} available`);
	const linkNotes = new Set<string>();
	const styled = art.styled.map((row) =>
		row.map((span) => {
			if (span.role !== 'text' || !span.href) return { ...span, href: undefined };
			const href = useHyperlinks(context) ? hyperlinkHref(span.href) : undefined;
			const visible = safeHref(span.href);
			if (!href && visible) linkNotes.add(`${span.text.trim()}: ${visible}`);
			return { ...span, href };
		}),
	);
	const diagram = context.color
		? toAnsi({ ...art, styled, ...(context.options.capabilities?.trueColor === false ? { classDefs: {} } : {}) }).join(
				'\n',
			)
		: art.plain.join('\n');
	return linkNotes.size
		? `${diagram}\n${[...linkNotes].map((link) => wrapText(link, context.width)).join('\n')}`
		: diagram;
}

function renderBlocks(tokens: Token[], context: RenderContext, topLevel = false): string {
	const blocks: string[] = [];
	for (const token of tokens) {
		switch (token.type) {
			case 'space':
			case 'def':
				break;
			case 'heading': {
				const heading = `${'#'.repeat(token.depth)} ${inline(token.tokens, context)}`;
				const styled =
					token.depth === 1 ? context.style.bold.cyan.underline(heading) : context.style.bold.cyan(heading);
				blocks.push(wrapText(styled, context.width));
				break;
			}
			case 'latexBlock': {
				const math = token as LatexToken;
				blocks.push(fitMath(math.text, context.width, true) ?? math.raw.trimEnd());
				break;
			}
			case 'paragraph': {
				const image = topLevel && imageParagraph(token.tokens);
				const text = image
					? renderImageParagraph(image, context)
					: wrapText(inline(token.tokens, context), context.width);
				if (text) blocks.push(text);
				break;
			}
			case 'text':
				blocks.push(wrapText(inline([token], context), context.width));
				break;
			case 'code':
				blocks.push(renderCode(token as Tokens.Code, context));
				break;
			case 'blockquote':
				blocks.push(
					prefixLines(
						renderBlocks(token.tokens ?? [], { ...context, width: Math.max(1, context.width - 2) }).trimEnd(),
						'> ',
						'> ',
					),
				);
				break;
			case 'list':
				blocks.push(renderList(token as Tokens.List, context));
				break;
			case 'table':
				blocks.push(renderTable(token as Tokens.Table, context));
				break;
			case 'hr':
				blocks.push(context.style.dim('-'.repeat(Math.max(3, Math.min(context.width, 40)))));
				break;
			case 'html': {
				const text = token.text.replace(/<[^>]*>/gu, '').trim();
				if (text) blocks.push(text);
				break;
			}
			default: {
				const text = inline([token], context).trim();
				if (text) blocks.push(text);
			}
		}
	}
	return blocks.join('\n\n');
}

/** Renders a standalone LaTeX math expression, preserving source when it cannot fit or be parsed. */
export function renderTerminalLatex(source: string, options: RenderTerminalMarkdownOptions = {}): string {
	const text = stripTerminalControls(source);
	const rendered = fitMath(text, normalizeWidth(options.width), true) ?? text;
	return rendered && !rendered.endsWith('\n') ? `${rendered}\n` : rendered;
}

/** Renders GFM Markdown, diagrams and math without inspecting Node globals or terminal capabilities. */
export function renderTerminalMarkdown(markdown: string, options: RenderTerminalMarkdownOptions = {}): string {
	const color = options.color === true;
	const context: RenderContext = {
		width: normalizeWidth(options.width),
		color,
		link: options.link ?? 'auto',
		options,
		protocol: selectTerminalImageProtocol(options),
		imageBudget: { bytes: MaxTerminalMarkdownImageBytes, placements: MaxTerminalMarkdownImages },
		style: getAnsiStyle(color),
	};
	const rendered = renderBlocks(markdownTokens(markdown), context, true).trimEnd();
	return rendered ? `${rendered}\n` : '';
}
