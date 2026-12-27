import { z } from 'zod';

// These options have the same wire contract for direct and Chat searches. The intent types differ.
export const searchOptions = z
	.looseObject({
		search_engine: z.enum(['search_std', 'search_pro', 'search_pro_sogou', 'search_pro_quark']),
		count: z.number().int().min(1).max(50).optional(),
		search_domain_filter: z.string().optional(),
		search_recency_filter: z.enum(['oneDay', 'oneWeek', 'oneMonth', 'oneYear', 'noLimit']).optional(),
		content_size: z.enum(['medium', 'high']).optional(),
	})
	.refine(
		({ search_engine, count }) => search_engine !== 'search_pro_sogou' || count === undefined || count % 10 === 0,
		{
			path: ['count'],
			message: 'Sogou accepts 10, 20, 30, 40 or 50 results',
		},
	);

/** POST /api/paas/v4/web_search request body. */
export const BigModelWebSearchRequestSchema = searchOptions.safeExtend({
	search_query: z.string().max(70),
	search_intent: z.boolean(),
	request_id: z.string().min(6).max(64).optional(),
	user_id: z.string().min(6).max(128).optional(),
});

export const BigModelWebSearchResultSchema = z.looseObject({
	title: z.string().optional(),
	content: z.string().optional(),
	link: z.string().optional(),
	media: z.string().optional(),
	icon: z.string().optional(),
	refer: z.string().optional(),
	publish_date: z.string().optional(),
});

/** POST /api/paas/v4/web_search success body. */
export const BigModelWebSearchResponseSchema = z.looseObject({
	id: z.string().optional(),
	created: z.number().int().optional(),
	request_id: z.string().optional(),
	search_intent: z
		.array(
			z.looseObject({
				query: z.string().optional(),
				intent: z.enum(['SEARCH_ALL', 'SEARCH_NONE', 'SEARCH_ALWAYS']).optional(),
				keywords: z.string().optional(),
			}),
		)
		.optional(),
	search_result: z.array(BigModelWebSearchResultSchema).optional(),
});

export type BigModelWebSearchRequest = z.infer<typeof BigModelWebSearchRequestSchema>;
export type BigModelWebSearchResponse = z.infer<typeof BigModelWebSearchResponseSchema>;
export type BigModelWebSearchResult = z.infer<typeof BigModelWebSearchResultSchema>;
