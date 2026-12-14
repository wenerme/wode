import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliInputContext, ServiceCliPaths, ServiceCliWritePolicy } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import type { FeishuBinding } from '../flows/bind';
import { feishuEachDocxImage } from '../flows/docx';

/**
 * The local side shared by `docs export`, `docs pull` and `docs diff`: paths, links and image files written through
 * the host's write port. The reads (pages, image downloads, the Markdown render) are the flow layer's (`flows/docx.ts`).
 */

/** Conservative path identity: a case-insensitive or normalizing volume may name one file two ways. */
export const feishuFoldPath = (path: string) => path.normalize('NFC').toLowerCase();

/** A link to a file, relative to the folder the Markdown lives in, with each segment URL-encoded. */
export const feishuLinkTo = (paths: ServiceCliPaths, from: string, file: string) =>
	paths
		.relative(from, file)
		.split('/')
		.map((part) => (part === '..' || part === '.' ? part : encodeURIComponent(part)))
		.join('/');

/** Why a host refused to write a file, with the remedy the command offers (if any). */
export function feishuWriteRefused(error: unknown, what: string, remedy = ''): Error {
	if (!(error instanceof ServiceCliInputError || error instanceof CliUsageError)) return error as Error;
	return new ServiceCliInputError(`Cannot write ${what}: ${error.message}${remedy}`);
}

/** A local path from an option: non-empty, without control characters. The host resolves and writes it. */
export function feishuLocalPath(value: string | undefined, name: string): string | undefined {
	if (value === undefined) return undefined;
	if (!value.trim() || /[\u0000-\u001f\u007f]/u.test(value))
		throw new ServiceCliInputError(`--${name} must be a local path`);
	return value;
}

/** Where images go: the real folder for writes, the logical one for links, and the folder links start from. */
export interface FeishuImageFolder {
	/** Real path of the folder, resolved once; every image is written here. */
	folder: string;
	/** The folder as the user named it (resolved), for links. */
	linkFolder: string;
	/** The folder the Markdown is read from; links are relative to it. */
	base: string;
	/** Folder as shown in messages. */
	label: string;
	existing: ServiceCliWritePolicy;
	/** A remedy appended when the host refuses a write. */
	remedy?: string;
	/** Folded real path no image may take (the Markdown file itself), and how to name it in a refusal. */
	reserved?: { path: string; option: string };
	/** How a refusal names the option that asked for images (`--assets`). */
	option: string;
}

/**
 * Download the images the blocks name into a folder, as the bound account, within the local bounds, writing each as
 * it arrives. The host joins the name to the folder. A failure reports how many images were written, and that no
 * Markdown was.
 */
export async function feishuDownloadDocxImages(
	client: IFeishuService,
	context: Pick<ServiceCliInputContext, 'writeBytes' | 'paths'>,
	blocks: readonly Record<string, unknown>[],
	target: FeishuImageFolder,
	request: { label: string; binding: FeishuBinding; signal?: AbortSignal },
): Promise<{ links: Map<string, string>; written: Set<string>; bytes: number; skipped: number }> {
	const { writeBytes, paths } = context;
	if (!writeBytes || !paths) throw new ServiceCliInputError('Host does not support file output for images');
	const { signal } = request;
	const links = new Map<string, string>();
	const written = new Set<string>();
	const done = () => `${links.size} image(s) were written to ${target.label}, and no Markdown was written`;
	const result = await feishuEachDocxImage(
		client,
		blocks,
		{ ...request, option: target.option, done },
		async (image) => {
			const file = paths.join(target.folder, image.name);
			// Before the image is written, so no policy can let an image replace the Markdown or the other way round.
			if (target.reserved !== undefined && feishuFoldPath(file) === target.reserved.path)
				throw new ServiceCliInputError(
					`${target.reserved.option} is the path of image ${image.name}; choose another ${target.reserved.option} or ${target.option}`,
				);
			try {
				await writeBytes(file, image.data, { signal, existing: target.existing });
			} catch (error) {
				signal?.throwIfAborted();
				throw feishuWriteRefused(error, `image ${image.name}`, target.remedy);
			}
			written.add(feishuFoldPath(file));
			links.set(image.token, feishuLinkTo(paths, target.base, paths.join(target.linkFolder, image.name)));
		},
	);
	return { links, written, bytes: result.bytes, skipped: result.skipped };
}
