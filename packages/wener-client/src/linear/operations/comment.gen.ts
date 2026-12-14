// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCommentConnectionSchema,
	LinearCommentSchema,
	LinearCreateCommentInputSchema,
	LinearListCommentInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issue comments: list and create. */
export const LinearCommentGraphql = Object.freeze({
	listComment: `query LinearComments($issueId: String!, $first: Int!, $after: String) { issue(id: $issueId) { comments(first: $first, after: $after) { nodes { ${LinearFragments.comment} } pageInfo { hasNextPage endCursor } } } }`,
	createComment: `mutation LinearCommentCreate($input: CommentCreateInput!) { commentCreate(input: $input) { success comment { ${LinearFragments.comment} } } }`,
} as const);

export function createLinearCommentOperations(transport: LinearGraphqlTransport) {
	return {
		async listComment(input: Parameters<typeof LinearListCommentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListCommentInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentGraphql.listComment, variables, options);
			return parseLinearDto(LinearCommentConnectionSchema, unwrapLinearData(data, "issue.comments", false));
		},
		async createComment(input: Parameters<typeof LinearCreateCommentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateCommentInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentGraphql.createComment, variables, { ...options, retry: false });
			return parseLinearDto(LinearCommentSchema, unwrapLinearData(data, "commentCreate.comment", true));
		},
	};
}
