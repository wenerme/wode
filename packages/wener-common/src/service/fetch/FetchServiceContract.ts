import {
	WebFetchRequestSchema as FetchRequestSchema,
	WebFetchResponseSchema as FetchResponseSchema,
} from '@wener/client/api/tools/schema';
import {
	oc,
	type ContractRouterClient,
	type InferContractRouterInputs,
	type InferContractRouterOutputs,
} from '@orpc/contract';
import type { ServiceToolMeta } from '../runtime/contract';

export {
	type WebFetchRequest as FetchRequest,
	WebFetchRequestSchema as FetchRequestSchema,
	type WebFetchResponse as FetchResponse,
	WebFetchResponseSchema as FetchResponseSchema,
} from '@wener/client/api/tools/schema';

const readOnlyTool: ServiceToolMeta = { readOnlyHint: true, destructiveHint: false };
export const FetchServiceContract = {
	fetch: oc.input(FetchRequestSchema).output(FetchResponseSchema).meta(readOnlyTool),
};

export type FetchServiceInputs = InferContractRouterInputs<typeof FetchServiceContract>;
export type FetchServiceOutputs = InferContractRouterOutputs<typeof FetchServiceContract>;
/** No per-call context settings; cancellation continues to use options.signal. */
export type FetchServiceClientContext = Record<string, never>;
export type IFetchServiceContract = ContractRouterClient<typeof FetchServiceContract, FetchServiceClientContext>;
export type FetchServiceCallOptions = NonNullable<Parameters<IFetchServiceContract['fetch']>[1]>;
