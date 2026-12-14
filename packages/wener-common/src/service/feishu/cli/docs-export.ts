import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import { feishuCommand } from './command';
import { feishuBindCaller } from '../flows/bind';
import {
	FEISHU_DOCX_IMAGES_MAX,
	FEISHU_DOCX_PAGE_SIZE,
	FEISHU_DOCX_PAGES_DEFAULT,
	FEISHU_DOCX_PAGES_MAX,
	feishuReadDocxBlocks,
	feishuRenderDocxBlocks,
} from '../flows/docx';
import { feishuDownloadDocxImages, feishuFoldPath, feishuLocalPath, feishuWriteRefused } from './docs-render';
import { feishuInteger } from './input';
import { feishuRefArg } from './ref';

/**
 * `docs export`: every page of a document's blocks as one Markdown text, written to stdout or `--out`; with
 * `--assets` the images are downloaded into that folder and linked by relative path. It orchestrates its reads
 * (pages, then one download per image the pages name), so no fixed step list fits. The read side is shared with
 * `docs pull` and `docs diff` (`docs-render.ts`).
 */

const OVERWRITE = '; pass --overwrite to replace existing files';

export const feishuDocsExportCommand = feishuCommand(['listDocxBlocks', 'downloadDriveMedia'], {
	group: 'docs',
	name: 'export',
	argument: 'document-id',
	description:
		'Export a Docx document as Markdown, reading every page of blocks (up to --max-pages); --out writes a file and ' +
		'--assets downloads its images into a folder the Markdown links to; files are only created, never replaced, ' +
		'unless --overwrite',
	examples: [
		{ command: 'woctl feishu docs export doc_xxx --output value --format markdown' },
		{ command: 'woctl feishu docs export https://acme.feishu.cn/docx/doxcnXXXX --out notes.md --assets notes-assets' },
	],
	options: [
		{ name: 'out', description: 'Write the Markdown to this new file instead of returning it' },
		{
			name: 'assets',
			description: `Download images (at most ${FEISHU_DOCX_IMAGES_MAX}, 30 MiB each, 512 MiB in all) as new files in this folder and link them`,
		},
		{
			name: 'overwrite',
			type: 'boolean',
			description:
				'Replace existing --out and image files (each replaced in one step); links and folders are still refused',
		},
		{ name: 'revision', description: 'Document revision; the latest when omitted' },
		{
			name: 'max-pages',
			description: `Pages of ${FEISHU_DOCX_PAGE_SIZE} blocks to read at most, 1..${FEISHU_DOCX_PAGES_MAX} (default ${FEISHU_DOCX_PAGES_DEFAULT}); a longer document fails`,
		},
	],
	// The host checks these from the options alone, before any runtime, schema or credential access.
	requires: [
		{ when: ['out', 'assets'], ports: ['writeBytes'], writePolicies: ['refuse'] },
		{ when: ['assets'], ports: ['paths'] },
		{ when: ['overwrite'], writePolicies: ['replace'] },
	],
	select: (context) =>
		context.options.assets === undefined ? ['listDocxBlocks'] : ['listDocxBlocks', 'downloadDriveMedia'],
	async orchestrate(context, { label }) {
		const documentId = feishuRefArg(context, 0, 'Document id', ['docx']);
		const out = feishuLocalPath(serviceCliString(context.options, 'out'), 'out');
		const assets = feishuLocalPath(serviceCliString(context.options, 'assets'), 'assets');
		const overwrite = context.options.overwrite === true;
		const revisionId = feishuInteger(context.options, 'revision', -1, Number.MAX_SAFE_INTEGER);
		const limit = feishuInteger(context.options, 'max-pages', 1, FEISHU_DOCX_PAGES_MAX) ?? FEISHU_DOCX_PAGES_DEFAULT;
		if (overwrite && out === undefined && assets === undefined)
			throw new ServiceCliInputError('--overwrite applies only with --out or --assets');
		const { writeBytes, paths } = context;
		// Every capability is checked here, before any page is read or image downloaded.
		if ((out !== undefined || assets !== undefined) && !writeBytes)
			throw new ServiceCliInputError('Host does not support file output for --out or --assets');
		if (assets !== undefined && !paths) throw new ServiceCliInputError('Host does not support file paths for --assets');
		const existing = overwrite ? ('replace' as const) : ('refuse' as const);
		const remedy = overwrite ? '' : OVERWRITE;
		// Links use the paths as the user named them, from where the Markdown is read (beside --out, or the working
		// directory for stdout); writes use the real paths resolved once when the export starts.
		const target = out !== undefined && paths ? paths.resolve(out) : out;
		const folder = assets !== undefined ? paths!.resolve(assets) : undefined;
		const base = folder === undefined ? undefined : target !== undefined ? paths!.dirname(target) : paths!.resolve('.');
		return async (client: IFeishuService, { signal }) => {
			// Resolved once, here, and reused for every write: the --assets folder (created if missing; a link the user
			// named is followed now) and --out (its folder's real path and its own name, never followed). A link changed
			// in either path later does not move a write. See the help for what a folder swapped afterwards can still do.
			let real: { folder?: string; out?: string };
			try {
				real = {
					...(assets === undefined ? {} : { folder: await paths!.directory(assets) }),
					...(out === undefined ? {} : { out: paths ? await paths.file(out) : out }),
				};
			} catch (error) {
				throw feishuWriteRefused(error, assets === undefined ? '--out' : `--assets folder ${assets}`);
			}
			const markdownTarget = real.out === undefined ? undefined : feishuFoldPath(real.out);
			// Every page and every download is read as the account that read the first page.
			const binding = await feishuBindCaller(client, { signal });
			const { blocks, pages } = await feishuReadDocxBlocks(
				client,
				{ documentId, revisionId, limit, label, hint: 'raise --max-pages' },
				binding,
				signal,
			);
			const images =
				real.folder !== undefined && folder !== undefined && base !== undefined
					? await feishuDownloadDocxImages(
							client,
							context,
							blocks,
							{
								folder: real.folder,
								linkFolder: folder,
								base,
								label: assets!,
								existing,
								remedy,
								option: '--assets',
								...(markdownTarget === undefined ? {} : { reserved: { path: markdownTarget, option: '--out' } }),
							},
							{ label, binding, signal },
						)
					: undefined;
			const markdown = await feishuRenderDocxBlocks(blocks, images?.links);
			context.progress?.(
				`Feishu ${label}: ${blocks.length} blocks from ${pages} page(s)` +
					(images
						? `; ${images.links.size} image(s) in ${assets}${images.skipped ? `, ${images.skipped} skipped` : ''}`
						: ''),
			);
			const assetsResult = images
				? { assets: { folder: assets, images: images.links.size, bytes: images.bytes, skipped: images.skipped } }
				: {};
			if (out === undefined || real.out === undefined || markdownTarget === undefined)
				return { markdown, ...assetsResult };
			// The Markdown never replaces a file this export just wrote.
			if (images?.written.has(markdownTarget))
				throw new ServiceCliInputError('--out is the path of an image this export wrote; choose another --out');
			const content = new TextEncoder().encode(markdown);
			try {
				await writeBytes!(real.out, content, { signal, existing });
			} catch (error) {
				signal?.throwIfAborted();
				throw feishuWriteRefused(error, '--out', remedy);
			}
			return { path: out, bytes: content.byteLength, pages, blocks: blocks.length, ...assetsResult };
		};
	},
});
