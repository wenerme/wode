// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export type FeishuMailGeneratedHandlerName = 'getMailProfile' | 'listAccessibleMailboxes' | 'listMailFolders' | 'createMailFolder' | 'updateMailFolder' | 'deleteMailFolder' | 'listMailLabels' | 'createMailLabel' | 'updateMailLabel' | 'deleteMailLabel' | 'getMailMessage' | 'batchGetMailMessages' | 'searchMail' | 'modifyMailMessages' | 'trashMailMessages' | 'listMailThreads' | 'getMailThread' | 'modifyMailThreads' | 'trashMailThreads' | 'listMailRules' | 'createMailRule' | 'updateMailRule' | 'deleteMailRule' | 'listMailSignatures' | 'listMailDrafts' | 'getMailDraft' | 'createMailDraft' | 'updateMailDraft' | 'deleteMailDraft' | 'sendMailDraft' | 'cancelScheduledMail' | 'getMailSendStatus';
export type FeishuMailCustomHandlerName = 'listMailMessages' | 'getMailAttachmentUrls';

export const feishuMailGeneratedHandlers: FeishuHandlers<FeishuMailGeneratedHandlerName> = {
	getMailProfile: (client, input, { call }) => client.mail.getMailProfile({ mailboxId: input.mailboxId }, call),
	listAccessibleMailboxes: (client, input, { call }) => client.mail.listAccessibleMailboxes({ mailboxId: input.mailboxId }, call),
	listMailFolders: (client, input, { call }) => client.mail.listMailFolders({ mailboxId: input.mailboxId, folderType: input.folderType }, call),
	createMailFolder(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			parent_folder_id: input.parentFolderId ?? '0',
		};
		return client.mail.createMailFolder({ mailboxId: input.mailboxId, body }, call);
	},
	updateMailFolder(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.parentFolderId === undefined ? {} : { parent_folder_id: input.parentFolderId }),
		};
		return client.mail.updateMailFolder({ mailboxId: input.mailboxId, folderId: input.folderId, body }, call);
	},
	deleteMailFolder: (client, input, { call }) => client.mail.deleteMailFolder({ mailboxId: input.mailboxId, folderId: input.folderId }, call),
	listMailLabels: (client, input, { call }) => client.mail.listMailLabels({ mailboxId: input.mailboxId }, call),
	createMailLabel(client, input, { call }) {
		const _obj0 = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.backgroundColor === undefined ? {} : { background_color: input.backgroundColor }),
		};
		const body = {
			label: _obj0,
		};
		return client.mail.createMailLabel({ mailboxId: input.mailboxId, body }, call);
	},
	updateMailLabel(client, input, { call }) {
		const _obj0 = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.backgroundColor === undefined ? {} : { background_color: input.backgroundColor }),
		};
		const body = {
			label: _obj0,
		};
		return client.mail.updateMailLabel({ mailboxId: input.mailboxId, labelId: input.labelId, body }, call);
	},
	deleteMailLabel: (client, input, { call }) => client.mail.deleteMailLabel({ mailboxId: input.mailboxId, labelId: input.labelId }, call),
	getMailMessage: (client, input, { call }) => client.mail.getMailMessage({ mailboxId: input.mailboxId, messageId: input.messageId, format: input.format }, call),
	batchGetMailMessages(client, input, { call }) {
		const body = {
			...(input.messageIds === undefined ? {} : { message_ids: input.messageIds }),
			...(input.format === undefined ? {} : { format: input.format }),
		};
		return client.mail.batchGetMailMessages({ mailboxId: input.mailboxId, body }, call);
	},
	searchMail(client, input, { call }) {
		const _val0 = (input.from !== undefined || input.to !== undefined || input.cc !== undefined || input.bcc !== undefined || input.subject !== undefined || input.folder !== undefined || input.label !== undefined || input.hasAttachment !== undefined || input.isUnread !== undefined || input.startTime !== undefined || input.endTime !== undefined) ? feishuSpecTransforms.mailSearchFilter({ from: input.from, to: input.to, cc: input.cc, bcc: input.bcc, subject: input.subject, folder: input.folder, label: input.label, hasAttachment: input.hasAttachment, isUnread: input.isUnread, startTime: input.startTime, endTime: input.endTime }) : undefined;
		const body = {
			...(input.query === undefined ? {} : { query: input.query }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { filter: _val0 } : {}),
		};
		return client.mail.searchMail({ mailboxId: input.mailboxId, pageSize: input.pageSize, pageToken: input.pageToken, body }, call);
	},
	modifyMailMessages(client, input, { call }) {
		const _val0 = (input.addLabelIds !== undefined || input.markUnread !== undefined) ? feishuSpecTransforms.mailAddLabels({ addLabelIds: input.addLabelIds, markUnread: input.markUnread }) : undefined;
		const _val1 = (input.removeLabelIds !== undefined || input.markRead !== undefined) ? feishuSpecTransforms.mailRemoveLabels({ removeLabelIds: input.removeLabelIds, markRead: input.markRead }) : undefined;
		const body = {
			...(input.messageIds === undefined ? {} : { message_ids: input.messageIds }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { add_label_ids: _val0 } : {}),
			...(_val1 !== undefined && (!Array.isArray(_val1) || _val1.length) ? { remove_label_ids: _val1 } : {}),
			...(input.addFolder === undefined ? {} : { add_folder: feishuSpecTransforms.mailFolderNormalize(input.addFolder) }),
		};
		return client.mail.modifyMailMessages({ mailboxId: input.mailboxId, body }, call);
	},
	trashMailMessages(client, input, { call }) {
		const body = {
			...(input.messageIds === undefined ? {} : { message_ids: input.messageIds }),
		};
		return client.mail.trashMailMessages({ mailboxId: input.mailboxId, body }, call);
	},
	listMailThreads: (client, input, { call }) => client.mail.listMailThreads({ mailboxId: input.mailboxId, pageSize: input.pageSize, pageToken: input.pageToken, folderId: input.folderId, onlyUnread: input.onlyUnread, labelId: input.labelId }, call),
	getMailThread: (client, input, { call }) => client.mail.getMailThread({ mailboxId: input.mailboxId, threadId: input.threadId, format: input.format, includeSpamTrash: input.includeSpamTrash }, call),
	modifyMailThreads(client, input, { call }) {
		const _val0 = (input.addLabelIds !== undefined || input.markUnread !== undefined) ? feishuSpecTransforms.mailAddLabels({ addLabelIds: input.addLabelIds, markUnread: input.markUnread }) : undefined;
		const _val1 = (input.removeLabelIds !== undefined || input.markRead !== undefined) ? feishuSpecTransforms.mailRemoveLabels({ removeLabelIds: input.removeLabelIds, markRead: input.markRead }) : undefined;
		const body = {
			...(input.threadIds === undefined ? {} : { thread_ids: input.threadIds }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { add_label_ids: _val0 } : {}),
			...(_val1 !== undefined && (!Array.isArray(_val1) || _val1.length) ? { remove_label_ids: _val1 } : {}),
			...(input.addFolder === undefined ? {} : { add_folder: feishuSpecTransforms.mailFolderNormalize(input.addFolder) }),
		};
		return client.mail.modifyMailThreads({ mailboxId: input.mailboxId, body }, call);
	},
	trashMailThreads(client, input, { call }) {
		const body = {
			...(input.threadIds === undefined ? {} : { thread_ids: input.threadIds }),
		};
		return client.mail.trashMailThreads({ mailboxId: input.mailboxId, body }, call);
	},
	listMailRules: (client, input, { call }) => client.mail.listMailRules({ mailboxId: input.mailboxId }, call),
	createMailRule(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.condition === undefined ? {} : { condition: input.condition }),
			...(input.action === undefined ? {} : { action: input.action }),
			is_enable: input.isEnable ?? true,
			ignore_the_rest_of_rules: input.ignoreTheRestOfRules ?? false,
		};
		return client.mail.createMailRule({ mailboxId: input.mailboxId, body }, call);
	},
	updateMailRule(client, input, { call }) {
		const body = {
			...(input.name === undefined ? {} : { name: input.name }),
			...(input.condition === undefined ? {} : { condition: input.condition }),
			...(input.action === undefined ? {} : { action: input.action }),
			is_enable: input.isEnable ?? true,
			ignore_the_rest_of_rules: input.ignoreTheRestOfRules ?? false,
		};
		return client.mail.updateMailRule({ mailboxId: input.mailboxId, ruleId: input.ruleId, body }, call);
	},
	deleteMailRule: (client, input, { call }) => client.mail.deleteMailRule({ mailboxId: input.mailboxId, ruleId: input.ruleId }, call),
	listMailSignatures: (client, input, { call }) => client.mail.listMailSignatures({ mailboxId: input.mailboxId }, call),
	listMailDrafts: (client, input, { call }) => client.mail.listMailDrafts({ mailboxId: input.mailboxId, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	getMailDraft: (client, input, { call }) => client.mail.getMailDraft({ mailboxId: input.mailboxId, draftId: input.draftId, format: input.format }, call),
	createMailDraft(client, input, { call }) {
		const body = {
			...(input.raw === undefined ? {} : { raw: input.raw }),
		};
		return client.mail.createMailDraft({ mailboxId: input.mailboxId, body }, call);
	},
	updateMailDraft(client, input, { call }) {
		const body = {
			...(input.raw === undefined ? {} : { raw: input.raw }),
		};
		return client.mail.updateMailDraft({ mailboxId: input.mailboxId, draftId: input.draftId, body }, call);
	},
	deleteMailDraft: (client, input, { call }) => client.mail.deleteMailDraft({ mailboxId: input.mailboxId, draftId: input.draftId }, call),
	sendMailDraft(client, input, { call }) {
		const body = {
			...(input.sendTime === undefined ? {} : { send_time: feishuSpecTransforms.epochSeconds(input.sendTime) }),
		};
		return client.mail.sendMailDraft({ mailboxId: input.mailboxId, draftId: input.draftId, body }, call);
	},
	cancelScheduledMail: (client, input, { call }) => client.mail.cancelScheduledMail({ mailboxId: input.mailboxId, messageId: input.messageId }, call),
	getMailSendStatus: (client, input, { call }) => client.mail.getMailSendStatus({ mailboxId: input.mailboxId, messageId: input.messageId }, call),
};
