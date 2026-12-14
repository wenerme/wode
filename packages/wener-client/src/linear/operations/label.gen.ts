// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCreateLabelInputSchema,
	LinearDeleteLabelInputSchema,
	LinearDeleteResultSchema,
	LinearGetLabelInputSchema,
	LinearLabelSchema,
	LinearUpdateLabelInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issue labels: get, create, update, and delete. */
export const LinearLabelGraphql = Object.freeze({
	getLabel: `query LinearLabel($id: String!) { issueLabel(id: $id) { ${LinearFragments.label} } }`,
	createLabel: `mutation LinearLabelCreate($input: IssueLabelCreateInput!) { issueLabelCreate(input: $input) { success issueLabel { ${LinearFragments.label} } } }`,
	updateLabel: `mutation LinearLabelUpdate($id: String!, $input: IssueLabelUpdateInput!) { issueLabelUpdate(id: $id, input: $input) { success issueLabel { ${LinearFragments.label} } } }`,
	deleteLabel: `mutation LinearLabelDelete($id: String!) { issueLabelDelete(id: $id) { success entityId } }`,
} as const);

export function createLinearLabelOperations(transport: LinearGraphqlTransport) {
	return {
		async getLabel(input: Parameters<typeof LinearGetLabelInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetLabelInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearLabelGraphql.getLabel, variables, options);
			return parseLinearDto(LinearLabelSchema, unwrapLinearData(data, "issueLabel", false));
		},
		async createLabel(input: Parameters<typeof LinearCreateLabelInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateLabelInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearLabelGraphql.createLabel, variables, { ...options, retry: false });
			return parseLinearDto(LinearLabelSchema, unwrapLinearData(data, "issueLabelCreate.issueLabel", true));
		},
		async updateLabel(input: Parameters<typeof LinearUpdateLabelInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateLabelInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearLabelGraphql.updateLabel, variables, { ...options, retry: false });
			return parseLinearDto(LinearLabelSchema, unwrapLinearData(data, "issueLabelUpdate.issueLabel", true));
		},
		async deleteLabel(input: Parameters<typeof LinearDeleteLabelInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteLabelInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearLabelGraphql.deleteLabel, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "issueLabelDelete", true));
		},
	};
}
