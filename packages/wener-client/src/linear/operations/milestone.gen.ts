// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCreateMilestoneInputSchema,
	LinearDeleteMilestoneInputSchema,
	LinearDeleteResultSchema,
	LinearGetMilestoneInputSchema,
	LinearListMilestonesInputSchema,
	LinearProjectMilestoneConnectionSchema,
	LinearProjectMilestoneSchema,
	LinearUpdateMilestoneInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear project milestones: list, get, create, update, and delete. */
export const LinearMilestoneGraphql = Object.freeze({
	listMilestones: `query LinearProjectMilestones($projectId: String!, $first: Int!, $after: String, $includeArchived: Boolean!) { project(id: $projectId) { projectMilestones(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.milestone} } pageInfo { hasNextPage endCursor } } } }`,
	getMilestone: `query LinearProjectMilestone($id: String!) { projectMilestone(id: $id) { ${LinearFragments.milestone} } }`,
	createMilestone: `mutation LinearProjectMilestoneCreate($input: ProjectMilestoneCreateInput!) { projectMilestoneCreate(input: $input) { success projectMilestone { ${LinearFragments.milestone} } } }`,
	updateMilestone: `mutation LinearProjectMilestoneUpdate($id: String!, $input: ProjectMilestoneUpdateInput!) { projectMilestoneUpdate(id: $id, input: $input) { success projectMilestone { ${LinearFragments.milestone} } } }`,
	deleteMilestone: `mutation LinearProjectMilestoneDelete($id: String!) { projectMilestoneDelete(id: $id) { success entityId } }`,
} as const);

export function createLinearMilestoneOperations(transport: LinearGraphqlTransport) {
	return {
		async listMilestones(input: Parameters<typeof LinearListMilestonesInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListMilestonesInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearMilestoneGraphql.listMilestones, variables, options);
			return parseLinearDto(LinearProjectMilestoneConnectionSchema, unwrapLinearData(data, "project.projectMilestones", false));
		},
		async getMilestone(input: Parameters<typeof LinearGetMilestoneInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetMilestoneInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearMilestoneGraphql.getMilestone, variables, options);
			return parseLinearDto(LinearProjectMilestoneSchema, unwrapLinearData(data, "projectMilestone", false));
		},
		async createMilestone(input: Parameters<typeof LinearCreateMilestoneInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateMilestoneInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearMilestoneGraphql.createMilestone, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectMilestoneSchema, unwrapLinearData(data, "projectMilestoneCreate.projectMilestone", true));
		},
		async updateMilestone(input: Parameters<typeof LinearUpdateMilestoneInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateMilestoneInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearMilestoneGraphql.updateMilestone, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectMilestoneSchema, unwrapLinearData(data, "projectMilestoneUpdate.projectMilestone", true));
		},
		async deleteMilestone(input: Parameters<typeof LinearDeleteMilestoneInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteMilestoneInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearMilestoneGraphql.deleteMilestone, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "projectMilestoneDelete", true));
		},
	};
}
