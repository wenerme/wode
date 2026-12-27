import { z } from 'zod';

export const webToolType = z.enum(['deepseek_web_search', 'deepseek_read_url']);
export const webToolKind = z.enum(['search', 'deep_search', 'read_link', 'image_search', 'deep_image_search']);

// Shared by Chat's call.sources and Responses' action.sources, not by the standalone search endpoint.
export const webSource = z.looseObject({
	type: z.literal('url'),
	url: z.string(),
	title: z.string().nullish(),
	snippet: z.string().nullish(),
	site_name: z.string().nullish(),
	site_icon: z.string().nullish(),
	published_at: z.string().nullish(),
	image_url: z.string().optional(),
});

export const webPage = z.looseObject({
	url: z.string(),
	title: z.string().nullish(),
	published_at: z.string().nullish(),
});
export const webCallError = z.looseObject({ code: z.string() });

export const webCount = z.number().multipleOf(1).nonnegative();

// The same keys have different presence requirements across the three protocols.
export const webCounts = z.looseObject({
	tool_search: webCount,
	tool_fetch: webCount,
	tool_image_search: webCount.optional(),
});
