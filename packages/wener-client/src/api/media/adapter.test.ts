import { describe, expect, it } from 'vitest';
import { createImageEventDecoder, decodeImageGeneration, encodeImageGeneration } from '../generate-image/adapter';
import { decodeVideoAcceptance, decodeVideoTask, encodeVideoGeneration } from '../generate-video/adapter';
import type { MediaInput, VideoTaskRef } from '../generate-video/schema';
import { KlingImageToVideoRequestSchema } from '../kling';
import { ApiType } from '../schema';
import { MediaBase64Schema } from './schema';

const url = 'https://media.example.test/result';
const frames = (['first-frame', 'middle-frame', 'last-frame'] as const).map((role): MediaInput => ({
	kind: 'image', role, source: { url: `${url}/${role}` },
}));

describe('portable image adapters', () => {
	it('validates large base64 artifacts in linear time without dropping other outputs', () => {
		const large = 'QUJD'.repeat(525_000) + 'YQ==';
		const decoded = decodeImageGeneration('openai-image', {
			created: 1, data: [{ b64_json: large }, { b64_json: 'AQID' }],
		});
		expect(decoded.artifacts.map(({ source }) => 'base64' in source ? source.base64.length : 0)).toEqual([large.length, 4]);
		for (const invalid of ['A===', 'AA=A', 'a$', `${large.slice(0, -4)}-Q==`]) {
			expect(MediaBase64Schema.safeParse(invalid).success).toBe(false);
		}
	});

	it('maps OpenAI counts, formats, and explicit zero/false compression or streaming switches', () => {
		const request = { model: 'fixture', prompt: 'A clear sky', count: 2, responseFormat: 'base64', compression: 0, stream: false } as const;
		expect(encodeImageGeneration('openai-image', request)).toStrictEqual({
			model: 'fixture', prompt: 'A clear sky', n: 2, response_format: 'b64_json', output_compression: 0, stream: false,
		});
		const result = decodeImageGeneration('openai-image', {
			created: 1, model: 'fixture', size: '1024x1024', output_format: 'png',
			data: [{ b64_json: 'AQID' }, { url, revised_prompt: 'A clear blue sky' }],
		});
		expect(result.artifacts).toStrictEqual([
			{ kind: 'image', index: 0, width: 1024, height: 1024, source: { base64: 'AQID', mimeType: 'image/png' } },
			{ kind: 'image', index: 1, width: 1024, height: 1024, source: { url, mimeType: 'image/png' }, revisedPrompt: 'A clear blue sky' },
		]);
	});

	it('uses Seedream references and a group upper bound, not an exact quantity', () => {
		const result = encodeImageGeneration('seedream-4.0', {
			model: 'fixture', prompt: 'A clear sky', inputs: [{ kind: 'image', role: 'reference', source: { url } }],
			maxGroupImages: 2, watermark: false, stream: false,
		});
		expect(result).toStrictEqual({
			model: 'fixture', prompt: 'A clear sky', image: url, sequential_image_generation: 'auto',
			sequential_image_generation_options: { max_images: 2 }, watermark: false, stream: false,
		});
		expect(() => encodeImageGeneration('seedream-4.0', { model: 'fixture', prompt: 'Sky', count: 2 })).toThrow(/^count:/u);
		expect(() => encodeImageGeneration('seedream-4.0', { model: 'fixture', prompt: 'Sky', size: '800x800' })).toThrow(/^size:/u);
		expect(decodeImageGeneration('seedream-4.0', { data: [{ url }, { error: { code: 'fixture', message: 'one failed' } }] })).toStrictEqual({
			artifacts: [{ kind: 'image', index: 0, source: { url } }], errors: [{ index: 1, code: 'fixture', message: 'one failed' }],
		});
	});

	it('distinguishes OpenAI preview events from finished Seedream group items', () => {
		const seedream = createImageEventDecoder('seedream-4.0');
		seedream.push({ type: 'image_generation.partial_succeeded', image_index: 0, b64_json: 'AQID', size: '2048x2048' });
		seedream.push({ type: 'image_generation.partial_failed', image_index: 1, error: { code: 'fixture', message: 'one failed' } });
		expect(() => seedream.finish()).toThrow(/without a completed/u);
		seedream.push({ type: 'image_generation.completed', usage: { generated_images: 1 } });
		expect(seedream.finish()).toMatchObject({ artifacts: [{ kind: 'image', index: 0 }], errors: [{ index: 1 }], usage: { generated_images: 1 } });
		const shared = { b64_json: 'AQID', background: 'opaque', created_at: 1, output_format: 'png', quality: 'low', size: '1024x1024' };
		const openai = createImageEventDecoder('openai-image');
		openai.push({ ...shared, type: 'image_generation.partial_image', partial_image_index: 0 });
		openai.push({ ...shared, type: 'image_generation.completed', usage: { input_tokens: 0, output_tokens: 2, total_tokens: 2, input_tokens_details: { image_tokens: 0, text_tokens: 0 } } });
		expect(openai.finish().artifacts.map(({ kind }) => kind)).toEqual(['preview', 'image']);
	});

	it('reconciles Seedream sync and SSE counters with preserved successes, never the group limit', () => {
		const usage = { generated_images: 2, output_tokens: 900 };
		const image = { url };
		const sync = decodeImageGeneration('seedream-4.0', {
			data: [image, { error: { code: 'fixture', message: 'One failed' } }], usage,
		});
		expect(sync).toMatchObject({ incomplete: true, artifacts: [{ kind: 'image', source: { url } }], usage, errors: [
			{ index: 1, code: 'fixture' }, { code: 'generated-image-count-mismatch' },
		] });
		const stream = createImageEventDecoder('seedream-4.0');
		stream.push({ type: 'image_generation.partial_succeeded', image_index: 0, ...image });
		stream.push({ type: 'image_generation.completed', usage });
		expect(stream.finish()).toMatchObject({ incomplete: true, artifacts: [{ kind: 'image' }], errors: [{ code: 'generated-image-count-mismatch' }] });
		expect(decodeImageGeneration('seedream-4.0', { data: [image], usage: { generated_images: 1 } })).not.toHaveProperty('incomplete');
	});
});

describe('portable video adapters', () => {
	it('keeps native Kling duration, boolean watermark, and exact image keyframe order', () => {
		expect(encodeVideoGeneration(ApiType.KlingTextToVideo, 'kling-4.0', { prompt: 'Sky', durationSeconds: 5, watermark: false })).toStrictEqual({
			prompt: 'Sky', settings: { duration: 5 }, options: { watermark_info: { enabled: false } },
		});
		const body = encodeVideoGeneration(ApiType.KlingImageToVideo, 'kling-4.0', { prompt: 'Sky', inputs: frames });
		expect(body.contents).toEqual([
			{ type: 'prompt', text: 'Sky' }, ...frames.map((_, index) => ({
				type: ['first_frame', 'middle_frame', 'last_frame'][index], url: `${url}/${['first-frame', 'middle-frame', 'last-frame'][index]}`,
			})),
		]);
		expect(() => encodeVideoGeneration(ApiType.KlingImageToVideo, 'kling-4.0', { inputs: frames.toReversed() })).toThrow(/^inputs:/u);
		expect(() => encodeVideoGeneration(ApiType.KlingImageToVideo, 'kling-4.0', { inputs: frames, aspectRatio: '16:9' })).toThrow(/^aspectRatio:/u);
		expect(KlingImageToVideoRequestSchema.safeParse({ ...body, settings: { aspect_ratio: '16:9' } }).success).toBe(false);
		expect(encodeVideoGeneration(ApiType.KlingTextToVideo, 'kling-4.0', { prompt: 'Sky', aspectRatio: '16:9' })).toMatchObject({ settings: { aspect_ratio: '16:9' } });
		expect(() => encodeVideoGeneration(ApiType.KlingTextToVideo, 'kling-4.0', { prompt: '雨'.repeat(11_001) })).toThrow(/^prompt:/u);
	});

	it('retains labelled Kling original and watermarked artifacts instead of truncating the reply', () => {
		const ref: VideoTaskRef = { service: 'studio', apiType: ApiType.KlingTextToVideo, taskId: 'kling-task', binding: {
			provider: 'kling', endpoint: 'https://api-singapore.klingai.com/', profile: 'kling-4.0', region: 'singapore', taskScope: 'fixture',
		} };
		const watermark = `${url}/watermark`;
		const task = decodeVideoTask(ref, { code: 0, data: [{ id: ref.taskId, status: 'succeeded', outputs: [{ type: 'video', url, watermark_url: watermark }] }] });
		expect(task.artifacts).toEqual([
			{ kind: 'video', variant: 'original', source: { url } },
			{ kind: 'video', variant: 'watermarked', source: { url: watermark } },
		]);
	});

	it('preserves Ark ordered native contents, false and seed zero without substituting a middle frame', () => {
		const request = { model: 'fixture', prompt: 'Sky', durationSeconds: 5, generateAudio: false, watermark: false, seed: 0, returnLastFrame: false };
		const body = encodeVideoGeneration(ApiType.ArkVideoGeneration, 'modelark-ap-southeast', { ...request, inputs: [frames[0], frames[2]] });
		expect(body).toStrictEqual({
			model: 'fixture', content: [
				{ type: 'text', text: 'Sky' },
				{ type: 'image_url', image_url: { url: `${url}/first-frame` }, role: 'first_frame' },
				{ type: 'image_url', image_url: { url: `${url}/last-frame` }, role: 'last_frame' },
			], duration: 5, generate_audio: false, watermark: false, seed: 0, return_last_frame: false,
		});
		expect(() => encodeVideoGeneration(ApiType.ArkVideoGeneration, 'modelark-ap-southeast', { ...request, inputs: frames })).toThrow(/middle frame/u);
	});

	it('requires an attested task ID and preserves documented terminal state', () => {
		const ref: VideoTaskRef = {
			service: 'studio', apiType: ApiType.ArkVideoGeneration, taskId: 'fixture-123',
			binding: { provider: 'ark', endpoint: 'https://ark.ap-southeast.bytepluses.com/', region: 'ap-southeast', profile: 'modelark-ap-southeast', taskScope: 'fixture' },
		};
		const { taskId, ...scope } = ref;
		expect(decodeVideoAcceptance(scope, { id: taskId })).toStrictEqual({ ref, status: 'accepted', artifacts: [] });
		expect(decodeVideoTask(ref, { id: taskId, status: 'expired' })).toMatchObject({ ref, status: 'expired', nativeStatus: 'expired' });
		expect(() => decodeVideoTask(ref, { id: 'other', status: 'succeeded', content: { video_url: url } })).toThrow(/different task/u);
		expect(() => decodeVideoTask(ref, { id: taskId, status: 'succeeded' })).toThrow(/completed output/u);
	});
});
