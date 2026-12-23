import { type CliCommand, type CliContext, CliUsageError } from '@wener/common/cli';
import {
	describeTerminalImage,
	detectImageMimeType,
	formatTerminalImageFallback,
	isMarkdownTuiInput,
	type RenderTuiTextOptions,
	renderTerminalImage,
	renderTuiText,
	selectTerminalImageProtocol,
	type TerminalImageFallback,
	type TerminalMarkdownImageMode,
	TuiTextRenderError,
} from 'common/tui';
import { MarkdownCommand, RenderCommand } from '../cli/options';
import { openCommandBytes, optionNumber, optionString, readCommandBytes, readCommandText } from '../command-utils';
import type { CliHost } from '../createCli';
import { DefaultMarkdownImageMaxBytes, getTerminalRenderOptions, prepareMarkdownImages } from '../terminal-render';
import { MaxWordBytes, renderWordDocument, wordInputForSource, wordInputForStdin } from '../word-render';

export interface DocumentRenderOptions {
	input: 'pdf' | 'xlsx';
	format?: string;
	compact?: boolean;
	width?: number;
	color?: boolean;
	link?: 'auto' | 'always' | 'never';
	capabilities?: RenderTuiTextOptions['capabilities'];
	pages?: string;
	pageLimit?: number;
	password?: string;
	sheet?: string;
	range?: string;
	limit?: number;
	offset?: number;
	raw?: boolean;
	header?: boolean;
	signal: AbortSignal;
}

export type RenderHost = Pick<
	CliHost,
	| 'env'
	| 'term'
	| 'getEnv'
	| 'readText'
	| 'readBytes'
	| 'openBytes'
	| 'writeText'
	| 'writeBytes'
	| 'writePolicies'
	| 'paths'
	| 'removeFile'
	| 'renderDocument'
	| 'convertLegacyWordToDocx'
	| 'loadMarkdownImage'
	| 'convertTerminalImageToPng'
>;

export interface RenderExecution extends CliContext {
	host: RenderHost;
}

const ImageExtension = /\.(?:png|jpe?g|gif|webp)$/iu;

async function readImageBytes(source: string, maxBytes: number, context: RenderExecution): Promise<Uint8Array> {
	const value = source === '-' || source.startsWith('@') ? source : `@${source}`;
	if (source === '-' || !context.host.openBytes) return readCommandBytes(value, context, { maxBytes });
	const file = await openCommandBytes(value, context);
	try {
		if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > maxBytes)
			throw new CliUsageError('Image input exceeds size limit or is empty');
		const data = await file.read(0, file.size, { signal: context.signal });
		const current = await file.stat({ signal: context.signal });
		if (data.byteLength !== file.size || file.size !== current.size || file.version !== current.version)
			throw new CliUsageError('Image input changed while it was read');
		return data;
	} finally {
		await file.close();
	}
}

async function renderImageSource(
	source: string,
	options: RenderTuiTextOptions,
	maxBytes: number,
	context: RenderExecution,
	bytes?: Uint8Array,
): Promise<string> {
	const data = bytes ?? (await readImageBytes(source, maxBytes, context));
	if (data.byteLength > maxBytes) throw new CliUsageError('Image input exceeds size limit');
	const href = source.replace(/^@/u, '');
	const info = describeTerminalImage(data, href.split(/[\\/]/u).at(-1));
	if (!info) throw new CliUsageError('Unsupported or invalid image input (expected PNG, JPEG, GIF or WebP)');
	const protocol = selectTerminalImageProtocol(options);
	if (protocol && info.widthPx * info.heightPx <= 16_000_000) {
		let pixels: Uint8Array | undefined = data;
		if (protocol === 'kitty' && info.mimeType !== 'image/png') {
			try {
				pixels = await context.host.convertTerminalImageToPng?.(data, context.signal);
			} catch {
				context.signal.throwIfAborted();
				pixels = undefined;
			}
		}
		context.signal.throwIfAborted();
		const view = pixels && pixels.byteLength <= maxBytes && describeTerminalImage(pixels);
		const rendered =
			view &&
			pixels &&
			renderTerminalImage(pixels, view, {
				protocol,
				maxWidthCells: Math.min(options.width ?? 80, options.imageWidth ?? options.width ?? 80),
				maxHeightCells: options.imageHeight ?? 40,
				upscale: options.upscale,
			});
		if (rendered) return `${rendered.sequence}\n`;
	}
	const fallback = formatTerminalImageFallback(
		{
			href: source === '-' ? '' : href,
			filename: source === '-' ? 'stdin' : info.filename,
			mimeType: info.mimeType,
			dimensions: info,
		},
		options.fallback,
	);
	return fallback ? `${fallback}\n` : '';
}

function command(markdown: boolean): CliCommand<RenderExecution> & { offline: true } {
	return {
		...(markdown ? MarkdownCommand : RenderCommand),
		offline: true,
		description: markdown
			? 'Render Markdown with Mermaid diagrams and LaTeX math as terminal text'
			: 'Render Markdown, Word, PDF, spreadsheets, LaTeX math, images, JSON, YAML or text',
		arguments: '[source]',
		output: 'custom',
		options: [
			{ name: 'text', description: 'Inline text; skips file and stdin input' },
			{
				name: 'input',
				description: `auto | markdown | md | latex | tex | json | jsonl | yaml | code | text${markdown ? '' : ' | image | doc | docx | pdf | xlsx'}`,
			},
			{ name: 'format', aliases: ['f'], description: 'terminal | text | md | json | jsonl | yaml | csv | table' },
			{ name: 'output', aliases: ['o'], description: 'Output file; - or omitted for stdout' },
			{ name: 'width', description: 'Terminal display width, 20..4096' },
			{
				name: 'color',
				type: 'boolean',
				negatable: true,
				description: 'ANSI styling; defaults to the host terminal setting',
			},
			{
				name: 'link',
				description: 'auto | always | never; auto detects OSC 8 support, always requires color (--color when piped)',
			},
			{ name: 'image', description: 'auto | always | never | kitty | iterm2; terminal image protocol' },
			{ name: 'fallback', description: 'Image fallback: auto | markdown | describe | none' },
			{ name: 'image-width', description: 'Maximum inline image width in cells (default: terminal width)' },
			{ name: 'image-height', description: 'Maximum inline image height in cells (default: 40)' },
			{ name: 'upscale', type: 'boolean', description: 'Allow upscaling inline images' },
			{ name: 'max-image-bytes', description: 'Maximum bytes per image, 1..16777216 (default: 4194304)' },
			...(!markdown
				? [
						{
							name: 'media-dir',
							description: 'Export embedded Word images to a directory with --format md (no overwrite)',
						},
						{ name: 'pages', description: 'PDF page selection, e.g. 1,3-5' },
						{ name: 'page-limit', description: 'Maximum PDF pages to read' },
						{ name: 'password', description: 'PDF document password' },
						{ name: 'password-env', description: 'Environment variable containing the PDF password' },
						{ name: 'sheet', description: 'Spreadsheet sheet name or index' },
						{ name: 'range', description: 'Spreadsheet cell range, e.g. A1:D20' },
						{ name: 'limit', description: 'Maximum spreadsheet rows to read' },
						{ name: 'offset', description: 'Spreadsheet row offset' },
						{ name: 'raw', type: 'boolean' as const, description: 'Read raw spreadsheet cell values' },
						{
							name: 'header',
							type: 'boolean' as const,
							negatable: true,
							description: 'Detect spreadsheet column headers',
						},
					]
				: []),
		],
		async run({ args, options }, context) {
			const inline = optionString(options, 'text');
			const source = args[0] ?? '-';
			if (inline !== undefined && args.length) throw new CliUsageError('Choose --text or a source file');
			const input = optionString(options, 'input') ?? (markdown ? 'markdown' : 'auto');
			if (
				![
					'auto',
					'markdown',
					'md',
					'latex',
					'tex',
					'json',
					'jsonl',
					'yaml',
					'code',
					'text',
					...(!markdown ? ['image', 'doc', 'docx', 'pdf', 'xlsx'] : []),
				].includes(input)
			)
				throw new CliUsageError('Unsupported render input');
			const link = optionString(options, 'link') ?? 'auto';
			if (!['auto', 'always', 'never'].includes(link)) throw new CliUsageError('Invalid --link mode');
			const image = optionString(options, 'image') ?? 'auto';
			if (!['auto', 'always', 'never', 'kitty', 'iterm2'].includes(image))
				throw new CliUsageError('Invalid --image mode');
			const fallback = optionString(options, 'fallback') ?? 'auto';
			if (!['auto', 'markdown', 'describe', 'none'].includes(fallback))
				throw new CliUsageError('Invalid --fallback mode');
			const explicitFormat = optionString(options, 'format')?.toLowerCase();
			if (options.json === true && explicitFormat && explicitFormat !== 'json')
				throw new CliUsageError('--json conflicts with --format');
			const format = options.json === true ? 'json' : explicitFormat;
			const compact = options.compact === true;
			const destination = optionString(options, 'output');
			if (destination !== undefined && !destination.trim()) throw new CliUsageError('--output requires a path');
			if (
				destination &&
				destination !== '-' &&
				!context.host.writeText &&
				!(context.host.writeBytes && context.host.writePolicies?.includes('refuse'))
			)
				throw new CliUsageError('Host does not support file output');
			const width = optionNumber(options, 'width', { min: 20, max: 4096, integer: true }) ?? context.columns;
			const plain = Boolean(
				(destination && destination !== '-') || format === 'text' || format === 'md' || format === 'markdown',
			);
			const display: RenderTuiTextOptions = {
				...getTerminalRenderOptions(context, {
					width,
					color: typeof options.color === 'boolean' ? options.color : undefined,
					plain,
				}),
				link: plain ? 'never' : (link as RenderTuiTextOptions['link']),
				image: plain ? 'never' : (image as TerminalMarkdownImageMode),
				fallback: fallback as TerminalImageFallback,
				imageWidth: optionNumber(options, 'image-width', { min: 1, max: 4096, integer: true }),
				imageHeight: optionNumber(options, 'image-height', { min: 1, max: 4096, integer: true }),
				upscale: options.upscale === true,
			};
			const maxImageBytes =
				optionNumber(options, 'max-image-bytes', { min: 1, max: 16 * 1024 * 1024, integer: true }) ??
				DefaultMarkdownImageMaxBytes;
			let stdin: Uint8Array | undefined;
			if (!markdown && input === 'auto' && inline === undefined && source === '-' && context.host.readBytes) {
				// Read stdin once; detect supported binary documents and images before UTF-8 decoding.
				stdin = await readCommandBytes('-', context, { maxBytes: MaxWordBytes });
			}
			const mediaDir = optionString(options, 'media-dir');
			const wordInput =
				!markdown &&
				(input === 'doc' || input === 'docx'
					? input
					: input === 'auto' && inline === undefined
						? stdin
							? await wordInputForStdin(stdin, context.signal)
							: wordInputForSource(source)
						: undefined);
			if (wordInput) {
				if (inline !== undefined) throw new CliUsageError('Word rendering requires a file or stdin');
				await renderWordDocument(
					source,
					{
						...display,
						wordInput,
						maxImageBytes,
						format: format as RenderTuiTextOptions['format'],
						compact,
						destination,
						mediaDir,
					},
					context,
					stdin,
				);
				return;
			}
			if (mediaDir !== undefined) throw new CliUsageError('--media-dir is only supported for Word Markdown export');
			if (destination && destination !== '-' && !context.host.writeText)
				throw new CliUsageError('Host does not support file output');
			const imageInput =
				!markdown && (input === 'image' || (input === 'auto' && inline === undefined && ImageExtension.test(source)));
			if (imageInput || (stdin && detectImageMimeType(stdin))) {
				if (inline !== undefined) throw new CliUsageError('Image rendering requires a file or stdin');
				if (format && !['terminal', 'text', 'md', 'markdown'].includes(format))
					throw new CliUsageError('Unsupported image output format');
				const rendered = await renderImageSource(source, display, maxImageBytes, context, stdin);
				context.signal.throwIfAborted();
				if (destination && destination !== '-')
					await context.host.writeText!(destination, rendered, { signal: context.signal });
				else context.stdout(rendered);
				return;
			}
			const documentInput =
				!markdown &&
				(input === 'pdf' || input === 'xlsx'
					? input
					: input === 'auto' && inline === undefined && /\.pdf$/iu.test(source)
						? 'pdf'
						: input === 'auto' && inline === undefined && /\.(xlsx|xlsm|xltx|xltm)$/iu.test(source)
							? 'xlsx'
							: undefined);
			if (documentInput) {
				if (inline !== undefined || source === '-')
					throw new CliUsageError('PDF and spreadsheet rendering requires a source file');
				if (!context.host.renderDocument) throw new CliUsageError('Host does not support PDF or spreadsheet rendering');
				const pageLimit = optionNumber(options, 'page-limit', { min: 1, integer: true });
				const limit = optionNumber(options, 'limit', { min: 0, integer: true });
				const offset = optionNumber(options, 'offset', { min: 0, integer: true });
				const passwordEnv = optionString(options, 'password-env');
				const password = optionString(options, 'password');
				if (passwordEnv && password !== undefined) throw new CliUsageError('Choose --password or --password-env');
				if (
					format &&
					!['terminal', 'text', 'md', 'markdown', 'json', 'jsonl', 'yaml', 'yml', 'csv', 'table'].includes(format)
				)
					throw new CliUsageError('Unsupported document output format');
				const rendered = await context.host.renderDocument(source.replace(/^@/u, ''), {
					input: documentInput,
					format,
					compact,
					width: display.width,
					color: display.color,
					link: display.link,
					capabilities: display.capabilities,
					pages: optionString(options, 'pages'),
					pageLimit,
					password: passwordEnv ? context.host.getEnv?.(passwordEnv) : password,
					sheet: optionString(options, 'sheet'),
					range: optionString(options, 'range'),
					limit,
					offset,
					raw: options.raw === true,
					header: options.header !== false,
					signal: context.signal,
				});
				context.signal.throwIfAborted();
				if (destination && destination !== '-')
					await context.host.writeText?.(destination, rendered, { signal: context.signal });
				else context.stdout(rendered);
				return;
			}
			const text =
				inline ??
				(stdin
					? new TextDecoder().decode(stdin)
					: await readCommandText(source === '-' || source.startsWith('@') ? source : `@${source}`, context));
			let rendered: string;
			try {
				const renderOptions: RenderTuiTextOptions = {
					...display,
					input: input as RenderTuiTextOptions['input'],
					format: format as RenderTuiTextOptions['format'],
					source: inline !== undefined || source === '-' ? undefined : source.replace(/^@/, ''),
				};
				if ((!format || format === 'terminal') && !plain && isMarkdownTuiInput(renderOptions)) {
					renderOptions.images = await prepareMarkdownImages(text, context, { ...renderOptions, maxImageBytes });
				}
				rendered = renderTuiText(text, renderOptions);
			} catch (error) {
				if (error instanceof TuiTextRenderError || error instanceof RangeError) throw new CliUsageError(error.message);
				throw error;
			}
			context.signal.throwIfAborted();
			if (destination && destination !== '-')
				await context.host.writeText?.(destination, rendered, { signal: context.signal });
			else context.stdout(rendered);
		},
	};
}
export function createRenderCommands() {
	return [command(false), command(true)];
}
