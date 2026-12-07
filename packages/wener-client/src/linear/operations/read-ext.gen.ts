// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearAttachmentConnectionSchema,
	LinearGetProjectInputSchema,
	LinearGetTeamInputSchema,
	LinearGetUserInputSchema,
	LinearIssueConnectionSchema,
	LinearIssueRelationsOutputSchema,
	LinearIssueStateConnectionSchema,
	LinearLabelConnectionSchema,
	LinearListIssueAttachmentsInputSchema,
	LinearListIssueChildrenInputSchema,
	LinearListIssueRelationsInputSchema,
	LinearListLabelsInputSchema,
	LinearListMyIssuesInputSchema,
	LinearListTeamMembersInputSchema,
	LinearListWorkflowStatesInputSchema,
	LinearProjectSchema,
	LinearSearchIssuesInputSchema,
	LinearTeamSchema,
	LinearUserConnectionSchema,
	LinearUserSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Extended Linear read operations: full-text search, assigned issues, labels, relations, attachments, children, and single-entity lookups. */
export const LinearReadExtGraphql = Object.freeze({
	searchIssues: `query LinearSearchIssues($term: String!, $first: Int!, $after: String, $includeArchived: Boolean!, $includeComments: Boolean, $teamId: String, $filter: IssueFilter) { searchIssues(term: $term, first: $first, after: $after, includeArchived: $includeArchived, includeComments: $includeComments, teamId: $teamId, filter: $filter) { nodes { ${LinearFragments.issue} } pageInfo { hasNextPage endCursor } totalCount } }`,
	listMyIssues: `query LinearMyIssues($first: Int!, $after: String, $includeArchived: Boolean!, $filter: IssueFilter) { issues(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.issue} } pageInfo { hasNextPage endCursor } } }`,
	getTeam: `query LinearTeam($id: String!) { team(id: $id) { ${LinearFragments.team} } }`,
	listTeamMembers: `query LinearTeamMembers($teamId: String!, $first: Int!, $after: String, $includeArchived: Boolean!, $filter: UserFilter) { team(id: $teamId) { members(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.user} } pageInfo { hasNextPage endCursor } } } }`,
	getUser: `query LinearUser($id: String!) { user(id: $id) { ${LinearFragments.user} } }`,
	getProject: `query LinearProject($id: String!) { project(id: $id) { ${LinearFragments.project} } }`,
	listLabels: `query LinearLabels($first: Int!, $after: String, $includeArchived: Boolean!, $filter: IssueLabelFilter) { issueLabels(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.label} } pageInfo { hasNextPage endCursor } } }`,
	listWorkflowStates: `query LinearWorkflowStates($first: Int!, $after: String, $includeArchived: Boolean!, $filter: WorkflowStateFilter) { workflowStates(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.stateWithTeam} } pageInfo { hasNextPage endCursor } } }`,
	listIssueRelations: `query LinearIssueRelations($issueId: String!, $first: Int!, $after: String) { issue(id: $issueId) { id identifier relations(first: $first, after: $after) { nodes { ${LinearFragments.relation} } pageInfo { hasNextPage endCursor } } inverseRelations(first: $first, after: $after) { nodes { ${LinearFragments.relation} } pageInfo { hasNextPage endCursor } } } }`,
	listIssueAttachments: `query LinearIssueAttachments($issueId: String!, $first: Int!, $after: String) { issue(id: $issueId) { attachments(first: $first, after: $after) { nodes { ${LinearFragments.attachment} } pageInfo { hasNextPage endCursor } } } }`,
	listIssueChildren: `query LinearIssueChildren($issueId: String!, $first: Int!, $after: String, $includeArchived: Boolean!) { issue(id: $issueId) { children(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.issue} } pageInfo { hasNextPage endCursor } } } }`,
} as const);

export function createLinearReadExtOperations(transport: LinearGraphqlTransport) {
	return {
		async searchIssues(input: Parameters<typeof LinearSearchIssuesInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearSearchIssuesInputSchema.parse(input);
			const variables = LinearVariableBuilders.searchIssues(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.searchIssues, variables, options);
			return parseLinearDto(LinearIssueConnectionSchema, unwrapLinearData(data, "searchIssues", false));
		},
		async listMyIssues(input: Parameters<typeof LinearListMyIssuesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListMyIssuesInputSchema.parse(input);
			const variables = LinearVariableBuilders.myIssues(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listMyIssues, variables, options);
			return parseLinearDto(LinearIssueConnectionSchema, unwrapLinearData(data, "issues", false));
		},
		async getTeam(input: Parameters<typeof LinearGetTeamInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetTeamInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.getTeam, variables, options);
			return parseLinearDto(LinearTeamSchema, unwrapLinearData(data, "team", false));
		},
		async listTeamMembers(input: Parameters<typeof LinearListTeamMembersInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListTeamMembersInputSchema.parse(input);
			const variables = LinearVariableBuilders.teamMembers(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listTeamMembers, variables, options);
			return parseLinearDto(LinearUserConnectionSchema, unwrapLinearData(data, "team.members", false));
		},
		async getUser(input: Parameters<typeof LinearGetUserInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetUserInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.getUser, variables, options);
			return parseLinearDto(LinearUserSchema, unwrapLinearData(data, "user", false));
		},
		async getProject(input: Parameters<typeof LinearGetProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.getProject, variables, options);
			return parseLinearDto(LinearProjectSchema, unwrapLinearData(data, "project", false));
		},
		async listLabels(input: Parameters<typeof LinearListLabelsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListLabelsInputSchema.parse(input);
			const variables = LinearVariableBuilders.labelList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listLabels, variables, options);
			return parseLinearDto(LinearLabelConnectionSchema, unwrapLinearData(data, "issueLabels", false));
		},
		async listWorkflowStates(input: Parameters<typeof LinearListWorkflowStatesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListWorkflowStatesInputSchema.parse(input);
			const variables = LinearVariableBuilders.workflowStateList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listWorkflowStates, variables, options);
			return parseLinearDto(LinearIssueStateConnectionSchema, unwrapLinearData(data, "workflowStates", false));
		},
		async listIssueRelations(input: Parameters<typeof LinearListIssueRelationsInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListIssueRelationsInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listIssueRelations, variables, options);
			return parseLinearDto(LinearIssueRelationsOutputSchema, unwrapLinearData(data, "issue", false));
		},
		async listIssueAttachments(input: Parameters<typeof LinearListIssueAttachmentsInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListIssueAttachmentsInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listIssueAttachments, variables, options);
			return parseLinearDto(LinearAttachmentConnectionSchema, unwrapLinearData(data, "issue.attachments", false));
		},
		async listIssueChildren(input: Parameters<typeof LinearListIssueChildrenInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListIssueChildrenInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReadExtGraphql.listIssueChildren, variables, options);
			return parseLinearDto(LinearIssueConnectionSchema, unwrapLinearData(data, "issue.children", false));
		},
	};
}
