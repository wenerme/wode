import {
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FeishuServiceContract } from '../FeishuServiceContract';
import {
	type FeishuMessageContainer,
	feishuCheckListMessages,
	feishuListMessages,
	feishuMgetMessages,
	feishuSearchMessages,
} from '../flows/message-read';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { encodeFeishuBase64 } from '../transport';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuBase64TextLimit,
	feishuBaseName,
	feishuChoice,
	feishuDecodeBase64Argument,
	feishuDownloadOptions,
	feishuDownloadTarget,
	feishuEnum,
	feishuFileSource,
	feishuFlag,
	feishuInteger,
	feishuList,
	feishuOneOf,
	feishuOptions,
	feishuPageInput,
	feishuParseInput,
	feishuRequired,
	feishuUserIdType,
	MIB,
} from './input';
import { feishuCliTable } from './output';
import { feishuRefArg, feishuRefOption, feishuRefToken } from './ref';

const FILE_TYPES = ['image', 'opus', 'mp4', 'pdf', 'doc', 'xls', 'ppt', 'stream'] as const;
const uploadType = (options: ServiceCliOptions) => {
	const type = feishuEnum(options, 'type', FILE_TYPES);
	if (!type) throw new ServiceCliInputError(`--type must be one of ${FILE_TYPES.join(', ')}`);
	return type;
};
const messageId = (args: readonly string[]) => feishuArg(args, 0, 'Message id');
/** A message ID, as opposed to a thread ID (`omt_`). */
const MESSAGE_ID = /^om_[A-Za-z0-9_-]+$/u;
/** Progress lines (a reaction read that failed) go to the host's stderr. */
const progressPort = (context: ServiceCliInputContext) =>
	context.progress ? { progress: (event: { message: string }) => context.progress!(event.message) } : undefined;

/** Reading messages: list, search, mget, read status, get, readers, reactions and forward. */
export const feishuMessageReadCommands = [
	feishuCommand(['listMessage', 'getP2pChats', 'getMessage', 'batchGetMessageReactions'], {
		pagination: { tools: ['listMessage'] },
		group: 'message',
		name: 'list',
		aliases: ['ls'],
		description:
			"List messages in a chat, a thread, or the single chat with a user; provide exactly one of --chat, --thread or --user. --thread takes a thread ID or a message in it; --reactions adds each message's reactions (a failed read marks the messages, the list stays)",
		examples: [
			{ command: 'woctl feishu message list --chat oc_xxx --sort desc --page-size 20' },
			{ command: 'woctl feishu message list --thread omt_xxx --page-size 20' },
			{ command: 'woctl feishu message list --thread om_xxx --reactions' },
			{ command: 'woctl feishu message list --user ou_xxx --as user --page-all' },
		],
		options: [
			{ name: 'chat', description: 'Chat id' },
			{ name: 'thread', description: 'Thread id (omt_xxx), or a message (om_xxx) whose thread to list' },
			{ name: 'user', description: 'User whose single chat with the caller to list; its kind is --user-id-type' },
			feishuOptions.userIdType,
			{ name: 'start-time', description: 'Start time in Unix seconds' },
			{ name: 'end-time', description: 'End time in Unix seconds' },
			{ name: 'sort', description: 'Sort order: asc or desc' },
			{ name: 'reactions', description: 'Add the reactions of each message (20 messages a request)', type: 'boolean' },
			...feishuOptions.page(50),
		],
		table: feishuCliTable('messages'),
		select({ options }) {
			const container = feishuOneOf(options, ['chat', 'thread', 'user']);
			if (container.name !== 'user' && options['user-id-type'] !== undefined)
				throw new ServiceCliInputError('--user-id-type applies only to --user');
			type Tool = 'listMessage' | 'getP2pChats' | 'getMessage' | 'batchGetMessageReactions';
			const find: Tool[] =
				container.name === 'user'
					? ['getP2pChats']
					: container.name === 'thread' && MESSAGE_ID.test(container.value.trim())
						? ['getMessage']
						: [];
			const tools: [Tool, ...Tool[]] = ['listMessage', ...find];
			if (options.reactions === true) tools.push('batchGetMessageReactions');
			return tools;
		},
		async orchestrate(context, { maxPages }) {
			const { options } = context;
			const found = feishuOneOf(options, ['chat', 'thread', 'user']);
			const value = found.value.trim();
			const container: FeishuMessageContainer =
				found.name === 'chat'
					? { chatId: feishuRefToken(context, value, '--chat', ['chat']).token }
					: found.name === 'user'
						? { userId: value, ...(feishuUserIdType(options) ? { userIdType: feishuUserIdType(options)! } : {}) }
						: MESSAGE_ID.test(value)
							? { threadOf: value }
							: { threadId: value };
			const input = {
				container,
				startTime: serviceCliString(options, 'start-time'),
				endTime: serviceCliString(options, 'end-time'),
				sortType: feishuChoice(options, 'sort', { asc: 'ByCreateTimeAsc', desc: 'ByCreateTimeDesc' } as const),
				...feishuPageInput(options, 50),
				...(maxPages ? { maxPages } : {}),
				...(options.reactions === true ? { reactions: true } : {}),
			};
			// Checked before any request or credential, so the error names the field.
			feishuCheckListMessages(input);
			return (client: IFeishuService, { signal }) =>
				feishuListMessages(client, input, { signal, ports: progressPort(context) });
		},
	}),
	feishuCommand(['searchMessages', 'batchGetMessageReactions'], {
		pagination: { tools: ['searchMessages'] },
		group: 'message',
		name: 'search',
		description:
			'Search messages by text and filters, one page (or --page-all); pass items[].meta_data.message_id to message mget for details',
		examples: [
			{ command: 'woctl feishu message search --query "release" --chat oc_xxx --as user' },
			{ command: 'woctl feishu message search --at-me --start-time 2026-11-01T00:00:00+08:00 --as user' },
			{ command: 'woctl feishu message search --sender ou_xxx --attachment-type file --reactions --as user' },
		],
		options: [
			{ name: 'query', description: 'Search text; may be omitted when a filter narrows the search' },
			{ name: 'chat', description: 'Chat ID; repeat for each', repeatable: true },
			{ name: 'sender', description: 'Sender open_id; repeat for each', repeatable: true },
			{ name: 'sender-type', description: 'Only messages from: user or bot' },
			{ name: 'exclude-sender-type', description: 'Leave out messages from: user or bot' },
			{ name: 'chat-type', description: 'Only messages in: group or p2p chats' },
			{ name: 'at-me', description: 'Only messages that mention the caller', type: 'boolean' },
			{
				name: 'at-user',
				description: 'Only messages that mention this open_id (or @all); repeat for each',
				repeatable: true,
			},
			{ name: 'attachment-type', description: 'Only messages with an attachment of: file, image, video or link' },
			{ name: 'start-time', description: 'ISO 8601 start with timezone' },
			{ name: 'end-time', description: 'ISO 8601 end with timezone' },
			{ name: 'reactions', description: 'Add the reactions of each hit (20 messages a request)', type: 'boolean' },
			...feishuOptions.page(50),
		],
		select: ({ options }) =>
			options.reactions === true ? ['searchMessages', 'batchGetMessageReactions'] : 'searchMessages',
		async orchestrate(context, { maxPages }) {
			const { options } = context;
			const sender = ['user', 'bot'] as const;
			const input = {
				query: serviceCliString(options, 'query') ?? '',
				chatIds: serviceCliStrings(options, 'chat'),
				senderIds: serviceCliStrings(options, 'sender'),
				senderType: feishuEnum(options, 'sender-type', sender),
				excludeSenderType: feishuEnum(options, 'exclude-sender-type', sender),
				chatType: feishuEnum(options, 'chat-type', ['group', 'p2p'] as const),
				isAtMe: feishuFlag(options, 'at-me'),
				atChatterIds: serviceCliStrings(options, 'at-user'),
				attachmentType: feishuEnum(options, 'attachment-type', ['file', 'image', 'video', 'link'] as const),
				startTime: serviceCliString(options, 'start-time'),
				endTime: serviceCliString(options, 'end-time'),
				...feishuPageInput(options, 50),
			};
			// Checked against the contract before any request, so the error names the field.
			feishuParseInput(FeishuServiceContract.searchMessages['~orpc'].inputSchema!, input);
			const run = {
				...input,
				...(maxPages ? { maxPages } : {}),
				...(options.reactions === true ? { reactions: true } : {}),
			};
			return (client: IFeishuService, { signal }) =>
				feishuSearchMessages(client, run, { signal, ports: progressPort(context) });
		},
	}),
	feishuCommand(['mgetMessages', 'batchGetMessageReactions'], {
		group: 'message',
		name: 'mget',
		description: 'Read up to 50 exact message IDs; --reactions adds their reactions',
		options: [
			{ name: 'message-id', description: 'Message ID; repeat for each ID', repeatable: true },
			{ name: 'reactions', description: 'Add the reactions of each message (20 messages a request)', type: 'boolean' },
		],
		select: ({ options }) =>
			options.reactions === true ? ['mgetMessages', 'batchGetMessageReactions'] : 'mgetMessages',
		async orchestrate(context) {
			const input = {
				messageIds: feishuList(context.options, 'message-id'),
				...(context.options.reactions === true ? { reactions: true } : {}),
			};
			feishuParseInput(FeishuServiceContract.mgetMessages['~orpc'].inputSchema!, { messageIds: input.messageIds });
			return (client: IFeishuService, { signal }) =>
				feishuMgetMessages(client, input, { signal, ports: progressPort(context) });
		},
	}),
	feishuCommand('getMessageReadStatus', {
		group: 'message',
		name: 'read-status',
		description: 'Whether the signed-in user has read each of up to 50 messages (user identity only)',
		examples: [{ command: 'woctl feishu message read-status --message-id om_a --message-id om_b --as user' }],
		options: [{ name: 'message-id', description: 'Message ID; repeat for each ID', repeatable: true }],
		table: feishuCliTable('readStatus'),
		input: ({ options }) => ({ messageIds: feishuList(options, 'message-id') }),
	}),
	feishuCommand('getMessage', {
		group: 'message',
		name: 'get',
		argument: 'message-id',
		description: 'Get a message',
		examples: [{ command: 'woctl feishu message get om_xxx' }],
		table: feishuCliTable('messages'),
		input: ({ args }) => ({ messageId: messageId(args) }),
	}),
	feishuCommand('listMessageReader', {
		pagination: {},
		group: 'message',
		name: 'readers',
		argument: 'message-id',
		description: 'List readers of a message sent by the selected bot or user',
		examples: [{ command: 'woctl feishu message readers om_xxx --user-id-type open_id --page-size 20' }],
		options: [feishuOptions.userIdType, ...feishuOptions.page(100)],
		table: feishuCliTable('readers'),
		input: ({ args, options }) => ({
			messageId: messageId(args),
			userIdType: feishuUserIdType(options),
			...feishuPageInput(options, 100),
		}),
	}),
	feishuCommand('listMessageReaction', {
		pagination: {},
		group: 'message',
		name: 'reactions',
		argument: 'message-id',
		description: 'List reactions to a message as bot or user',
		examples: [{ command: 'woctl feishu message reactions om_xxx --page-size 20' }],
		options: feishuOptions.page(50),
		table: feishuCliTable('reaction'),
		input: ({ args, options }) => ({ messageId: messageId(args), ...feishuPageInput(options, 50) }),
	}),
	feishuCommand('forwardMessage', {
		group: 'message',
		name: 'forward',
		argument: 'message-id',
		description: 'Forward the original message to a chat as bot or user',
		examples: [{ command: 'woctl feishu message forward om_xxx --to oc_xxx --yes' }],
		options: [
			{ name: 'to', description: 'Destination chat id' },
			{ name: 'uuid', description: 'Forward deduplication key, at most 50 characters' },
		],
		table: feishuCliTable('message'),
		input: ({ args, options, serviceConfig }) => ({
			messageId: messageId(args),
			chatId: feishuRefOption({ options, serviceConfig }, 'to', ['chat']),
			uuid: serviceCliString(options, 'uuid'),
		}),
	}),
];

/** Managing messages: recall, reactions, pins, urgent notices and attachments. */
export const feishuMessageManageCommands = [
	feishuCommand('deleteMessage', {
		group: 'message',
		name: 'delete',
		argument: 'message-id',
		description: 'Recall (delete) a message',
		examples: [{ command: 'woctl feishu message delete om_xxx --yes --confirm-high-risk' }],
		input: ({ args }) => ({ messageId: messageId(args) }),
	}),
	feishuCommand('addMessageReaction', {
		group: 'message',
		name: 'react',
		argument: 'message-id',
		description: 'Add an emoji reaction',
		examples: [{ command: 'woctl feishu message react om_xxx --emoji THUMBSUP --yes' }],
		options: [{ name: 'emoji', description: 'Feishu emoji_type, such as THUMBSUP' }],
		table: feishuCliTable('reaction'),
		input: ({ args, options }) => ({ messageId: messageId(args), emojiType: feishuRequired(options, 'emoji') }),
	}),
	feishuCommand('deleteMessageReaction', {
		group: 'message',
		name: 'unreact',
		argument: 'message-id',
		description: 'Remove a reaction added by the caller',
		examples: [{ command: 'woctl feishu message unreact om_xxx --reaction REACTION_ID --yes' }],
		options: [{ name: 'reaction', description: 'Reaction id' }],
		table: feishuCliTable('reaction'),
		input: ({ args, options }) => ({ messageId: messageId(args), reactionId: feishuRequired(options, 'reaction') }),
	}),
	feishuCommand('listPins', {
		pagination: {},
		group: 'message',
		name: 'pins',
		argument: 'chat-id',
		description: 'List pinned messages in a chat',
		examples: [{ command: 'woctl feishu message pins oc_xxx --page-size 20' }],
		options: [
			{ name: 'start-time', description: 'Earliest pin time in milliseconds' },
			{ name: 'end-time', description: 'Latest pin time in milliseconds' },
			...feishuOptions.page(50),
		],
		table: feishuCliTable('pins'),
		input: ({ args, options, serviceConfig }) => ({
			chatId: feishuRefArg({ args, serviceConfig }, 0, 'Chat id', ['chat']),
			startTime: serviceCliString(options, 'start-time'),
			endTime: serviceCliString(options, 'end-time'),
			...feishuPageInput(options, 50),
		}),
	}),
	feishuCommand('pinMessage', {
		group: 'message',
		name: 'pin',
		argument: 'message-id',
		description: 'Pin a message in its chat',
		examples: [{ command: 'woctl feishu message pin om_xxx --yes' }],
		input: ({ args }) => ({ messageId: messageId(args) }),
	}),
	feishuCommand('unpinMessage', {
		group: 'message',
		name: 'unpin',
		argument: 'message-id',
		description: 'Remove a message pin',
		examples: [{ command: 'woctl feishu message unpin om_xxx --yes --confirm-high-risk' }],
		input: ({ args }) => ({ messageId: messageId(args) }),
	}),
	feishuCommand('sendUrgentApp', {
		group: 'message',
		name: 'urgent',
		argument: 'message-id',
		description: 'Send an in-app urgent notice for a bot message to the listed users',
		examples: [{ command: 'woctl feishu message urgent om_xxx --user ou_a --user ou_b --yes' }],
		options: [
			{ name: 'user', description: 'Recipient user ID; repeat for each user', repeatable: true },
			feishuOptions.userIdType,
		],
		input: ({ args, options }) => ({
			messageId: messageId(args),
			userIds: feishuList(options, 'user'),
			userIdType: feishuUserIdType(options),
		}),
	}),
	feishuCommand(['uploadImage', 'uploadFile'], {
		group: 'file',
		name: 'upload',
		description: 'Upload an image (10 MiB) or file (30 MiB) for messages as bot or user',
		examples: [
			{ command: 'woctl feishu file upload --type image --file ./diagram.png --yes' },
			{ command: 'woctl feishu file upload --type pdf --base64 @report.b64 --name report.pdf --yes' },
		],
		options: [
			{ name: 'type', description: `Upload type: ${FILE_TYPES.join(', ')}` },
			{ name: 'file', description: 'Local file path, @file or - for stdin; needs host binary input' },
			{ name: 'base64', description: 'Base64 content, @file or - for stdin' },
			{ name: 'name', description: 'File name sent to Feishu; defaults to the --file base name' },
			{ name: 'duration', description: 'Media duration in milliseconds for opus or mp4' },
		],
		// The image and file endpoints differ in identity support; the gate checks the one this call uses.
		select: ({ options }) => (uploadType(options) === 'image' ? 'uploadImage' : 'uploadFile'),
		async input(context, tool) {
			const { options } = context;
			const type = uploadType(options);
			const source = feishuOneOf(options, ['file', 'base64']);
			const isImage = tool === 'uploadImage';
			const duration = feishuInteger(options, 'duration', 0, 24 * 3600 * 1000);
			if (duration !== undefined && type !== 'opus' && type !== 'mp4')
				throw new ServiceCliInputError('--duration applies to opus or mp4');
			const file = source.name === 'file' ? feishuFileSource(source.value) : undefined;
			const name = serviceCliString(options, 'name') ?? (file ? feishuBaseName(file) : undefined);
			if (!isImage && !name) throw new ServiceCliInputError('--name is required for this upload');
			if (file !== undefined && !context.readBytes)
				throw new ServiceCliInputError('Host does not support binary file input; use --base64');
			const limit = isImage ? s.FEISHU_MAX_IMAGE_BYTES : s.FEISHU_MAX_FILE_BYTES;
			// Every check above is pure; only now is the input read.
			const bytes =
				file !== undefined
					? await context.readBytes!(file, { label: 'Feishu upload', maxBytes: limit })
					: feishuDecodeBase64Argument(
							await context.readText(source.value, {
								label: 'Feishu upload Base64',
								maxBytes: feishuBase64TextLimit(limit),
							}),
							limit,
						);
			if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0)
				throw new ServiceCliInputError('Upload must not be empty');
			if (bytes.byteLength > limit) throw new ServiceCliInputError(`Upload exceeds ${limit / MIB} MiB`);
			if (type === 'image') return { image: bytes, filename: name };
			return { file: bytes, fileType: type, fileName: name!, duration };
		},
	}),
	feishuCommand('downloadMessageResource', {
		group: 'file',
		name: 'download',
		output: 'fixed',
		arguments: '<message-id> <file-key>',
		description: 'Download a message image or file to --out, or return Base64 with --json',
		examples: [
			{ command: 'woctl feishu file download om_xxx file_xxx --type file --out ./report.pdf' },
			{ command: 'woctl feishu file download om_xxx img_xxx --type image --json' },
		],
		options: [{ name: 'type', description: 'Resource type: image or file' }, ...feishuDownloadOptions],
		requires: [{ when: ['out'], ports: ['writeBytes'], writePolicies: ['refuse'] }],
		table: feishuCliTable('resource'),
		input(context) {
			feishuDownloadTarget(context);
			const { args, options } = context;
			return {
				messageId: messageId(args),
				fileKey: feishuArg(args, 1, 'File key'),
				type: feishuChoice(options, 'type', { image: 'image', file: 'file' } as const) ?? 'file',
				maxBytes: feishuInteger(options, 'max-bytes', 1, s.FEISHU_MAX_RESOURCE_BYTES),
			};
		},
		run(context) {
			const out = feishuDownloadTarget(context);
			return async (client, input, { signal }) => {
				const { data, contentType, filename } = await client.downloadMessageResource(input, { signal });
				const metadata = {
					messageId: input.messageId,
					fileKey: input.fileKey,
					byteLength: data.byteLength,
					contentType,
					filename,
				};
				if (out === undefined) return { ...metadata, contentBase64: encodeFeishuBase64(data) };
				signal?.throwIfAborted();
				await context.writeBytes!(out, data, { existing: 'refuse', signal });
				return { ...metadata, path: out };
			};
		},
	}),
];
