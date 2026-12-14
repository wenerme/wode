// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearArchiveWorkflowStateInputSchema,
	LinearCreateTeamInputSchema,
	LinearCreateWorkflowStateInputSchema,
	LinearDeleteResultSchema,
	LinearDeleteTeamInputSchema,
	LinearIssueStateSchema,
	LinearTeamSchema,
	LinearUpdateTeamInputSchema,
	LinearUpdateWorkflowStateInputSchema,
	LinearWorkflowStateArchiveResultSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear team and workflow state administration. */
export const LinearGovernanceGraphql = Object.freeze({
	createTeam: `mutation LinearTeamCreate($input: TeamCreateInput!, $copySettingsFromTeamId: String) { teamCreate(input: $input, copySettingsFromTeamId: $copySettingsFromTeamId) { success team { ${LinearFragments.team} } } }`,
	updateTeam: `mutation LinearTeamUpdate($id: String!, $input: TeamUpdateInput!) { teamUpdate(id: $id, input: $input) { success team { ${LinearFragments.team} } } }`,
	deleteTeam: `mutation LinearTeamDelete($id: String!) { teamDelete(id: $id) { success entityId } }`,
	createWorkflowState: `mutation LinearWorkflowStateCreate($input: WorkflowStateCreateInput!) { workflowStateCreate(input: $input) { success workflowState { ${LinearFragments.stateWithTeam} } } }`,
	updateWorkflowState: `mutation LinearWorkflowStateUpdate($id: String!, $input: WorkflowStateUpdateInput!) { workflowStateUpdate(id: $id, input: $input) { success workflowState { ${LinearFragments.stateWithTeam} } } }`,
	archiveWorkflowState: `mutation LinearWorkflowStateArchive($id: String!) { workflowStateArchive(id: $id) { success entity { ${LinearFragments.stateWithTeam} } } }`,
} as const);

export function createLinearGovernanceOperations(transport: LinearGraphqlTransport) {
	return {
		async createTeam(input: Parameters<typeof LinearCreateTeamInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateTeamInputSchema.parse(input);
			const variables = LinearVariableBuilders.teamCreate(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.createTeam, variables, { ...options, retry: false });
			return parseLinearDto(LinearTeamSchema, unwrapLinearData(data, "teamCreate.team", true));
		},
		async updateTeam(input: Parameters<typeof LinearUpdateTeamInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateTeamInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.updateTeam, variables, { ...options, retry: false });
			return parseLinearDto(LinearTeamSchema, unwrapLinearData(data, "teamUpdate.team", true));
		},
		async deleteTeam(input: Parameters<typeof LinearDeleteTeamInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteTeamInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.deleteTeam, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "teamDelete", true));
		},
		async createWorkflowState(input: Parameters<typeof LinearCreateWorkflowStateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateWorkflowStateInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.createWorkflowState, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueStateSchema, unwrapLinearData(data, "workflowStateCreate.workflowState", true));
		},
		async updateWorkflowState(input: Parameters<typeof LinearUpdateWorkflowStateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateWorkflowStateInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.updateWorkflowState, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueStateSchema, unwrapLinearData(data, "workflowStateUpdate.workflowState", true));
		},
		async archiveWorkflowState(input: Parameters<typeof LinearArchiveWorkflowStateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveWorkflowStateInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearGovernanceGraphql.archiveWorkflowState, variables, { ...options, retry: false });
			return parseLinearDto(LinearWorkflowStateArchiveResultSchema, unwrapLinearData(data, "workflowStateArchive", true));
		},
	};
}
