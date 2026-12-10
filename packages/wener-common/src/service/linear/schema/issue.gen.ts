// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearIssueMethodInputs = {
	listIssue: linearInputSchema(linearSpecInputRefs.listIssue.default({ first: 50, includeArchived: false })),
	getIssue: linearInputSchema(linearSpecInputRefs.getIssue),
	createIssue: linearInputSchema(linearSpecInputRefs.createIssue),
	updateIssue: linearInputSchema(linearSpecInputRefs.updateIssue.meta({ anyOf: Object.keys(linearSpecInputRefs.updateIssue.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
};

export const LinearIssueMethodOutputs = {
	listIssue: linearSpecOutputRefs.LinearIssueConnectionSchema,
	getIssue: linearSpecOutputRefs.LinearIssueSchema,
	createIssue: previewable(linearSpecOutputRefs.LinearIssueSchema),
	updateIssue: previewable(linearSpecOutputRefs.LinearIssueSchema),
};
