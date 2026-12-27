import { defineContractOperation } from '../runtime/contract';
import type { ServiceOperationPolicy } from '../runtime/types';
import { FetchServiceContract } from './FetchServiceContract';
import { FetchServiceCapability } from './IFetchService';

export function defineFetchOperation(policy?: ServiceOperationPolicy) {
	return defineContractOperation({
		capability: FetchServiceCapability,
		contract: FetchServiceContract.fetch,
		policy,
		invoke: (service, input, options) => service.fetch(input, options),
	});
}

export const FetchOperations = { fetch: defineFetchOperation() };
