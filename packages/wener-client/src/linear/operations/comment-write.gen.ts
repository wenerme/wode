// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCommentSchema,
	LinearDeleteResultSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear comment mutations: update, resolve, unresolve, and delete. */
export const LinearCommentWriteGraphql = Object.freeze({
	updateComment: `mutation LinearCommentUpdate($id: String!, $input: CommentUpdateInput!) { commentUpdate(id: $id, input: $input) { success comment { ${LinearFragments.comment} } } }`,
	resolveComment: `mutation LinearCommentResolve($id: String!, $resolvingCommentId: String) { commentResolve(id: $id, resolvingCommentId: $resolvingCommentId) { success comment { ${LinearFragments.comment} } } }`,
	unresolveComment: `mutation LinearCommentUnresolve($id: String!) { commentUnresolve(id: $id) { success comment { ${LinearFragments.comment} } } }`,
	deleteComment: `mutation LinearCommentDelete($id: String!) { commentDelete(id: $id) { success entityId } }`,
} as const);

export function createLinearCommentWriteOperations(transport: LinearGraphqlTransport) {
	return {
		async updateComment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentWriteGraphql.updateComment, variables, { ...options, retry: false });
			return parseLinearDto(LinearCommentSchema, unwrapLinearData(data, "commentUpdate.comment", true));
		},
		async resolveComment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentWriteGraphql.resolveComment, variables, { ...options, retry: false });
			return parseLinearDto(LinearCommentSchema, unwrapLinearData(data, "commentResolve.comment", true));
		},
		async unresolveComment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentWriteGraphql.unresolveComment, variables, { ...options, retry: false });
			return parseLinearDto(LinearCommentSchema, unwrapLinearData(data, "commentUnresolve.comment", true));
		},
		async deleteComment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearCommentWriteGraphql.deleteComment, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "commentDelete", true));
		},
	};
}
