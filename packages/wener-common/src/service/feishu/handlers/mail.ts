import type { FeishuMailContract } from '../contract/mail';
import { type FeishuMailCustomHandlerName, feishuMailGeneratedHandlers } from './mail.gen';
import type { FeishuHandlers, FeishuInputCheck, FeishuInputChecks } from './types';

const customHandlers: FeishuHandlers<FeishuMailCustomHandlerName> = {
	listMailMessages: (client, input, { call }) =>
		client.mail.listMailMessages(
			{
				mailboxId: input.mailboxId,
				pageSize: input.pageSize,
				pageToken: input.pageToken,
				folderId: input.folderId,
				onlyUnread: input.onlyUnread,
				labelId: input.labelId,
			},
			call,
		),
	getMailAttachmentUrls: (client, input, { call }) =>
		client.mail.getMailAttachmentUrls(
			{
				mailboxId: input.mailboxId,
				messageId: input.messageId,
				attachmentIds: input.attachmentIds,
			},
			call,
		),
};

export const feishuMailHandlers: FeishuHandlers<keyof typeof FeishuMailContract> = {
	...feishuMailGeneratedHandlers,
	...customHandlers,
};

const refuseTenantMe: FeishuInputCheck<'listMailFolders'> = (input, { identity }) =>
	identity === 'tenant' && input.mailboxId === 'me'
		? 'Mailbox "me" requires --as user; pass an explicit email address for tenant identity'
		: undefined;

const TENANT_MAILBOX_OPS = [
	'listAccessibleMailboxes',
	'listMailFolders',
	'createMailFolder',
	'updateMailFolder',
	'deleteMailFolder',
	'listMailLabels',
	'createMailLabel',
	'updateMailLabel',
	'deleteMailLabel',
	'listMailMessages',
	'getMailMessage',
	'batchGetMailMessages',
	'getMailAttachmentUrls',
	'modifyMailMessages',
	'trashMailMessages',
	'listMailThreads',
	'getMailThread',
	'modifyMailThreads',
	'trashMailThreads',
	'listMailRules',
	'createMailRule',
	'updateMailRule',
	'deleteMailRule',
] as const;

export const feishuMailInputChecks: FeishuInputChecks = {
	...(Object.fromEntries(TENANT_MAILBOX_OPS.map((op) => [op, refuseTenantMe])) as FeishuInputChecks),
};
