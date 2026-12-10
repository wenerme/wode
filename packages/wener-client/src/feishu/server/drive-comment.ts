import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import type { FeishuCallOptions, FeishuRecord, FeishuUserIdType } from './types';

/** Document types the comment APIs take in `file_type`. */
export type FeishuDriveCommentFileType = 'doc' | 'docx' | 'sheet' | 'file' | 'slides' | 'bitable' | 'apps';

/**
 * One element of a comment or reply, in the simplified form lark-cli `drive +add-comment` takes: text (shown as typed),
 * a mention of a user (an open_id) or a link.
 */
export type FeishuDriveCommentElement =
	| { type: 'text'; text: string }
	| { type: 'mention'; userId: string }
	| { type: 'link'; url: string };

/** Where a comment is anchored; absent for a whole-document comment. Fields as `create_v2` names them. */
export interface FeishuDriveCommentAnchor {
	blockId: string;
	sheetCol?: number;
	sheetRow?: number;
	slideBlockType?: string;
	baseRecordId?: string;
	baseViewId?: string;
}

/**
 * Feishu renders `<` and `>` in comment text as markup, so they are escaped to show as typed (lark-cli
 * `escapeCommentText`).
 */
const escapeText = (text: string) => text.replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Elements as `new_comments` (`create_v2`) takes them: `text`, `mention_user`, `link`. */
function commentElements(elements: readonly FeishuDriveCommentElement[]) {
	return elements.map((element) => {
		switch (element.type) {
			case 'text':
				return { type: 'text', text: escapeText(element.text) };
			case 'mention':
				return { type: 'mention_user', mention_user: element.userId };
			case 'link':
				return { type: 'link', link: element.url };
		}
	});
}

/** Elements as the v1 reply APIs take them: `text_run`, `person`, `docs_link` (lark-cli `driveReplyV1Elements`). */
function replyElements(elements: readonly FeishuDriveCommentElement[]) {
	return elements.map((element) => {
		switch (element.type) {
			case 'text':
				return { type: 'text_run', text_run: { text: escapeText(element.text) } };
			case 'mention':
				return { type: 'person', person: { user_id: element.userId } };
			case 'link':
				return { type: 'docs_link', docs_link: { url: element.url } };
		}
	});
}

/**
 * The file comment API refuses an empty `anchor.block_id` for a file, while it shows every file comment as a whole-file
 * one; lark-cli sends this placeholder (`fileFullCommentAnchorBlockID`).
 */
const FILE_COMMENT_ANCHOR = 'test';

/** Comments and replies on a Drive document or file (`client.driveComment`). */
export class FeishuDriveCommentApi extends FeishuApiBase {
	/** `GET drive/v1/files/{file_token}/comments`: one page of comments, each with its first replies. */
	async listComments(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			solved?: boolean;
			whole?: boolean;
			needReaction?: boolean;
			pageSize?: number;
			pageToken?: string;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/files/{file_token}/comments', { file_token: p.fileToken }),
				query: {
					file_type: p.fileType,
					is_solved: p.solved,
					is_whole: p.whole,
					need_reaction: p.needReaction,
					page_size: p.pageSize,
					page_token: p.pageToken,
					user_id_type: p.userIdType,
				},
			},
			options,
		);
	}

	/** `POST drive/v1/files/{file_token}/comments/batch_query`: comments by ID (a read sent as POST). */
	async batchGetComments(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			commentIds: readonly string[];
			needReaction?: boolean;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/comments/batch_query', { file_token: p.fileToken }),
				query: { file_type: p.fileType, user_id_type: p.userIdType },
				json: { comment_ids: p.commentIds, need_reaction: p.needReaction },
				idempotent: true,
			},
			options,
		);
	}

	/**
	 * `POST drive/v1/files/{file_token}/new_comments` (`create_v2`): a new comment, on the whole document or at `anchor`;
	 * answers `comment_id` and the first `reply_id`. Not idempotent: a rerun adds another comment.
	 */
	async createComment(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			elements: readonly FeishuDriveCommentElement[];
			anchor?: FeishuDriveCommentAnchor;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		const anchor = p.anchor ?? (p.fileType === 'file' ? { blockId: FILE_COMMENT_ANCHOR } : undefined);
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/new_comments', { file_token: p.fileToken }),
				json: {
					file_type: p.fileType,
					reply_elements: commentElements(p.elements),
					...(anchor
						? {
								anchor: {
									block_id: anchor.blockId,
									sheet_col: anchor.sheetCol,
									sheet_row: anchor.sheetRow,
									slide_block_type: anchor.slideBlockType,
									base_record_id: anchor.baseRecordId,
									base_view_id: anchor.baseViewId,
								},
							}
						: {}),
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `PATCH drive/v1/files/{file_token}/comments/{comment_id}`: mark a comment solved, or reopen it. */
	async setCommentSolved(
		p: { fileToken: string; fileType: FeishuDriveCommentFileType; commentId: string; solved: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('drive/v1/files/{file_token}/comments/{comment_id}', {
					file_token: p.fileToken,
					comment_id: p.commentId,
				}),
				query: { file_type: p.fileType },
				json: { is_solved: p.solved },
			},
			options,
		);
	}

	/** `GET drive/v1/files/{file_token}/comments/{comment_id}/replies`: one page of a comment's replies. */
	async listReplies(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			commentId: string;
			needReaction?: boolean;
			pageSize?: number;
			pageToken?: string;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('drive/v1/files/{file_token}/comments/{comment_id}/replies', {
					file_token: p.fileToken,
					comment_id: p.commentId,
				}),
				query: {
					file_type: p.fileType,
					need_reaction: p.needReaction,
					page_size: p.pageSize,
					page_token: p.pageToken,
					user_id_type: p.userIdType,
				},
			},
			options,
		);
	}

	/**
	 * `POST drive/v1/files/{file_token}/comments/{comment_id}/replies`: reply to a comment. Feishu refuses a reply to a
	 * whole-document comment with 1069302 (live 2026-11-28; a comment anchored to a block takes replies). Not idempotent.
	 */
	async createReply(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			commentId: string;
			elements: readonly FeishuDriveCommentElement[];
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('drive/v1/files/{file_token}/comments/{comment_id}/replies', {
					file_token: p.fileToken,
					comment_id: p.commentId,
				}),
				query: { file_type: p.fileType, user_id_type: p.userIdType },
				json: { content: { elements: replyElements(p.elements) } },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `PUT drive/v1/files/{file_token}/comments/{comment_id}/replies/{reply_id}`: replace a reply's content. */
	async updateReply(
		p: {
			fileToken: string;
			fileType: FeishuDriveCommentFileType;
			commentId: string;
			replyId: string;
			elements: readonly FeishuDriveCommentElement[];
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('drive/v1/files/{file_token}/comments/{comment_id}/replies/{reply_id}', {
					file_token: p.fileToken,
					comment_id: p.commentId,
					reply_id: p.replyId,
				}),
				query: { file_type: p.fileType, user_id_type: p.userIdType },
				json: { content: { elements: replyElements(p.elements) } },
			},
			options,
		);
	}

	/**
	 * `DELETE drive/v1/files/{file_token}/comments/{comment_id}/replies/{reply_id}`: delete a reply. Deleting a comment's
	 * only reply removes the comment (live 2026-11-28).
	 */
	async deleteReply(
		p: { fileToken: string; fileType: FeishuDriveCommentFileType; commentId: string; replyId: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('drive/v1/files/{file_token}/comments/{comment_id}/replies/{reply_id}', {
					file_token: p.fileToken,
					comment_id: p.commentId,
					reply_id: p.replyId,
				}),
				query: { file_type: p.fileType },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}
}
