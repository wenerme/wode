// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCreateIssueInputSchema,
	LinearGetIssueInputSchema,
	LinearIssueConnectionSchema,
	LinearIssueSchema,
	LinearListIssueInputSchema,
	LinearUpdateIssueInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issues: list, get, create, and update. */
export const LinearIssueGraphql = Object.freeze({
	listIssue: `query LinearIssues($first: Int!, $after: String, $includeArchived: Boolean!, $filter: IssueFilter) { issues(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.issue} } pageInfo { hasNextPage endCursor } } }`,
	getIssue: `query LinearIssue($id: String!) { issue(id: $id) { ${LinearFragments.issue} } }`,
	createIssue: `mutation LinearIssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { ${LinearFragments.issue} } } }`,
	updateIssue: `mutation LinearIssueUpdate($id: String!, $input: IssueUpdateInput!) { issueUpdate(id: $id, input: $input) { success issue { ${LinearFragments.issue} } } }`,
} as const);

export function createLinearIssueOperations(transport: LinearGraphqlTransport) {
	return {
		async listIssue(input: Parameters<typeof LinearListIssueInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListIssueInputSchema.parse(input);
			const variables = LinearVariableBuilders.issueList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueGraphql.listIssue, variables, options);
			return parseLinearDto(LinearIssueConnectionSchema, unwrapLinearData(data, "issues", false));
		},
		async getIssue(input: Parameters<typeof LinearGetIssueInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetIssueInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueGraphql.getIssue, variables, options);
			return parseLinearDto(LinearIssueSchema, unwrapLinearData(data, "issue", false));
		},
		async createIssue(input: Parameters<typeof LinearCreateIssueInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateIssueInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueGraphql.createIssue, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueSchema, unwrapLinearData(data, "issueCreate.issue", true));
		},
		async updateIssue(input: Parameters<typeof LinearUpdateIssueInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateIssueInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueGraphql.updateIssue, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueSchema, unwrapLinearData(data, "issueUpdate.issue", true));
		},
	};
}
