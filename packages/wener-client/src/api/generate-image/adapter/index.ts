import { readSse } from '../../../ai/message-generation/sse';
import { ArkImageGenerationEventSchema, ArkImageGenerationRequestSchema, ArkImageGenerationResponseSchema } from '../../ark';
import { admit, artifact, defined, dimensions, reject, rejectDefined } from '../../media/adapter';
import {
	OpenAIImageGenerationStreamEventSchema,
	OpenAIImageGenerationsRequestSchema,
	OpenAIImageGenerationsResponseSchema,
} from '../../openai/OpenAIImageGenerationsSchema';
import { type ImageGenerationRequest, ImageGenerationRequestSchema, type ImageGenerationResult, ImageGenerationResultSchema } from '../schema';

export type ImageWireProfile = 'openai-image' | 'seedream-4.0';

function promptAndReferences(request: ImageGenerationRequest) {
	let prompt = request.prompt;
	const images: string[] = [];
	for (const item of request.inputs ?? []) {
		if (item.kind === 'text') {
			if (prompt !== undefined) reject('inputs', 'This image API accepts only one prompt');
			prompt = item.text;
			continue;
		}
		if (item.kind !== 'image' || item.role !== 'reference' || item.id !== undefined) {
			reject('inputs', 'Image generation supports reference images only, not edits or keyed roles');
		}
		if ('url' in item.source) images.push(item.source.url);
		else {
			const mime = item.source.mimeType;
			if (!mime || !['image/png', 'image/jpeg', 'image/webp'].includes(mime)) reject('inputs', 'Base64 references need an explicit supported image MIME type');
			images.push(`data:${mime};base64,${item.source.base64}`);
		}
	}
	if (!prompt) reject('prompt', 'This image API requires a prompt');
	return { prompt, images };
}

export function encodeImageGeneration(profile: ImageWireProfile, value: ImageGenerationRequest) {
	const request = admit(ImageGenerationRequestSchema, value);
	if (!request.model) reject('model', 'Select a model explicitly or configure the service default');
	rejectDefined(request, ['negativePrompt', 'aspectRatio', 'seed'], profile);
	const { prompt, images } = promptAndReferences(request);
	const response_format = request.responseFormat === 'base64' ? 'b64_json' : request.responseFormat;
	if (profile === 'openai-image') {
		rejectDefined(request, ['resolution', 'watermark', 'maxGroupImages'], profile);
		if (images.length) reject('inputs', 'OpenAI Image Generations does not accept reference images; use an edit interface');
		if (request.partialImages !== undefined && request.stream !== true) reject('partialImages', 'Partial images require streaming');
		return admit(OpenAIImageGenerationsRequestSchema, defined({
			model: request.model, prompt,
			n: request.count, size: request.size, quality: request.quality, background: request.background,
			output_compression: request.compression, output_format: request.outputFormat,
			response_format, stream: request.stream, partial_images: request.partialImages,
		}));
	}
	rejectDefined(request, ['quality', 'background', 'compression', 'partialImages', 'outputFormat'], profile);
	if (request.count !== undefined && request.count !== 1) reject('count', 'Seedream group generation accepts an upper bound, not an exact count');
	if (request.count !== undefined && request.maxGroupImages !== undefined) reject('count', 'Do not combine an exact count with a group upper bound');
	if (images.length + (request.maxGroupImages ?? 1) > 15) reject('inputs', 'Reference and generated images must total at most 15');
	if (request.resolution !== undefined && request.size !== undefined) reject('size', 'Specify either size or resolution');
	const size = request.size ?? request.resolution;
	if (size !== undefined && !['1K', '2K', '4K'].includes(size)) {
		const { width, height } = dimensions(size);
		if (!width || !height || width * height < 921_600 || width * height > 16_777_216 || width / height < 1 / 16 || width / height > 16) {
			reject('size', 'Seedream 4.0 requires a documented resolution tier or supported pixel size and aspect ratio');
		}
	}
	return admit(ArkImageGenerationRequestSchema, defined({
		model: request.model, prompt,
		image: images.length > 1 ? images : images[0], size, response_format,
		sequential_image_generation: request.maxGroupImages !== undefined ? 'auto' : request.count === 1 ? 'disabled' : undefined,
		sequential_image_generation_options: request.maxGroupImages === undefined ? undefined : { max_images: request.maxGroupImages },
		stream: request.stream, watermark: request.watermark,
	}));
}

export function decodeImageGeneration(profile: ImageWireProfile, data: unknown): ImageGenerationResult {
	const result: ImageGenerationResult = { artifacts: [] };
	if (profile === 'openai-image') {
		const reply = OpenAIImageGenerationsResponseSchema.parse(data);
		if (!reply.data?.length) throw new Error('Image response did not contain final artifacts');
		result.artifacts = reply.data.map((item, index) => artifact('image', {
			...item, size: reply.size, output_format: reply.output_format,
		}, { index }));
		return ImageGenerationResultSchema.parse({ ...result, ...defined({ model: reply.model, usage: reply.usage }) });
	}
	const reply = ArkImageGenerationResponseSchema.parse(data);
	if (reply.error) throw new Error('Seedream request did not produce an image result');
	for (const [index, item] of (reply.data ?? []).entries()) {
		if (item.error) (result.errors ??= []).push({ index, code: item.error.code, message: item.error.message });
		else addSeedreamArtifact(result, item, index);
	}
	return finishSeedream({ ...result, ...defined({ model: reply.model, usage: reply.usage }) });
}

function addSeedreamArtifact(result: ImageGenerationResult, item: Parameters<typeof artifact>[1], index: number): void {
	try {
		result.artifacts.push(artifact('image', item, { index }));
	} catch {
		result.incomplete = true;
		(result.errors ??= []).push({ index, code: 'invalid-image-artifact', message: 'Seedream result did not contain a usable artifact' });
	}
}

function finishSeedream(result: ImageGenerationResult): ImageGenerationResult {
	const usage = result.usage;
	const successes = result.artifacts.filter(({ kind }) => kind === 'image').length;
	let output = result;
	if (usage && Object.hasOwn(usage, 'generated_images') && usage.generated_images !== successes) {
		output = {
			...result, incomplete: true,
			errors: [...(result.errors ?? []), {
				code: 'generated-image-count-mismatch', message: 'Seedream success count does not match the usable final artifacts',
			}],
		};
	}
	if (!output.artifacts.length && !output.errors?.length) throw new Error('Seedream did not return a usable image result');
	return ImageGenerationResultSchema.parse(output);
}

/** Events are already decoded as JSON. A Seedream partial_succeeded event is a finished group item, not a preview. */
export function createImageEventDecoder(profile: ImageWireProfile) {
	const result: ImageGenerationResult = { artifacts: [] };
	let complete = false;
	const finalIndices = new Set<number>();
	return {
		push(data: unknown) {
			if (complete) throw new Error('Image event after completion');
			if (profile === 'openai-image') {
				const event = OpenAIImageGenerationStreamEventSchema.parse(data);
				if (event.type === 'image_generation.partial_image') {
					result.artifacts.push(artifact('preview', event, { index: event.partial_image_index }));
					return;
				}
				result.artifacts.push(artifact('image', event));
				Object.assign(result, defined({ usage: event.usage, model: event.model }));
				complete = true;
				return;
			}
			const event = ArkImageGenerationEventSchema.parse(data);
			Object.assign(result, defined({ model: event.model }));
			if (event.type === 'image_generation.completed') {
				Object.assign(result, defined({ usage: event.usage }));
				complete = true;
				return;
			}
			if (finalIndices.has(event.image_index)) throw new Error('Duplicate Seedream result index');
			finalIndices.add(event.image_index);
			if (event.type === 'image_generation.partial_succeeded') {
				addSeedreamArtifact(result, event, event.image_index);
			} else {
				(result.errors ??= []).push({ index: event.image_index, code: event.error.code, message: event.error.message });
			}
		},
		finish(): ImageGenerationResult {
			if (!complete) {
				throw new Error('The image stream ended without a completed result');
			}
			if (profile === 'seedream-4.0') return finishSeedream(result);
			return ImageGenerationResultSchema.parse(result);
		},
	};
}

export async function decodeImageEventStream(profile: ImageWireProfile, body: ReadableStream<Uint8Array>, signal?: AbortSignal) {
	const decoder = createImageEventDecoder(profile);
	for await (const frame of readSse(body, signal)) {
		signal?.throwIfAborted();
		if (frame.data !== '[DONE]') decoder.push(JSON.parse(frame.data));
	}
	signal?.throwIfAborted();
	return decoder.finish();
}
