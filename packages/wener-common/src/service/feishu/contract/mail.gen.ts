// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/mail.gen';
import { both, feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

export const FeishuMailContract = {
	getMailProfile: feishu
		.input(s.FeishuGetMailProfileInputSchema)
		.output(s.FeishuMailProfileOutputSchema)
		.meta(read(user, 'Get the signed-in user\'s primary Feishu Mail address (user identity only; mailbox is me).', { catalog: 'mail.user_mailboxes.profile' })),
	listAccessibleMailboxes: feishu
		.input(s.FeishuListAccessibleMailboxesInputSchema)
		.output(s.FeishuMailAccessibleMailboxesOutputSchema)
		.meta(read(both, 'List mailboxes accessible to a user (primary, alias and public mailboxes).', { catalog: 'mail.user_mailboxes.accessible_mailboxes' })),
	listMailFolders: feishu
		.input(s.FeishuListMailFoldersInputSchema)
		.output(s.FeishuMailFolderListOutputSchema)
		.meta(read(both, 'List system and custom folders of a mailbox with unread message/thread counts.', { catalog: 'mail.user_mailbox.folders.list' })),
	createMailFolder: feishu
		.input(s.FeishuCreateMailFolderInputSchema)
		.output(previewable(s.FeishuMailFolderOutputSchema))
		.meta(write(both, 'Create a custom mail folder under the root or a parent folder.', { catalog: 'mail.user_mailbox.folders.create' })),
	updateMailFolder: feishu
		.input(s.FeishuUpdateMailFolderInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(write(both, 'Rename or move a custom mail folder.', { catalog: 'mail.user_mailbox.folders.patch' })),
	deleteMailFolder: feishu
		.input(s.FeishuDeleteMailFolderInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Delete a custom mail folder.', { catalog: 'mail.user_mailbox.folders.delete' })),
	listMailLabels: feishu
		.input(s.FeishuListMailLabelsInputSchema)
		.output(s.FeishuMailLabelListOutputSchema)
		.meta(read(both, 'List custom and system labels of a mailbox.', { catalog: 'mail.user_mailbox.labels.list' })),
	createMailLabel: feishu
		.input(s.FeishuCreateMailLabelInputSchema)
		.output(previewable(s.FeishuMailLabelOutputSchema))
		.meta(write(both, 'Create a custom label in a mailbox.', { catalog: 'mail.user_mailbox.labels.create' })),
	updateMailLabel: feishu
		.input(s.FeishuUpdateMailLabelInputSchema)
		.output(previewable(s.FeishuMailLabelOutputSchema))
		.meta(write(both, 'Update a custom label\'s name or background color.', { catalog: 'mail.user_mailbox.labels.patch' })),
	deleteMailLabel: feishu
		.input(s.FeishuDeleteMailLabelInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Delete a custom mail label.', { catalog: 'mail.user_mailbox.labels.delete' })),
	listMailMessages: feishu
		.input(s.FeishuListMailMessagesInputSchema)
		.output(s.FeishuMailMessageListOutputSchema)
		.meta(read(both, 'List mail message IDs in a mailbox, filtered by folder, label or unread status, paginated with pageToken.', { catalog: 'mail.user_mailbox.messages.list' })),
	getMailMessage: feishu
		.input(s.FeishuGetMailMessageInputSchema)
		.output(s.FeishuMailMessageOutputSchema)
		.meta(read(both, 'Get one mail message by ID (headers, base64url body and attachment metadata).', { catalog: 'mail.user_mailbox.messages.get' })),
	batchGetMailMessages: feishu
		.input(s.FeishuBatchGetMailMessagesInputSchema)
		.output(previewable(s.FeishuMailBatchMessagesOutputSchema))
		.meta(write(both, 'Batch get up to 20 mail messages by ID (POST; keeps upstream catalog write risk).', { catalog: 'mail.user_mailbox.messages.batch_get' })),
	searchMail: feishu
		.input(s.FeishuSearchMailInputSchema)
		.output(previewable(s.FeishuMailSearchOutputSchema))
		.meta(write(user, 'Search mail messages by keyword and filters (POST; keeps upstream catalog write risk).', { catalog: 'mail.user_mailboxes.search' })),
	getMailAttachmentUrls: feishu
		.input(s.FeishuGetMailAttachmentUrlsInputSchema)
		.output(s.FeishuMailAttachmentUrlsOutputSchema)
		.meta(read(both, 'Get time-limited download URLs for up to 20 attachments of a mail message.', { catalog: 'mail.user_mailbox.message.attachments.download_url' })),
	modifyMailMessages: feishu
		.input(s.FeishuModifyMailMessagesInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(write(both, 'Batch modify up to 20 mail messages: mark read/unread, add/remove labels or move to a folder.', { catalog: 'mail.user_mailbox.messages.batch_modify' })),
	trashMailMessages: feishu
		.input(s.FeishuTrashMailMessagesInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Move up to 20 mail messages to the trash.', { catalog: 'mail.user_mailbox.messages.batch_trash' })),
	listMailThreads: feishu
		.input(s.FeishuListMailThreadsInputSchema)
		.output(s.FeishuMailThreadPageOutputSchema)
		.meta(read(both, 'List mail threads in a mailbox, paginated with pageToken.', { catalog: 'mail.user_mailbox.threads.list' })),
	getMailThread: feishu
		.input(s.FeishuGetMailThreadInputSchema)
		.output(s.FeishuMailThreadOutputSchema)
		.meta(read(both, 'Get all messages in a mail thread by thread ID.', { catalog: 'mail.user_mailbox.threads.get' })),
	modifyMailThreads: feishu
		.input(s.FeishuModifyMailThreadsInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(write(both, 'Batch modify up to 20 mail threads: mark read/unread, add/remove labels or move to a folder.', { catalog: 'mail.user_mailbox.threads.batch_modify' })),
	trashMailThreads: feishu
		.input(s.FeishuTrashMailThreadsInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Move up to 20 mail threads to the trash.', { catalog: 'mail.user_mailbox.threads.batch_trash' })),
	listMailRules: feishu
		.input(s.FeishuListMailRulesInputSchema)
		.output(s.FeishuMailRuleListOutputSchema)
		.meta(read(both, 'List mail inbox sorting rules in execution order.', { catalog: 'mail.user_mailbox.rules.list' })),
	createMailRule: feishu
		.input(s.FeishuCreateMailRuleInputSchema)
		.output(previewable(s.FeishuMailRuleOutputSchema))
		.meta(highRisk(both, 'Create an inbox sorting rule (high-risk: applies automatically to future incoming mail).', { catalog: 'mail.user_mailbox.rules.create' })),
	updateMailRule: feishu
		.input(s.FeishuUpdateMailRuleInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Replace an inbox sorting rule (high-risk: affects all future incoming mail).', { catalog: 'mail.user_mailbox.rules.update' })),
	deleteMailRule: feishu
		.input(s.FeishuDeleteMailRuleInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(both, 'Delete a mailbox inbox rule.', { catalog: 'mail.user_mailbox.rules.delete' })),
	listMailSignatures: feishu
		.input(s.FeishuListMailSignaturesInputSchema)
		.output(s.FeishuMailSignatureListOutputSchema)
		.meta(read(user, 'List email signatures and default usage settings for a user mailbox (user identity only).')),
	listMailDrafts: feishu
		.input(s.FeishuListMailDraftsInputSchema)
		.output(s.FeishuMailDraftPageOutputSchema)
		.meta(read(user, 'List mail drafts in a user mailbox, paginated with pageToken (user identity only).', { catalog: 'mail.user_mailbox.drafts.list' })),
	getMailDraft: feishu
		.input(s.FeishuGetMailDraftInputSchema)
		.output(s.FeishuMailDraftOutputSchema)
		.meta(read(user, 'Get a mail draft by ID in metadata, raw (base64url EML) or full format (user identity only).', { catalog: 'mail.user_mailbox.drafts.get' })),
	createMailDraft: feishu
		.input(s.FeishuCreateMailDraftInputSchema)
		.output(previewable(s.FeishuMailDraftOutputSchema))
		.meta(write(user, 'Create a mail draft from a base64url-encoded RFC 2822 EML payload (user identity only).', { catalog: 'mail.user_mailbox.drafts.create' })),
	updateMailDraft: feishu
		.input(s.FeishuUpdateMailDraftInputSchema)
		.output(previewable(s.FeishuMailDraftOutputSchema))
		.meta(write(user, 'Replace a mail draft with a new base64url-encoded RFC 2822 EML payload (user identity only).', { catalog: 'mail.user_mailbox.drafts.update' })),
	deleteMailDraft: feishu
		.input(s.FeishuDeleteMailDraftInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(highRisk(user, 'Permanently delete a mail draft (high-risk write; user identity only).', { catalog: 'mail.user_mailbox.drafts.delete' })),
	sendMailDraft: feishu
		.input(s.FeishuSendMailDraftInputSchema)
		.output(previewable(s.FeishuMailSendDraftOutputSchema))
		.meta(highRisk(user, 'Send an existing mail draft immediately or at a scheduled Unix second time (high-risk write: sent email cannot be recalled; user identity only).', { catalog: 'mail.user_mailbox.drafts.send' })),
	cancelScheduledMail: feishu
		.input(s.FeishuCancelScheduledMailInputSchema)
		.output(previewable(s.FeishuMailEmptyOutputSchema))
		.meta(write(user, 'Cancel a scheduled outgoing mail before it is sent (user identity only).', { catalog: 'mail.user_mailbox.drafts.cancel_scheduled_send' })),
	getMailSendStatus: feishu
		.input(s.FeishuGetMailSendStatusInputSchema)
		.output(s.FeishuMailSendStatusOutputSchema)
		.meta(read(user, 'Get per-recipient delivery status of a sent mail message (user identity only).', { catalog: 'mail.user_mailbox.messages.send_status' })),
};
