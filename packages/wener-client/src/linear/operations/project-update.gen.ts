// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearArchiveProjectUpdateInputSchema,
	LinearCreateProjectUpdateInputSchema,
	LinearGetProjectUpdateInputSchema,
	LinearListProjectUpdatesInputSchema,
	LinearProjectUpdateArchiveResultSchema,
	LinearProjectUpdateConnectionSchema,
	LinearProjectUpdateSchema,
	LinearUpdateProjectUpdateInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear project updates: list, get, create, update, and archive. */
export const LinearProjectUpdateGraphql = Object.freeze({
	listProjectUpdates: `query LinearProjectUpdates($first: Int!, $after: String, $includeArchived: Boolean!, $filter: ProjectUpdateFilter) { projectUpdates(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.projectUpdate} } pageInfo { hasNextPage endCursor } } }`,
	getProjectUpdate: `query LinearProjectUpdateGet($id: String!) { projectUpdate(id: $id) { ${LinearFragments.projectUpdate} } }`,
	createProjectUpdate: `mutation LinearProjectUpdateCreate($input: ProjectUpdateCreateInput!) { projectUpdateCreate(input: $input) { success projectUpdate { ${LinearFragments.projectUpdate} } } }`,
	updateProjectUpdate: `mutation LinearProjectUpdateUpdate($id: String!, $input: ProjectUpdateUpdateInput!) { projectUpdateUpdate(id: $id, input: $input) { success projectUpdate { ${LinearFragments.projectUpdate} } } }`,
	archiveProjectUpdate: `mutation LinearProjectUpdateArchive($id: String!) { projectUpdateArchive(id: $id) { success entity { ${LinearFragments.projectUpdate} } } }`,
} as const);

export function createLinearProjectUpdateOperations(transport: LinearGraphqlTransport) {
	return {
		async listProjectUpdates(input: Parameters<typeof LinearListProjectUpdatesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListProjectUpdatesInputSchema.parse(input);
			const variables = LinearVariableBuilders.projectUpdateList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectUpdateGraphql.listProjectUpdates, variables, options);
			return parseLinearDto(LinearProjectUpdateConnectionSchema, unwrapLinearData(data, "projectUpdates", false));
		},
		async getProjectUpdate(input: Parameters<typeof LinearGetProjectUpdateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetProjectUpdateInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectUpdateGraphql.getProjectUpdate, variables, options);
			return parseLinearDto(LinearProjectUpdateSchema, unwrapLinearData(data, "projectUpdate", false));
		},
		async createProjectUpdate(input: Parameters<typeof LinearCreateProjectUpdateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateProjectUpdateInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectUpdateGraphql.createProjectUpdate, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectUpdateSchema, unwrapLinearData(data, "projectUpdateCreate.projectUpdate", true));
		},
		async updateProjectUpdate(input: Parameters<typeof LinearUpdateProjectUpdateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateProjectUpdateInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectUpdateGraphql.updateProjectUpdate, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectUpdateSchema, unwrapLinearData(data, "projectUpdateUpdate.projectUpdate", true));
		},
		async archiveProjectUpdate(input: Parameters<typeof LinearArchiveProjectUpdateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveProjectUpdateInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectUpdateGraphql.archiveProjectUpdate, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectUpdateArchiveResultSchema, unwrapLinearData(data, "projectUpdateArchive", true));
		},
	};
}
