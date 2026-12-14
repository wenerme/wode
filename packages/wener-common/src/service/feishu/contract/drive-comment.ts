import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, highRisk, read, write } from './meta';

const fileType = { previewFields: { values: ['file_type'] } } as const;

/**
 * Comments and replies on Drive documents and files (lark-cli `drive +list-comments`, `+add-comment`, `+add-reply` …),
 * each the catalog API of the same name.
 */
export const FeishuDriveCommentContract = {
	listDriveComments: feishu
		.input(s.FeishuListDriveCommentsInputSchema)
		.output(s.FeishuListDriveCommentsOutputSchema)
		.meta(
			read(both, 'List the comments of a document or file, each with its first replies, paginated with pageToken.', {
				catalog: 'drive.file.comments.list',
			}),
		),
	batchGetDriveComments: feishu
		.input(s.FeishuBatchGetDriveCommentsInputSchema)
		.output(s.FeishuBatchGetDriveCommentsOutputSchema)
		.meta(read(both, 'Get up to 100 comments of a document by ID.', { catalog: 'drive.file.comments.batch_query' })),
	createDriveComment: feishu
		.input(s.FeishuCreateDriveCommentInputSchema)
		.output(previewable(s.FeishuCreateDriveCommentOutputSchema))
		.meta(
			write(both, 'Add a comment to a whole document, or anchored to a block, cell, record or slide element.', {
				catalog: 'drive.file.comments.create_v2',
				...fileType,
			}),
		),
	setDriveCommentSolved: feishu
		.input(s.FeishuSetDriveCommentSolvedInputSchema)
		.output(previewable(s.FeishuSetDriveCommentSolvedOutputSchema))
		.meta(write(both, 'Mark a comment solved, or reopen it.', { catalog: 'drive.file.comments.patch', ...fileType })),
	listDriveCommentReplies: feishu
		.input(s.FeishuListDriveCommentRepliesInputSchema)
		.output(s.FeishuListDriveCommentRepliesOutputSchema)
		.meta(
			read(both, 'List the replies of a comment, paginated with pageToken.', {
				catalog: 'drive.file.comment.replys.list',
			}),
		),
	createDriveCommentReply: feishu
		.input(s.FeishuCreateDriveCommentReplyInputSchema)
		.output(previewable(s.FeishuCreateDriveCommentReplyOutputSchema))
		.meta(
			write(both, 'Reply to an anchored comment (Feishu refuses replies to whole-document comments).', {
				catalog: 'drive.file.comment.replys.create',
				...fileType,
			}),
		),
	updateDriveCommentReply: feishu
		.input(s.FeishuUpdateDriveCommentReplyInputSchema)
		.output(previewable(s.FeishuUpdateDriveCommentReplyOutputSchema))
		.meta(write(both, "Replace a reply's content.", { catalog: 'drive.file.comment.replys.update', ...fileType })),
	deleteDriveCommentReply: feishu
		.input(s.FeishuDeleteDriveCommentReplyInputSchema)
		.output(previewable(s.FeishuDeleteDriveCommentReplyOutputSchema))
		.meta(
			highRisk(both, "Delete a reply; deleting a comment's only reply removes the comment.", {
				catalog: 'drive.file.comment.replys.delete',
				...fileType,
			}),
		),
};
