import type { FeishuReceiveIdType } from '@wener/client/feishu/server';
import { type ServiceCliInputContext, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCommand, feishuStep } from './command';
import {
	type FeishuContentChoice,
	feishuContentChoice,
	feishuEditContentOptions,
	feishuMessageContentOptions,
	feishuMessageSteps,
} from './message-content';
import {
	feishuArg,
	feishuEnum,
	feishuFlag,
	feishuOneOf,
	feishuOptions,
	feishuReadText,
	feishuRequired,
	feishuUserIdType,
} from './input';
import { feishuCliTable } from './output';
import { feishuRefToken } from './ref';

const messageId = (args: readonly string[]) => feishuArg(args, 0, 'Message id');

/** Send targets: exactly one of a chat, a user (by ID type) or an email. */
function receiver(context: Pick<ServiceCliInputContext, 'options' | 'serviceConfig'>): {
	receiveIdType: FeishuReceiveIdType;
	receiveId: string;
} {
	const { options } = context;
	const target = feishuOneOf(options, ['chat', 'user', 'email']);
	if (target.name !== 'user' && options['user-id-type'] !== undefined)
		throw new ServiceCliInputError('--user-id-type applies only to --user');
	const receiveIdType: FeishuReceiveIdType =
		target.name === 'chat' ? 'chat_id' : target.name === 'user' ? (feishuUserIdType(options) ?? 'open_id') : 'email';
	// A chat may also be given as its applink; users and emails stay plain values.
	const receiveId =
		target.name === 'chat' ? feishuRefToken(context, target.value, '--chat', ['chat']).token : target.value.trim();
	return { receiveIdType, receiveId };
}

const toolsFor = <T extends 'sendMessage' | 'replyMessage'>(
	choice: FeishuContentChoice,
	final: T,
): readonly [T | 'uploadImage' | 'uploadFile', ...(T | 'uploadImage' | 'uploadFile')[]] =>
	[...new Set(choice.uploads), final] as [T];

/** `message send` and its root alias `send` are one definition registered at two paths. */
const sendCommand = (path: { group?: string; name: string }, description: string) =>
	feishuCommand(['uploadImage', 'uploadFile', 'sendMessage'], {
		...path,
		description,
		examples: [
			{ command: 'woctl feishu message send --chat oc_xxx --text "hello" --yes' },
			{ command: 'woctl feishu message send --user ou_xxx --markdown @notes.md --yes' },
			{ command: 'woctl feishu message send --email a@example.com --image ./chart.png --yes' },
			{ command: 'woctl feishu message send --chat oc_xxx --file ./report.pdf --dry-run --json' },
			{ command: 'woctl feishu message send --chat oc_xxx --video ./demo.mp4 --video-cover ./cover.png --yes' },
			{ command: 'woctl feishu message send --chat oc_xxx --audio ./voice.opus --yes' },
			{ command: 'woctl feishu message send --chat oc_xxx --markdown "See attached" --attachment file_xxx --yes' },
		],
		options: [
			{ name: 'chat', description: 'Target chat ID (oc_xxx)' },
			{ name: 'user', description: 'Target user ID; its kind is --user-id-type' },
			feishuOptions.userIdType,
			{ name: 'email', description: 'Target user email' },
			...feishuMessageContentOptions,
			{ name: 'uuid', description: 'Idempotency key, at most 50 characters' },
		],
		table: feishuCliTable('message'),
		select(context) {
			const { options } = context;
			receiver(context);
			return toolsFor(feishuContentChoice(options), 'sendMessage');
		},
		async steps(context) {
			const { options } = context;
			const target = receiver(context);
			const uuid = serviceCliString(options, 'uuid');
			return feishuMessageSteps(context, feishuContentChoice(options), (message) =>
				feishuStep({ tool: 'sendMessage', input: () => ({ ...target, ...message, ...(uuid ? { uuid } : {}) }) }),
			);
		},
	});

const messageSend = sendCommand(
	{ group: 'message', name: 'send' },
	'Send text, Markdown (a post, with attachments), raw content, an image, a file, a video or a voice message to a chat, user or email, as bot or user',
);
const sendAlias = sendCommand({ name: 'send' }, 'Send a message; alias of message send');

/** Writing messages: send (and its root alias), webhook, reply and edit. */
export const feishuWebhookCommand = feishuCommand('sendWebhook', {
	name: 'webhook',
	description: 'Send a message to a Feishu/Lark group custom bot webhook configured on the service',
	examples: [{ command: 'woctl feishu webhook --text "hello" --yes' }],
	options: [
		{ name: 'text', description: 'Plain text message, @file or - for stdin' },
		{ name: 'markdown', description: 'Markdown card message, @file or - for stdin' },
	],
	async input(context) {
		const { name, value } = feishuOneOf(context.options, ['text', 'markdown']);
		return { [name]: await feishuReadText(context, value, `Feishu webhook ${name}`) };
	},
});

const [feishuReplyCommand, feishuEditCommand] = [
	feishuCommand(['uploadImage', 'uploadFile', 'replyMessage'], {
		group: 'message',
		name: 'reply',
		argument: 'message-id',
		description:
			'Reply to a message with text, Markdown (a post, with attachments), raw content, an image, a file, a video or a voice message, as bot or user',
		examples: [
			{ command: 'woctl feishu message reply om_xxx --text "ack" --yes' },
			{ command: 'woctl feishu message reply om_xxx --image ./chart.png --reply-in-thread --yes' },
			{ command: 'woctl feishu message reply om_xxx --video file_xxx --video-cover img_xxx --yes' },
		],
		options: [
			...feishuMessageContentOptions,
			{ name: 'reply-in-thread', description: 'Reply in a thread', type: 'boolean' },
			{ name: 'uuid', description: 'Idempotency key, at most 50 characters' },
		],
		table: feishuCliTable('message'),
		select: ({ options }) => toolsFor(feishuContentChoice(options), 'replyMessage'),
		async steps(context) {
			const { args, options } = context;
			const id = messageId(args);
			const fields = { replyInThread: feishuFlag(options, 'reply-in-thread'), uuid: serviceCliString(options, 'uuid') };
			return feishuMessageSteps(context, feishuContentChoice(options), (message) =>
				feishuStep({ tool: 'replyMessage', input: () => ({ messageId: id, ...message, ...fields }) }),
			);
		},
	}),
	feishuCommand('editMessage', {
		group: 'message',
		name: 'edit',
		argument: 'message-id',
		description:
			'Replace a text or post message sent by the bot, with text, Markdown or raw content; a post may set (--attachment) or clear (--clear-attachments) its attachments, which an edit without either keeps',
		examples: [
			{ command: 'woctl feishu message edit om_xxx --text "Updated" --yes' },
			{ command: 'woctl feishu message edit om_xxx --markdown @notes.md --yes' },
			{ command: 'woctl feishu message edit om_xxx --markdown "New files" --attachment file_xxx --yes' },
			{ command: 'woctl feishu message edit om_xxx --clear-attachments --yes' },
		],
		options: feishuEditContentOptions,
		select({ options }) {
			// The edit API accepts only text and post content; anything else is refused before reading.
			if (options['msg-type'] !== undefined && feishuEnum(options, 'msg-type', ['text', 'post'] as const) === undefined)
				throw new ServiceCliInputError('--msg-type must be text or post');
			feishuContentChoice(options, ['text', 'markdown', 'content']);
			return 'editMessage';
		},
		async steps(context) {
			const id = messageId(context.args);
			return feishuMessageSteps(
				context,
				feishuContentChoice(context.options, ['text', 'markdown', 'content']),
				(message) => {
					if (message.msgType !== 'text' && message.msgType !== 'post')
						throw new ServiceCliInputError('--msg-type must be text or post');
					return feishuStep({
						tool: 'editMessage',
						input: () => ({ messageId: id, msgType: message.msgType as 'text' | 'post', content: message.content }),
					});
				},
			);
		},
	}),
];

/** Replace an interactive card: its new content is the card JSON object (a shared card needs `config.update_multi`). */
const feishuUpdateCardCommand = feishuCommand('updateMessageCard', {
	group: 'message',
	name: 'update-card',
	argument: 'message-id',
	description:
		'Replace the content of an interactive card message the caller sent; a card shared in a group needs "config": {"update_multi": true}',
	examples: [{ command: 'woctl feishu message update-card om_xxx --content @card.json --yes' }],
	options: [{ name: 'content', description: 'Card JSON object, @file or - for stdin' }],
	async input(context) {
		const id = messageId(context.args);
		const text = await feishuReadText(context, feishuRequired(context.options, 'content'), 'Feishu card', 150_000);
		let parsed: unknown;
		try {
			parsed = JSON.parse(text);
		} catch {
			throw new ServiceCliInputError('--content must contain valid JSON');
		}
		if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
			throw new ServiceCliInputError('--content must be a JSON object');
		return { messageId: id, content: text };
	},
});

export {
	feishuUpdateCardCommand,
	feishuEditCommand,
	feishuReplyCommand,
	messageSend as feishuMessageSendCommand,
	sendAlias as feishuSendAliasCommand,
};
