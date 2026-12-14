import { feishuMarkdownImages } from '../content';
import { FEISHU_DRIVE_UPLOAD_LIMIT } from '../schema';
import type { FeishuByteSource } from './bytes';
import { FeishuFlowInputError } from './report';

/**
 * The image files a Docx write uploads: the Markdown's inline images, in order, each opened through a byte source the
 * caller resolves from its destination (the CLI: a path relative to the Markdown file; a backend: whatever its port
 * names), measured first and read only when its upload is sent.
 */

/** Images uploaded by one write, bytes per image (the single-request media upload limit) and bytes in all. */
export const FEISHU_DOCX_UPLOAD_IMAGES_MAX = 100;
export const FEISHU_DOCX_UPLOAD_IMAGE_BYTES = FEISHU_DRIVE_UPLOAD_LIMIT;
export const FEISHU_DOCX_UPLOAD_IMAGES_BYTES = 512 * 1024 * 1024;

/** One image file a write uploads: checked for its size first, read only when its upload is sent. */
export interface FeishuImageFile {
	/** Position among the Markdown's images, from 1. */
	index: number;
	/** The destination with its Markdown escapes resolved, before percent-decoding (what Feishu may list). */
	src: string;
	/** The destination as written in the Markdown, without angle brackets. */
	written: string;
	/** The file name sent with the upload. */
	name: string;
	size: number;
	/** The content, read whole; a file whose size changed since it was checked is refused. */
	read(): Promise<Uint8Array>;
}

/** The size checks of one image: 1 byte to 20 MiB, and at most 512 MiB with the ones before it. */
export function feishuCheckImageSize(index: number, size: number, total: number): number {
	if (size < 1) throw new FeishuFlowInputError(`Image ${index} is empty`);
	if (size > FEISHU_DOCX_UPLOAD_IMAGE_BYTES) throw new FeishuFlowInputError(`Image ${index} is larger than 20 MiB`);
	const sum = total + size;
	if (sum > FEISHU_DOCX_UPLOAD_IMAGES_BYTES)
		throw new FeishuFlowInputError('The Markdown images add up to more than 512 MiB');
	return sum;
}

/**
 * The Markdown's images as files opened through `open` (by destination, its escapes resolved): only inline images
 * with one readable destination, at most 100, each 1 byte to 20 MiB and 512 MiB in all. Each source is measured now
 * and closed; `read` opens it again and refuses a size that changed. Any problem refuses the write before anything
 * is sent.
 */
export async function feishuMarkdownImageFiles(
	markdown: string,
	open: (ref: string, options?: { signal?: AbortSignal }) => Promise<FeishuByteSource>,
	signal?: AbortSignal,
): Promise<FeishuImageFile[]> {
	const found = feishuMarkdownImages(markdown);
	if (!found.length) return [];
	if (found.length > FEISHU_DOCX_UPLOAD_IMAGES_MAX)
		throw new FeishuFlowInputError(
			`The Markdown has ${found.length} images; one write uploads at most ${FEISHU_DOCX_UPLOAD_IMAGES_MAX}`,
		);
	for (const [at, image] of found.entries()) {
		if (image.kind === 'html')
			throw new FeishuFlowInputError(`Image ${at + 1} is HTML (<img>); write it as ![](path) to upload it`);
		if (image.kind === 'reference')
			throw new FeishuFlowInputError(
				`Image ${at + 1} is a reference image (![alt][ref]); write it inline as ![](path) to upload it`,
			);
		if (image.problem === 'undefined')
			throw new FeishuFlowInputError(`Image ${at + 1} refers to a reference that is not defined`);
		if (image.src === undefined)
			throw new FeishuFlowInputError(`Image ${at + 1} has a target that cannot be read as exactly one path`);
	}
	const files: FeishuImageFile[] = [];
	let total = 0;
	for (const [at, image] of found.entries()) {
		const index = at + 1;
		const src = image.src!;
		const measured = await open(src, { signal });
		const size = measured.size;
		await measured.close?.();
		total = feishuCheckImageSize(index, size, total);
		let decoded = src;
		try {
			decoded = decodeURIComponent(src);
		} catch {
			// Named as written.
		}
		files.push({
			index,
			src,
			written: image.written ?? src,
			name: decoded.split(/[\\/]/u).at(-1) || `image-${index}`,
			size,
			async read() {
				const source = await open(src, { signal });
				try {
					if (source.size !== size) throw new FeishuFlowInputError(`Image ${index} changed after it was checked`);
					const data = await source.read(0, size, { signal });
					if (data.byteLength !== size) throw new FeishuFlowInputError(`Image ${index} changed after it was checked`);
					return data;
				} finally {
					await source.close?.();
				}
			},
		});
	}
	return files;
}
