import { z } from 'zod';
import { ApiType } from '../../schema/ApiType';
import { MediaArtifactSchema, MediaHttpUrlSchema, MediaItemErrorSchema, mediaRequestFields, unambiguousMediaPrompt } from '../../media/schema';

export { MediaArtifactSchema, MediaBase64Schema, MediaHttpUrlSchema, MediaInputSchema, MediaItemErrorSchema } from '../../media/schema';
export type { MediaArtifact, MediaInput, MediaItemError } from '../../media/schema';

export const VideoGenerationRequestSchema = z.strictObject({
	...mediaRequestFields,
	durationSeconds: z.number().positive().optional(),
	fps: z.number().positive().optional(),
	frames: z.number().int().positive().optional(),
	generateAudio: z.boolean().optional(),
	returnLastFrame: z.boolean().optional(),
	dynamicRange: z.enum(['sdr', 'hdr']).optional(),
	camera: z.enum(['fixed', 'auto']).optional(),
}).refine(unambiguousMediaPrompt);

const label = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u);
export const VideoTaskIdSchema = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9._~-]{0,255}$/u);
export const VideoCreateApiTypeSchema = z.enum([ApiType.KlingTextToVideo, ApiType.KlingImageToVideo, ApiType.ArkVideoGeneration]);
export const VideoTaskBindingSchema = z.strictObject({
	provider: label,
	profile: label,
	region: label,
	endpoint: MediaHttpUrlSchema,
	taskScope: label,
});
export const VideoTaskRefSchema = z.strictObject({
	// Same name contract as configured service instances; do not use the task-scope label's length/colon rules.
	service: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.-]*$/u),
	apiType: VideoCreateApiTypeSchema,
	taskId: VideoTaskIdSchema,
	binding: VideoTaskBindingSchema,
});
export const VideoTaskContextSchema = VideoTaskRefSchema.omit({ taskId: true });
export const VideoTaskStatusSchema = z.enum(['accepted', 'queued', 'running', 'succeeded', 'failed', 'cancelled', 'expired']);
export const VideoTaskSchema = z.strictObject({
	ref: VideoTaskRefSchema,
	status: VideoTaskStatusSchema,
	nativeStatus: z.string().min(1).optional(),
	artifacts: z.array(MediaArtifactSchema),
	requestId: z.string().optional(),
	model: z.string().optional(),
	usage: z.record(z.string(), z.unknown()).optional(),
	errors: z.array(MediaItemErrorSchema).optional(),
});

export type VideoGenerationRequest = z.input<typeof VideoGenerationRequestSchema>;
export type VideoTaskRef = z.infer<typeof VideoTaskRefSchema>;
export type VideoTaskContext = z.infer<typeof VideoTaskContextSchema>;
export type VideoTaskBinding = z.infer<typeof VideoTaskBindingSchema>;
export type VideoTask = z.infer<typeof VideoTaskSchema>;
export type VideoCreateApiType = z.infer<typeof VideoCreateApiTypeSchema>;

export interface VideoGenerator {
	generate(input: VideoGenerationRequest, options?: { signal?: AbortSignal }): Promise<VideoTask>;
	getTask?(ref: VideoTaskRef, options?: { signal?: AbortSignal }): Promise<VideoTask>;
}
