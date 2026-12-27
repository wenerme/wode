import { z } from 'zod';

const searchRequestFields = {
	text_query: z.string().min(1),
	timeout_seconds: z.int().min(1).max(60).optional(),
	limit: z.int().min(1).max(20).optional(),
};

const searchResultFields = {
	authority: z.string(),
	date: z.string(),
	icon: z.string(),
	mime: z.string(),
	site_name: z.string(),
	snippet: z.string(),
	title: z.string(),
	url: z.string(),
};

/** POST /v1/tools/search */
export const KimiWebSearchRequestSchema = z.looseObject({
	...searchRequestFields,
	include_content: z.boolean().optional(),
});

export const KimiWebSearchResultSchema = z.looseObject({ ...searchResultFields, text: z.string() });

export const KimiWebSearchResponseSchema = z.looseObject({
	search_results: z.array(KimiWebSearchResultSchema),
});

function firstDay(value: string): string {
	if (value.length === 4) return `${value}-01-01`;
	if (value.length === 7) return `${value}-01`;
	return value;
}

const isoDate = z.iso.date();
const timeWindowDate = z.string().refine((value) => isoDate.safeParse(firstDay(value)).success, {
	message: 'Expected a calendar date in YYYY, YYYY-MM, or YYYY-MM-DD format',
});

export const KimiWebSearchTimeWindowSchema = z
	.looseObject({ start: timeWindowDate.optional(), end: timeWindowDate.optional() })
	.refine(({ start, end }) => start === undefined || end === undefined || firstDay(start) <= firstDay(end), {
		message: 'start must not be after end',
		path: ['start'],
	});

/** POST /v1/tools/search_pro */
export const KimiWebSearchProRequestSchema = z.looseObject({
	...searchRequestFields,
	sites: z
		.array(
			z
				.string()
				.min(1)
				.regex(/^[^\s()]+$/),
		)
		.max(5)
		.optional(),
	time_window: KimiWebSearchTimeWindowSchema.optional(),
});

export const KimiWebSearchProChunkSchema = z.looseObject({ text: z.string(), score: z.number() });

export const KimiWebSearchProResultSchema = z.looseObject({
	...searchResultFields,
	chunks: z.array(KimiWebSearchProChunkSchema),
});

export const KimiWebSearchProResponseSchema = z.looseObject({
	search_results: z.array(KimiWebSearchProResultSchema),
});

export type KimiWebSearchRequest = z.infer<typeof KimiWebSearchRequestSchema>;
export type KimiWebSearchResult = z.infer<typeof KimiWebSearchResultSchema>;
export type KimiWebSearchResponse = z.infer<typeof KimiWebSearchResponseSchema>;
export type KimiWebSearchTimeWindow = z.infer<typeof KimiWebSearchTimeWindowSchema>;
export type KimiWebSearchProRequest = z.infer<typeof KimiWebSearchProRequestSchema>;
export type KimiWebSearchProChunk = z.infer<typeof KimiWebSearchProChunkSchema>;
export type KimiWebSearchProResult = z.infer<typeof KimiWebSearchProResultSchema>;
export type KimiWebSearchProResponse = z.infer<typeof KimiWebSearchProResponseSchema>;
