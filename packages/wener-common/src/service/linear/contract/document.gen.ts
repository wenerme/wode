// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearDocumentMethodInputs, LinearDocumentMethodOutputs } from '../schema/document.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear documents: list, search, get, create, update, and delete. */
export const LinearDocumentContract = {
	listDocuments: linear
		.input(LinearDocumentMethodInputs.listDocuments)
		.output(LinearDocumentMethodOutputs.listDocuments)
		.meta(linearRead("List documents with cursor pagination, relation filters, title search, and GraphQL filters.")),
	searchDocuments: linear
		.input(LinearDocumentMethodInputs.searchDocuments)
		.output(LinearDocumentMethodOutputs.searchDocuments)
		.meta(linearRead("Search documents by full-text relevance with optional team boost and comment matching.")),
	getDocument: linear
		.input(LinearDocumentMethodInputs.getDocument)
		.output(LinearDocumentMethodOutputs.getDocument)
		.meta(linearRead("Get a single document by ID.")),
	createDocument: linear
		.input(LinearDocumentMethodInputs.createDocument)
		.output(LinearDocumentMethodOutputs.createDocument)
		.meta(linearWrite("Create a document with optional markdown content and parent linkage; requires a writable service.")),
	updateDocument: linear
		.input(LinearDocumentMethodInputs.updateDocument)
		.output(LinearDocumentMethodOutputs.updateDocument)
		.meta(linearWrite("Update document fields or markdown content; requires a writable service and at least one change.", { destructiveHint: true })),
	deleteDocument: linear
		.input(LinearDocumentMethodInputs.deleteDocument)
		.output(LinearDocumentMethodOutputs.deleteDocument)
		.meta(linearHighRisk("Delete a document; high-risk write requiring confirmation.")),
};
