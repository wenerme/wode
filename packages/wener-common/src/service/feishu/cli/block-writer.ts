import type { ServiceCliInputContext, ServiceCliPaths } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuDocxMarkdown } from '../content';
import { FEISHU_BLOCK_WRITE_MODES, FEISHU_IDEMPOTENCY_KEY, type FeishuBlockWriteMode } from '../flows/blocks';
import type { FeishuImageFile } from '../flows/images';
import { FEISHU_DOCX_MARKDOWN_MAX } from '../schema/docs';
import { feishuLocalImages } from './docs-images';
import { feishuEnum, feishuReadText, feishuRequired } from './input';

/**
 * The CLI side of Markdown writes into block targets (`docs write`, `docs create`, `docs push`, `chat
 * update-announcement`): the options, and the Markdown with its local images read after the gate. The plan (server
 * conversion, batches chained by revision, idempotency tokens, the checked overwrite, image uploads and the partial
 * reports) is the flow layer's (`flows/blocks.ts`).
 */

export const feishuMarkdownOption = {
	name: 'markdown',
	description: 'Markdown text, @file or - for stdin; converted to Docx blocks by Feishu',
};
/** The Markdown option of a write that uploads local images. */
export const feishuImageMarkdownOption = {
	name: 'markdown',
	description:
		'Markdown text, @file or - for stdin; converted to Docx blocks by Feishu; local images (paths relative to the ' +
		'@file, or to the working directory) are uploaded, remote URLs are refused',
};

/** Read and tidy the Markdown; images are refused with `refuse` (a target that cannot upload them). */
export async function feishuReadBlockMarkdown(
	context: ServiceCliInputContext,
	refuse: (count: number) => Error,
): Promise<string> {
	const source = feishuRequired(context.options, 'markdown');
	const text = await feishuReadText(context, source, 'Feishu Markdown', FEISHU_DOCX_MARKDOWN_MAX);
	const { markdown, images } = feishuDocxMarkdown(text);
	if (images) throw refuse(images);
	if (!markdown) throw new ServiceCliInputError('Feishu Markdown must not be empty');
	return markdown;
}

/**
 * Read and tidy the Markdown with its local images: each one a path relative to the `--markdown @file` (or to the
 * working directory for text and stdin), checked now and read only when it is uploaded.
 */
export async function feishuReadImageMarkdown(
	context: ServiceCliInputContext,
): Promise<{ markdown: string; images: FeishuImageFile[] }> {
	const source = feishuRequired(context.options, 'markdown');
	const text = await feishuReadText(context, source, 'Feishu Markdown', FEISHU_DOCX_MARKDOWN_MAX);
	const { markdown, images: count } = feishuDocxMarkdown(text);
	if (!markdown) throw new ServiceCliInputError('Feishu Markdown must not be empty');
	if (!count) return { markdown, images: [] };
	const base = (paths: ServiceCliPaths) =>
		source.startsWith('@') ? paths.dirname(paths.resolve(source.slice(1))) : paths.resolve('.');
	return { markdown, images: await feishuLocalImages(context, markdown, base) };
}

/** A target that cannot take uploaded images refuses them rather than dropping them. */
export const feishuImagesUnsupported =
	(target: string, remedy = 'remove them and insert them in Feishu') =>
	(count: number) =>
		new ServiceCliInputError(`${target} cannot upload Markdown images (${count}); ${remedy}`);

/** `--mode` and `--idempotency-key`, shared by every Markdown write into an existing resource. */
export const feishuBlockWriteOptions = [
	feishuMarkdownOption,
	{ name: 'mode', description: 'append (default) or overwrite' },
	{
		name: 'idempotency-key',
		description:
			'Key that makes a rerun send the same per-batch client_token, so Feishu can skip batches already written',
	},
];

/**
 * The write mode, the idempotency key and the Markdown, read after the gate in that order: with its local images
 * for a target that uploads them (`images`), or refusing any with `refuse`.
 */
export async function feishuBlockWriteInput(
	context: ServiceCliInputContext,
	images: { upload: true } | { upload: false; refuse: (count: number) => Error },
) {
	const selected = feishuBlockWriteMode(context.options);
	const rawKey = context.options['idempotency-key'];
	const key = rawKey === undefined ? undefined : feishuRequired(context.options, 'idempotency-key');
	if (key !== undefined && !FEISHU_IDEMPOTENCY_KEY.safeParse(key).success)
		throw new ServiceCliInputError('--idempotency-key must be 1 to 128 printable ASCII characters without spaces');
	if (images.upload) return { mode: selected, key, ...(await feishuReadImageMarkdown(context)) };
	return { mode: selected, key, markdown: await feishuReadBlockMarkdown(context, images.refuse) };
}

export function feishuBlockWriteMode(options: ServiceCliInputContext['options']): FeishuBlockWriteMode {
	return feishuEnum(options, 'mode', FEISHU_BLOCK_WRITE_MODES) ?? 'append';
}
