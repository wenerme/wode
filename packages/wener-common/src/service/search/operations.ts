import { defineContractOperation } from '../runtime/contract';
import type { ServiceOperationPolicy } from '../runtime/types';
import { SearchServiceContract } from './SearchServiceContract';
import { SearchServiceCapability } from './ISearchService';

export function defineSearchOperation(policy?: ServiceOperationPolicy) {
	return defineContractOperation({
		capability: SearchServiceCapability,
		contract: SearchServiceContract.search,
		policy,
		invoke: (service, input, options) => service.search(input, options),
	});
}

export const SearchOperations = { search: defineSearchOperation() };
