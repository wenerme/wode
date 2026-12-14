import { feishuCommand } from './command';
import { feishuDocsExportCommand } from './docs-export';
import { feishuDocsDiffCommand } from './docs-diff';
import { feishuDocsPullCommand } from './docs-pull';
import { feishuDocsPushCommand } from './docs-push';
import { feishuDocsWriteCommands } from './docs-write';
import { feishuInteger, feishuOptions, feishuPageInput, feishuUserIdType } from './input';
import { feishuRefArg } from './ref';

const documentId = (context: Parameters<typeof feishuRefArg>[0]) => feishuRefArg(context, 0, 'Document id', ['docx']);

/** Docx documents: metadata, plain text, raw blocks, Markdown export, local sync (pull, diff, push), Markdown create and write. */
export const feishuDocsCommands = [
	feishuCommand('getDocxDocument', {
		group: 'docs',
		name: 'get',
		argument: 'document-id',
		description: 'Get Docx document metadata',
		examples: [{ command: 'woctl feishu docs get doc_xxx --json' }],
		input: (context) => ({ documentId: documentId(context) }),
	}),
	feishuCommand('getDocxRawContent', {
		group: 'docs',
		name: 'raw',
		argument: 'document-id',
		description: 'Get the Docx plain text content returned by Feishu',
		options: [{ name: 'lang', description: 'Mention display language: 0 for default, 1 for English' }],
		examples: [{ command: 'woctl feishu docs raw doc_xxx --json' }],
		input(context) {
			const { options } = context;
			const lang = feishuInteger(options, 'lang', 0, 1);
			return {
				documentId: documentId(context),
				lang: lang === undefined ? undefined : lang === 1 ? (1 as const) : (0 as const),
			};
		},
	}),
	feishuCommand('listDocxBlocks', {
		pagination: {},
		group: 'docs',
		name: 'blocks',
		argument: 'document-id',
		description: 'List the raw Docx blocks with pagination (docs export renders a whole document as Markdown)',
		options: [
			...feishuOptions.page(500),
			feishuOptions.userIdType,
			{ name: 'revision', description: 'Document revision; use --revision=-1 for latest' },
		],
		examples: [
			{ command: 'woctl feishu docs blocks doc_xxx --page-size 50 --json' },
			{ command: 'woctl feishu docs blocks doc_xxx --page-all --page-limit 20 --output jsonl' },
		],
		input(context) {
			const { options } = context;
			return {
				...feishuPageInput(options, 500),
				documentId: documentId(context),
				revisionId: feishuInteger(options, 'revision', -1, Number.MAX_SAFE_INTEGER),
				userIdType: feishuUserIdType(options),
			};
		},
	}),
	feishuDocsExportCommand,
	feishuDocsPullCommand,
	feishuDocsDiffCommand,
	feishuDocsPushCommand,
	...feishuDocsWriteCommands,
];
