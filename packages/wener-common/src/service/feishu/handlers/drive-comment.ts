import type { FeishuDriveCommentContract } from '../contract/drive-comment';
import type { FeishuHandlers } from './types';

/** A list page with the convenience `hasMore` and `pageToken` (the raw `page_token` is set even on the last page). */
const paged = (data: Record<string, unknown>) => ({
	...data,
	hasMore: data.has_more === true,
	...(data.has_more === true && typeof data.page_token === 'string' && data.page_token
		? { pageToken: data.page_token }
		: {}),
});

export const feishuDriveCommentHandlers: FeishuHandlers<keyof typeof FeishuDriveCommentContract> = {
	listDriveComments: async (client, input, { call }) => paged(await client.driveComment.listComments(input, call)),
	batchGetDriveComments: (client, input, { call }) => client.driveComment.batchGetComments(input, call),
	createDriveComment: (client, input, { call }) => client.driveComment.createComment(input, call),
	setDriveCommentSolved: (client, input, { call }) => client.driveComment.setCommentSolved(input, call),
	listDriveCommentReplies: async (client, input, { call }) => paged(await client.driveComment.listReplies(input, call)),
	createDriveCommentReply: (client, input, { call }) => client.driveComment.createReply(input, call),
	updateDriveCommentReply: (client, input, { call }) => client.driveComment.updateReply(input, call),
	deleteDriveCommentReply: (client, input, { call }) => client.driveComment.deleteReply(input, call),
};
