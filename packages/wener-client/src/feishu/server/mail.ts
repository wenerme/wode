import { FeishuMailGeneratedApi } from './mail.gen';
import { feishuRoute } from './path';
import { page } from './response';
import type { FeishuCallOptions } from './types';

/**
 * Mail v1 OpenAPI client (`client.mail`).
 * Extends the spec-generated client for endpoints needing string-array pages (`messages.list`)
 * or repeatable query array parameters (`attachments/download_url`).
 */
export class FeishuMailApi extends FeishuMailGeneratedApi {
	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages` returns a page of message ID strings. */
	override async listMailMessages(
		params: {
			mailboxId: string;
			pageSize?: number;
			pageToken?: string;
			folderId?: string;
			onlyUnread?: boolean;
			labelId?: string;
		},
		options: FeishuCallOptions = {},
	) {
		const data = await super.listMailMessages(params, options);
		return page<string>(data);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/attachments/download_url`. */
	override getMailAttachmentUrls(
		params: { mailboxId: string; messageId: string; attachmentIds?: readonly string[] },
		options: FeishuCallOptions = {},
	) {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/attachments/download_url', {
					user_mailbox_id: params.mailboxId,
					message_id: params.messageId,
				}),
				query: { attachment_ids: params.attachmentIds ? [...params.attachmentIds] : undefined },
			},
			options,
		);
	}
}
