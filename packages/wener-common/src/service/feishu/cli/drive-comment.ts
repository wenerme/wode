import type { FeishuRefKind } from '@wener/client/feishu/resolve';
import { type ServiceCliInputContext, serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { z } from 'zod';
import * as s from '../schema';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuEnum,
	feishuFlag,
	feishuOptions,
	feishuPageInput,
	feishuReadJson,
	feishuUserIdType,
} from './input';
import { feishuRefToken } from './ref';

/**
 * `drive comment …`: comments and replies on a Docx, doc, sheet, Base, slides or uploaded file (lark-cli `drive
 * +list-comments`, `+add-comment`, `+resolve-comment`, `+add-reply` …). A document is named by its link (which names
 * its type) or by a token with `--type`; a wiki link is resolved first with `resolve`.
 */

type FileType = z.output<typeof s.FeishuDriveCommentFileTypeSchema>;
type Element = z.output<typeof s.FeishuDriveCommentElementSchema>;
/** Link kinds that name a commentable document, by the type the comment APIs take. */
const LINK_KINDS = ['docx', 'doc', 'sheet', 'bitable', 'slides', 'file'] as const satisfies readonly FeishuRefKind[];

const typeOption = {
	name: 'type',
	description: `Document type for a bare token: ${s.FeishuDriveCommentFileTypeSchema.options.join(', ')} (a link names it)`,
} as const;

/** The document a command targets: its token and type. */
function documentOf(context: ServiceCliInputContext) {
	const declared = feishuEnum(context.options, 'type', s.FeishuDriveCommentFileTypeSchema.options);
	const { token, kind } = feishuRefToken(context, feishuArg(context.args, 0, 'Document'), 'Document', LINK_KINDS);
	if (kind !== undefined && declared !== undefined && kind !== declared)
		throw new ServiceCliInputError(`--type ${declared} does not match the ${kind} link`);
	const fileType: FileType | undefined = kind ?? declared;
	if (!fileType)
		throw new ServiceCliInputError(
			`--type is required for a document token: ${s.FeishuDriveCommentFileTypeSchema.options.join(', ')}`,
		);
	return { fileToken: token, fileType };
}

const contentOptions = [
	{ name: 'text', description: 'Comment text (shown as typed)' },
	{ name: 'mention', description: 'Mention a user by open_id after the text (repeatable)', repeatable: true },
	{ name: 'link', description: 'Add a link after the text and mentions (repeatable)', repeatable: true },
	{
		name: 'content',
		description:
			'Elements as JSON instead, @file or - for stdin: [{"type":"text","text":"…"},{"type":"mention","userId":"ou_…"},' +
			'{"type":"link","url":"https://…"}]',
	},
] as const;

/** The elements of a comment or reply: `--text`, `--mention` and `--link` in that order, or `--content` JSON. */
async function elementsOf(context: ServiceCliInputContext): Promise<Element[]> {
	const { options } = context;
	const text = serviceCliString(options, 'text');
	const mentions = serviceCliStrings(options, 'mention') ?? [];
	const links = serviceCliStrings(options, 'link') ?? [];
	const content = serviceCliString(options, 'content');
	if (content !== undefined) {
		if (text !== undefined || mentions.length || links.length)
			throw new ServiceCliInputError('--content cannot be combined with --text, --mention or --link');
		const value = await feishuReadJson(context, content, 'content');
		const parsed = s.FeishuDriveCommentElementsSchema.safeParse(value);
		if (!parsed.success)
			throw new ServiceCliInputError(
				`--content must be 1 to 100 elements (text, mention or link) with at most ${s.FEISHU_DRIVE_COMMENT_TEXT_MAX} characters of text`,
			);
		return parsed.data;
	}
	const elements: Element[] = [
		...(text === undefined ? [] : [{ type: 'text' as const, text }]),
		...mentions.map((userId) => ({ type: 'mention' as const, userId: userId.trim() })),
		...links.map((url) => ({ type: 'link' as const, url: url.trim() })),
	];
	if (!elements.length) throw new ServiceCliInputError('Provide --text, --mention, --link or --content');
	return elements;
}

/** `--block-id` in lark-cli's forms: a Docx block; `<sheetId>!<cell>`; `<slide-block-type>!<id>`; `<table>!<record>!<view>`. */
function anchorOf(
	fileType: FileType,
	value: string | undefined,
): z.input<typeof s.FeishuDriveCommentAnchorSchema> | undefined {
	if (value === undefined) return undefined;
	const parts = value.trim().split('!');
	const bad = (form: string) => new ServiceCliInputError(`--block-id for a ${fileType} comment must be ${form}`);
	switch (fileType) {
		case 'sheet': {
			const [sheet, cell] = parts;
			const match = /^([A-Za-z]{1,3})(\d{1,7})$/u.exec(cell ?? '');
			if (parts.length !== 2 || !sheet || !match) throw bad('<sheetId>!<cell>, such as a281f9!D6');
			const column = [...match[1]!.toUpperCase()].reduce((total, char) => total * 26 + char.charCodeAt(0) - 64, 0);
			return { blockId: sheet, sheetCol: column - 1, sheetRow: Number(match[2]) - 1 };
		}
		case 'slides': {
			const [type, id] = parts;
			if (parts.length !== 2 || !type || !id) throw bad('<slide-block-type>!<element-id>');
			return { blockId: id, slideBlockType: type };
		}
		case 'bitable': {
			const [table, record, view] = parts;
			if (parts.length !== 3 || !table || !record || !view) throw bad('<table-id>!<record-id>!<view-id>');
			return { blockId: table, baseRecordId: record, baseViewId: view };
		}
		default:
			if (parts.length !== 1 || !parts[0]) throw bad('a block ID');
			return { blockId: parts[0] };
	}
}

const commentArg = (context: ServiceCliInputContext, index: number, label: string) =>
	feishuArg(context.args, index, label);

function solvedCommand(solved: boolean) {
	return feishuCommand('setDriveCommentSolved', {
		group: 'drive comment',
		name: solved ? 'resolve' : 'reopen',
		arguments: '<document> <comment-id>',
		description: solved ? 'Mark a comment solved' : 'Reopen a solved comment',
		examples: [
			{ command: `woctl feishu drive comment ${solved ? 'resolve' : 'reopen'} doxcnXXXX 7xxxx --type docx --yes` },
		],
		options: [typeOption],
		input: (context) => ({ ...documentOf(context), commentId: commentArg(context, 1, 'Comment id'), solved }),
	});
}

const commentCommands = [
	feishuCommand('listDriveComments', {
		pagination: {},
		group: 'drive comment',
		name: 'list',
		argument: 'document',
		description: 'List the comments of a document or file, each with its first replies',
		examples: [
			{ command: 'woctl feishu drive comment list https://acme.feishu.cn/docx/doxcnXXXX --status open --json' },
			{ command: 'woctl feishu drive comment list shtcnXXXX --type sheet --page-all --output jsonl' },
		],
		options: [
			typeOption,
			{ name: 'status', description: 'Only open or solved comments (all when omitted)' },
			{ name: 'scope', description: 'Only whole-document or anchored comments: whole or anchored (all when omitted)' },
			{ name: 'reactions', type: 'boolean', description: 'Include reactions on the comment cards' },
			...feishuOptions.page(100),
			feishuOptions.userIdType,
		],
		input(context) {
			const { options } = context;
			const status = feishuEnum(options, 'status', ['open', 'solved'] as const);
			const scope = feishuEnum(options, 'scope', ['whole', 'anchored'] as const);
			return {
				...documentOf(context),
				...(status === undefined ? {} : { solved: status === 'solved' }),
				...(scope === undefined ? {} : { whole: scope === 'whole' }),
				needReaction: feishuFlag(options, 'reactions'),
				...feishuPageInput(options, 100),
				userIdType: feishuUserIdType(options),
			};
		},
	}),
	feishuCommand('batchGetDriveComments', {
		group: 'drive comment',
		name: 'get',
		arguments: '<document> <comment-id...>',
		variadic: true,
		description: 'Get up to 100 comments of a document by ID',
		examples: [{ command: 'woctl feishu drive comment get doxcnXXXX 7xxxx 7yyyy --type docx --json' }],
		options: [
			typeOption,
			{ name: 'reactions', type: 'boolean', description: 'Include reactions on the comment cards' },
			feishuOptions.userIdType,
		],
		input(context) {
			const commentIds = context.args.slice(1).map((value) => value.trim());
			if (!commentIds.length || commentIds.some((value) => !value))
				throw new ServiceCliInputError('Comment id is required');
			return {
				...documentOf(context),
				commentIds,
				needReaction: feishuFlag(context.options, 'reactions'),
				userIdType: feishuUserIdType(context.options),
			};
		},
	}),
	feishuCommand('createDriveComment', {
		group: 'drive comment',
		name: 'create',
		argument: 'document',
		description:
			'Add a comment to a whole Docx, doc or file, or anchored with --block-id to a Docx block, a sheet cell, a ' +
			'Base record or a slide element (sheet, Base and slides comments need it)',
		examples: [
			{ command: 'woctl feishu drive comment create doxcnXXXX --type docx --text "Please review" --yes' },
			{ command: 'woctl feishu drive comment create shtcnXXXX --type sheet --block-id a281f9!D6 --text "Check" --yes' },
		],
		options: [
			typeOption,
			...contentOptions,
			{
				name: 'block-id',
				description:
					'Anchor: a Docx block ID; <sheetId>!<cell> for a sheet; <slide-block-type>!<element-id> for slides; ' +
					'<table-id>!<record-id>!<view-id> for a Base',
			},
		],
		async input(context) {
			const document = documentOf(context);
			const anchor = anchorOf(document.fileType, serviceCliString(context.options, 'block-id'));
			return { ...document, ...(anchor ? { anchor } : {}), elements: await elementsOf(context) };
		},
	}),
	solvedCommand(true),
	solvedCommand(false),
];

const replyCommands = [
	feishuCommand('listDriveCommentReplies', {
		pagination: {},
		group: 'drive comment reply',
		name: 'list',
		arguments: '<document> <comment-id>',
		description: 'List the replies of a comment',
		examples: [{ command: 'woctl feishu drive comment reply list doxcnXXXX 7xxxx --type docx --page-all --json' }],
		options: [
			typeOption,
			{ name: 'reactions', type: 'boolean', description: 'Include reactions on the replies' },
			...feishuOptions.page(100),
			feishuOptions.userIdType,
		],
		input: (context) => ({
			...documentOf(context),
			commentId: commentArg(context, 1, 'Comment id'),
			needReaction: feishuFlag(context.options, 'reactions'),
			...feishuPageInput(context.options, 100),
			userIdType: feishuUserIdType(context.options),
		}),
	}),
	feishuCommand('createDriveCommentReply', {
		group: 'drive comment reply',
		name: 'create',
		arguments: '<document> <comment-id>',
		description: 'Reply to an anchored comment (Feishu refuses replies to whole-document comments)',
		examples: [{ command: 'woctl feishu drive comment reply create doxcnXXXX 7xxxx --type docx --text "Done" --yes' }],
		options: [typeOption, ...contentOptions],
		input: async (context) => ({
			...documentOf(context),
			commentId: commentArg(context, 1, 'Comment id'),
			elements: await elementsOf(context),
		}),
	}),
	feishuCommand('updateDriveCommentReply', {
		group: 'drive comment reply',
		name: 'update',
		arguments: '<document> <comment-id> <reply-id>',
		description: "Replace a reply's content",
		examples: [
			{ command: 'woctl feishu drive comment reply update doxcnXXXX 7xxxx 7yyyy --type docx --text "Fixed" --yes' },
		],
		options: [typeOption, ...contentOptions],
		input: async (context) => ({
			...documentOf(context),
			commentId: commentArg(context, 1, 'Comment id'),
			replyId: commentArg(context, 2, 'Reply id'),
			elements: await elementsOf(context),
		}),
	}),
	feishuCommand('deleteDriveCommentReply', {
		group: 'drive comment reply',
		name: 'delete',
		arguments: '<document> <comment-id> <reply-id>',
		description: "Delete a reply; deleting a comment's only reply (its first) removes the comment",
		examples: [
			{
				command: 'woctl feishu drive comment reply delete doxcnXXXX 7xxxx 7yyyy --type docx --yes --confirm-high-risk',
			},
		],
		options: [typeOption],
		input: (context) => ({
			...documentOf(context),
			commentId: commentArg(context, 1, 'Comment id'),
			replyId: commentArg(context, 2, 'Reply id'),
		}),
	}),
];

export const feishuDriveCommentCommands = [...commentCommands, ...replyCommands];
