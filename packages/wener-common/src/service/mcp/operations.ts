import { defineContractOperation } from '../runtime/contract';
import { McpServiceCapability as capability, McpServiceContract } from './McpServiceContract';

export const McpOperations = {
	status: defineContractOperation({
		capability, contract: McpServiceContract.status,
		invoke: (service, input, options) => service.status(input, options),
	}),
	listTools: defineContractOperation({
		capability, contract: McpServiceContract.listTools,
		invoke: (service, input, options) => service.listTools(input, options),
	}),
	listResources: defineContractOperation({
		capability, contract: McpServiceContract.listResources,
		invoke: (service, input, options) => service.listResources(input, options),
	}),
	readResource: defineContractOperation({
		capability, contract: McpServiceContract.readResource,
		invoke: (service, input, options) => service.readResource(input, options),
	}),
	callTool: defineContractOperation({
		capability, contract: McpServiceContract.callTool,
		invoke: (service, input, options) => service.callTool(input, options),
	}),
};
