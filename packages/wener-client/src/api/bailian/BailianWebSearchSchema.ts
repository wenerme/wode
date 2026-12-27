import { z } from 'zod';

/** The full `search_options` catalog documented for DashScope. */
export const BailianWebSearchOptionsSchema = z.looseObject({
	search_strategy: z.enum(['turbo', 'max', 'agent', 'agent_max']).nullish(),
	forced_search: z.boolean().nullish(),
	enable_source: z.boolean().nullish(),
	enable_citation: z.boolean().nullish(),
	citation_format: z.literal(['[<number>]', '[ref_<number>]']).nullish(),
	enable_search_extension: z.boolean().nullish(),
	freshness: z.literal([7, 30, 180, 365]).nullish(),
	assigned_site_list: z.array(z.string()).max(25).nullish(),
	intention_options: z.looseObject({ prompt_intervene: z.string().nullish() }).nullish(),
	prepend_search_result: z.boolean().nullish(),
});

/** Only the options documented as supported in Chat Completions. */
export const BailianChatWebSearchOptionsSchema = BailianWebSearchOptionsSchema.pick({
	search_strategy: true,
	forced_search: true,
	enable_search_extension: true,
	freshness: true,
	assigned_site_list: true,
});

/** Search-related fields inside a native DashScope request's `parameters`. */
export const BailianDashScopeWebSearchParametersSchema = z.looseObject({
	enable_search: z.boolean().nullish(),
	search_options: BailianWebSearchOptionsSchema.nullish(),
	enable_text_image_mixed: z.boolean().nullish(),
});

/** Bailian extensions at the top level of the Chat Completions request body. */
export const BailianChatWebSearchBodySchema = BailianDashScopeWebSearchParametersSchema.extend({
	search_options: BailianChatWebSearchOptionsSchema.nullish(),
	include_tool_usage: z.boolean().nullish(),
});

export const BailianDashScopeWebSearchInfoSchema = z.looseObject({
	search_results: z
		.array(
			z.looseObject({
				index: z.int().nullish(),
				title: z.string().nullish(),
				url: z.string().nullish(),
				site_name: z.string().nullish(),
				icon: z.string().nullish(),
			}),
		)
		.nullish(),
	extra_tool_info: z.array(z.looseObject({ result: z.string().nullish(), tool: z.string().nullish() })).nullish(),
});

const searchUsage = z.looseObject({ count: z.int().nullish(), strategy: z.string().nullish() });

/** Only the documented search fields, not a DashScope response envelope. */
export const BailianDashScopeWebSearchResultSchema = z.looseObject({
	output: z.looseObject({ search_info: BailianDashScopeWebSearchInfoSchema.nullish() }).nullish(),
	usage: z.looseObject({ plugins: z.looseObject({ search: searchUsage.nullish() }).nullish() }).nullish(),
});

/** Chat documents search billing at `usage.x_tools.search`, not native `output.search_info`. */
export const BailianChatWebSearchResultSchema = z.looseObject({
	usage: z.looseObject({ x_tools: z.looseObject({ search: searchUsage.nullish() }).nullish() }).nullish(),
});

export type BailianWebSearchOptions = z.infer<typeof BailianWebSearchOptionsSchema>;
export type BailianChatWebSearchOptions = z.infer<typeof BailianChatWebSearchOptionsSchema>;
export type BailianDashScopeWebSearchParameters = z.infer<typeof BailianDashScopeWebSearchParametersSchema>;
export type BailianChatWebSearchBody = z.infer<typeof BailianChatWebSearchBodySchema>;
export type BailianDashScopeWebSearchInfo = z.infer<typeof BailianDashScopeWebSearchInfoSchema>;
export type BailianDashScopeWebSearchResult = z.infer<typeof BailianDashScopeWebSearchResultSchema>;
export type BailianChatWebSearchResult = z.infer<typeof BailianChatWebSearchResultSchema>;
