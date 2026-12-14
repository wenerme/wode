// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearDeleteResultSchema,
	LinearIssueRelationSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issue relations: add and delete issue links (blocks, duplicate, related, similar). */
export const LinearRelationGraphql = Object.freeze({
	createIssueRelation: `mutation LinearIssueRelationCreate($input: IssueRelationCreateInput!) { issueRelationCreate(input: $input) { success issueRelation { ${LinearFragments.issueRelation} } } }`,
	deleteIssueRelation: `mutation LinearIssueRelationDelete($id: String!) { issueRelationDelete(id: $id) { success entityId } }`,
} as const);

export function createLinearRelationOperations(transport: LinearGraphqlTransport) {
	return {
		async createIssueRelation(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearRelationGraphql.createIssueRelation, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueRelationSchema, unwrapLinearData(data, "issueRelationCreate.issueRelation", true));
		},
		async deleteIssueRelation(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearRelationGraphql.deleteIssueRelation, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "issueRelationDelete", true));
		},
	};
}
