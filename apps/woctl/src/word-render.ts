import { CliUsageError, renderCliOutput } from '@wener/common/cli';
import {
	collectTerminalMarkdownImages,
	describeTerminalImage,
	MaxTerminalMarkdownImageBytes,
	MaxTerminalMarkdownImages,
	type RenderTuiTextOptions,
	renderTuiText,
	selectTerminalImageProtocol,
	type TerminalMarkdownImage,
} from 'common/tui';
import type { WordDocumentResult } from 'common/word';
import { openCommandBytes, readCommandBytes } from './command-utils';
import type { RenderExecution } from './commands/render';

export const MaxWordBytes = 16 * 1024 * 1024;
export type WordInput = 'doc' | 'docx';

const OleMagic = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
export function hasLegacyWordHeader(bytes: Uint8Array): boolean {
	return OleMagic.every((value, index) => bytes[index] === value);
}

export function wordInputForSource(source: string): WordInput | undefined {
	if (/\.docx$/iu.test(source)) return 'docx';
	if (/\.doc$/iu.test(source)) return 'doc';
	return undefined;
}

/** A compound document header alone does not distinguish Word from other OLE document types. */
export async function wordInputForStdin(bytes: Uint8Array, signal: AbortSignal): Promise<WordInput | undefined> {
	if (hasLegacyWordHeader(bytes)) throw new CliUsageError('Specify --input doc for a legacy Word document on stdin');
	if (bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) return undefined;
	const { isDocxArchive, WordDocumentError } = await import('common/word');
	try {
		if (isDocxArchive(bytes, { signal })) return 'docx';
	} catch (error) {
		signal.throwIfAborted();
		if (error instanceof WordDocumentError) throw new CliUsageError(error.message);
		throw error;
	}
	throw new CliUsageError('Unsupported ZIP document on stdin (expected .docx)');
}

async function readWordBytes(source: string, context: RenderExecution): Promise<Uint8Array> {
	const value = source === '-' || source.startsWith('@') ? source : `@${source}`;
	if (source === '-' || !context.host.openBytes) return readCommandBytes(value, context, { maxBytes: MaxWordBytes });
	const file = await openCommandBytes(value, context);
	try {
		if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > MaxWordBytes)
			throw new CliUsageError('Word input exceeds size limit or is empty');
		const bytes = await file.read(0, file.size, { signal: context.signal });
		const current = await file.stat({ signal: context.signal });
		if (bytes.byteLength !== file.size || file.size !== current.size || file.version !== current.version)
			throw new CliUsageError('Word input changed while it was read');
		return bytes;
	} finally {
		await file.close();
	}
}

export interface RenderWordOptions extends RenderTuiTextOptions {
	wordInput: WordInput;
	maxImageBytes: number;
	compact?: boolean;
	/** Explicit output location for the Markdown representation. */
	destination?: string;
	/** Optional directory for writing embedded assets (Markdown export only). */
	mediaDir?: string;
}

async function embeddedImages(
	result: WordDocumentResult,
	options: RenderWordOptions,
	context: RenderExecution,
): Promise<ReadonlyMap<string, TerminalMarkdownImage>> {
	const images = new Map<string, TerminalMarkdownImage>();
	const protocol = selectTerminalImageProtocol(options);
	const placements = new Set(
		protocol ? collectTerminalMarkdownImages(result.markdown).slice(0, MaxTerminalMarkdownImages) : [],
	);
	let remaining = MaxTerminalMarkdownImageBytes;
	for (const entry of result.images) {
		context.signal.throwIfAborted();
		const info = describeTerminalImage(entry.data, entry.filename);
		if (!info) continue;
		images.set(entry.href, info);
		if (!protocol || !placements.has(entry.href) || info.widthPx * info.heightPx > 16_000_000) continue;
		let data: Uint8Array | undefined = entry.data;
		const limit = Math.min(remaining, options.maxImageBytes);
		if (data.byteLength > limit) continue;
		if (protocol === 'kitty' && info.mimeType !== 'image/png') {
			try {
				data = await context.host.convertTerminalImageToPng?.(data, context.signal);
			} catch {
				context.signal.throwIfAborted();
				data = undefined;
			}
		}
		context.signal.throwIfAborted();
		const actual = data && describeTerminalImage(data);
		if (
			!data ||
			!actual ||
			(protocol === 'kitty' && actual.mimeType !== 'image/png') ||
			data.byteLength > limit ||
			actual.widthPx * actual.heightPx > 16_000_000
		)
			continue;
		images.set(entry.href, { ...info, image: { data, filename: entry.filename } });
		remaining -= data.byteLength;
	}
	return images;
}

/** Word content is always projected through Markdown; it never opens a referenced image from the host filesystem. */
export async function renderWordDocument(
	source: string,
	options: RenderWordOptions,
	context: RenderExecution,
	bytes?: Uint8Array,
): Promise<void> {
	const format = options.format ?? 'terminal';
	const exportMarkdown = format === 'md' || format === 'markdown';
	if (!['terminal', 'text', 'md', 'markdown', 'json', 'jsonl', 'yaml', 'yml'].includes(format))
		throw new CliUsageError('Unsupported Word output format');
	if (options.wordInput === 'doc' && !context.host.convertLegacyWordToDocx)
		throw new CliUsageError(
			'Legacy .doc requires a host with LibreOffice conversion support (native: POSIX); convert to .docx first if unavailable',
		);
	const media = options.mediaDir;
	const paths = context.host.paths;
	const destination = options.destination && options.destination !== '-' ? options.destination : undefined;
	const exclusive = context.host.writeBytes && context.host.writePolicies?.includes('refuse');
	if (destination && !exclusive && !context.host.writeText)
		throw new CliUsageError('Host does not support file output');
	if (media !== undefined) {
		if (!media.trim() || !exportMarkdown) throw new CliUsageError('--media-dir requires Markdown output');
		if (!paths || !context.host.writeBytes || !context.host.writePolicies?.includes('refuse'))
			throw new CliUsageError('Host does not support safe media export');
	}
	const input = bytes ?? (await readWordBytes(source, context));
	if (input.byteLength < 1 || input.byteLength > MaxWordBytes)
		throw new CliUsageError('Word input exceeds size limit or is empty');
	const { WordDocumentError, convertDocxToMarkdown } = await import('common/word');
	let data = input;
	try {
		if (options.wordInput === 'doc') {
			if (!hasLegacyWordHeader(input)) throw new WordDocumentError('Invalid legacy Word input (expected .doc)');
			data = await context.host.convertLegacyWordToDocx!(input, { signal: context.signal });
		}
		context.signal.throwIfAborted();
		const mediaPath = media !== undefined && paths ? paths.resolve(media) : undefined;
		const base =
			mediaPath && paths ? (destination ? paths.dirname(paths.resolve(destination)) : paths.resolve('.')) : undefined;
		const imagePaths: string[] = [];
		const imageHrefs =
			mediaPath && paths && base
				? (entry: { filename: string }, index: number) => {
						const target = paths.join(mediaPath, entry.filename);
						imagePaths[index] = target;
						const relative = paths.relative(base, target);
						return relative.split('/').map(encodeURIComponent).join('/');
					}
				: undefined;
		const result = convertDocxToMarkdown(data, {
			signal: context.signal,
			...(imageHrefs ? { imageHref: imageHrefs } : {}),
		});
		context.signal.throwIfAborted();
		const targets: string[] = [];
		let outputPath = destination;
		if (mediaPath && paths) {
			await paths.directory(media!);
			// Resolve destination aliases before writes. Keep hrefs relative to the user-selected
			// paths (not a different spelling of the same path, e.g. /var vs /private/var).
			for (const path of imagePaths) targets.push(await paths.file(path));
			if (destination) outputPath = await paths.file(destination);
			if (outputPath && targets.includes(outputPath))
				throw new CliUsageError('Markdown output conflicts with a media path');
		}
		for (const warning of result.warnings) context.stderr?.(`Warning: ${warning}`);
		if (exportMarkdown && result.images.length && media === undefined)
			context.stderr?.('Warning: Embedded images were not exported; use --media-dir to save image assets');
		let rendered: string;
		if (format === 'json' || format === 'jsonl' || format === 'yaml' || format === 'yml') {
			const value = {
				kind: 'word.read',
				input: options.wordInput,
				markdown: result.markdown,
				images: result.images.map(({ data, ...image }) => ({ ...image, sizeBytes: data.byteLength })),
				warnings: result.warnings,
			};
			rendered = renderCliOutput(value, { format, compact: options.compact === true });
		} else if (exportMarkdown) {
			rendered = result.markdown.endsWith('\n') ? result.markdown : `${result.markdown}\n`;
		} else {
			const images = await embeddedImages(result, options, context);
			rendered = renderTuiText(result.markdown, { ...options, input: 'markdown', images });
		}
		const writtenPaths: string[] = [];
		try {
			if (outputPath) {
				context.signal.throwIfAborted();
				if (exclusive) {
					await context.host.writeBytes!(outputPath, new TextEncoder().encode(rendered), {
						signal: context.signal,
						existing: 'refuse',
					});
					writtenPaths.push(outputPath);
				} else await context.host.writeText!(outputPath, rendered, { signal: context.signal });
			}
			for (const [index, path] of targets.entries()) {
				context.signal.throwIfAborted();
				await context.host.writeBytes!(path, result.images[index].data, { signal: context.signal, existing: 'refuse' });
				writtenPaths.push(path);
			}
			if (!outputPath) {
				context.signal.throwIfAborted();
				context.stdout(rendered);
			}
		} catch (error) {
			let remaining = writtenPaths.length;
			if (remaining && context.host.removeFile) {
				for (const path of writtenPaths.reverse()) {
					try {
						await context.host.removeFile(path, { signal: AbortSignal.timeout(30_000) });
						remaining--;
					} catch {
						// Best-effort cleanup; keep the original error.
					}
				}
			}
			if (remaining) context.stderr?.(`Warning: Word media export incomplete; ${remaining} asset(s) already written`);
			throw error;
		}
	} catch (error) {
		context.signal.throwIfAborted();
		if (error instanceof WordDocumentError) {
			if ((error as { kind?: string }).kind === 'runtime') throw new Error(error.message);
			throw new CliUsageError(error.message);
		}
		throw error;
	}
}
