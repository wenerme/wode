import { z } from 'zod';

export const KimiResponsesWebSearchFiltersSchema = z.looseObject({
	allowed_domains: z.array(z.string()).max(100).optional(),
	blocked_domains: z.never().optional(),
});

export const KimiResponsesWebSearchImageSettingsSchema = z.looseObject({
	max_results: z.int().min(1).max(10).optional(),
	caption: z.boolean().optional(),
});

/** A single server-side tool declaration, not a standalone Search Pro request. */
export const KimiResponsesWebSearchToolSchema = z.looseObject({
	type: z.literal('web_search'),
	filters: KimiResponsesWebSearchFiltersSchema.optional(),
	search_content_types: z.array(z.enum(['text', 'image'])).optional(),
	image_settings: KimiResponsesWebSearchImageSettingsSchema.optional(),
	search_context_size: z.never().optional(),
	blocked_domains: z.never().optional(),
});

export const KimiResponsesWebSearchIncludeSchema = z.enum([
	'web_search_call.action.sources',
	'web_search_call.results',
]);

// The output item component does not mark the nested properties as required or nullable.
export const KimiResponsesWebSearchSourceSchema = z.looseObject({
	type: z.literal('url').optional(),
	url: z.string().optional(),
	title: z.string().optional(),
});

export const KimiResponsesWebSearchImageResultSchema = z.looseObject({
	type: z.literal('image_result').optional(),
	image_url: z.string().optional(),
	thumbnail_url: z.string().optional(),
	source_website_url: z.string().optional(),
	caption: z.string().optional(),
});

export const KimiResponsesWebSearchCallItemSchema = z.looseObject({
	type: z.literal('web_search_call'),
	id: z.string().optional(),
	status: z.enum(['in_progress', 'completed']).optional(),
	action: z
		.looseObject({
			type: z.literal('search').optional(),
			query: z.string().optional(),
			sources: z.array(KimiResponsesWebSearchSourceSchema).optional(),
		})
		.optional(),
	results: z.array(KimiResponsesWebSearchImageResultSchema).optional(),
});

export const KimiResponsesWebSearchProgressEventSchema = z.looseObject({
	type: z.enum([
		'response.web_search_call.in_progress',
		'response.web_search_call.searching',
		'response.web_search_call.completed',
	]),
	sequence_number: z.int().min(0),
});

/** Only the search item branch of the generic output_item events. */
export const KimiResponsesWebSearchOutputItemEventSchema = z.looseObject({
	type: z.enum(['response.output_item.added', 'response.output_item.done']),
	sequence_number: z.int().min(0),
	item: KimiResponsesWebSearchCallItemSchema,
});

export const KimiResponsesWebSearchEventSchema = z.discriminatedUnion('type', [
	KimiResponsesWebSearchProgressEventSchema,
	KimiResponsesWebSearchOutputItemEventSchema,
]);

export type KimiResponsesWebSearchFilters = z.infer<typeof KimiResponsesWebSearchFiltersSchema>;
export type KimiResponsesWebSearchImageSettings = z.infer<typeof KimiResponsesWebSearchImageSettingsSchema>;
export type KimiResponsesWebSearchTool = z.infer<typeof KimiResponsesWebSearchToolSchema>;
export type KimiResponsesWebSearchInclude = z.infer<typeof KimiResponsesWebSearchIncludeSchema>;
export type KimiResponsesWebSearchSource = z.infer<typeof KimiResponsesWebSearchSourceSchema>;
export type KimiResponsesWebSearchImageResult = z.infer<typeof KimiResponsesWebSearchImageResultSchema>;
export type KimiResponsesWebSearchCallItem = z.infer<typeof KimiResponsesWebSearchCallItemSchema>;
export type KimiResponsesWebSearchProgressEvent = z.infer<typeof KimiResponsesWebSearchProgressEventSchema>;
export type KimiResponsesWebSearchOutputItemEvent = z.infer<typeof KimiResponsesWebSearchOutputItemEventSchema>;
export type KimiResponsesWebSearchEvent = z.infer<typeof KimiResponsesWebSearchEventSchema>;
