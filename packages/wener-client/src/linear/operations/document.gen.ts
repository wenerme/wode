// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearCreateDocumentInputSchema,
	LinearDeleteDocumentInputSchema,
	LinearDocumentArchiveResultSchema,
	LinearDocumentConnectionSchema,
	LinearDocumentSchema,
	LinearGetDocumentInputSchema,
	LinearListDocumentsInputSchema,
	LinearSearchDocumentsInputSchema,
	LinearUpdateDocumentInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear documents: list, search, get, create, update, and delete. */
export const LinearDocumentGraphql = Object.freeze({
	listDocuments: `query LinearDocuments($first: Int!, $after: String, $includeArchived: Boolean!, $filter: DocumentFilter) { documents(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.document} } pageInfo { hasNextPage endCursor } } }`,
	searchDocuments: `query LinearSearchDocuments($term: String!, $first: Int!, $after: String, $includeArchived: Boolean!, $includeComments: Boolean, $teamId: String) { searchDocuments(term: $term, first: $first, after: $after, includeArchived: $includeArchived, includeComments: $includeComments, teamId: $teamId) { nodes { ${LinearFragments.document} } pageInfo { hasNextPage endCursor } totalCount } }`,
	getDocument: `query LinearDocument($id: String!) { document(id: $id) { ${LinearFragments.document} } }`,
	createDocument: `mutation LinearDocumentCreate($input: DocumentCreateInput!) { documentCreate(input: $input) { success document { ${LinearFragments.document} } } }`,
	updateDocument: `mutation LinearDocumentUpdate($id: String!, $input: DocumentUpdateInput!) { documentUpdate(id: $id, input: $input) { success document { ${LinearFragments.document} } } }`,
	deleteDocument: `mutation LinearDocumentDelete($id: String!) { documentDelete(id: $id) { success entity { ${LinearFragments.document} } } }`,
} as const);

export function createLinearDocumentOperations(transport: LinearGraphqlTransport) {
	return {
		async listDocuments(input: Parameters<typeof LinearListDocumentsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListDocumentsInputSchema.parse(input);
			const variables = LinearVariableBuilders.documentList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.listDocuments, variables, options);
			return parseLinearDto(LinearDocumentConnectionSchema, unwrapLinearData(data, "documents", false));
		},
		async searchDocuments(input: Parameters<typeof LinearSearchDocumentsInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearSearchDocumentsInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.searchDocuments, variables, options);
			return parseLinearDto(LinearDocumentConnectionSchema, unwrapLinearData(data, "searchDocuments", false));
		},
		async getDocument(input: Parameters<typeof LinearGetDocumentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetDocumentInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.getDocument, variables, options);
			return parseLinearDto(LinearDocumentSchema, unwrapLinearData(data, "document", false));
		},
		async createDocument(input: Parameters<typeof LinearCreateDocumentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateDocumentInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.createDocument, variables, { ...options, retry: false });
			return parseLinearDto(LinearDocumentSchema, unwrapLinearData(data, "documentCreate.document", true));
		},
		async updateDocument(input: Parameters<typeof LinearUpdateDocumentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateDocumentInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.updateDocument, variables, { ...options, retry: false });
			return parseLinearDto(LinearDocumentSchema, unwrapLinearData(data, "documentUpdate.document", true));
		},
		async deleteDocument(input: Parameters<typeof LinearDeleteDocumentInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteDocumentInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearDocumentGraphql.deleteDocument, variables, { ...options, retry: false });
			return parseLinearDto(LinearDocumentArchiveResultSchema, unwrapLinearData(data, "documentDelete", true));
		},
	};
}
