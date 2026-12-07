import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, bot, feishu, highRisk, read, write } from './meta';

export const FeishuMessageContract = {
	sendMessage: feishu
		.input(s.FeishuSendMessageInputSchema)
		.output(previewable(s.FeishuSendMessageOutputSchema))
		.meta(
			write(
				both,
				'Send a message of any type (msgType and content JSON) as bot or user; requires a writable service.',
				{
					previewFields: { values: ['receive_id_type', 'msg_type'] },
				},
			),
		),
	sendWebhook: feishu
		.input(s.FeishuSendWebhookInputSchema)
		.output(previewable(s.FeishuSendWebhookOutputSchema))
		.meta(write([], 'Send a message to the configured group webhook; takes no OpenAPI identity.')),
	listMessage: feishu
		.input(s.FeishuListMessageInputSchema)
		.output(s.FeishuListMessageOutputSchema)
		.meta(read(both, 'List chat or thread messages as bot or user, paginated with pageToken.')),
	getMessage: feishu
		.input(s.FeishuGetMessageInputSchema)
		.output(s.FeishuGetMessageOutputSchema)
		.meta(read(both, 'Get a message.')),
	searchMessages: feishu
		.input(s.FeishuSearchMessagesInputSchema)
		.output(s.FeishuSearchMessagesOutputSchema)
		.meta(read(both, 'Search one page of message hits by query, chat, sender, mention, attachment and time.')),
	mgetMessages: feishu
		.input(s.FeishuMgetMessagesInputSchema)
		.output(s.FeishuMgetMessagesOutputSchema)
		.meta(read(both, 'Batch read messages by exact ID.')),
	listMessageReader: feishu
		.input(s.FeishuListMessageReaderInputSchema)
		.output(s.FeishuListMessageReaderOutputSchema)
		.meta(
			read(both, 'List readers of a message sent by the selected bot or user.', { catalog: 'im.messages.read_users' }),
		),
	batchGetMessageReactions: feishu
		.input(s.FeishuBatchGetMessageReactionsInputSchema)
		.output(s.FeishuBatchGetMessageReactionsOutputSchema)
		.meta(
			read(both, 'Read the reaction counts and entries of up to 20 messages at once.', {
				catalog: 'im.reactions.batch_query',
			}),
		),
	getMessageReadStatus: feishu
		.input(s.FeishuGetMessageReadStatusInputSchema)
		.output(s.FeishuGetMessageReadStatusOutputSchema)
		.meta(
			read(['user'], 'Whether the signed-in user has read each of up to 50 messages; user only.', {
				catalog: 'im.messages.read_status',
			}),
		),
	listMessageReaction: feishu
		.input(s.FeishuListMessageReactionInputSchema)
		.output(s.FeishuListMessageReactionOutputSchema)
		.meta(read(both, 'List reactions to a message as bot or user.', { catalog: 'im.reactions.list' })),
	forwardMessage: feishu
		.input(s.FeishuForwardMessageInputSchema)
		.output(previewable(s.FeishuForwardMessageOutputSchema))
		.meta(
			write(both, 'Forward an existing message to a chat as bot or user; requires a writable service.', {
				catalog: 'im.messages.forward',
			}),
		),
	replyMessage: feishu
		.input(s.FeishuReplyMessageInputSchema)
		.output(previewable(s.FeishuReplyMessageOutputSchema))
		.meta(
			write(both, 'Reply to a message with any message type as bot or user; requires a writable service.', {
				previewFields: { values: ['msg_type'] },
			}),
		),
	editMessage: feishu
		.input(s.FeishuEditMessageInputSchema)
		.output(previewable(s.FeishuEditMessageOutputSchema))
		.meta(
			write(bot, 'Replace the text or post content of a message sent by the bot.', {
				previewFields: { values: ['msg_type'] },
			}),
		),
	updateMessageCard: feishu
		.input(s.FeishuUpdateMessageCardInputSchema)
		.output(previewable(s.FeishuUpdateMessageCardOutputSchema))
		.meta(
			write(both, 'Replace the content of an interactive card message the caller sent; requires a writable service.', {
				catalog: 'im.messages.patch',
			}),
		),
	deleteMessage: feishu
		.input(s.FeishuDeleteMessageInputSchema)
		.output(previewable(s.FeishuDeleteMessageOutputSchema))
		.meta(highRisk(both, 'Recall (delete) a message; requires a writable service.', { catalog: 'im.messages.delete' })),
	addMessageReaction: feishu
		.input(s.FeishuAddMessageReactionInputSchema)
		.output(previewable(s.FeishuMessageReactionOutputSchema))
		.meta(
			write(both, 'Add an emoji reaction to a message; requires a writable service.', {
				catalog: 'im.reactions.create',
			}),
		),
	deleteMessageReaction: feishu
		.input(s.FeishuDeleteMessageReactionInputSchema)
		.output(previewable(s.FeishuMessageReactionOutputSchema))
		.meta(
			write(both, 'Remove a reaction added by the caller; requires a writable service.', {
				catalog: 'im.reactions.delete',
			}),
		),
	listPins: feishu
		.input(s.FeishuListPinsInputSchema)
		.output(s.FeishuListPinsOutputSchema)
		.meta(read(both, 'List pinned messages in a chat, paginated with pageToken.', { catalog: 'im.pins.list' })),
	pinMessage: feishu
		.input(s.FeishuPinMessageInputSchema)
		.output(previewable(s.FeishuPinMessageOutputSchema))
		.meta(write(both, 'Pin a message in its chat; requires a writable service.', { catalog: 'im.pins.create' })),
	unpinMessage: feishu
		.input(s.FeishuUnpinMessageInputSchema)
		.output(previewable(s.FeishuUnpinMessageOutputSchema))
		.meta(highRisk(both, 'Remove a message pin; a high-risk write.', { catalog: 'im.pins.delete' })),
	sendUrgentApp: feishu
		.input(s.FeishuSendUrgentAppInputSchema)
		.output(previewable(s.FeishuSendUrgentAppOutputSchema))
		.meta(
			write(bot, 'Send an in-app urgent notice for a message to the listed users, as the bot.', {
				catalog: 'im.messages.urgent_app',
			}),
		),
	uploadImage: feishu
		.input(s.FeishuUploadImageInputSchema)
		.output(previewable(s.FeishuUploadImageOutputSchema))
		.meta(
			write(both, 'Upload an image (at most 10 MiB) for messages as bot or user; requires a writable service.', {
				catalog: 'im.images.create',
				previewFields: { values: ['image_type'] },
			}),
		),
	uploadFile: feishu
		.input(s.FeishuUploadFileInputSchema)
		.output(previewable(s.FeishuUploadFileOutputSchema))
		.meta(
			write(both, 'Upload a file (at most 30 MiB) for messages; requires a writable service.', {
				catalog: 'im.files.create',
				previewFields: { values: ['file_type'] },
			}),
		),
	downloadMessageResource: feishu
		.input(s.FeishuDownloadMessageResourceInputSchema)
		.output(s.FeishuDownloadMessageResourceOutputSchema)
		.meta(read(both, 'Download an image or file attached to a message, bounded by maxBytes.')),
};

/** Bounded Base64 projections of the binary message procedures, used only across a service transport. */
export const FeishuMessageWireContract = {
	uploadImage: feishu
		.input(s.FeishuUploadImageWireInputSchema)
		.output(previewable(s.FeishuUploadImageOutputSchema))
		.meta(FeishuMessageContract.uploadImage['~orpc'].meta),
	uploadFile: feishu
		.input(s.FeishuUploadFileWireInputSchema)
		.output(previewable(s.FeishuUploadFileOutputSchema))
		.meta(FeishuMessageContract.uploadFile['~orpc'].meta),
	downloadMessageResource: feishu
		.input(s.FeishuDownloadMessageResourceInputSchema)
		.output(s.FeishuDownloadMessageResourceWireOutputSchema)
		.meta(FeishuMessageContract.downloadMessageResource['~orpc'].meta),
};
