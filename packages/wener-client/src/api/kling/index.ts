import { z } from 'zod';

const sharedSettings = z.looseObject({
	resolution: z.enum(['720p', '1080p', '4k']).optional(),
	dynamic_range: z.enum(['sdr', 'hdr']).optional(),
	duration: z.number().int().min(3).max(30).optional(),
});
export const KlingTextToVideoSettingsSchema = sharedSettings.extend({
	aspect_ratio: z.enum(['21:9', '16:9', '9:16', '1:1', '4:3', '3:4']).optional(),
});
export const KlingImageToVideoSettingsSchema = sharedSettings.extend({ aspect_ratio: z.never().optional() });
export const KlingVideoSettingsSchema = KlingTextToVideoSettingsSchema;
const options = z.looseObject({
	callback_url: z.string().optional(),
	external_task_id: z.string().optional(),
	watermark_info: z.looseObject({ enabled: z.boolean() }).optional(),
});
export const KlingTextToVideoRequestSchema = z.looseObject({
	prompt: z.string().min(1),
	settings: KlingTextToVideoSettingsSchema.optional(),
	options: options.optional(),
});
export const KlingImageToVideoContentSchema = z.discriminatedUnion('type', [
	z.looseObject({ type: z.literal('prompt'), text: z.string().min(1) }),
	z.looseObject({ type: z.enum(['first_frame', 'middle_frame', 'last_frame']), url: z.string().min(1), id: z.string().optional() }),
]);
export const KlingImageToVideoRequestSchema = z.looseObject({
	contents: z.array(KlingImageToVideoContentSchema).min(1),
	settings: KlingImageToVideoSettingsSchema.optional(),
	options: options.optional(),
});

const task = z.looseObject({
	id: z.string().min(1),
	status: z.enum(['submitted', 'processing', 'succeeded', 'failed']),
	message: z.string().optional(),
	create_time: z.number().int().optional(),
	update_time: z.number().int().optional(),
	external_id: z.string().optional(),
});
const envelope = z.looseObject({ code: z.number().int(), message: z.string().optional(), request_id: z.string().optional() });
export const KlingVideoCreateResponseSchema = envelope.extend({ data: task.optional() });
export const KlingTaskDetailsSchema = task.extend({
	outputs: z.array(z.looseObject({
		type: z.string(), id: z.string().optional(), url: z.string().optional(), watermark_url: z.string().optional(), duration: z.string().optional(),
	})).optional(),
	usage: z.looseObject({ input_duration: z.string().optional(), output_duration: z.string().optional() }).optional(),
});
export const KlingTasksResponseSchema = envelope.extend({ data: z.array(KlingTaskDetailsSchema).optional() });

export type KlingTextToVideoRequest = z.infer<typeof KlingTextToVideoRequestSchema>;
export type KlingImageToVideoRequest = z.infer<typeof KlingImageToVideoRequestSchema>;
export type KlingVideoCreateResponse = z.infer<typeof KlingVideoCreateResponseSchema>;
export type KlingTasksResponse = z.infer<typeof KlingTasksResponseSchema>;
