import {
	feishuEditCommand,
	feishuMessageSendCommand,
	feishuReplyCommand,
	feishuSendAliasCommand,
	feishuUpdateCardCommand,
	feishuWebhookCommand,
} from './message-send';
import { feishuMessageManageCommands, feishuMessageReadCommands } from './message-manage';

/** Messages: send, read, reply, edit, card updates, recall, reactions, pins, urgent notices and attachments, in help order. */
export const feishuMessageCommands = [
	feishuSendAliasCommand,
	feishuWebhookCommand,
	feishuMessageSendCommand,
	...feishuMessageReadCommands,
	feishuReplyCommand,
	feishuEditCommand,
	feishuUpdateCardCommand,
	...feishuMessageManageCommands,
];
