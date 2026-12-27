import { z } from 'zod';

const error = z.looseObject({ code: z.string(), message: z.string() });
const usage = z.record(z.string(), z.unknown());

export const ArkImageGenerationRequestSchema = z.looseObject({
	model: z.string().min(1),
	prompt: z.string().min(1),
	image: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
	size: z.string().optional(),
	response_format: z.enum(['url', 'b64_json']).optional(),
	output_format: z.enum(['png', 'jpeg']).optional(),
	sequential_image_generation: z.enum(['auto', 'disabled']).optional(),
	sequential_image_generation_options: z.looseObject({ max_images: z.number().int().min(1).max(15) }).optional(),
	stream: z.boolean().optional(),
	watermark: z.boolean().optional(),
});

const image = z.looseObject({
	url: z.string().optional(), b64_json: z.string().optional(), size: z.string().optional(),
	output_format: z.string().optional(), error: error.optional(),
});
export const ArkImageGenerationResponseSchema = z.looseObject({
	model: z.string().optional(), created: z.number().int().optional(), data: z.array(image).optional(),
	usage: usage.optional(), error: error.optional(),
});
const imageEvent = z.looseObject({ model: z.string().optional(), created: z.number().int().optional() });
export const ArkImageGenerationEventSchema = z.discriminatedUnion('type', [
	imageEvent.extend({ type: z.literal('image_generation.partial_succeeded'), image_index: z.number().int().nonnegative(), ...image.shape }),
	imageEvent.extend({ type: z.literal('image_generation.partial_failed'), image_index: z.number().int().nonnegative(), error }),
	imageEvent.extend({ type: z.literal('image_generation.completed'), usage: usage.optional() }),
]);

const url = z.looseObject({ url: z.string().min(1) });
export const ArkVideoContentSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('text'), text: z.string().min(1) }),
	z.looseObject({ type: z.literal('image_url'), image_url: url, role: z.enum(['first_frame', 'last_frame', 'reference_image']).optional() }),
	z.looseObject({ type: z.literal('video_url'), video_url: url, role: z.literal('reference_video') }),
	z.looseObject({ type: z.literal('audio_url'), audio_url: url, role: z.literal('reference_audio') }),
]);
export const ArkVideoGenerationRequestSchema = z.looseObject({
	model: z.string().min(1),
	content: z.array(ArkVideoContentSchema).min(1),
	ratio: z.enum(['16:9', '4:3', '1:1', '3:4', '9:16', '21:9', 'adaptive']).optional(),
	resolution: z.enum(['480p', '720p', '1080p', '4k']).optional(),
	duration: z.number().int().optional(),
	frames: z.number().int().optional(),
	generate_audio: z.boolean().optional(),
	return_last_frame: z.boolean().optional(),
	watermark: z.boolean().optional(),
	seed: z.number().int().min(-1).max(2_147_483_647).optional(),
	camera_fixed: z.boolean().optional(),
	output_format: z.enum(['mp4', 'mov']).optional(),
});
export const ArkVideoCreateResponseSchema = z.looseObject({ id: z.string().min(1) });
export const ArkVideoTaskResponseSchema = ArkVideoCreateResponseSchema.extend({
	model: z.string().optional(),
	status: z.enum(['queued', 'running', 'succeeded', 'failed', 'cancelled', 'expired']),
	content: z.looseObject({ video_url: z.string().optional(), last_frame_url: z.string().optional() }).nullish(),
	draft: z.boolean().optional(),
	duration: z.number().int().optional(),
	error: error.nullish(),
	usage: usage.nullish(),
});

export type ArkImageGenerationRequest = z.infer<typeof ArkImageGenerationRequestSchema>;
export type ArkImageGenerationResponse = z.infer<typeof ArkImageGenerationResponseSchema>;
export type ArkImageGenerationEvent = z.infer<typeof ArkImageGenerationEventSchema>;
export type ArkVideoGenerationRequest = z.infer<typeof ArkVideoGenerationRequestSchema>;
export type ArkVideoCreateResponse = z.infer<typeof ArkVideoCreateResponseSchema>;
export type ArkVideoTaskResponse = z.infer<typeof ArkVideoTaskResponseSchema>;
