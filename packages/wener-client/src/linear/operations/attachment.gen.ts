// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearAttachmentSchema,
	LinearDeleteResultSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear issue attachments and external links: create/link, update, and delete. */
export const LinearAttachmentGraphql = Object.freeze({
	createAttachment: `mutation LinearAttachmentCreate($input: AttachmentCreateInput!) { attachmentCreate(input: $input) { success attachment { ${LinearFragments.attachment} } } }`,
	updateAttachment: `mutation LinearAttachmentUpdate($id: String!, $input: AttachmentUpdateInput!) { attachmentUpdate(id: $id, input: $input) { success attachment { ${LinearFragments.attachment} } } }`,
	deleteAttachment: `mutation LinearAttachmentDelete($id: String!) { attachmentDelete(id: $id) { success entityId } }`,
} as const);

export function createLinearAttachmentOperations(transport: LinearGraphqlTransport) {
	return {
		async createAttachment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.attachmentCreate(parsed as Record<string, unknown>);
			const data = await transport.request(LinearAttachmentGraphql.createAttachment, variables, { ...options, retry: false });
			return parseLinearDto(LinearAttachmentSchema, unwrapLinearData(data, "attachmentCreate.attachment", true));
		},
		async updateAttachment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearAttachmentGraphql.updateAttachment, variables, { ...options, retry: false });
			return parseLinearDto(LinearAttachmentSchema, unwrapLinearData(data, "attachmentUpdate.attachment", true));
		},
		async deleteAttachment(input: Record<string, unknown>, options?: LinearCallOptions) {
			const parsed = input;
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearAttachmentGraphql.deleteAttachment, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "attachmentDelete", true));
		},
	};
}
