import { BlockType } from '@wener/client/feishu/document';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { IFeishuService } from '../IFeishuService';
import { type FeishuBinding, type FeishuFlowOptions, feishuAsRecord, feishuBindFlow } from './bind';
import { feishuCollect } from './pages';
import { FeishuFlowInputError, feishuProgressFailure } from './report';

/**
 * The read side of a Docx document: every page of its blocks (as one caller), the images they name downloaded one at a
 * time, and the Markdown render. `docs export`, `docs pull` and `docs diff` write what these return; a backend uses
 * {@link feishuRenderDocx} and {@link feishuDocxImages}.
 */

export const FEISHU_DOCX_PAGE_SIZE = 500;
/** Pages read by default (as `--page-all`) and at most (20,000 blocks), to bound memory. */
export const FEISHU_DOCX_PAGES_DEFAULT = 10;
export const FEISHU_DOCX_PAGES_MAX = 40;
/** Local bounds for image downloads: images per document, bytes per image, bytes in total. */
export const FEISHU_DOCX_IMAGES_MAX = 500;
const IMAGE_BYTES = 30 * 1024 * 1024;
const IMAGES_TOTAL = 512 * 1024 * 1024;
/** A token names its file, so it must be a plain identifier; anything else is not downloaded. */
const TOKEN = /^[A-Za-z0-9_-]{1,128}$/u;
/** Extensions from the media type Feishu answers with, as lark-cli `doc_media_ext.go` maps images. */
const IMAGE_EXTENSIONS: Readonly<Record<string, string>> = {
	'image/png': '.png',
	'image/jpeg': '.jpg',
	'image/gif': '.gif',
	'image/webp': '.webp',
	'image/bmp': '.bmp',
	'image/svg+xml': '.svg',
	'image/tiff': '.tiff',
};

/** The image tokens the blocks name, once each, in document order. */
export function feishuImageTokens(blocks: readonly Record<string, unknown>[]): string[] {
	const tokens = new Set<string>();
	for (const block of blocks) {
		if (block.block_type !== BlockType.image) continue;
		const token = feishuAsRecord(block.image).token;
		if (typeof token === 'string' && token) tokens.add(token);
	}
	return [...tokens];
}

/**
 * Every page of a document's blocks, as the bound caller; a document longer than `limit` pages fails (`hint` names
 * the option that raises it), it is never cut short.
 */
export async function feishuReadDocxBlocks(
	client: IFeishuService,
	request: { documentId: string; revisionId?: number; limit: number; label: string; hint: string },
	binding: FeishuBinding,
	signal?: AbortSignal,
): Promise<{ blocks: Record<string, unknown>[]; pages: number }> {
	const { documentId, revisionId, limit, label, hint } = request;
	const pages = await feishuCollect(
		client,
		{
			tool: 'listDocxBlocks',
			input: { documentId, pageSize: FEISHU_DOCX_PAGE_SIZE, ...(revisionId === undefined ? {} : { revisionId }) },
			maxPages: limit,
			label,
		},
		{ signal, ...binding.context },
	);
	if (pages.hasMore)
		throw new FeishuFlowInputError(
			`The document has more than ${limit} pages of blocks; ${hint} (at most ${FEISHU_DOCX_PAGES_MAX})`,
		);
	return { blocks: (pages.items as unknown[]).map(feishuAsRecord), pages: pages.pages };
}

/** One downloaded image: its token, its file name (token and an extension from a fixed list) and its bytes. */
export interface FeishuDocxImage {
	token: string;
	name: string;
	data: Uint8Array;
}

/** What {@link feishuDocxImages} needs: how failures name the flow and the option, the caller, and the progress text. */
export interface FeishuDocxImagesRequest {
	label: string;
	option: string;
	binding: FeishuBinding;
	signal?: AbortSignal;
	/** What was done before image `count` (0-based), appended to a failure. */
	done(count: number): string;
}

/**
 * The images the blocks name, downloaded one at a time as the bound caller within the local bounds (30 MiB each,
 * 512 MiB in all, at most 500); only one is held at a time. A token that is not a plain identifier is skipped (and
 * counted in `skipped` of {@link feishuEachDocxImage}). A failure reports what was `done` before it.
 */
export async function* feishuDocxImages(
	client: IFeishuService,
	blocks: readonly Record<string, unknown>[],
	request: FeishuDocxImagesRequest,
): AsyncGenerator<FeishuDocxImage, void, undefined> {
	const { label, option, binding, signal, done } = request;
	const usable = feishuImageTokens(blocks).filter((token) => TOKEN.test(token));
	if (usable.length > FEISHU_DOCX_IMAGES_MAX)
		throw new FeishuFlowInputError(
			`The document has ${usable.length} images; ${option} takes at most ${FEISHU_DOCX_IMAGES_MAX}`,
		);
	let bytes = 0;
	for (const [index, token] of usable.entries()) {
		signal?.throwIfAborted();
		let media: Awaited<ReturnType<IFeishuService['downloadDriveMedia']>>;
		try {
			media = await client.downloadDriveMedia({ fileToken: token, maxBytes: IMAGE_BYTES }, { signal, ...binding });
		} catch (error) {
			signal?.throwIfAborted();
			throw feishuProgressFailure(
				`Feishu ${label} failed to download image ${index + 1} of ${usable.length}`,
				error,
				`; ${done(index)}`,
			);
		}
		bytes += media.data.byteLength;
		if (bytes > IMAGES_TOTAL)
			throw new FeishuServiceError(
				FeishuServiceErrorCodes.InvalidInput,
				`Feishu ${label} images exceed 512 MiB at image ${index + 1}; ${done(index)}`,
				{ dispatched: false },
			);
		const type = media.contentType?.split(';')[0]?.trim().toLowerCase() ?? '';
		const name = `${token}${Object.hasOwn(IMAGE_EXTENSIONS, type) ? IMAGE_EXTENSIONS[type] : '.bin'}`;
		yield { token, name, data: media.data };
	}
}

/**
 * Download the images the blocks name (see {@link feishuDocxImages}), handing each to `onImage` as it arrives. A
 * failure reports what was `done` before it.
 */
export async function feishuEachDocxImage(
	client: IFeishuService,
	blocks: readonly Record<string, unknown>[],
	request: FeishuDocxImagesRequest,
	onImage: (image: FeishuDocxImage, index: number) => Promise<void>,
): Promise<{ count: number; bytes: number; skipped: number }> {
	const tokens = feishuImageTokens(blocks);
	let count = 0;
	let bytes = 0;
	for await (const image of feishuDocxImages(client, blocks, request)) {
		bytes += image.data.byteLength;
		await onImage(image, count++);
	}
	return { count, bytes, skipped: tokens.length - tokens.filter((token) => TOKEN.test(token)).length };
}

/** Render blocks as Markdown, linking images through `links` (by token) where given. */
export async function feishuRenderDocxBlocks(
	blocks: readonly Record<string, unknown>[],
	links?: ReadonlyMap<string, string>,
): Promise<string> {
	const { renderDocxMarkdown } = await import('./docx-markdown');
	return renderDocxMarkdown(blocks, {
		maxBlocks: FEISHU_DOCX_PAGES_MAX * FEISHU_DOCX_PAGE_SIZE,
		...(links?.size ? { imageUrl: (token: string) => links.get(token) ?? token } : {}),
	});
}

/** The current revision and title of a document, as the bound caller. */
export async function feishuDocxState(
	client: IFeishuService,
	documentId: string,
	binding: FeishuBinding,
	signal?: AbortSignal,
) {
	const { document } = await client.getDocxDocument({ documentId }, { signal, ...binding });
	const revision = document?.revision_id;
	if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
		throw new FeishuFlowInputError('Feishu did not return the document revision');
	return { revision, title: typeof document?.title === 'string' ? document.title : undefined };
}

export interface FeishuRenderDocxInput {
	documentId: string;
	/** The revision to read; the latest (read first) when omitted. */
	revision?: number;
	/** Pages of 500 blocks at most (default 10, at most 40); a longer document fails. */
	maxPages?: number;
	/** The link written for an image, by token (the token itself by default). */
	imageUrl?(token: string): string;
}

export interface FeishuRenderedDocx {
	markdown: string;
	documentId: string;
	revision: number;
	title?: string;
	blocks: Record<string, unknown>[];
	pages: number;
	/** The images the Markdown links, in document order; download them with {@link feishuDocxImages}. */
	images: { token: string }[];
}

/**
 * A document as Markdown, as data: its revision (and title), every page of its blocks at that revision, and the
 * Markdown with each image linked by `imageUrl` (its token by default). Nothing is written; the blocks come back for
 * {@link feishuDocxImages}. Every read is bound to one caller.
 */
export async function feishuRenderDocx(
	service: IFeishuService,
	input: FeishuRenderDocxInput,
	options: Omit<FeishuFlowOptions, 'dryRun' | 'ports'> = {},
): Promise<FeishuRenderedDocx> {
	const { documentId } = input;
	const limit = Math.min(Math.max(1, input.maxPages ?? FEISHU_DOCX_PAGES_DEFAULT), FEISHU_DOCX_PAGES_MAX);
	const call = await feishuBindFlow(service, options);
	const binding = { context: call.context };
	const state =
		input.revision === undefined
			? await feishuDocxState(service, documentId, binding, options.signal)
			: { revision: input.revision, title: undefined };
	const { blocks, pages } = await feishuReadDocxBlocks(
		service,
		{ documentId, revisionId: state.revision, limit, label: 'docs render', hint: 'raise maxPages' },
		binding,
		options.signal,
	);
	const tokens = feishuImageTokens(blocks);
	const links = input.imageUrl ? new Map(tokens.map((token) => [token, input.imageUrl!(token)])) : undefined;
	return {
		markdown: await feishuRenderDocxBlocks(blocks, links),
		documentId,
		revision: state.revision,
		...(state.title === undefined ? {} : { title: state.title }),
		blocks,
		pages,
		images: tokens.map((token) => ({ token })),
	};
}
