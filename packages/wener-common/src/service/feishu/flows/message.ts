import type { FeishuReceiveIdType } from '@wener/client/feishu/server';
import {
	type FeishuUploadFileType,
	feishuDetectFileType,
	feishuMarkdownPost,
	feishuNormalizeMentions,
} from '../content';
import type { FeishuServiceOutputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { FeishuFileKeySchema, FeishuImageKeySchema } from '../schema';
import { type FeishuFlowOptions, feishuAsRecord } from './bind';
import { feishuIsOggOpus, feishuMediaDuration, feishuPostAttachments } from './message-media';
import { type FeishuFlowPreview, type FeishuStep, feishuRunPlan, feishuStep } from './plan';
import { FeishuFlowError, FeishuFlowInputError } from './report';

/**
 * Sending a message, as lark-cli `+messages-send`/`+messages-reply` do: text is wrapped as `{"text"}` and Markdown
 * becomes a `post` with a single `md` element after the same style pass (mentions normalized in both); a post may carry
 * an attachment zone of uploaded file keys. An image, a file, a video and its cover, or an Opus audio given as bytes is
 * uploaded first, then sent by its key, all as one caller.
 */

export const FEISHU_MESSAGE_TYPES = [
	'text',
	'post',
	'image',
	'file',
	'audio',
	'media',
	'interactive',
	'share_chat',
	'share_user',
] as const;
export type FeishuMessageType = (typeof FEISHU_MESSAGE_TYPES)[number];

/** A file to upload before it is sent: its bytes, the name sent with it, and its upload type (from the name). */
export interface FeishuMessageFile {
	bytes: Uint8Array;
	name: string;
	type?: FeishuUploadFileType;
	/** Milliseconds, for an opus or mp4 file; a video or an audio without it is measured from its bytes. */
	duration?: number;
}

/** An image to upload before it is sent. */
export interface FeishuMessageImage {
	bytes: Uint8Array;
	name?: string;
}

/**
 * What a message holds: text, Markdown, raw content of a type, an image, a file, a video with its cover image, or an
 * Opus audio, each media either by an uploaded key (`img_…`, `file_…`) or as bytes to upload first. Markdown and a raw
 * `post` may carry `attachments` (uploaded file or folder keys) as the post's attachment zone (`[]` clears it in an
 * edit); attachments alone make a post with an empty body.
 */
export type FeishuMessageContent =
	| { text: string }
	| { markdown: string; attachments?: readonly string[] }
	| { msgType: FeishuMessageType; content: string; attachments?: readonly string[] }
	| { attachments: readonly string[] }
	| { image: string | FeishuMessageImage }
	| { file: string | FeishuMessageFile }
	| { video: string | FeishuMessageFile; cover: string | FeishuMessageImage }
	| { audio: string | FeishuMessageFile };

/** A message body ready to send. */
export interface FeishuMessageBody {
	msgType: FeishuMessageType;
	content: string;
}

const body = (msgType: FeishuMessageType, content: string): FeishuMessageBody => ({ msgType, content });
const fieldOf = (output: unknown, field: 'imageKey' | 'fileKey') => feishuAsRecord(output)[field];

/** The upload of an image given as bytes; it hands on `image_key`. */
const uploadImageStep = (image: FeishuMessageImage) =>
	feishuStep({
		tool: 'uploadImage',
		input: () => ({ image: image.bytes, ...(image.name ? { filename: image.name } : {}) }),
		produces: { name: 'image_key', format: FeishuImageKeySchema, read: (output) => fieldOf(output, 'imageKey') },
	});

/**
 * The upload of a file given as bytes; it hands on `file_key`. A video or an audio (`media`) is uploaded as mp4 or
 * opus and, without a duration, measured from its bytes.
 */
const uploadFileStep = (file: FeishuMessageFile, media?: 'mp4' | 'opus') =>
	feishuStep({
		tool: 'uploadFile',
		// Checked right before the real upload, never in a preview: a voice message must be Opus (an `.ogg` may hold
		// Vorbis), and a video's duration must be readable unless it is given.
		...(media
			? {
					check: async () => {
						if (media === 'opus' && !feishuIsOggOpus(file.bytes))
							throw new FeishuFlowInputError(
								'A voice message needs Opus audio (Ogg Opus); this file is not Opus-encoded. Convert it first (ffmpeg -i in -acodec libopus out.opus) or send it as a file',
							);
						if (media === 'mp4' && file.duration === undefined && feishuMediaDuration(file.bytes, 'mp4') === undefined)
							throw new FeishuFlowInputError(
								'Cannot read the video duration; send an mp4 video, or give its duration in milliseconds',
							);
					},
				}
			: {}),
		input: () => {
			const fileType = media ?? file.type ?? feishuDetectFileType(file.name);
			const duration = file.duration ?? (media ? feishuMediaDuration(file.bytes, media) : undefined);
			return { file: file.bytes, fileType, fileName: file.name, ...(duration !== undefined ? { duration } : {}) };
		},
		produces: { name: 'file_key', format: FeishuFileKeySchema, read: (output) => fieldOf(output, 'fileKey') },
	});

/**
 * A post body with its attachment zone set to `attachments` (`[]` clears it, for an edit), or the content as is when
 * no attachments are given.
 */
function postBody(msgType: FeishuMessageType, content: string | undefined, attachments?: readonly string[]) {
	if (attachments === undefined) return body(msgType, content!);
	if (msgType !== 'post') throw new FeishuFlowInputError('Attachments go on a post message');
	return body('post', feishuPostAttachments(content, attachments));
}

/**
 * The steps that send `content`: an upload for each media given as bytes, then `finish`, which receives the message
 * body (built from the uploaded keys, by name, when there were uploads). Mentions are normalized in text and Markdown
 * before they are encoded; raw content is sent as written.
 */
export function feishuMessageSteps(
	content: FeishuMessageContent,
	finish: (message: FeishuMessageBody) => FeishuStep,
): FeishuStep[] {
	if ('text' in content) return [finish(body('text', JSON.stringify({ text: feishuNormalizeMentions(content.text) })))];
	if ('markdown' in content)
		return [
			finish(postBody('post', feishuMarkdownPost(feishuNormalizeMentions(content.markdown)), content.attachments)),
		];
	if ('msgType' in content) return [finish(postBody(content.msgType, content.content, content.attachments))];
	// Each media is a key, or bytes uploaded first; the message reads the uploaded keys by name.
	type Media = { key: 'image_key' | 'file_key'; source: string | FeishuMessageImage | FeishuMessageFile };
	let media: Media[];
	let build: (keys: Readonly<Record<string, string>>) => FeishuMessageBody;
	let upload: (item: Media) => FeishuStep;
	if ('image' in content) {
		media = [{ key: 'image_key', source: content.image }];
		build = (keys) => body('image', JSON.stringify({ image_key: keys.image_key }));
		upload = (item) => uploadImageStep(item.source as FeishuMessageImage);
	} else if ('file' in content) {
		media = [{ key: 'file_key', source: content.file }];
		build = (keys) => body('file', JSON.stringify({ file_key: keys.file_key }));
		upload = (item) => uploadFileStep(item.source as FeishuMessageFile);
	} else if ('video' in content) {
		media = [
			{ key: 'file_key', source: content.video },
			{ key: 'image_key', source: content.cover },
		];
		build = (keys) => body('media', JSON.stringify({ file_key: keys.file_key, image_key: keys.image_key }));
		upload = (item) =>
			item.key === 'file_key'
				? uploadFileStep(item.source as FeishuMessageFile, 'mp4')
				: uploadImageStep(item.source as FeishuMessageImage);
	} else if ('audio' in content) {
		media = [{ key: 'file_key', source: content.audio }];
		build = (keys) => body('audio', JSON.stringify({ file_key: keys.file_key }));
		upload = (item) => uploadFileStep(item.source as FeishuMessageFile, 'opus');
	} else return [finish(postBody('post', undefined, content.attachments))];
	const given = Object.fromEntries(
		media.flatMap((item) => (typeof item.source === 'string' ? [[item.key, item.source]] : [])),
	);
	const uploads = media.filter((item) => typeof item.source !== 'string');
	if (!uploads.length) return [finish(build(given))];
	const uses = uploads.map((item) => item.key);
	const send = finish(build({ ...given, ...Object.fromEntries(uses.map((key) => [key, ''])) }));
	return [
		...uploads.map(upload),
		{ tool: send.tool, uses, input: (values) => finish(build({ ...given, ...values })).input(values) },
	];
}

/** Where a message goes: a chat, a user by ID kind, an email, or a reply to a message (in its thread). */
export type FeishuMessageTarget =
	| { chatId: string }
	| { userId: string; idType?: 'open_id' | 'union_id' | 'user_id' }
	| { email: string }
	| { replyTo: string; inThread?: boolean };

export interface FeishuSendMessageInput {
	target: FeishuMessageTarget;
	content: FeishuMessageContent;
	/** Idempotency key, at most 50 characters. */
	uuid?: string;
}

export interface FeishuSendMessageResult {
	/** The send (or reply) answer. */
	message: FeishuSendMessageOutput;
	/** The keys of what was uploaded before the send (a video and its cover give both). */
	uploaded?: { imageKey?: string; fileKey?: string };
}

const SEND_TOOLS = ['uploadImage', 'uploadFile', 'sendMessage', 'replyMessage'] as const;

function receiver(target: Exclude<FeishuMessageTarget, { replyTo: string }>): {
	receiveIdType: FeishuReceiveIdType;
	receiveId: string;
} {
	if ('chatId' in target) return { receiveIdType: 'chat_id', receiveId: target.chatId };
	if ('email' in target) return { receiveIdType: 'email', receiveId: target.email };
	return { receiveIdType: target.idType ?? 'open_id', receiveId: target.userId };
}

/** What the confirmed upload steps produced, as the result names it. */
function uploadedOf(steps: readonly { produced?: Readonly<Record<string, string>> }[] | undefined) {
	const values: Record<string, string> = Object.assign({}, ...(steps ?? []).map((step) => step.produced ?? {}));
	const uploaded = {
		...(values.image_key ? { imageKey: values.image_key } : {}),
		...(values.file_key ? { fileKey: values.file_key } : {}),
	};
	return Object.keys(uploaded).length ? uploaded : undefined;
}

/**
 * Send or reply with any content, uploading media given as bytes first; every call is bound to one caller. When an
 * upload succeeded and a later step did not, the {@link FeishuFlowError} report names the uploaded keys in
 * `detail.uploaded`, so a retry can send them by key instead of uploading again. A dry run previews every request.
 */
export async function feishuSendMessage(
	service: IFeishuService,
	input: FeishuSendMessageInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuSendMessageResult | FeishuFlowPreview> {
	const { target, content, uuid } = input;
	const steps = feishuMessageSteps(content, (message) =>
		'replyTo' in target
			? feishuStep({
					tool: 'replyMessage',
					input: () => ({
						messageId: target.replyTo,
						...message,
						...(target.inThread ? { replyInThread: true } : {}),
						...(uuid ? { uuid } : {}),
					}),
				})
			: feishuStep({
					tool: 'sendMessage',
					input: () => ({ ...receiver(target), ...message, ...(uuid ? { uuid } : {}) }),
				}),
	);
	let output: unknown;
	try {
		output = await feishuRunPlan(service, 'message send', steps, SEND_TOOLS, options);
	} catch (error) {
		if (!(error instanceof FeishuFlowError)) throw error;
		const uploaded = uploadedOf(error.report.steps.filter((step) => step.outcome === 'done'));
		if (!uploaded) throw error;
		throw new FeishuFlowError(
			error.code,
			error.message,
			{ ...error.report, detail: { ...error.report.detail, uploaded } },
			error.detail,
		);
	}
	if (options.dryRun) return output as FeishuFlowPreview;
	const { steps: made, ...message } = feishuAsRecord(output) as Record<string, unknown> & {
		steps?: { produced?: Record<string, string> }[];
	};
	const uploaded = uploadedOf(made);
	return {
		message: (made ? message : output) as FeishuSendMessageOutput,
		...(uploaded ? { uploaded } : {}),
	} satisfies FeishuSendMessageResult;
}

export type FeishuSendMessageOutput = FeishuServiceOutputs['sendMessage'] | FeishuServiceOutputs['replyMessage'];
