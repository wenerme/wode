import { z } from 'zod';

// The published limit is in Unicode characters, not UTF-16 code units.
const searchText = z
	.string()
	.refine((text) => {
		let length = 0;
		for (const _ of text) if (++length > 10_000) return false;
		return length > 0;
	}, 'Expected 1–10000 Unicode characters')
	.meta({ minLength: 1, maxLength: 10_000 });

/** POST /v1/tools/search on DeepSeek, separate from model-hosted search. */
export const DeepSeekWebSearchRequestSchema = z.looseObject({
	query: searchText.refine((text) => text.trim().length > 0, 'Expected a non-blank search query'),
	count: z.number().multipleOf(1).min(1).max(50).optional(),
	ori_question: searchText.nullish(),
	localization: z.string().optional().describe('IP address used as a localization hint'),
	need_content: z.boolean().optional(),
});

export const DeepSeekWebSearchResultSchema = z.looseObject({
	rerank_score: z.number().min(0).max(3),
	title: z.string(),
	url: z.string(),
	snippet: z.string(),
	summary: z.string(),
	content: z.string(),
	site_name: z.string().nullable(),
	site_icon: z.string().nullable(),
	date: z.iso.datetime({ offset: true }).nullable(),
	authority: z.number().multipleOf(1).min(-1).max(4),
});

export const DeepSeekWebSearchResponseSchema = z.looseObject({ results: z.array(DeepSeekWebSearchResultSchema) });

export type DeepSeekWebSearchRequest = z.infer<typeof DeepSeekWebSearchRequestSchema>;
export type DeepSeekWebSearchResult = z.infer<typeof DeepSeekWebSearchResultSchema>;
export type DeepSeekWebSearchResponse = z.infer<typeof DeepSeekWebSearchResponseSchema>;
