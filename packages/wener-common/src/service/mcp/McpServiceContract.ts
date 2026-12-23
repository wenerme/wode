import { oc, type ContractRouterClient, type InferContractRouterInputs, type InferContractRouterOutputs } from '@orpc/contract';
import { z } from 'zod';
import { defineServiceCapability } from '../registry/ServiceCapability';
import type { ServiceToolMeta } from '../runtime/contract';

const mcp = oc.$meta<ServiceToolMeta>({});
const read = { readOnlyHint: true, destructiveHint: false };
const empty = z.strictObject({}).default({});
const record = z.record(z.string(), z.unknown());
export const McpEmptyInputSchema = empty;
export const McpReadResourceInputSchema = z.strictObject({ uri: z.string().min(1) });
export const McpCallToolInputSchema = z.strictObject({ name: z.string().min(1), arguments: record.default({}) });
export const McpListToolsOutputSchema = z.array(z.looseObject({ name: z.string() }));
export const McpListResourcesOutputSchema = z.array(z.looseObject({ uri: z.string() }));

export const McpServiceContract = {
	status: mcp.input(McpEmptyInputSchema).output(z.object({ serverInfo: record.nullable() }))
		.meta({ ...read, description: 'Initialize a connection and return MCP server information.' }),
	listTools: mcp.input(McpEmptyInputSchema).output(McpListToolsOutputSchema)
		.meta({ ...read, description: 'List MCP tool metadata without calling a tool.' }),
	listResources: mcp.input(McpEmptyInputSchema).output(McpListResourcesOutputSchema)
		.meta({ ...read, description: 'List MCP resources.' }),
	readResource: mcp.input(McpReadResourceInputSchema).output(z.unknown())
		.meta({ ...read, description: 'Read one resource from the MCP server.' }),
	callTool: mcp.input(McpCallToolInputSchema).output(z.unknown())
		.meta({ readOnlyHint: false, destructiveHint: true, writeRisk: 'high-risk-write', description: 'Invoke an MCP tool with potentially destructive effects.' }),
};

export type McpServiceInputs = InferContractRouterInputs<typeof McpServiceContract>;
export type McpServiceOutputs = InferContractRouterOutputs<typeof McpServiceContract>;
export type McpServiceClientContext = { timeoutMs?: number };
export type IMcpServiceContract = ContractRouterClient<typeof McpServiceContract, McpServiceClientContext>;
export interface IMcpService extends IMcpServiceContract, AsyncDisposable {
	readonly type: 'mcp';
	readonly readOnly: boolean;
	close(): Promise<void>;
}
export const McpServiceCapability = defineServiceCapability<IMcpService>('mcp');
