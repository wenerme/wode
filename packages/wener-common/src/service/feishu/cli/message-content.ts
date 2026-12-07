import { type ServiceCliInputContext, type ServiceCliOptions, serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FEISHU_UPLOAD_FILE_TYPES, feishuDetectFileType, type FeishuUploadFileType } from '../content';
import {
	FEISHU_MESSAGE_TYPES,
	type FeishuMessageBody,
	type FeishuMessageContent,
	type FeishuMessageFile,
	type FeishuMessageImage,
	feishuMessageSteps as feishuFlowMessageSteps,
} from '../flows/message';
import type { FeishuStep } from '../flows/plan';
import { FEISHU_MAX_FILE_BYTES, FEISHU_MAX_IMAGE_BYTES } from '../schema';
import {
	feishuBaseName,
	feishuEnum,
	feishuFileSource,
	feishuInteger,
	feishuList,
	feishuReadLocalFile,
	feishuReadText,
} from './input';

/**
 * Message content options for `message send|reply|edit`, following lark-cli `shortcuts/im` (`+messages-send`,
 * `+messages-reply`, `+messages-edit`): the options pick and read one content source, and the flow layer
 * (`flows/message.ts`) encodes it (text as `{"text"}`, Markdown as a `post` with one `md` element after the same
 * style pass, attachments as the post's `files`) and uploads local media first, then sends it by key.
 */

/** An existing upload key is sent as is; anything else is a local path (`@path` and `-` included). */
const IMAGE_KEY = /^img_[A-Za-z0-9_-]{1,252}$/u;
const FILE_KEY = /^file_[A-Za-z0-9_-]{1,252}$/u;
const MAX_DURATION_MS = 24 * 3600 * 1000;
/** As lark-cli `validateAudioMessageInput`: a voice message takes Opus (`.opus`, or Ogg Opus `.ogg`). */
const OPUS_EXTENSION = /\.(?:opus|ogg)$/iu;

const textOption = { name: 'text', description: 'Plain text, @file or - for stdin' };
const markdownOption = {
	name: 'markdown',
	description: 'Markdown, @file or - for stdin; sent as a post with one md element (lark-cli style pass)',
};
const contentOption = {
	name: 'content',
	description: 'Raw content JSON object, @file or - for stdin; needs --msg-type',
};

/** Content options shared by `message send` and `message reply`. */
export const feishuMessageContentOptions = [
	textOption,
	markdownOption,
	contentOption,
	{ name: 'msg-type', description: `Message type for --content: ${FEISHU_MESSAGE_TYPES.join(', ')}` },
	{
		name: 'image',
		description: 'Image key (img_xxx), or a local image path, @file or - for stdin; uploads first (10 MiB)',
	},
	{ name: 'file', description: 'File key (file_xxx), or a local file path or @file; uploads first (30 MiB)' },
	{
		name: 'file-type',
		description: `Upload type for --file: ${FEISHU_UPLOAD_FILE_TYPES.join(', ')}; inferred from the extension`,
	},
	{
		name: 'video',
		description:
			'Video file key (file_xxx), or a local video path or @file, uploaded as mp4 (30 MiB); needs --video-cover',
	},
	{ name: 'video-cover', description: 'Cover image of --video: image key (img_xxx), or a local image path or @file' },
	{
		name: 'audio',
		description:
			'Voice message: audio file key (file_xxx), or a local Opus file (.opus or Ogg Opus .ogg) or @file; send other audio with --file',
	},
	{
		name: 'duration',
		description:
			'Media duration in milliseconds for an opus or mp4 --file, --video or --audio (read from the file when omitted for --video and --audio)',
	},
	{
		name: 'attachment',
		description:
			'Uploaded file or folder key (file_xxx) for the attachment zone of a post (--markdown, --content with --msg-type post, or alone); repeat for each',
		repeatable: true,
	},
] as const;

/** Content options `message edit` accepts: the edit API takes only text and post messages. */
export const feishuEditContentOptions = [
	textOption,
	markdownOption,
	contentOption,
	{ name: 'msg-type', description: 'Message type for --content: text or post' },
	{
		name: 'attachment',
		description:
			'Uploaded file or folder key (file_xxx) that becomes the post attachment zone, replacing it; repeat for each',
		repeatable: true,
	},
	{
		name: 'clear-attachments',
		description: 'Remove every attachment of the post (with --markdown, --content as post, or alone)',
		type: 'boolean',
	},
] as const;

const SOURCES = ['text', 'markdown', 'content', 'image', 'file', 'video', 'audio'] as const;
type Source = (typeof SOURCES)[number];
type Upload = 'uploadImage' | 'uploadFile';

/** The chosen content flags; pure, so it can pick the operations before the gate. */
export interface FeishuContentChoice {
	/** The content flag, or `undefined` for a post that holds only attachments. */
	source?: Source;
	value: string;
	/** The local cover image of a video. */
	cover?: string;
	/** Uploads before the message: each local image or file, in order. */
	uploads: readonly Upload[];
	/** Attachment keys for the post's attachment zone; `[]` clears it (edit). */
	attachments?: string[];
}

/** Pick exactly one content flag (or attachments alone) and check the flags that go with it, without reading anything. */
export function feishuContentChoice(
	options: ServiceCliOptions,
	sources: readonly Source[] = SOURCES,
): FeishuContentChoice {
	const present = sources.flatMap((source) => {
		const value = serviceCliString(options, source);
		return value === undefined ? [] : [{ source, value }];
	});
	const clear = options['clear-attachments'] === true;
	const attachments =
		options.attachment !== undefined ? feishuList(options, 'attachment') : clear ? ([] as string[]) : undefined;
	if (clear && options.attachment !== undefined)
		throw new ServiceCliInputError('--clear-attachments cannot be combined with --attachment');
	if (present.length > 1 || (present.length === 0 && attachments === undefined)) {
		const flags = sources.map((source) => `--${source}`);
		throw new ServiceCliInputError(`Provide exactly one of ${flags.slice(0, -1).join(', ')} or ${flags.at(-1)}`);
	}
	const { source, value } = present[0] ?? { source: undefined, value: '' };
	if (source && !value.trim()) throw new ServiceCliInputError(`--${source} requires a value`);
	if ((options['msg-type'] !== undefined) !== (source === 'content'))
		throw new ServiceCliInputError(
			source === 'content' ? '--content requires --msg-type' : '--msg-type applies only to --content',
		);
	if (attachments !== undefined) {
		const flag = clear ? '--clear-attachments' : '--attachment';
		if (source !== undefined && source !== 'markdown' && source !== 'content')
			throw new ServiceCliInputError(`${flag} applies to a post: use --markdown, or --content with --msg-type post`);
		if (source === 'content' && options['msg-type'] !== 'post')
			throw new ServiceCliInputError(`${flag} applies to a post; --content needs --msg-type post`);
		if (attachments.some((key) => !FILE_KEY.test(key)))
			throw new ServiceCliInputError('--attachment takes uploaded file or folder keys (file_xxx)');
	}
	const media = source === 'file' || source === 'video' || source === 'audio';
	if (source !== 'file' && options['file-type'] !== undefined)
		throw new ServiceCliInputError('--file-type applies only to --file');
	if (!media && options.duration !== undefined)
		throw new ServiceCliInputError('--duration applies only to --file, --video or --audio');
	if ((source === 'video') !== (serviceCliString(options, 'video-cover') !== undefined))
		throw new ServiceCliInputError(
			source === 'video' ? '--video needs --video-cover' : '--video-cover applies only to --video',
		);
	const choice = { source, value, ...(attachments !== undefined ? { attachments } : {}) };
	if (source === 'image') return { ...choice, uploads: IMAGE_KEY.test(value) ? [] : ['uploadImage'] };
	if (source === 'video') {
		const cover = serviceCliString(options, 'video-cover')!;
		if (!cover.trim()) throw new ServiceCliInputError('--video-cover requires a value');
		const local = localFile('video', value, options);
		// A Feishu video message (media) takes mp4.
		if (local && !/\.mp4$/iu.test(value)) throw new ServiceCliInputError('--video takes an mp4 file (.mp4)');
		if (!local && options.duration !== undefined)
			throw new ServiceCliInputError('--duration applies only to a local --video');
		return {
			...choice,
			cover,
			uploads: [...(local ? ['uploadFile' as const] : []), ...(IMAGE_KEY.test(cover) ? [] : ['uploadImage' as const])],
		};
	}
	if (source === 'audio') {
		const local = localFile('audio', value, options);
		if (local && !OPUS_EXTENSION.test(value.replace(/^@/u, '')))
			throw new ServiceCliInputError(
				'--audio takes Opus audio (.opus or Ogg Opus .ogg); convert it first (ffmpeg -i in.mp3 -acodec libopus -ac 1 -ar 16000 out.opus) or send it with --file',
			);
		if (!local && options.duration !== undefined)
			throw new ServiceCliInputError('--duration applies only to a local --audio');
		return { ...choice, uploads: local ? ['uploadFile'] : [] };
	}
	if (source === 'file') {
		if (!localFile('file', value, options)) {
			if (options['file-type'] !== undefined || options.duration !== undefined)
				throw new ServiceCliInputError('--file-type and --duration apply only to a local --file');
			return { ...choice, uploads: [] };
		}
		const type = fileTypeOf(options, value);
		const duration = feishuInteger(options, 'duration', 0, MAX_DURATION_MS);
		if (duration !== undefined && type !== 'opus' && type !== 'mp4')
			throw new ServiceCliInputError('--duration applies to an opus or mp4 --file');
		return { ...choice, uploads: ['uploadFile'] };
	}
	return { ...choice, uploads: [] };
}

/** Whether a media flag names a local file (not an uploaded key); stdin is refused for files. */
function localFile(flag: 'file' | 'video' | 'audio', value: string, options: ServiceCliOptions): boolean {
	if (FILE_KEY.test(value)) return false;
	if (value === '-') throw new ServiceCliInputError(`--${flag} reads a local path; stdin is not supported`);
	feishuInteger(options, 'duration', 0, MAX_DURATION_MS);
	return true;
}

function fileTypeOf(options: ServiceCliOptions, path: string): FeishuUploadFileType {
	return feishuEnum(options, 'file-type', FEISHU_UPLOAD_FILE_TYPES) ?? feishuDetectFileType(path);
}

async function readContentJson(context: ServiceCliInputContext, value: string): Promise<string> {
	const content = await feishuReadText(context, value, 'Feishu message content', 150_000);
	let parsed: unknown;
	try {
		parsed = JSON.parse(content);
	} catch {
		throw new ServiceCliInputError('--content must contain valid JSON');
	}
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
		throw new ServiceCliInputError('--content must be a JSON object');
	return content;
}

/**
 * Read the chosen content (after the gate) into the flow layer's message content and return its steps: optional
 * uploads, then `finish`, which receives the message body built from the uploaded keys when there are any.
 */
export async function feishuMessageSteps(
	context: ServiceCliInputContext,
	choice: FeishuContentChoice,
	finish: (message: FeishuMessageBody) => FeishuStep,
): Promise<FeishuStep[]> {
	return feishuFlowMessageSteps(await feishuMessageContent(context, choice), finish);
}

/** A local image read (the image limit), or an uploaded key as is. */
async function readImage(
	context: ServiceCliInputContext,
	value: string,
	flag: string,
): Promise<string | FeishuMessageImage> {
	if (IMAGE_KEY.test(value)) return value;
	const file = feishuFileSource(value);
	const bytes = await feishuReadLocalFile(context, file, flag, FEISHU_MAX_IMAGE_BYTES);
	const name = feishuBaseName(file);
	return { bytes, ...(name ? { name } : {}) };
}

/** A local file read (the file limit) with its name and duration, or an uploaded key as is. */
async function readFile(
	context: ServiceCliInputContext,
	value: string,
	flag: string,
	type?: FeishuUploadFileType,
): Promise<string | FeishuMessageFile> {
	if (FILE_KEY.test(value)) return value;
	const file = feishuFileSource(value);
	const bytes = await feishuReadLocalFile(context, file, flag, FEISHU_MAX_FILE_BYTES);
	const duration = feishuInteger(context.options, 'duration', 0, MAX_DURATION_MS);
	return {
		bytes,
		name: feishuBaseName(file) ?? 'file',
		...(type ? { type } : {}),
		...(duration !== undefined ? { duration } : {}),
	};
}

/** The chosen content flags read into message content: text, Markdown, raw JSON, keys, or local bytes to upload. */
async function feishuMessageContent(
	context: ServiceCliInputContext,
	choice: FeishuContentChoice,
): Promise<FeishuMessageContent> {
	const { source, value, attachments } = choice;
	const { options } = context;
	const zone = attachments !== undefined ? { attachments } : {};
	if (source === undefined) return { attachments: attachments ?? [] };
	if (source === 'text') return { text: await feishuReadText(context, value, 'Feishu message text') };
	if (source === 'markdown')
		return { markdown: await feishuReadText(context, value, 'Feishu message Markdown'), ...zone };
	if (source === 'content')
		return {
			msgType: feishuEnum(options, 'msg-type', FEISHU_MESSAGE_TYPES)!,
			content: await readContentJson(context, value),
			...zone,
		};
	if (choice.uploads.length && !context.readBytes)
		throw new ServiceCliInputError('Host does not support binary file input; use an uploaded key');
	// Every check above is pure; only now are local files read (also for a dry run, to check their size).
	if (source === 'image') return { image: await readImage(context, value, '--image') };
	if (source === 'video')
		return {
			video: await readFile(context, value, '--video'),
			cover: await readImage(context, choice.cover!, '--video-cover'),
		};
	if (source === 'audio') return { audio: await readFile(context, value, '--audio') };
	return {
		file: await readFile(context, value, '--file', FILE_KEY.test(value) ? undefined : fileTypeOf(options, value)),
	};
}
