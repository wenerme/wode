import { z } from 'zod';
import { MediaArtifactSchema, MediaItemErrorSchema, mediaRequestFields, unambiguousMediaPrompt } from '../../media/schema';

export { MediaArtifactSchema, MediaBase64Schema, MediaHttpUrlSchema, MediaInputSchema, MediaItemErrorSchema } from '../../media/schema';
export type { MediaArtifact, MediaInput, MediaItemError } from '../../media/schema';

export const ImageGenerationRequestSchema = z.strictObject({
	...mediaRequestFields,
	size: z.string().min(1).optional(),
	count: z.number().int().positive().optional(),
	quality: z.string().min(1).optional(),
	background: z.enum(['transparent', 'opaque', 'auto']).optional(),
	compression: z.number().int().min(0).max(100).optional(),
	responseFormat: z.enum(['url', 'base64']).optional(),
	stream: z.boolean().optional(),
	partialImages: z.number().int().min(0).max(3).optional(),
	/** Upper bound for vendor group generation, not an exact count. */
	maxGroupImages: z.number().int().min(1).max(15).optional(),
}).refine(unambiguousMediaPrompt);

export const ImageGenerationResultSchema = z.strictObject({
	artifacts: z.array(MediaArtifactSchema),
	/** The provider reported successful items that cannot all be accounted for in this response. */
	incomplete: z.literal(true).optional(),
	errors: z.array(MediaItemErrorSchema).optional(),
	usage: z.record(z.string(), z.unknown()).optional(),
	requestId: z.string().optional(),
	model: z.string().optional(),
});

export type ImageGenerationRequest = z.input<typeof ImageGenerationRequestSchema>;
export type ImageGenerationResult = z.infer<typeof ImageGenerationResultSchema>;

export interface ImageGenerator {
	generate(input: ImageGenerationRequest, options?: { signal?: AbortSignal }): Promise<ImageGenerationResult>;
}
