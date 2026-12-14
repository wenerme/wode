// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearIssueArchiveResultSchema,
	LinearIssueSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issue lifecycle and label mutations: archive, unarchive, delete, add-label, remove-label. */
export const LinearIssueWriteGraphql = Object.freeze({
	archiveIssue: `mutation LinearIssueArchive($id: String!, $trash: Boolean) { issueArchive(id: $id, trash: $trash) { success entity { ${LinearFragments.issue} } } }`,
	unarchiveIssue: `mutation LinearIssueUnarchive($id: String!) { issueUnarchive(id: $id) { success entity { ${LinearFragments.issue} } } }`,
	deleteIssue: `mutation LinearIssueDelete($id: String!, $permanentlyDelete: Boolean) { issueDelete(id: $id, permanentlyDelete: $permanentlyDelete) { success entity { ${LinearFragments.issue} } } }`,
	addIssueLabel: `mutation LinearIssueAddLabel($id: String!, $labelId: String!) { issueAddLabel(id: $id, labelId: $labelId) { success issue { ${LinearFragments.issue} } } }`,
	removeIssueLabel: `mutation LinearIssueRemoveLabel($id: String!, $labelId: String!) { issueRemoveLabel(id: $id, labelId: $labelId) { success issue { ${LinearFragments.issue} } } }`,
} as const);

export function createLinearIssueWriteOperations(transport: LinearGraphqlTransport) {
	return {
		async archiveIssue(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueWriteGraphql.archiveIssue, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueArchiveResultSchema, unwrapLinearData(data, "issueArchive", true));
		},
		async unarchiveIssue(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueWriteGraphql.unarchiveIssue, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueArchiveResultSchema, unwrapLinearData(data, "issueUnarchive", true));
		},
		async deleteIssue(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueWriteGraphql.deleteIssue, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueArchiveResultSchema, unwrapLinearData(data, "issueDelete", true));
		},
		async addIssueLabel(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueWriteGraphql.addIssueLabel, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueSchema, unwrapLinearData(data, "issueAddLabel.issue", true));
		},
		async removeIssueLabel(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearIssueWriteGraphql.removeIssueLabel, variables, { ...options, retry: false });
			return parseLinearDto(LinearIssueSchema, unwrapLinearData(data, "issueRemoveLabel.issue", true));
		},
	};
}
