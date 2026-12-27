import {
	WebSearchRequestSchema as SearchRequestSchema,
	WebSearchResponseSchema as SearchResponseSchema,
} from '@wener/client/api/tools/schema';
import {
	oc,
	type ContractRouterClient,
	type InferContractRouterInputs,
	type InferContractRouterOutputs,
} from '@orpc/contract';
import type { ServiceToolMeta } from '../runtime/contract';

export {
	type WebContentOptions as SearchContentOptions,
	WebContentOptionsSchema as SearchContentOptionsSchema,
	type WebSearchRequest as SearchRequest,
	WebSearchRequestSchema as SearchRequestSchema,
	type WebSearchResponse as SearchResponse,
	WebSearchResponseSchema as SearchResponseSchema,
	type WebSearchResultItem as SearchResultItem,
	WebSearchResultItemSchema as SearchResultItemSchema,
} from '@wener/client/api/tools/schema';

const readOnlyTool: ServiceToolMeta = { readOnlyHint: true, destructiveHint: false };
export const SearchServiceContract = {
	search: oc.input(SearchRequestSchema).output(SearchResponseSchema).meta(readOnlyTool),
};

export type SearchServiceInputs = InferContractRouterInputs<typeof SearchServiceContract>;
export type SearchServiceOutputs = InferContractRouterOutputs<typeof SearchServiceContract>;
/** Search currently supports cancellation only; no per-call transport context is defined. */
export type SearchServiceClientContext = Record<string, never>;
export type ISearchServiceContract = ContractRouterClient<typeof SearchServiceContract, SearchServiceClientContext>;
export type SearchServiceCallOptions = NonNullable<Parameters<ISearchServiceContract['search']>[1]>;
