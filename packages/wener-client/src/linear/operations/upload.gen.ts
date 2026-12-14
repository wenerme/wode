// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearRequestFileUploadInputSchema,
	LinearUploadFileSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear presigned file upload requests for attachments. */
export const LinearUploadGraphql = Object.freeze({
	requestFileUpload: `mutation LinearFileUpload($contentType: String!, $filename: String!, $size: Int!, $makePublic: Boolean) { fileUpload(contentType: $contentType, filename: $filename, size: $size, makePublic: $makePublic) { success uploadFile { ${LinearFragments.uploadFile} } } }`,
} as const);

export function createLinearUploadOperations(transport: LinearGraphqlTransport) {
	return {
		async requestFileUpload(input: Parameters<typeof LinearRequestFileUploadInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearRequestFileUploadInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearUploadGraphql.requestFileUpload, variables, { ...options, retry: false });
			return parseLinearDto(LinearUploadFileSchema, unwrapLinearData(data, "fileUpload.uploadFile", true));
		},
	};
}
