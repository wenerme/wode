import { z } from 'zod';
import { cloudToken, dryRun, FeishuUserIdTypeSchema, id, pageSize, pageToken, rawPagination } from './common';

/** Document types the comment APIs take (`file_type`); `apps` is a Miaoda app. A wiki node is resolved first. */
export const FeishuDriveCommentFileTypeSchema = z.enum(['doc', 'docx', 'sheet', 'file', 'slides', 'bitable', 'apps']);

/** A comment or reply ID: it names the item in a path, so only token characters (Feishu's are digits). */
const itemId = cloudToken;
/** Feishu's limit on a comment's text, in characters across every text element (lark-cli, live). */
export const FEISHU_DRIVE_COMMENT_TEXT_MAX = 10_000;

/**
 * One element of a comment or reply: text (shown as typed: `<` and `>` are escaped), a mention of a user by open_id,
 * or a link.
 */
export const FeishuDriveCommentElementSchema = z.discriminatedUnion('type', [
	z.strictObject({
		type: z.literal('text'),
		text: z
			.string()
			.max(FEISHU_DRIVE_COMMENT_TEXT_MAX)
			.refine((value) => value.trim(), 'Text must not be blank'),
	}),
	z.strictObject({ type: z.literal('mention'), userId: id.regex(/^[\x21-\x7e]+$/u) }),
	z.strictObject({
		type: z.literal('link'),
		url: z
			.string()
			.max(2048)
			.regex(/^https?:\/\/\S+$/u),
	}),
]);
/** The elements of one comment or reply: 1 to 100 (the reply API's limit), at most 10,000 characters of text. */
export const FeishuDriveCommentElementsSchema = z
	.array(FeishuDriveCommentElementSchema)
	.min(1)
	.max(100)
	.superRefine((elements, context) => {
		let total = 0;
		for (const element of elements) if (element.type === 'text') total += [...element.text].length;
		if (total > FEISHU_DRIVE_COMMENT_TEXT_MAX)
			context.addIssue({
				code: 'custom',
				message: `The text of a comment takes at most ${FEISHU_DRIVE_COMMENT_TEXT_MAX} characters in all`,
			});
	});

/**
 * Where a comment is anchored, as `create_v2` names it: a Docx block; a sheet's ID with the cell's column and row (from
 * 0); a slide element (`slideBlockType`); a Base table with its record and view. Absent for a whole-document comment.
 */
export const FeishuDriveCommentAnchorSchema = z.strictObject({
	blockId: id,
	sheetCol: z.number().int().min(0).max(1_000_000).optional(),
	sheetRow: z.number().int().min(0).max(10_000_000).optional(),
	slideBlockType: z.string().trim().min(1).max(64).optional(),
	baseRecordId: id.optional(),
	baseViewId: id.optional(),
});

const target = { fileToken: cloudToken, fileType: FeishuDriveCommentFileTypeSchema };
/** A list page, as returned, with the convenience `hasMore` and `pageToken` (only while more remain). */
const page = (item: z.ZodType) =>
	z.looseObject({ items: z.array(item).optional(), ...rawPagination, hasMore: z.boolean(), pageToken });
const comment = z.looseObject({ comment_id: z.string().optional(), is_solved: z.boolean().optional() });
const reply = z.looseObject({ reply_id: z.string().optional() });

export const FeishuListDriveCommentsInputSchema = z.strictObject({
	...target,
	/** Only solved (`true`) or open (`false`) comments; all when absent. */
	solved: z.boolean().optional(),
	/** Only whole-document (`true`) or anchored (`false`) comments; all when absent. */
	whole: z.boolean().optional(),
	needReaction: z.boolean().optional(),
	pageSize: pageSize(100),
	pageToken,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuListDriveCommentsOutputSchema = page(comment);

export const FeishuBatchGetDriveCommentsInputSchema = z.strictObject({
	...target,
	commentIds: z.array(itemId).min(1).max(100),
	needReaction: z.boolean().optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuBatchGetDriveCommentsOutputSchema = z.looseObject({ items: z.array(comment).optional() });

/**
 * What anchor each document type takes, as lark-cli `drive +add-comment`: a sheet needs a cell, a Base a record and
 * view, slides an element; a Docx may anchor a block or take a whole-document comment; an old doc and a file take
 * whole comments only. Miaoda apps take none here.
 */
export const FeishuCreateDriveCommentInputSchema = z
	.strictObject({
		dryRun,
		...target,
		elements: FeishuDriveCommentElementsSchema,
		anchor: FeishuDriveCommentAnchorSchema.optional(),
	})
	.superRefine(({ fileType, anchor }, context) => {
		const refuse = (message: string) => context.addIssue({ code: 'custom', path: ['anchor'], message });
		const extra = (allowed: readonly string[]) =>
			anchor !== undefined &&
			Object.entries(anchor).some(([key, value]) => key !== 'blockId' && value !== undefined && !allowed.includes(key));
		switch (fileType) {
			case 'apps':
				return context.addIssue({ code: 'custom', path: ['fileType'], message: 'Comments on apps are not supported' });
			case 'doc':
			case 'file':
				if (anchor) refuse(`A ${fileType} takes whole-document comments only`);
				return;
			case 'sheet':
				if (anchor?.sheetCol === undefined || anchor.sheetRow === undefined || extra(['sheetCol', 'sheetRow']))
					refuse('A sheet comment is anchored to a cell: blockId (the sheet ID), sheetCol and sheetRow');
				return;
			case 'bitable':
				if (!anchor?.baseRecordId || !anchor.baseViewId || extra(['baseRecordId', 'baseViewId']))
					refuse('A Base comment is anchored to a record: blockId (the table ID), baseRecordId and baseViewId');
				return;
			case 'slides':
				if (!anchor?.slideBlockType || extra(['slideBlockType']))
					refuse('A slides comment is anchored to an element: blockId and slideBlockType');
				return;
			default:
				if (extra([])) refuse('A Docx comment is anchored to a block by blockId only');
		}
	});
export const FeishuCreateDriveCommentOutputSchema = z.looseObject({
	comment_id: z.string().optional(),
	reply_id: z.string().optional(),
});

export const FeishuSetDriveCommentSolvedInputSchema = z.strictObject({
	dryRun,
	...target,
	commentId: itemId,
	solved: z.boolean(),
});
export const FeishuSetDriveCommentSolvedOutputSchema = z.looseObject({});

export const FeishuListDriveCommentRepliesInputSchema = z.strictObject({
	...target,
	commentId: itemId,
	needReaction: z.boolean().optional(),
	pageSize: pageSize(100),
	pageToken,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuListDriveCommentRepliesOutputSchema = page(reply);

export const FeishuCreateDriveCommentReplyInputSchema = z.strictObject({
	dryRun,
	...target,
	commentId: itemId,
	elements: FeishuDriveCommentElementsSchema,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuCreateDriveCommentReplyOutputSchema = reply;

export const FeishuUpdateDriveCommentReplyInputSchema = z.strictObject({
	dryRun,
	...target,
	commentId: itemId,
	replyId: itemId,
	elements: FeishuDriveCommentElementsSchema,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuUpdateDriveCommentReplyOutputSchema = z.looseObject({});

export const FeishuDeleteDriveCommentReplyInputSchema = z.strictObject({
	dryRun,
	...target,
	commentId: itemId,
	replyId: itemId,
});
export const FeishuDeleteDriveCommentReplyOutputSchema = z.looseObject({});
