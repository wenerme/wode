// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemaChecks, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageOf, pageSize } from './common';

export const FeishuMailProfileOutputSchema = z.looseObject({
	primary_email_address: z.string().optional(),
	not_found_reason: z.string().optional(),
});
export const FeishuMailAccessibleMailboxesOutputSchema = z.looseObject({
	accessible_mailboxes: optionalDynamicValue,
});
export const FeishuMailFolderSchema = z.looseObject({
	id: z.string().optional(),
	name: z.string().optional(),
	parent_folder_id: z.string().optional(),
	folder_type: FeishuLooseScalarSchema.optional(),
	unread_message_count: FeishuLooseScalarSchema.optional(),
	unread_thread_count: FeishuLooseScalarSchema.optional(),
});
export const FeishuMailFolderOutputSchema = z.looseObject({
	folder: FeishuMailFolderSchema,
});
export const FeishuMailFolderListOutputSchema = z.looseObject({
	items: optionalDynamicValue,
});
export const FeishuMailLabelSchema = z.looseObject({
	id: z.string().optional(),
	name: z.string().optional(),
	background_color: z.string().optional(),
	messages_unread: FeishuLooseScalarSchema.optional(),
});
export const FeishuMailLabelOutputSchema = z.looseObject({
	label: FeishuMailLabelSchema,
});
export const FeishuMailLabelListOutputSchema = z.looseObject({
	items: optionalDynamicValue,
});
export const FeishuMailMessageSchema = z.looseObject({
	message_id: z.string().optional(),
	thread_id: z.string().optional(),
	subject: z.string().optional(),
	internal_date: FeishuLooseScalarSchema.optional(),
	message_state: FeishuLooseScalarSchema.optional(),
	smtp_message_id: z.string().optional(),
	folder_id: z.string().optional(),
	body_preview: z.string().optional(),
	body_plain_text: z.string().optional(),
	body_html: z.string().optional(),
	head_from: z.looseObject({}).optional(),
	to: optionalDynamicValue,
	cc: optionalDynamicValue,
	bcc: optionalDynamicValue,
	label_ids: optionalDynamicValue,
	attachments: optionalDynamicValue,
	in_reply_to: z.string().optional(),
	references: z.string().optional(),
	reply_to: z.string().optional(),
});
export const FeishuMailMessageOutputSchema = z.looseObject({
	message: FeishuMailMessageSchema,
});
export const FeishuMailMessageListOutputSchema = z.looseObject({
	items: optionalDynamicValue,
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuMailBatchMessagesOutputSchema = z.looseObject({
	messages: optionalDynamicValue,
});
export const FeishuMailSearchHitSchema = z.looseObject({
	id: z.string().optional(),
	display_info: z.string().optional(),
	meta_data: z.looseObject({}).optional(),
});
export const FeishuMailSearchOutputSchema = pageOf(FeishuMailSearchHitSchema);
export const FeishuMailAttachmentUrlsOutputSchema = z.looseObject({
	download_urls: optionalDynamicValue,
	failed_ids: optionalDynamicValue,
	failed_reasons: optionalDynamicValue,
});
export const FeishuMailThreadSummarySchema = z.looseObject({
	id: z.string().optional(),
	body_preview: z.string().optional(),
});
export const FeishuMailThreadPageOutputSchema = pageOf(FeishuMailThreadSummarySchema);
export const FeishuMailThreadSchema = z.looseObject({
	id: z.string().optional(),
	body_preview: z.string().optional(),
	messages: optionalDynamicValue,
});
export const FeishuMailThreadOutputSchema = z.looseObject({
	thread: FeishuMailThreadSchema,
});
export const FeishuMailRuleSchema = z.looseObject({
	id: z.string().optional(),
	name: z.string().optional(),
	is_enable: z.boolean().optional(),
	ignore_the_rest_of_rules: z.boolean().optional(),
	condition: z.looseObject({}).optional(),
	action: z.looseObject({}).optional(),
});
export const FeishuMailRuleOutputSchema = z.looseObject({
	rule: FeishuMailRuleSchema,
});
export const FeishuMailRuleListOutputSchema = z.looseObject({
	items: optionalDynamicValue,
});
export const FeishuMailSignatureListOutputSchema = z.looseObject({
	signatures: optionalDynamicValue,
	usages: optionalDynamicValue,
});
export const FeishuMailDraftSummarySchema = z.looseObject({
	id: z.string().optional(),
});
export const FeishuMailDraftPageOutputSchema = pageOf(FeishuMailDraftSummarySchema);
export const FeishuMailDraftSchema = z.looseObject({
	id: z.string().optional(),
	message: FeishuMailMessageSchema.optional(),
});
export const FeishuMailDraftOutputSchema = z.looseObject({
	draft: FeishuMailDraftSchema,
	reference: optionalDynamicValue,
});
export const FeishuMailSendDraftOutputSchema = z.looseObject({
	message_id: z.string().optional(),
	thread_id: z.string().optional(),
	recall_status: optionalDynamicValue,
	automation_send_disable: z.boolean().optional(),
});
export const FeishuMailSendStatusOutputSchema = z.looseObject({
	message_id: z.string().optional(),
	details: optionalDynamicValue,
});
export const FeishuMailEmptyOutputSchema = z.looseObject({});

export const FeishuGetMailProfileInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
});

export const FeishuListAccessibleMailboxesInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
});

export const FeishuListMailFoldersInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	folderType: z.number().int().min(1).max(2).optional(),
});

export const FeishuCreateMailFolderInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	name: z.string().trim().min(1).max(255),
	parentFolderId: feishuSpecSchemas.mailFolderId.optional(),
});

export const FeishuUpdateMailFolderInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	folderId: feishuSpecSchemas.mailFolderId,
	name: z.string().trim().min(1).max(255).optional(),
	parentFolderId: feishuSpecSchemas.mailFolderId.optional(),
})
	.refine(
		(value) => (['name', 'parentFolderId'] as const).some((key) => value[key] !== undefined),
		'Provide name or parentFolderId to update',
	);

export const FeishuDeleteMailFolderInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	folderId: feishuSpecSchemas.mailFolderId,
});

export const FeishuListMailLabelsInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
});

export const FeishuCreateMailLabelInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	name: z.string().trim().min(1).max(255),
	backgroundColor: z.string().trim().min(1).max(64).optional(),
});

export const FeishuUpdateMailLabelInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	labelId: feishuSpecSchemas.mailLabelId,
	name: z.string().trim().min(1).max(255).optional(),
	backgroundColor: z.string().trim().min(1).max(64).optional(),
})
	.refine(
		(value) => (['name', 'backgroundColor'] as const).some((key) => value[key] !== undefined),
		'Provide name or backgroundColor to update',
	);

export const FeishuDeleteMailLabelInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	labelId: feishuSpecSchemas.mailLabelId,
});

export const FeishuListMailMessagesInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	folderId: feishuSpecSchemas.mailFolderId.optional(),
	labelId: feishuSpecSchemas.mailLabelId.optional(),
	onlyUnread: z.boolean().optional(),
	pageSize: pageSize(20),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuGetMailMessageInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageId: feishuSpecSchemas.mailEntityId,
	format: z.enum(['full', 'plain_text_full', 'metadata']).optional(),
});

export const FeishuBatchGetMailMessagesInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageIds: feishuSpecSchemas.mailMessageIds,
	format: z.enum(['full', 'plain_text_full', 'metadata']).optional(),
});

export const FeishuSearchMailInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	query: z.string().trim().min(1).max(50).optional(),
	from: z.array(z.string()).min(1).max(20).optional(),
	to: z.array(z.string()).min(1).max(20).optional(),
	cc: z.array(z.string()).min(1).max(20).optional(),
	bcc: z.array(z.string()).min(1).max(20).optional(),
	subject: z.string().trim().min(1).max(200).optional(),
	folder: z.array(z.string()).min(1).max(20).optional(),
	label: z.array(z.string()).min(1).max(20).optional(),
	hasAttachment: z.boolean().optional(),
	isUnread: z.boolean().optional(),
	startTime: feishuSpecSchemas.taskTime.optional(),
	endTime: feishuSpecSchemas.taskTime.optional(),
	pageSize: pageSize(15),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.refine(feishuSpecSchemaChecks.mailSearchHasCriteria, 'Provide a search query or at least one valid filter (with startTime <= endTime)');

export const FeishuGetMailAttachmentUrlsInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageId: feishuSpecSchemas.mailEntityId,
	attachmentIds: feishuSpecSchemas.mailAttachmentIds,
});

export const FeishuModifyMailMessagesInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageIds: feishuSpecSchemas.mailMessageIds,
	addLabelIds: feishuSpecSchemas.mailLabelIds.optional(),
	removeLabelIds: feishuSpecSchemas.mailLabelIds.optional(),
	addFolder: feishuSpecSchemas.mailFolderTarget.optional(),
	markRead: z.boolean().optional(),
	markUnread: z.boolean().optional(),
})
	.refine(feishuSpecSchemaChecks.mailModifyHasChange, 'Provide at least one label or folder change, without conflicting --read/--unread or overlapping add/remove labels');

export const FeishuTrashMailMessagesInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageIds: feishuSpecSchemas.mailMessageIds,
});

export const FeishuListMailThreadsInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	folderId: feishuSpecSchemas.mailFolderId.optional(),
	labelId: feishuSpecSchemas.mailLabelId.optional(),
	onlyUnread: z.boolean().optional(),
	pageSize: pageSize(20),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuGetMailThreadInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	threadId: feishuSpecSchemas.mailEntityId,
	format: z.enum(['full', 'plain_text_full', 'metadata']).optional(),
	includeSpamTrash: z.boolean().optional(),
});

export const FeishuModifyMailThreadsInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	threadIds: feishuSpecSchemas.mailThreadIds,
	addLabelIds: feishuSpecSchemas.mailLabelIds.optional(),
	removeLabelIds: feishuSpecSchemas.mailLabelIds.optional(),
	addFolder: feishuSpecSchemas.mailFolderTarget.optional(),
	markRead: z.boolean().optional(),
	markUnread: z.boolean().optional(),
})
	.refine(feishuSpecSchemaChecks.mailModifyHasChange, 'Provide at least one label or folder change, without conflicting --read/--unread or overlapping add/remove labels');

export const FeishuTrashMailThreadsInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	threadIds: feishuSpecSchemas.mailThreadIds,
});

export const FeishuListMailRulesInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
});

export const FeishuCreateMailRuleInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	name: z.string().trim().min(1).max(255),
	condition: feishuSpecSchemas.jsonObject,
	action: feishuSpecSchemas.jsonObject,
	isEnable: z.boolean().optional(),
	ignoreTheRestOfRules: z.boolean().optional(),
});

export const FeishuUpdateMailRuleInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	ruleId: feishuSpecSchemas.mailEntityId,
	name: z.string().trim().min(1).max(255),
	condition: feishuSpecSchemas.jsonObject,
	action: feishuSpecSchemas.jsonObject,
	isEnable: z.boolean().optional(),
	ignoreTheRestOfRules: z.boolean().optional(),
});

export const FeishuDeleteMailRuleInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	ruleId: feishuSpecSchemas.mailEntityId,
});

export const FeishuListMailSignaturesInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
});

export const FeishuListMailDraftsInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuGetMailDraftInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	draftId: feishuSpecSchemas.mailEntityId,
	format: z.enum(['metadata', 'raw', 'full']).optional(),
});

export const FeishuCreateMailDraftInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	raw: feishuSpecSchemas.mailRawEml,
});

export const FeishuUpdateMailDraftInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	draftId: feishuSpecSchemas.mailEntityId,
	raw: feishuSpecSchemas.mailRawEml,
});

export const FeishuDeleteMailDraftInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	draftId: feishuSpecSchemas.mailEntityId,
});

export const FeishuSendMailDraftInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	draftId: feishuSpecSchemas.mailEntityId,
	sendTime: feishuSpecSchemas.epochSeconds.optional(),
});

export const FeishuCancelScheduledMailInputSchema = z.strictObject({
	dryRun,
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageId: feishuSpecSchemas.mailEntityId,
});

export const FeishuGetMailSendStatusInputSchema = z.strictObject({
	mailboxId: feishuSpecSchemas.mailMailboxId,
	messageId: feishuSpecSchemas.mailEntityId,
});
