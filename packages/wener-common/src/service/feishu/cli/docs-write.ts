import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import {
	FEISHU_DOCX_DOCUMENT_ID,
	FEISHU_PLACEHOLDER_DOCUMENT,
	feishuBlockWritePlan,
	feishuCheckExtendedMarkdown,
	feishuCreateDocxPlan,
	feishuCreateDocxStep,
	feishuDocxSurface,
} from '../flows/blocks';
import {
	feishuBlockWriteInput,
	feishuBlockWriteMode,
	feishuBlockWriteOptions,
	feishuImageMarkdownOption,
	feishuImagesUnsupported,
	feishuMarkdownOption,
	feishuReadBlockMarkdown,
} from './block-writer';
import { feishuCommand } from './command';
import { feishuRequired } from './input';
import { feishuRefArg, feishuRefOption } from './ref';

/**
 * `docs create` and `docs write`: the options and the Markdown become the flow layer's block write (`flows/blocks.ts`,
 * the Docx surface appending descendant batches at the end and reading the document revision and its page block).
 */

/**
 * Every tool `docs write` may call: the planning reads, the batches, the image uploads and, for overwrite, the
 * deletion. The image tools are gated whether or not the Markdown holds images, since the gate comes first.
 */
const DOCS_WRITE_FLOW_TOOLS = [
	'convertDocxMarkdown',
	'getDocxDocument',
	'getDocxBlock',
	'createDocxBlockDescendants',
	'uploadDocxImage',
	'replaceDocxImage',
] as const;

export const feishuDocsWriteCommands = [
	feishuCommand(['createDocxDocument', 'convertDocxMarkdown', 'createDocxBlockDescendants'], {
		group: 'docs',
		name: 'create',
		description:
			'Create a Docx document; with --markdown, Feishu converts the Markdown (mentions [@ou_...] and callouts > [!callout] ' +
			'as docs pull writes them included) and the blocks are written in batches',
		examples: [
			{ command: 'woctl feishu docs create --title "Weekly report" --folder fld_xxx --yes' },
			{ command: 'woctl feishu docs create --title "Notes" --markdown @notes.md --yes' },
			{ command: 'woctl feishu docs create --title "Notes" --markdown @notes.md --dry-run --json' },
		],
		options: [
			{ name: 'title', description: 'Required document title' },
			{
				name: 'folder',
				description: 'Folder token; the root folder when omitted (a bot only sees folders it created)',
			},
			feishuMarkdownOption,
		],
		select: ({ options }) =>
			options.markdown === undefined
				? 'createDocxDocument'
				: ['createDocxDocument', 'convertDocxMarkdown', 'createDocxBlockDescendants'],
		async steps(context) {
			const title = feishuRequired(context.options, 'title').trim();
			const folder = context.options.folder === undefined ? undefined : feishuRefOption(context, 'folder', ['folder']);
			if (context.options.markdown === undefined) return [feishuCreateDocxStep(title, folder, false)];
			const markdown = await feishuReadBlockMarkdown(
				context,
				feishuImagesUnsupported(
					'docs create',
					'create the document, then add the Markdown with docs write, which uploads them',
				),
			);
			const extended = await feishuCheckExtendedMarkdown(feishuDocxSurface(FEISHU_PLACEHOLDER_DOCUMENT), markdown);
			return feishuCreateDocxPlan({ title, folderToken: folder, markdown, extended });
		},
	}),
	feishuCommand([...DOCS_WRITE_FLOW_TOOLS, 'deleteDocxBlockChildren'], {
		group: 'docs',
		name: 'write',
		argument: 'document-id',
		description:
			'Append Markdown to a Docx document, or replace its content with --mode overwrite (new blocks are written ' +
			'before the old ones are deleted); local images are uploaded into their image blocks after the text, and ' +
			'mentions [@ou_...] and callouts > [!callout] as docs pull writes them become Feishu mentions and callouts',
		gateText:
			'requires --yes and a writable service; --mode overwrite is a high-risk write that also requires --confirm-high-risk',
		examples: [
			{ command: 'woctl feishu docs write doc_xxx --markdown @notes.md --yes' },
			{ command: 'woctl feishu docs write doc_xxx --markdown @notes.md --mode overwrite --yes --confirm-high-risk' },
			{ command: "woctl feishu docs write doc_xxx --markdown '# Title' --mode overwrite --dry-run --json" },
		],
		options: [feishuImageMarkdownOption, ...feishuBlockWriteOptions.slice(1)],
		select: ({ options }) =>
			feishuBlockWriteMode(options) === 'overwrite'
				? [...DOCS_WRITE_FLOW_TOOLS, 'deleteDocxBlockChildren']
				: [...DOCS_WRITE_FLOW_TOOLS],
		async steps(context) {
			const documentId = feishuRefArg(context, 0, 'Document id', ['docx']);
			if (!FEISHU_DOCX_DOCUMENT_ID.safeParse(documentId).success)
				throw new ServiceCliInputError('Document id is invalid');
			const surface = feishuDocxSurface(documentId);
			const input = await feishuBlockWriteInput(context, { upload: true });
			return feishuBlockWritePlan(surface, {
				id: documentId,
				...input,
				extended: await feishuCheckExtendedMarkdown(surface, input.markdown),
			});
		},
	}),
];
