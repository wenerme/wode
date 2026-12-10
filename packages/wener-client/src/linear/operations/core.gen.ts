// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearEmptyInputSchema,
	LinearIssueStateConnectionSchema,
	LinearListIssueStateInputSchema,
	LinearListProjectInputSchema,
	LinearListTeamInputSchema,
	LinearListUserInputSchema,
	LinearProjectConnectionSchema,
	LinearTeamConnectionSchema,
	LinearUserConnectionSchema,
	LinearViewerSchema,
	LinearWhoamiInputSchema,
	LinearWhoamiOutputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Core Linear identity, teams, workflow states, users, and projects. */
export const LinearCoreGraphql = Object.freeze({
	whoami: `query LinearViewer { viewer { ${LinearFragments.user} } }`,
	getViewer: `query LinearViewer { viewer { ${LinearFragments.user} } }`,
	listTeam: `query LinearTeams($first: Int!, $after: String, $includeArchived: Boolean!) { teams(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.team} } pageInfo { hasNextPage endCursor } } }`,
	listIssueState: `query LinearIssueStates($teamId: String!, $first: Int!, $after: String) { team(id: $teamId) { states(first: $first, after: $after) { nodes { ${LinearFragments.state} } pageInfo { hasNextPage endCursor } } } }`,
	listUser: `query LinearUsers($first: Int!, $after: String, $includeArchived: Boolean!, $filter: UserFilter) { users(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.user} } pageInfo { hasNextPage endCursor } } }`,
	listProject: `query LinearProjects($first: Int!, $after: String, $includeArchived: Boolean!, $filter: ProjectFilter) { projects(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.project} } pageInfo { hasNextPage endCursor } } }`,
} as const);

export function createLinearCoreOperations(transport: LinearGraphqlTransport) {
	return {
		async whoami(options?: LinearCallOptions) {
			const data = await transport.request(LinearCoreGraphql.whoami, {}, options);
			return parseLinearDto(LinearWhoamiOutputSchema, unwrapLinearData(data, "viewer", false));
		},
		async getViewer(options?: LinearCallOptions) {
			const data = await transport.request(LinearCoreGraphql.getViewer, {}, options);
			return parseLinearDto(LinearViewerSchema, unwrapLinearData(data, "viewer", false));
		},
		async listTeam(input: Parameters<typeof LinearListTeamInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListTeamInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCoreGraphql.listTeam, variables, options);
			return parseLinearDto(LinearTeamConnectionSchema, unwrapLinearData(data, "teams", false));
		},
		async listIssueState(input: Parameters<typeof LinearListIssueStateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListIssueStateInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCoreGraphql.listIssueState, variables, options);
			return parseLinearDto(LinearIssueStateConnectionSchema, unwrapLinearData(data, "team.states", false));
		},
		async listUser(input: Parameters<typeof LinearListUserInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListUserInputSchema.parse(input);
			const variables = LinearVariableBuilders.userList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCoreGraphql.listUser, variables, options);
			return parseLinearDto(LinearUserConnectionSchema, unwrapLinearData(data, "users", false));
		},
		async listProject(input: Parameters<typeof LinearListProjectInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.projectList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCoreGraphql.listProject, variables, options);
			return parseLinearDto(LinearProjectConnectionSchema, unwrapLinearData(data, "projects", false));
		},
	};
}
