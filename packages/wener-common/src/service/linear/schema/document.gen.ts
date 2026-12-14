// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearDocumentMethodInputs = {
	listDocuments: linearInputSchema(linearSpecInputRefs.listDocuments.default({ first: 50, includeArchived: false })),
	searchDocuments: linearInputSchema(linearSpecInputRefs.searchDocuments),
	getDocument: linearInputSchema(linearSpecInputRefs.getDocument),
	createDocument: linearInputSchema(linearSpecInputRefs.createDocument),
	updateDocument: linearInputSchema(linearSpecInputRefs.updateDocument.meta({ anyOf: Object.keys(linearSpecInputRefs.updateDocument.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	deleteDocument: linearInputSchema(linearSpecInputRefs.deleteDocument),
};

export const LinearDocumentMethodOutputs = {
	listDocuments: linearSpecOutputRefs.LinearDocumentConnectionSchema,
	searchDocuments: linearSpecOutputRefs.LinearDocumentConnectionSchema,
	getDocument: linearSpecOutputRefs.LinearDocumentSchema,
	createDocument: previewable(linearSpecOutputRefs.LinearDocumentSchema),
	updateDocument: previewable(linearSpecOutputRefs.LinearDocumentSchema),
	deleteDocument: previewable(linearSpecOutputRefs.LinearDocumentArchiveResultSchema),
};
