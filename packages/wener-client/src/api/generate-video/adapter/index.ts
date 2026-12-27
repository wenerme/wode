import { type ArkVideoGenerationRequest, ArkVideoCreateResponseSchema, ArkVideoGenerationRequestSchema, ArkVideoTaskResponseSchema } from '../../ark';
import { type KlingImageToVideoRequest, KlingImageToVideoRequestSchema, KlingTasksResponseSchema, KlingTextToVideoRequestSchema, KlingVideoCreateResponseSchema } from '../../kling';
import { admit, artifact, defined, reject, rejectDefined } from '../../media/adapter';
import { ApiType } from '../../schema/ApiType';
import { type MediaInput, type VideoCreateApiType, type VideoGenerationRequest, VideoGenerationRequestSchema, type VideoTask, type VideoTaskRef, VideoTaskRefSchema, VideoTaskSchema } from '../schema';

export type ArkMediaProfile = 'ark-cn-beijing' | 'modelark-ap-southeast';
export type VideoWireProfile = 'kling-4.0' | ArkMediaProfile;

function klingPrompt(text: string): string {
	let english = 0;
	let other = 0;
	for (const character of text) {
		if (character.charCodeAt(0) < 128) ++english;
		else ++other;
	}
	if (english * 11 + other * 26 > 286_000) reject('prompt', 'Kling 4.0 prompt exceeds its mixed-language character budget');
	return text;
}

function klingContent(request: VideoGenerationRequest): KlingImageToVideoRequest['contents'] {
	const contents: KlingImageToVideoRequest['contents'] = [];
	if (request.prompt) contents.push({ type: 'prompt', text: klingPrompt(request.prompt) });
	const order = { 'first-frame': 1, 'middle-frame': 2, 'last-frame': 3 } as const;
	let previous = 0;
	let images = 0;
	let prompts = contents.length;
	const ids = new Set<string>();
	for (const item of request.inputs ?? []) {
		if (item.kind === 'text') {
			if (++prompts > 1) reject('inputs', 'Kling image-to-video accepts a single prompt');
			contents.push({ type: 'prompt', text: klingPrompt(item.text) });
			continue;
		}
		if (item.kind !== 'image' || item.role === 'reference' || item.role === 'mask') {
			reject('inputs', 'Kling image-to-video uses first, middle and last image keyframes');
		}
		const next = order[item.role];
		if (next < previous || (next === previous && next !== 2)) reject('inputs', 'Keep first, middle and last keyframes in order');
		previous = next;
		if (item.id !== undefined) {
			if (ids.has(item.id)) reject('inputs', 'Kling keyframe IDs must be unique');
			ids.add(item.id);
		}
		const type = item.role === 'first-frame' ? 'first_frame' : item.role === 'middle-frame' ? 'middle_frame' : 'last_frame';
		const url = 'url' in item.source ? item.source.url : item.source.base64;
		contents.push({ type, url, ...defined({ id: item.id }) });
		++images;
	}
	if (images < 1 || images > 10) reject('inputs', 'Kling image-to-video accepts one to ten keyframes');
	return contents;
}

function arkSource(item: Exclude<MediaInput, { kind: 'text' }>): string {
	if ('url' in item.source) return item.source.url;
	const mime = item.source.mimeType;
	if (item.kind !== 'image' || !mime || !['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
		reject('inputs', 'This Seedance profile accepts HTTP(S) references or base64 images with a supported MIME type');
	}
	return `data:${mime};base64,${item.source.base64}`;
}

function arkContent(request: VideoGenerationRequest): ArkVideoGenerationRequest['content'] {
	const content: ArkVideoGenerationRequest['content'] = [];
	if (request.prompt) content.push({ type: 'text', text: request.prompt });
	let first = false;
	let last = false;
	let images = 0;
	let videos = 0;
	let audio = 0;
	for (const item of request.inputs ?? []) {
		if (item.kind === 'text') {
			content.push({ type: 'text', text: item.text });
			continue;
		}
		if (item.id !== undefined || item.role === 'mask' || item.role === 'middle-frame') {
			reject('inputs', 'Seedance cannot represent a middle frame, mask or caller-assigned reference ID');
		}
		const asset = { url: arkSource(item) };
		if (item.role === 'first-frame' || item.role === 'last-frame') {
			if (item.kind !== 'image' || last || (first && item.role === 'first-frame') || (!first && item.role === 'last-frame')) {
				reject('inputs', 'Seedance needs at most one first image, followed by at most one last image');
			}
			const role = item.role === 'first-frame' ? 'first_frame' : 'last_frame';
			content.push({ type: 'image_url', image_url: asset, role });
			if (role === 'first_frame') first = true;
			else last = true;
		} else if (item.kind === 'image') {
			content.push({ type: 'image_url', image_url: asset, role: 'reference_image' });
			++images;
		} else if (item.kind === 'video') {
			content.push({ type: 'video_url', video_url: asset, role: 'reference_video' });
			++videos;
		} else {
			content.push({ type: 'audio_url', audio_url: asset, role: 'reference_audio' });
			++audio;
		}
	}
	if ((first || last) && (images || videos || audio)) reject('inputs', 'Do not mix Seedance keyframes and omni references');
	if (images > 9 || videos > 3 || audio > 3 || (audio && !(images || videos))) reject('inputs', 'Seedance reference limits or media mix exceeded');
	return content;
}

export function encodeVideoGeneration(apiType: VideoCreateApiType, profile: VideoWireProfile, value: VideoGenerationRequest) {
	const request = admit(VideoGenerationRequestSchema, value);
	if (profile === 'kling-4.0') {
		if (request.model !== undefined && request.model !== profile) reject('model', 'The selected route is Kling 4.0');
		rejectDefined(request, ['negativePrompt', 'seed', 'outputFormat', 'fps', 'frames', 'generateAudio', 'returnLastFrame', 'camera'], profile);
		if (request.dynamicRange === 'hdr' && request.resolution !== undefined && !['1080p', '4k'].includes(request.resolution)) {
			reject('dynamicRange', 'Kling HDR requires 1080p or 4k');
		}
		const settings = defined({ resolution: request.resolution, dynamic_range: request.dynamicRange, duration: request.durationSeconds });
		const options = request.watermark === undefined ? undefined : { watermark_info: { enabled: request.watermark } };
		if (apiType === ApiType.KlingImageToVideo) {
			if (request.aspectRatio !== undefined) reject('aspectRatio', 'Kling 4.0 aspect_ratio is a text-to-video setting');
			return admit(KlingImageToVideoRequestSchema, defined({
				contents: klingContent(request), settings: Object.keys(settings).length ? settings : undefined, options,
			}));
		}
		if (apiType !== ApiType.KlingTextToVideo) reject('apiType', 'The selected endpoint is not Kling');
		const [only] = request.inputs ?? [];
		if (only && (only.kind !== 'text' || request.inputs?.length !== 1)) reject('inputs', 'Kling text-to-video accepts a single text prompt');
		const prompt = request.prompt ?? (only?.kind === 'text' ? only.text : undefined);
		if (prompt === undefined) reject('prompt', 'Kling text-to-video requires a prompt');
		const textSettings = { ...settings, ...defined({ aspect_ratio: request.aspectRatio }) };
		return admit(KlingTextToVideoRequestSchema, defined({
			prompt: klingPrompt(prompt), settings: Object.keys(textSettings).length ? textSettings : undefined, options,
		}));
	}
	if (apiType !== ApiType.ArkVideoGeneration) reject('apiType', 'The selected endpoint is not Ark video creation');
	if (!request.model) reject('model', 'Select a Seedance model or configure a service model');
	rejectDefined(request, ['negativePrompt', 'dynamicRange', 'outputFormat', 'fps', 'frames', 'camera'], 'Seedance-2.0');
	if (profile === 'ark-cn-beijing' && request.seed !== undefined) reject('seed', 'This Ark China profile does not document a seed input');
	if (request.durationSeconds !== undefined && (!Number.isInteger(request.durationSeconds) || request.durationSeconds < 4 || request.durationSeconds > 15)) {
		reject('durationSeconds', 'Seedance-2.0 accepts a whole number of seconds between 4 and 15');
	}
	return admit(ArkVideoGenerationRequestSchema, defined({
		model: request.model, content: arkContent(request), duration: request.durationSeconds,
		ratio: request.aspectRatio, resolution: request.resolution, seed: request.seed, watermark: request.watermark,
		generate_audio: request.generateAudio, return_last_frame: request.returnLastFrame,
	}));
}

const klingStatus = { submitted: 'queued', processing: 'running', succeeded: 'succeeded', failed: 'failed' } as const;

type RefContext = Omit<VideoTaskRef, 'taskId'>;

export function decodeVideoAcceptance(context: RefContext, data: unknown): VideoTask {
	if (context.apiType === ApiType.ArkVideoGeneration) {
		const reply = ArkVideoCreateResponseSchema.parse(data);
		if (reply.error != null) throw new Error('Ark did not acknowledge video creation');
		return VideoTaskSchema.parse({ ref: { ...context, taskId: reply.id }, status: 'accepted', artifacts: [] });
	}
	const reply = KlingVideoCreateResponseSchema.parse(data);
	if (reply.code !== 0 || !reply.data) throw new Error('Kling did not acknowledge video creation');
	const { id, status } = reply.data;
	return VideoTaskSchema.parse({
		ref: { ...context, taskId: id },
		status: status === 'succeeded' ? 'accepted' : klingStatus[status],
		nativeStatus: status,
		artifacts: [],
		...defined({ requestId: reply.request_id }),
	});
}

function duration(value?: string): number | undefined {
	if (!value || !/^\d+(?:\.\d+)?$/u.test(value)) return undefined;
	const seconds = Number(value);
	return Number.isFinite(seconds) ? seconds : undefined;
}

export function decodeVideoTask(context: VideoTaskRef, data: unknown): VideoTask {
	const ref = VideoTaskRefSchema.parse(context);
	if (ref.apiType === ApiType.ArkVideoGeneration) {
		const task = ArkVideoTaskResponseSchema.parse(data);
		if (task.id !== ref.taskId) throw new Error('Ark returned a different task');
		if (task.status === 'succeeded' && (!task.content?.video_url || task.error)) throw new Error('Ark did not return a completed output');
		const artifacts = [];
		if (task.status === 'succeeded' && task.content?.video_url) {
			artifacts.push(artifact(task.draft ? 'preview' : 'video', { url: task.content.video_url }, { durationSeconds: task.duration }));
			if (task.content.last_frame_url) artifacts.push(artifact(task.draft ? 'preview' : 'last-frame', { url: task.content.last_frame_url }));
		}
		return VideoTaskSchema.parse({
			ref, status: task.status, nativeStatus: task.status, artifacts,
			...defined({ model: task.model, usage: task.usage ?? undefined, errors: task.error ? [{ code: task.error.code, message: task.error.message }] : undefined }),
		});
	}
	const reply = KlingTasksResponseSchema.parse(data);
	if (reply.code !== 0 || reply.data?.length !== 1 || reply.data[0].id !== ref.taskId) throw new Error('Kling did not return the requested task');
	const task = reply.data[0];
	const artifacts = [];
	if (task.status === 'succeeded') {
		for (const item of task.outputs ?? []) {
			if (item.type !== 'video') continue;
			const durationSeconds = duration(item.duration);
			if (item.url) artifacts.push(artifact('video', { url: item.url }, { durationSeconds, variant: 'original' }));
			if (item.watermark_url) artifacts.push(artifact('video', { url: item.watermark_url }, { durationSeconds, variant: 'watermarked' }));
		}
	}
	if (task.status === 'succeeded' && !artifacts.length) throw new Error('Kling did not return a completed video');
	return VideoTaskSchema.parse({
		ref, status: klingStatus[task.status], nativeStatus: task.status, artifacts,
		...defined({ requestId: reply.request_id, usage: task.usage, errors: task.status === 'failed' && task.message ? [{ message: task.message }] : undefined }),
	});
}
