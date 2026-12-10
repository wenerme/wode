// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearArchiveCycleInputSchema,
	LinearCreateCycleInputSchema,
	LinearCycleArchiveResultSchema,
	LinearCycleConnectionSchema,
	LinearCycleSchema,
	LinearGetCycleInputSchema,
	LinearListCyclesInputSchema,
	LinearUpdateCycleInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear cycles: list, get, create, update, and archive. */
export const LinearCycleGraphql = Object.freeze({
	listCycles: `query LinearCycles($first: Int!, $after: String, $includeArchived: Boolean!, $filter: CycleFilter) { cycles(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.cycle} } pageInfo { hasNextPage endCursor } } }`,
	getCycle: `query LinearCycle($id: String!) { cycle(id: $id) { ${LinearFragments.cycle} } }`,
	createCycle: `mutation LinearCycleCreate($input: CycleCreateInput!) { cycleCreate(input: $input) { success cycle { ${LinearFragments.cycle} } } }`,
	updateCycle: `mutation LinearCycleUpdate($id: String!, $input: CycleUpdateInput!) { cycleUpdate(id: $id, input: $input) { success cycle { ${LinearFragments.cycle} } } }`,
	archiveCycle: `mutation LinearCycleArchive($id: String!) { cycleArchive(id: $id) { success entity { ${LinearFragments.cycle} } } }`,
} as const);

export function createLinearCycleOperations(transport: LinearGraphqlTransport) {
	return {
		async listCycles(input: Parameters<typeof LinearListCyclesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListCyclesInputSchema.parse(input);
			const variables = LinearVariableBuilders.cycleList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCycleGraphql.listCycles, variables, options);
			return parseLinearDto(LinearCycleConnectionSchema, unwrapLinearData(data, "cycles", false));
		},
		async getCycle(input: Parameters<typeof LinearGetCycleInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetCycleInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCycleGraphql.getCycle, variables, options);
			return parseLinearDto(LinearCycleSchema, unwrapLinearData(data, "cycle", false));
		},
		async createCycle(input: Parameters<typeof LinearCreateCycleInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateCycleInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCycleGraphql.createCycle, variables, { ...options, retry: false });
			return parseLinearDto(LinearCycleSchema, unwrapLinearData(data, "cycleCreate.cycle", true));
		},
		async updateCycle(input: Parameters<typeof LinearUpdateCycleInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateCycleInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCycleGraphql.updateCycle, variables, { ...options, retry: false });
			return parseLinearDto(LinearCycleSchema, unwrapLinearData(data, "cycleUpdate.cycle", true));
		},
		async archiveCycle(input: Parameters<typeof LinearArchiveCycleInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveCycleInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCycleGraphql.archiveCycle, variables, { ...options, retry: false });
			return parseLinearDto(LinearCycleArchiveResultSchema, unwrapLinearData(data, "cycleArchive", true));
		},
	};
}
