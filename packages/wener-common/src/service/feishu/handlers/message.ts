import type { FeishuMessageContract } from '../contract/message';
import type { FeishuHandlers } from './types';

export const feishuMessageHandlers: FeishuHandlers<Exclude<keyof typeof FeishuMessageContract, 'sendWebhook'>> = {
	sendMessage: (client, input, { call }) => client.im.sendMessage(input, call),
	listMessage(client, value, { call }) {
		const { startTime, endTime, sortType, pageSize, pageToken } = value;
		const container =
			'chatId' in value
				? { containerId: value.chatId, containerIdType: 'chat' as const }
				: { containerId: value.threadId, containerIdType: 'thread' as const };
		return client.im.listMessages({ ...container, startTime, endTime, sortType, pageSize, pageToken }, call);
	},
	getMessage: async (client, input, { call }) => ({ items: await client.im.getMessage(input, call) }),
	searchMessages(client, value, { call }) {
		const { senderIds, senderType, excludeSenderType, attachmentType, ...rest } = value;
		return client.im.searchMessages(
			{
				...rest,
				fromIds: senderIds,
				fromTypes: senderType ? [senderType] : undefined,
				excludeFromTypes: excludeSenderType ? [excludeSenderType] : undefined,
				includeAttachmentTypes: attachmentType ? [attachmentType] : undefined,
			},
			call,
		);
	},
	mgetMessages: (client, input, { call }) => client.im.mgetMessages(input, call),
	listMessageReader: (client, input, { call }) => client.im.listMessageReaders(input, call),
	listMessageReaction: (client, input, { call }) => client.im.listMessageReactions(input, call),
	batchGetMessageReactions: (client, input, { call }) => client.im.batchQueryReactions(input, call),
	getMessageReadStatus: (client, input, { call }) => client.im.getReadStatus(input, call),
	forwardMessage: (client, input, { call }) => client.im.forwardMessage(input, call),
	replyMessage: (client, input, { call }) => client.im.replyMessage(input, call),
	editMessage: (client, input, { call }) => client.im.editMessage(input, call),
	updateMessageCard: (client, input, { call }) => client.im.patchMessage(input, call),
	async deleteMessage(client, value, { call }) {
		await client.im.deleteMessage(value, call);
		return { messageId: value.messageId, deleted: true as const };
	},
	addMessageReaction: (client, input, { call }) => client.im.addMessageReaction(input, call),
	deleteMessageReaction: (client, input, { call }) => client.im.deleteMessageReaction(input, call),
	listPins: (client, input, { call }) => client.im.listPins(input, call),
	pinMessage: (client, input, { call }) => client.im.pinMessage(input, call),
	unpinMessage: (client, input, { call }) => client.im.unpinMessage(input, call),
	sendUrgentApp: (client, input, { call }) => client.im.sendUrgentApp(input, call),
	uploadImage: (client, input, { call }) =>
		client.im.uploadImage('image' in input ? input : { ...input, image: { size: input.byteLength } }, call),
	uploadFile: (client, input, { call }) =>
		client.im.uploadFile('file' in input ? input : { ...input, file: { size: input.byteLength } }, call),
	downloadMessageResource: (client, input, { call }) => client.im.getMessageResource(input, call),
};
