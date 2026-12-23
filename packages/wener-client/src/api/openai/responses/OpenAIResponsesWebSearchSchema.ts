import { z } from 'zod';

const webSearchLocation = z.looseObject({
	type: z.literal('approximate').optional(),
	city: z.string().nullish(),
	country: z.string().nullish(),
	region: z.string().nullish(),
	timezone: z.string().nullish(),
});
const webSearchOptions = {
	search_content_types: z.array(z.string()).optional().describe('Result content types, such as text and image'),
	search_context_size: z.string().optional(),
};

export const OpenAIResponseWebSearchToolSchema = z.looseObject({
	type: z.enum(['web_search', 'web_search_2025_08_26']),
	...webSearchOptions,
	user_location: webSearchLocation.nullish(),
	external_web_access: z.boolean().optional(),
	filters: z.looseObject({ allowed_domains: z.array(z.string()).nullish() }).nullish(),
	image_settings: z.looseObject({ caption: z.boolean().nullish(), max_results: z.number().nullish() }).optional(),
});

export const OpenAIResponseWebSearchPreviewToolSchema = z.looseObject({
	type: z.enum(['web_search_preview', 'web_search_preview_2025_03_11']),
	...webSearchOptions,
	user_location: webSearchLocation.required({ type: true }).nullish(),
});

export const OpenAIResponseWebSearchResultSchema = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('text_result'),
		snippet: z.string().optional(),
		title: z.string().optional(),
		url: z.string().optional(),
	}),
	z.looseObject({
		type: z.literal('image_result'),
		caption: z.string().nullable(),
		image_url: z.string(),
		source_website_url: z.string(),
		thumbnail_url: z.string().nullable(),
		image_height: z.number().optional(),
		image_width: z.number().optional(),
		thumbnail_height: z.number().optional(),
		thumbnail_width: z.number().optional(),
	}),
]);

const webSearchAction = z.discriminatedUnion('type', [
	z.looseObject({
		type: z.literal('search'),
		queries: z.array(z.string()).optional(),
		query: z.string().optional(),
		sources: z.array(z.looseObject({ type: z.literal('url'), url: z.string() })).optional(),
	}),
	z.looseObject({ type: z.literal('open_page'), url: z.string().nullish() }),
	z.looseObject({ type: z.literal('find_in_page'), pattern: z.string(), url: z.string() }),
]);

export const OpenAIResponseWebSearchCallItemSchema = z.looseObject({
	type: z.literal('web_search_call'),
	id: z.string(),
	action: webSearchAction,
	status: z.string(),
	results: z.array(OpenAIResponseWebSearchResultSchema).nullish().describe('Text or image search results'),
});
