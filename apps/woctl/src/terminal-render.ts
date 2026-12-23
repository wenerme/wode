import { cliTerminalSize, detectTerminalCapabilities, supportsTerminalColor } from '@wener/common/cli';
import {
	collectTerminalMarkdownImages,
	MaxTerminalMarkdownImageBytes,
	MaxTerminalMarkdownImages,
	type RenderTerminalMarkdownOptions,
	selectTerminalImageProtocol,
	type TerminalImageProtocol,
	type TerminalMarkdownImage,
} from 'common/tui';
import type { RenderExecution } from './commands/render';

export interface MarkdownImageLoadOptions {
	/** Source document path; relative image references are resolved against its directory. */
	source?: string;
	maxBytes: number;
	protocol: TerminalImageProtocol | null;
	signal: AbortSignal;
}

export const DefaultMarkdownImageMaxBytes = 4 * 1024 * 1024;

/** One host-derived presentation policy for render, prompt and document previews. */
export function getTerminalRenderOptions(
	host: Pick<RenderExecution, 'env' | 'term'>,
	options: { width?: number; color?: boolean; plain?: boolean } = {},
): RenderTerminalMarkdownOptions {
	const caps = detectTerminalCapabilities(host);
	return {
		width: options.width ?? cliTerminalSize(host.term?.columns) ?? cliTerminalSize(host.env?.COLUMNS),
		color: options.plain ? false : (options.color ?? supportsTerminalColor(host)),
		capabilities: options.plain ? { images: null, hyperlinks: false, trueColor: false } : caps,
		...(options.plain ? ({ image: 'never', link: 'never' } as const) : {}),
	};
}

/** Collect only top-level image blocks and delegate bounded local reads to the host, never to fetch. */
export async function prepareMarkdownImages(
	markdown: string,
	context: RenderExecution,
	options: RenderTerminalMarkdownOptions & { source?: string; maxImageBytes?: number },
): Promise<ReadonlyMap<string, TerminalMarkdownImage> | undefined> {
	const load = context.host.loadMarkdownImage;
	if (!load || (options.fallback === 'none' && options.image === 'never')) return undefined;
	const protocol = selectTerminalImageProtocol(options);
	// On an interactive terminal, auto enriches anonymous images even when graphics are unavailable.
	// Redirected output never follows references by default; describe is an explicit metadata request.
	const describeAnonymous =
		!protocol &&
		(options.fallback ?? 'auto') === 'auto' &&
		options.image !== 'never' &&
		context.term?.stdoutIsTTY === true;
	if (!protocol && options.fallback !== 'describe' && !describeAnonymous) return undefined;
	const images = new Map<string, TerminalMarkdownImage>();
	let remaining = MaxTerminalMarkdownImageBytes;
	for (const href of collectTerminalMarkdownImages(markdown, { anonymousOnly: describeAnonymous }).slice(
		0,
		MaxTerminalMarkdownImages,
	)) {
		context.signal.throwIfAborted();
		if (remaining <= 0) break;
		const maxBytes = Math.min(options.maxImageBytes ?? DefaultMarkdownImageMaxBytes, remaining);
		// Limit attempts independently, and charge the total budget only for payloads actually retained.
		// A missing reference or metadata-only result must not consume the space of a later valid image.
		try {
			const value = await load(href, { source: options.source, maxBytes, protocol, signal: context.signal });
			context.signal.throwIfAborted();
			if (!value) continue;
			if (value.image && value.image.data.byteLength > maxBytes) continue;
			if (value.image) remaining -= value.image.data.byteLength;
			images.set(href, value);
		} catch {
			context.signal.throwIfAborted();
		}
	}
	return images;
}
