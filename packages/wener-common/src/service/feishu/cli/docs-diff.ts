import { BlockType } from '@wener/client/feishu/document';
import {
	FEISHU_MARKDOWN_FORMAT,
	feishuAttachmentLinks,
	feishuMarkdownExtensions,
	feishuUnifiedDiff,
	hasFeishuCommentMarkup,
	normalizeFeishuMarkdown,
	readFeishuMarkdown,
	rewriteFeishuMarkdownLinks,
} from '@wener/client/feishu/docs/markdown';
import type { ServiceCliInputContext, ServiceCliPaths } from '../../cli/ServiceCliDefinition';
import type { IFeishuService } from '../IFeishuService';
import { feishuCommand } from './command';
import { type FeishuBinding, feishuBindCaller } from '../flows/bind';
import { feishuDocxState, feishuReadDocxBlocks, feishuRenderDocxBlocks } from '../flows/docx';
import { feishuDocxOfLink } from '../flows/docx-sync';
import {
	FEISHU_SYNC_COMMENTS,
	FEISHU_SYNC_FILE_BYTES,
	type FeishuSyncEntry,
	type FeishuSyncResult,
	feishuSyncCollect,
	feishuSyncExitCode,
	feishuSyncMaxPages,
	feishuSyncMaxPagesOption,
	feishuSyncModified,
	feishuSyncPorts,
	feishuSyncReason,
	feishuSyncSources,
	feishuSyncSummary,
	feishuSyncTable,
} from './docs-sync';

/**
 * `docs diff`: local Markdown files compared with the Feishu documents their frontmatter names. It orchestrates its
 * reads (a listing of local files, a wiki lookup and pages per file, optionally a conversion), so no fixed step list
 * fits.
 */

/** Relative links to local Markdown files, mapped to the URLs their frontmatter records. */
async function localLinks(
	context: ServiceCliInputContext,
	paths: ServiceCliPaths,
	entry: FeishuSyncEntry,
	body: string,
) {
	const wanted = new Set<string>();
	rewriteFeishuMarkdownLinks(body, (path) => {
		if (/\.mdx?$/iu.test(path)) wanted.add(path);
		return undefined;
	});
	const urls = new Map<string, string>();
	for (const path of wanted) {
		try {
			const raw = await context.readText(`@${paths.join(paths.dirname(entry.file), path)}`, {
				label: 'Feishu Markdown file',
				maxBytes: FEISHU_SYNC_FILE_BYTES,
			});
			const url = readFeishuMarkdown(raw).feishu.feishu_doc_url;
			if (url) urls.set(path, url);
		} catch {
			// A link to a file that cannot be read stays as written.
		}
	}
	return rewriteFeishuMarkdownLinks(body, (path) => urls.get(path));
}

/**
 * The local body as Feishu would render it: converted on the server (with `extended`, a file in the current format,
 * its mentions and callouts marked and rebuilt as a write does; one it cannot place fails this file), then rendered
 * like the remote document.
 */
async function convertedLocal(
	client: IFeishuService,
	body: string,
	extended: boolean,
	binding: FeishuBinding,
	signal?: AbortSignal,
) {
	const markdown = body || '\n';
	const extensions = extended ? await feishuMarkdownExtensions(markdown) : undefined;
	const answer = await client.convertDocxMarkdown(
		{ markdown: extensions?.markdown ?? markdown },
		{ signal, ...binding },
	);
	const converted = extensions ? extensions.restore(answer) : answer;
	// Images come back with an empty token and their source in block_id_to_image_urls; put the source in its place.
	const sources = new Map<string, string>();
	const listed = (converted as { block_id_to_image_urls?: unknown }).block_id_to_image_urls;
	if (Array.isArray(listed))
		for (const item of listed) {
			const { block_id: id, image_url: url } = (item ?? {}) as Record<string, unknown>;
			if (typeof id === 'string' && typeof url === 'string') sources.set(id, url);
		}
	const blocks: Record<string, unknown>[] = converted.blocks.map((block) =>
		block.block_type === BlockType.image && sources.has(block.block_id)
			? { ...block, image: { ...((block as { image?: object }).image ?? {}), token: sources.get(block.block_id) } }
			: block,
	);
	const page = {
		block_id: '__local_page',
		block_type: BlockType.page,
		children: converted.first_level_block_ids,
		page: { elements: [] },
	};
	return feishuRenderDocxBlocks([page, ...blocks]);
}

export const feishuDocsDiffCommand = feishuCommand(
	['getDocxDocument', 'listDocxBlocks', 'resolveRef', 'convertDocxMarkdown'],
	{
		group: 'docs',
		name: 'diff',
		arguments: '<file|folder>...',
		description:
			'Compare local Markdown files with the Feishu documents their frontmatter names; prints a unified diff (remote ' +
			'to local) per file, after normalizing line ends, blank lines, the title heading and local document links',
		examples: [
			{ command: 'woctl feishu docs diff notes/plan.md --json' },
			{ command: 'woctl feishu docs diff ./notes --convert --json' },
		],
		options: [
			feishuSyncMaxPagesOption,
			{
				name: 'convert',
				type: 'boolean',
				description:
					'Render the local file through Feishu Markdown conversion first (one read per file), to hide Markdown ' +
					'spelling differences',
			},
		],
		requires: [{ ports: ['listFiles', 'paths'] }],
		exitCode: feishuSyncExitCode,
		table: feishuSyncTable,
		select: (context) =>
			context.options.convert === true
				? ['getDocxDocument', 'listDocxBlocks', 'resolveRef', 'convertDocxMarkdown']
				: ['getDocxDocument', 'listDocxBlocks', 'resolveRef'],
		async orchestrate(context, { label }) {
			const sources = feishuSyncSources(context);
			const convert = context.options.convert === true;
			const limit = feishuSyncMaxPages(context);
			const { paths } = feishuSyncPorts(context);
			const { entries, ignored } = await feishuSyncCollect(context, sources, { allowLinks: false });
			return async (client: IFeishuService, { signal }) => {
				const binding = await feishuBindCaller(client, { signal });
				const files: FeishuSyncResult[] = [];
				// One file at a time: each reads pages (and, with --convert, converts), within Feishu's rate limits.
				for (const entry of entries) {
					signal?.throwIfAborted();
					const result: FeishuSyncResult = { file: entry.display, status: 'failed' };
					const parsed = entry.parsed;
					if (entry.problem || !entry.link || !parsed) {
						files.push({ ...result, reason: entry.problem ?? 'has no document' });
						continue;
					}
					if (hasFeishuCommentMarkup(parsed)) {
						files.push({ ...result, reason: FEISHU_SYNC_COMMENTS });
						continue;
					}
					try {
						result.localModified = await feishuSyncModified(parsed);
						if (parsed.feishu.feishu_doc_revision !== undefined)
							result.baseRevision = parsed.feishu.feishu_doc_revision;
						const documentId = await feishuDocxOfLink(client, entry.link, binding, signal);
						result.document = documentId;
						const { revision, title } = await feishuDocxState(client, documentId, binding, signal);
						result.revision = revision;
						const { blocks } = await feishuReadDocxBlocks(
							client,
							{ documentId, revisionId: revision, limit, label, hint: 'raise --max-pages' },
							binding,
							signal,
						);
						// Images link to the files the local body already uses, so attachments are not a difference.
						const remote = await feishuRenderDocxBlocks(blocks, feishuAttachmentLinks(parsed.body));
						const rewritten = await localLinks(context, paths, entry, parsed.body);
						const local = convert
							? await convertedLocal(
									client,
									rewritten,
									parsed.feishu.feishu_doc_format === FEISHU_MARKDOWN_FORMAT,
									binding,
									signal,
								)
							: rewritten;
						const diff = feishuUnifiedDiff(
							normalizeFeishuMarkdown(remote, title ? { title } : {}),
							normalizeFeishuMarkdown(local, title ? { title } : {}),
							{ from: `remote ${documentId}@${revision}`, to: `local ${entry.display}` },
						);
						files.push({ ...result, status: diff ? 'changed' : 'same', diff });
					} catch (error) {
						signal?.throwIfAborted();
						files.push({ ...result, reason: feishuSyncReason(error) });
					}
				}
				return {
					files,
					ignored,
					changed: files.filter((file) => file.status === 'changed').length,
					same: files.filter((file) => file.status === 'same').length,
					...feishuSyncSummary(files),
				};
			};
		},
	},
);
