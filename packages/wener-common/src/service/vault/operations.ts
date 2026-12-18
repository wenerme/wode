import { defineContractOperation } from '../runtime/contract';
import { VaultServiceCapability as capability } from './IVaultService';
import { VaultServiceContract as contract } from './VaultServiceContract';

// Opt in explicitly: extending the trusted SDK must never expand the generic tool surface.
export const VaultOperations = {
	status: defineContractOperation({
		capability, contract: contract.status, invoke: (service, input, options) => service.status(input, options),
	}),
	whoami: defineContractOperation({
		capability, contract: contract.whoami, invoke: (service, input, options) => service.whoami(input, options),
	}),
	kvList: defineContractOperation({
		capability, contract: contract.kvList, invoke: (service, input, options) => service.kvList(input, options),
	}),
	kvMetadata: defineContractOperation({
		capability, contract: contract.kvMetadata, invoke: (service, input, options) => service.kvMetadata(input, options),
	}),
};

export const VaultMetadataContract = {
	methods: Object.fromEntries(Object.entries(VaultOperations).map(([name, { tool: { description, inputSchema, outputSchema } }]) =>
		[name, { description, inputSchema, outputSchema }],
	)),
};
