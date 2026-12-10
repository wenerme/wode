import { isFeishuReceiveId } from '@wener/client/feishu/server';
import { z } from 'zod';
import {
	base64,
	base64Length,
	bytes,
	cloudToken,
	contentType,
	downloadName,
	dryRun,
	FEISHU_MAX_FILE_BYTES,
	FEISHU_MAX_IMAGE_BYTES,
	FEISHU_MAX_RESOURCE_BYTES,
	FeishuFileKeySchema,
	FeishuImageKeySchema,
	FeishuUserIdTypeSchema,
	fileName,
	id,
	optionalDynamicValue,
	pageOf,
	pageSize,
	pageToken,
	realUpload,
	unixSeconds,
	uploadPreview,
} from './common';

/** Message bodies, cards, sender identifiers and future API fields remain extensible. */
export const FeishuMessageSchema = z.looseObject({
	message_id: z.string().optional(),
	root_id: z.string().optional(),
	parent_id: z.string().optional(),
	thread_id: z.string().optional(),
	msg_type: z.string().optional(),
	create_time: z.string().optional(),
	update_time: z.string().optional(),
	deleted: z.boolean().optional(),
	updated: z.boolean().optional(),
	chat_id: z.string().optional(),
	body: optionalDynamicValue,
	sender: optionalDynamicValue,
	mentions: z.array(z.unknown()).optional(),
});
export const FeishuReactionSchema = z.looseObject({
	reaction_id: z.string().optional(),
	operator: optionalDynamicValue,
	action_time: z.string().optional(),
	reaction_type: z.looseObject({ emoji_type: z.string().optional() }).optional(),
});

const messageListOptions = {
	startTime: unixSeconds.optional(),
	endTime: unixSeconds.optional(),
	sortType: z.enum(['ByCreateTimeAsc', 'ByCreateTimeDesc']).optional(),
	pageSize: pageSize(50),
	pageToken,
};
export const FeishuListMessageInputSchema = z.union([
	z.strictObject({ ...messageListOptions, chatId: id }),
	z.strictObject({ ...messageListOptions, threadId: id }),
]);
export const FeishuListMessageOutputSchema = pageOf(FeishuMessageSchema);

export const FeishuGetMessageInputSchema = z.strictObject({ messageId: id });
const isoTime = z.iso.datetime({ offset: true });
const senderType = z.enum(['user', 'bot']);
/**
 * Search filters as lark-cli `+messages-search`: chats, senders (`senderIds`, open_id) and sender kinds, chat kind,
 * messages that mention the caller (`isAtMe`) or given users (`atChatterIds`, which also matches @all), an attachment
 * kind and a time range. The query may be left empty when a filter narrows the search.
 */
export const FeishuSearchMessagesInputSchema = z
	.strictObject({
		query: z.string().max(512).default(''),
		chatIds: z.array(id).min(1).max(50).optional(),
		senderIds: z.array(id).min(1).max(50).optional(),
		senderType: senderType.optional(),
		excludeSenderType: senderType.optional(),
		chatType: z.enum(['group', 'p2p']).optional(),
		isAtMe: z.boolean().optional(),
		atChatterIds: z.array(id).min(1).max(50).optional(),
		attachmentType: z.enum(['file', 'image', 'video', 'link']).optional(),
		startTime: isoTime.optional(),
		endTime: isoTime.optional(),
		pageSize: pageSize(50),
		pageToken,
	})
	.refine(
		(value) => !value.startTime || !value.endTime || Date.parse(value.startTime) <= Date.parse(value.endTime),
		'Invalid time range',
	)
	.refine(
		(value) => !value.senderType || value.senderType !== value.excludeSenderType,
		'senderType and excludeSenderType must differ',
	)
	.refine(
		({ query, pageSize: _size, pageToken: _token, ...filters }) =>
			Boolean(query.trim()) || Object.values(filters).some((value) => value !== undefined && value !== false),
		'Provide a query or a filter',
	);
export const FeishuMgetMessagesInputSchema = z.strictObject({ messageIds: z.array(id).min(1).max(50) });
export const FeishuMgetMessagesOutputSchema = z.looseObject({
	items: z.array(z.record(z.string(), z.unknown())).max(50),
});
export const FeishuSearchMessagesOutputSchema = FeishuMgetMessagesOutputSchema.extend({
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
	hasMore: z.boolean().optional(),
	pageToken,
});
/** Merge-forwarded messages return their child messages as additional items. */
export const FeishuGetMessageOutputSchema = z.strictObject({ items: z.array(FeishuMessageSchema) });

export const FeishuListMessageReaderInputSchema = z.strictObject({
	messageId: id,
	userIdType: FeishuUserIdTypeSchema.optional(),
	pageSize: pageSize(100),
	pageToken,
});
export const FeishuListMessageReaderOutputSchema = pageOf(
	z.looseObject({
		user_id: z.string().optional(),
		user_id_type: z.string().optional(),
		timestamp: z.string().optional(),
	}),
);

/** Reactions of up to 20 messages per request (Feishu's limit), optionally of one emoji type only. */
export const FeishuBatchGetMessageReactionsInputSchema = z.strictObject({
	messageIds: z.array(id).min(1).max(20),
	reactionType: z
		.string()
		.regex(/^[A-Za-z0-9_]{1,64}$/u)
		.optional(),
	/** Reaction entries per message, default 10 (Feishu's default). */
	pageSizePerMessage: z.number().int().min(1).max(100).optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
const reactionCount = z.looseObject({
	message_id: z.string().optional(),
	reaction_count: z
		.array(z.looseObject({ reaction_type: z.string().optional(), count: z.union([z.string(), z.number()]).optional() }))
		.optional(),
});
const reactionDetail = z.looseObject({
	message_id: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
	message_reaction_items: z
		.array(
			z.looseObject({
				reaction_id: z.string().optional(),
				emoji_type: z.string().optional(),
				action_time: z.union([z.string(), z.number()]).optional(),
				operator: optionalDynamicValue,
			}),
		)
		.optional(),
});
export const FeishuBatchGetMessageReactionsOutputSchema = z.looseObject({
	success_msg_reaction_counts: z.array(reactionCount).optional(),
	success_msg_reaction_details: z.array(reactionDetail).optional(),
	fail_msg_reaction_details: z
		.array(z.looseObject({ message_id: z.string().optional(), fail_reason: z.string().optional() }))
		.optional(),
});

/** Whether the calling user has read each of up to 50 messages. */
export const FeishuGetMessageReadStatusInputSchema = z.strictObject({ messageIds: z.array(id).min(1).max(50) });
export const FeishuGetMessageReadStatusOutputSchema = z.looseObject({
	items: z.array(z.looseObject({ message_id: z.string().optional(), is_read: z.boolean().optional() })).optional(),
	invalid_message_ids: z.array(z.unknown()).optional(),
});

export const FeishuListMessageReactionInputSchema = z.strictObject({
	messageId: id,
	pageSize: pageSize(50),
	pageToken,
});
export const FeishuListMessageReactionOutputSchema = pageOf(FeishuReactionSchema);

export const FeishuForwardMessageInputSchema = z.strictObject({
	dryRun,
	messageId: id,
	chatId: id,
	uuid: z.string().min(1).max(50).optional(),
});
export const FeishuForwardMessageOutputSchema = FeishuMessageSchema;

/** Message types `im/v1/messages` and its reply endpoint accept (as in lark-cli `+messages-send`). */
export const FeishuMessageTypeSchema = z.enum([
	'text',
	'post',
	'image',
	'file',
	'audio',
	'media',
	'interactive',
	'share_chat',
	'share_user',
]);
/** A message body: a JSON object serialized as a string, exactly as the API expects it. */
export const FeishuMessageContentSchema = z
	.string()
	.min(2)
	.max(150_000)
	.refine(isJsonObjectText, 'content must be a JSON object');
const idempotencyKey = z.string().min(1).max(50);

/** Reply with any message type: the CLI builds `content` for text, Markdown and media. */
export const FeishuReplyMessageInputSchema = z.strictObject({
	dryRun,
	messageId: id,
	msgType: FeishuMessageTypeSchema,
	content: FeishuMessageContentSchema,
	replyInThread: z.boolean().optional(),
	uuid: idempotencyKey.optional(),
});
export const FeishuReplyMessageOutputSchema = FeishuMessageSchema;

export const FeishuDeleteMessageInputSchema = z.strictObject({ messageId: id, dryRun });
export const FeishuDeleteMessageOutputSchema = z.strictObject({ messageId: z.string(), deleted: z.literal(true) });

export const FeishuAddMessageReactionInputSchema = z.strictObject({
	dryRun,
	messageId: id,
	emojiType: z.string().regex(/^[A-Za-z0-9_]{1,64}$/u),
});
export const FeishuDeleteMessageReactionInputSchema = z.strictObject({ messageId: id, reactionId: id, dryRun });
export const FeishuMessageReactionOutputSchema = FeishuReactionSchema;

export const FeishuImageTypeSchema = z.enum(['message', 'avatar']);
export const FeishuFileTypeSchema = z.enum(['opus', 'mp4', 'pdf', 'doc', 'xls', 'ppt', 'stream']);

const imageMeta = { imageType: FeishuImageTypeSchema.optional(), filename: fileName.optional() };
const fileMeta = {
	fileType: FeishuFileTypeSchema,
	fileName,
	/** Media duration in milliseconds for opus/mp4. */
	duration: z
		.number()
		.int()
		.min(0)
		.max(24 * 3600 * 1000)
		.optional(),
};

/**
 * Native (in-process) upload inputs carry bytes; a dry run carries only `byteLength`. Never exported as
 * JSON Schema.
 */
export const FeishuUploadImageInputSchema = z.union([
	z.strictObject({ ...realUpload, image: bytes(FEISHU_MAX_IMAGE_BYTES), ...imageMeta }),
	z.strictObject({ ...uploadPreview(FEISHU_MAX_IMAGE_BYTES), ...imageMeta }),
]);
export const FeishuUploadFileInputSchema = z.union([
	z.strictObject({ ...realUpload, file: bytes(FEISHU_MAX_FILE_BYTES), ...fileMeta }),
	z.strictObject({ ...uploadPreview(FEISHU_MAX_FILE_BYTES), ...fileMeta }),
]);
export const FeishuUploadImageOutputSchema = z.strictObject({ imageKey: FeishuImageKeySchema });
export const FeishuUploadFileOutputSchema = z.strictObject({ fileKey: FeishuFileKeySchema });

/** Bounded Base64 projections used only when crossing a service transport; a preview has no content field. */
export const FeishuUploadImageWireInputSchema = z.union([
	z
		.strictObject({
			...realUpload,
			imageBase64: base64(FEISHU_MAX_IMAGE_BYTES),
			byteLength: z.number().int().min(1).max(FEISHU_MAX_IMAGE_BYTES),
			...imageMeta,
		})
		.superRefine((value, context) => base64Length('imageBase64', value.byteLength, value.imageBase64, context)),
	z.strictObject({ ...uploadPreview(FEISHU_MAX_IMAGE_BYTES), ...imageMeta }),
]);
export const FeishuUploadFileWireInputSchema = z.union([
	z
		.strictObject({
			...realUpload,
			fileBase64: base64(FEISHU_MAX_FILE_BYTES),
			byteLength: z.number().int().min(1).max(FEISHU_MAX_FILE_BYTES),
			...fileMeta,
		})
		.superRefine((value, context) => base64Length('fileBase64', value.byteLength, value.fileBase64, context)),
	z.strictObject({ ...uploadPreview(FEISHU_MAX_FILE_BYTES), ...fileMeta }),
]);

export const FeishuDownloadMessageResourceInputSchema = z.strictObject({
	messageId: id,
	fileKey: id,
	type: z.enum(['image', 'file']),
	maxBytes: z.number().int().min(1).max(FEISHU_MAX_RESOURCE_BYTES).optional(),
});
export const FeishuDownloadMessageResourceOutputSchema = z.strictObject({
	data: bytes(FEISHU_MAX_RESOURCE_BYTES),
	contentType,
	filename: downloadName,
});
export const FeishuDownloadMessageResourceWireOutputSchema = z
	.strictObject({
		contentBase64: base64(FEISHU_MAX_RESOURCE_BYTES),
		byteLength: z.number().int().min(1).max(FEISHU_MAX_RESOURCE_BYTES),
		contentType,
		filename: downloadName,
	})
	.superRefine((value, context) => base64Length('contentBase64', value.byteLength, value.contentBase64, context));

export type FeishuUploadImageWireInput = z.infer<typeof FeishuUploadImageWireInputSchema>;
export type FeishuUploadFileWireInput = z.infer<typeof FeishuUploadFileWireInputSchema>;
export type FeishuDownloadMessageResourceWireOutput = z.infer<typeof FeishuDownloadMessageResourceWireOutputSchema>;

/** Only text and post messages can be edited, and only by the bot that sent them. */
export const FeishuEditMessageInputSchema = z.strictObject({
	dryRun,
	messageId: cloudToken,
	msgType: z.enum(['text', 'post']),
	content: FeishuMessageContentSchema,
});
export const FeishuEditMessageOutputSchema = z.looseObject({});

/** An interactive card's new content: the card JSON object, serialized. */
export const FeishuUpdateMessageCardInputSchema = z.strictObject({
	dryRun,
	messageId: cloudToken,
	content: FeishuMessageContentSchema,
});
export const FeishuUpdateMessageCardOutputSchema = z.looseObject({});

export const FeishuListPinsInputSchema = z.strictObject({
	chatId: id,
	startTime: z
		.string()
		.regex(/^\d{1,16}$/u)
		.optional(),
	endTime: z
		.string()
		.regex(/^\d{1,16}$/u)
		.optional(),
	pageSize: pageSize(50),
	pageToken,
});
const pin = z.looseObject({
	message_id: z.string().optional(),
	chat_id: z.string().optional(),
	create_time: z.string().optional(),
});
export const FeishuListPinsOutputSchema = pageOf(pin);
export const FeishuPinMessageInputSchema = z.strictObject({ messageId: id, dryRun });
export const FeishuPinMessageOutputSchema = z.looseObject({ pin: pin.optional() });
export const FeishuUnpinMessageInputSchema = z.strictObject({ messageId: id, dryRun });
export const FeishuUnpinMessageOutputSchema = z.looseObject({});
export const FeishuSendUrgentAppInputSchema = z.strictObject({
	dryRun,
	messageId: id,
	userIds: z.array(id).min(1).max(200),
	userIdType: FeishuUserIdTypeSchema.default('open_id'),
});
export const FeishuSendUrgentAppOutputSchema = z.looseObject({ invalid_user_id_list: z.array(z.unknown()).optional() });

export const FeishuReceiveIdTypeSchema = z.enum(['open_id', 'union_id', 'user_id', 'email', 'chat_id']);
/** Send any message type to one receiver; the receiver is checked against its declared kind. */
export const FeishuSendMessageInputSchema = z
	.strictObject({
		dryRun,
		receiveIdType: FeishuReceiveIdTypeSchema,
		receiveId: z.string().min(1).max(320),
		msgType: FeishuMessageTypeSchema,
		content: FeishuMessageContentSchema,
		uuid: idempotencyKey.optional(),
	})
	.refine(
		(value) =>
			isFeishuReceiveId(value.receiveIdType as z.output<typeof FeishuReceiveIdTypeSchema>, value.receiveId as string),
		{ message: 'receiveId does not match receiveIdType', path: ['receiveId'] },
	);
export const FeishuSendMessageOutputSchema = z.looseObject({
	code: z.number(),
	msg: z.string().optional(),
	data: FeishuMessageSchema.optional(),
});

/** Connection parameters belong to service configuration, never to tool inputs. */
export const FeishuSendWebhookInputSchema = z.strictObject({
	dryRun,
	text: z.string().min(1).max(10_000).optional(),
	markdown: z.string().min(1).max(10_000).optional(),
});
/** Feishu returns code/msg; legacy StatusCode/StatusMessage may coexist. */
export const FeishuSendWebhookOutputSchema = z.looseObject({
	code: z.number(),
	msg: z.string().optional(),
	StatusCode: z.number().optional(),
	StatusMessage: z.string().optional(),
	data: z.record(z.string(), z.unknown()).optional(),
});

function isJsonObjectText(value: string): boolean {
	try {
		const parsed: unknown = JSON.parse(value);
		return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
	} catch {
		return false;
	}
}
