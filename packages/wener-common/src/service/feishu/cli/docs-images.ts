import { CliUsageError } from '../../../cli/CliCommand';
import { type ServiceCliInputContext, type ServiceCliPaths, serviceCliMissing } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { type FeishuMarkdownImage, feishuMarkdownImages } from '../content';
import { FEISHU_DOCX_UPLOAD_IMAGES_MAX, type FeishuImageFile, feishuCheckImageSize } from '../flows/images';

/**
 * Local image files a Docx write uploads (`docs write`, `docs push`): the Markdown's images, in order, each a path
 * relative to the Markdown file read through the host's ranged port, as the flow layer's image files
 * (`flows/images.ts`, which also holds the limits). Remote URLs, `data:` URIs and HTML `<img>` are
 * refused; a remote image would have to be downloaded first, which this does not do.
 */

/** File name extensions taken as images (case-insensitive). */
const IMAGE_EXTENSION = /\.(?:png|jpe?g|gif|webp|bmp|svg|tiff?)$/iu;

type Opened = Awaited<ReturnType<NonNullable<ServiceCliInputContext['openBytes']>>>;

async function open(context: ServiceCliInputContext, path: string, index: number): Promise<Opened> {
	try {
		return await context.openBytes!(`@${path}`, { label: 'Feishu image' });
	} catch (error) {
		if (serviceCliMissing(error)) throw new ServiceCliInputError(`Image ${index} was not found`);
		throw new ServiceCliInputError(
			`Cannot read image ${index}${error instanceof CliUsageError ? `: ${error.message}` : ''}`,
		);
	}
}

/** The path an image destination names, or why it cannot be uploaded; nothing is guessed. */
function localPath(image: FeishuMarkdownImage, index: number): string {
	if (image.problem === 'undefined')
		throw new ServiceCliInputError(`Image ${index} refers to a reference that is not defined`);
	const src = image.src;
	if (src === undefined)
		throw new ServiceCliInputError(
			`Image ${index} has a target that cannot be read as exactly one path; write it as ![](path), or ` +
				'![](<path>) for a path with spaces or unbalanced parentheses',
		);
	if (/^[a-z][a-z0-9+.-]*:/iu.test(src))
		throw new ServiceCliInputError(
			`Image ${index} is a remote or data: URL; docs writes upload local image files only (download it and link the file)`,
		);
	if (/^(?:[\\/~]|[A-Za-z]:[\\/])/u.test(src))
		throw new ServiceCliInputError(`Image ${index} must be a path relative to the Markdown file`);
	let path: string;
	try {
		path = decodeURIComponent(src);
	} catch {
		throw new ServiceCliInputError(`Image ${index} has an invalid percent-encoding`);
	}
	if (!path || /[\u0000-\u001f\u007f]/u.test(path))
		throw new ServiceCliInputError(`Image ${index} must be a path relative to the Markdown file`);
	if (!IMAGE_EXTENSION.test(path))
		throw new ServiceCliInputError(`Image ${index} is not a png, jpeg, gif, webp, bmp, svg or tiff file`);
	return path;
}

/**
 * The Markdown's images as local files under the folder `base` answers (the Markdown file's): every one is checked
 * (a local relative path with an image extension, first for all of them; then a regular file of 1 byte to 20 MiB,
 * opened for its size with no content read); at most 100 images and 512 MiB in all. Any problem refuses the write
 * before anything is sent.
 */
export async function feishuLocalImages(
	context: ServiceCliInputContext,
	markdown: string,
	base: (paths: ServiceCliPaths) => string,
): Promise<FeishuImageFile[]> {
	const found = feishuMarkdownImages(markdown);
	if (!found.length) return [];
	if (found.length > FEISHU_DOCX_UPLOAD_IMAGES_MAX)
		throw new ServiceCliInputError(
			`The Markdown has ${found.length} images; one write uploads at most ${FEISHU_DOCX_UPLOAD_IMAGES_MAX}`,
		);
	const relatives = found.map((image, at) => {
		if (image.kind === 'html')
			throw new ServiceCliInputError(`Image ${at + 1} is HTML (<img>); write it as ![](path) to upload it`);
		// A reference image's file comes from a definition elsewhere in the text, whose reading a converter may not share;
		// only an inline destination names the uploaded file where the image is.
		if (image.kind === 'reference')
			throw new ServiceCliInputError(
				`Image ${at + 1} is a reference image (![alt][ref]); write it inline as ![](path) to upload it`,
			);
		return localPath(image, at + 1);
	});
	const { paths, openBytes } = context;
	if (!paths || !openBytes) throw new ServiceCliInputError('Host does not support uploading local images');
	const folder = base(paths);
	const images: FeishuImageFile[] = [];
	let total = 0;
	for (const [at, relative] of relatives.entries()) {
		const index = at + 1;
		const { src, written } = found[at] as Required<Pick<FeishuMarkdownImage, 'src' | 'written'>>;
		const path = paths.join(folder, relative);
		const source = await open(context, path, index);
		const size = source.size;
		await source.close();
		total = feishuCheckImageSize(index, size, total);
		images.push({
			index,
			src,
			written,
			name: relative.split(/[\\/]/u).at(-1)!,
			size,
			async read() {
				const file = await open(context, path, index);
				try {
					if (file.size !== size) throw new ServiceCliInputError(`Image ${index} changed after it was checked`);
					const data = await file.read(0, size);
					if (data.byteLength !== size) throw new ServiceCliInputError(`Image ${index} changed after it was checked`);
					return data;
				} finally {
					await file.close();
				}
			},
		});
	}
	return images;
}
