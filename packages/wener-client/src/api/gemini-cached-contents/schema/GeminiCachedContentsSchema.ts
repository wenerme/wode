import { z } from 'zod';
import {
	GeminiContentSchema,
	GeminiToolConfigSchema,
	GeminiToolSchema,
	GeminiUsageMetadataSchema,
} from '../../gemini-generate-content/schema/GeminiGenerateContentSchema';

const GeminiCachedContentFields = {
	displayName: z.string().optional(),
	model: z.string().optional(),
	contents: z.array(GeminiContentSchema).optional(),
	systemInstruction: GeminiContentSchema.optional(),
	tools: z.array(GeminiToolSchema).optional(),
	toolConfig: GeminiToolConfigSchema.optional(),
	ttl: z.string().optional(),
	expireTime: z.string().optional(),
	createTime: z.string().optional(),
	updateTime: z.string().optional(),
	usageMetadata: GeminiUsageMetadataSchema.optional(),
} as const;

/** Gemini CachedContent resource returned by the Cached Contents API. */
export const GeminiCachedContentSchema = z.looseObject({
	name: z.string().optional(),
	...GeminiCachedContentFields,
});

/** Create request for Gemini Cached Contents. */
export const GeminiCachedContentCreateRequestSchema = z.looseObject({
	model: z.string().min(1),
	displayName: z.string().optional(),
	contents: z.array(GeminiContentSchema).optional(),
	systemInstruction: GeminiContentSchema.optional(),
	tools: z.array(GeminiToolSchema).optional(),
	toolConfig: GeminiToolConfigSchema.optional(),
	ttl: z.string().optional(),
	expireTime: z.string().optional(),
});

/** The native PATCH body is a flat CachedContent resource; updateMask is a query parameter. */
export const GeminiCachedContentPatchBodySchema = GeminiCachedContentSchema;
export const GeminiCachedContentPatchQuerySchema = z.looseObject({
	updateMask: z.string().optional(),
});

/**
 * Accept the native body as well as the existing combined request shape, without rewriting either.
 * @deprecated Prefer `GeminiCachedContentPatchBodySchema` and `GeminiCachedContentPatchQuerySchema` for new callers.
 */
export const GeminiCachedContentPatchRequestSchema = GeminiCachedContentPatchBodySchema.extend({
	cachedContent: GeminiCachedContentSchema.optional(),
	...GeminiCachedContentPatchQuerySchema.shape,
});

export const GeminiCachedContentListResponseSchema = z.looseObject({
	cachedContents: z.array(GeminiCachedContentSchema).optional(),
	nextPageToken: z.string().optional(),
});

export type GeminiCachedContent = z.infer<typeof GeminiCachedContentSchema>;
export type GeminiCachedContentCreateRequest = z.infer<typeof GeminiCachedContentCreateRequestSchema>;
export type GeminiCachedContentPatchBody = z.infer<typeof GeminiCachedContentPatchBodySchema>;
export type GeminiCachedContentPatchQuery = z.infer<typeof GeminiCachedContentPatchQuerySchema>;
export type GeminiCachedContentPatchRequest = z.infer<typeof GeminiCachedContentPatchRequestSchema>;
