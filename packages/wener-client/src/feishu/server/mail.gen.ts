// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuMailGeneratedApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/profile`. */
	getMailProfile(params: { mailboxId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/profile', { user_mailbox_id: params.mailboxId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/accessible_mailboxes`. */
	listAccessibleMailboxes(params: { mailboxId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/accessible_mailboxes', { user_mailbox_id: params.mailboxId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/folders`. */
	listMailFolders(params: { mailboxId: string; folderType?: number }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/folders', { user_mailbox_id: params.mailboxId }, { folder_type: params.folderType }, undefined, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/folders`. */
	async createMailFolder(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/folders', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
		return withRecord(data, 'folder');
	}

	/** `PATCH mail/v1/user_mailboxes/{user_mailbox_id}/folders/{folder_id}`. */
	updateMailFolder(params: { mailboxId: string; folderId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PATCH', 'mail/v1/user_mailboxes/{user_mailbox_id}/folders/{folder_id}', { user_mailbox_id: params.mailboxId, folder_id: params.folderId }, {}, params.body, options);
	}

	/** `DELETE mail/v1/user_mailboxes/{user_mailbox_id}/folders/{folder_id}`. */
	deleteMailFolder(params: { mailboxId: string; folderId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'mail/v1/user_mailboxes/{user_mailbox_id}/folders/{folder_id}', { user_mailbox_id: params.mailboxId, folder_id: params.folderId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/labels`. */
	listMailLabels(params: { mailboxId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/labels', { user_mailbox_id: params.mailboxId }, {}, undefined, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/labels`. */
	async createMailLabel(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/labels', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
		return withRecord(data, 'label');
	}

	/** `PATCH mail/v1/user_mailboxes/{user_mailbox_id}/labels/{label_id}`. */
	async updateMailLabel(params: { mailboxId: string; labelId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'mail/v1/user_mailboxes/{user_mailbox_id}/labels/{label_id}', { user_mailbox_id: params.mailboxId, label_id: params.labelId }, {}, params.body, options);
		return withRecord(data, 'label');
	}

	/** `DELETE mail/v1/user_mailboxes/{user_mailbox_id}/labels/{label_id}`. */
	deleteMailLabel(params: { mailboxId: string; labelId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'mail/v1/user_mailboxes/{user_mailbox_id}/labels/{label_id}', { user_mailbox_id: params.mailboxId, label_id: params.labelId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages`. */
	listMailMessages(params: { mailboxId: string; pageSize?: number; pageToken?: string; folderId?: string; onlyUnread?: boolean; labelId?: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages', { user_mailbox_id: params.mailboxId }, { page_size: params.pageSize ?? 20, page_token: params.pageToken, folder_id: params.folderId, only_unread: params.onlyUnread, label_id: params.labelId }, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}`. */
	async getMailMessage(params: { mailboxId: string; messageId: string; format?: 'full' | 'plain_text_full' | 'metadata' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}', { user_mailbox_id: params.mailboxId, message_id: params.messageId }, { format: params.format }, undefined, options);
		return withRecord(data, 'message');
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_get`. */
	batchGetMailMessages(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_get', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/search`. */
	async searchMail(params: { mailboxId: string; pageSize?: number; pageToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/search', { user_mailbox_id: params.mailboxId }, { page_size: params.pageSize, page_token: params.pageToken }, params.body, options);
		return recordPage(data, 'items');
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/attachments/download_url`. */
	getMailAttachmentUrls(params: { mailboxId: string; messageId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/attachments/download_url', { user_mailbox_id: params.mailboxId, message_id: params.messageId }, {}, undefined, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_modify`. */
	modifyMailMessages(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_modify', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_trash`. */
	trashMailMessages(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/batch_trash', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/threads`. */
	async listMailThreads(params: { mailboxId: string; pageSize?: number; pageToken?: string; folderId?: string; onlyUnread?: boolean; labelId?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/threads', { user_mailbox_id: params.mailboxId }, { page_size: params.pageSize ?? 20, page_token: params.pageToken, folder_id: params.folderId, only_unread: params.onlyUnread, label_id: params.labelId }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/threads/{thread_id}`. */
	async getMailThread(params: { mailboxId: string; threadId: string; format?: 'full' | 'plain_text_full' | 'metadata'; includeSpamTrash?: boolean }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/threads/{thread_id}', { user_mailbox_id: params.mailboxId, thread_id: params.threadId }, { format: params.format, include_spam_trash: params.includeSpamTrash }, undefined, options);
		return withRecord(data, 'thread');
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/threads/batch_modify`. */
	modifyMailThreads(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/threads/batch_modify', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/threads/batch_trash`. */
	trashMailThreads(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/threads/batch_trash', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/rules`. */
	listMailRules(params: { mailboxId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/rules', { user_mailbox_id: params.mailboxId }, {}, undefined, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/rules`. */
	async createMailRule(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/rules', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
		return withRecord(data, 'rule');
	}

	/** `PUT mail/v1/user_mailboxes/{user_mailbox_id}/rules/{rule_id}`. */
	updateMailRule(params: { mailboxId: string; ruleId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'mail/v1/user_mailboxes/{user_mailbox_id}/rules/{rule_id}', { user_mailbox_id: params.mailboxId, rule_id: params.ruleId }, {}, params.body, options);
	}

	/** `DELETE mail/v1/user_mailboxes/{user_mailbox_id}/rules/{rule_id}`. */
	deleteMailRule(params: { mailboxId: string; ruleId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'mail/v1/user_mailboxes/{user_mailbox_id}/rules/{rule_id}', { user_mailbox_id: params.mailboxId, rule_id: params.ruleId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/settings/signatures`. */
	listMailSignatures(params: { mailboxId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/settings/signatures', { user_mailbox_id: params.mailboxId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/drafts`. */
	async listMailDrafts(params: { mailboxId: string; pageSize?: number; pageToken?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts', { user_mailbox_id: params.mailboxId }, { page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}`. */
	async getMailDraft(params: { mailboxId: string; draftId: string; format?: 'metadata' | 'raw' | 'full' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}', { user_mailbox_id: params.mailboxId, draft_id: params.draftId }, { format: params.format }, undefined, options);
		return withRecord(data, 'draft');
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/drafts`. */
	async createMailDraft(params: { mailboxId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts', { user_mailbox_id: params.mailboxId }, {}, params.body, options);
		return withRecord(data, 'draft');
	}

	/** `PUT mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}`. */
	async updateMailDraft(params: { mailboxId: string; draftId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}', { user_mailbox_id: params.mailboxId, draft_id: params.draftId }, {}, params.body, options);
		return withRecord(data, 'draft');
	}

	/** `DELETE mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}`. */
	deleteMailDraft(params: { mailboxId: string; draftId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}', { user_mailbox_id: params.mailboxId, draft_id: params.draftId }, {}, undefined, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}/send`. */
	sendMailDraft(params: { mailboxId: string; draftId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/drafts/{draft_id}/send', { user_mailbox_id: params.mailboxId, draft_id: params.draftId }, {}, params.body, options);
	}

	/** `POST mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/cancel_scheduled_send`. */
	cancelScheduledMail(params: { mailboxId: string; messageId: string }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/cancel_scheduled_send', { user_mailbox_id: params.mailboxId, message_id: params.messageId }, {}, undefined, options);
	}

	/** `GET mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/send_status`. */
	getMailSendStatus(params: { mailboxId: string; messageId: string }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'mail/v1/user_mailboxes/{user_mailbox_id}/messages/{message_id}/send_status', { user_mailbox_id: params.mailboxId, message_id: params.messageId }, {}, undefined, options);
	}
}
