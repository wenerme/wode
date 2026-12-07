// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearProjectMethodInputs = {
	createProject: linearInputSchema(linearSpecInputRefs.createProject),
	updateProject: linearInputSchema(linearSpecInputRefs.updateProject.meta({ anyOf: Object.keys(linearSpecInputRefs.updateProject.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveProject: linearInputSchema(linearSpecInputRefs.archiveProject),
	unarchiveProject: linearInputSchema(linearSpecInputRefs.unarchiveProject),
	deleteProject: linearInputSchema(linearSpecInputRefs.deleteProject),
	searchProjects: linearInputSchema(linearSpecInputRefs.searchProjects),
	listProjectStatuses: linearInputSchema(linearSpecInputRefs.listProjectStatuses.default({ first: 50, includeArchived: false })),
	listProjectLabels: linearInputSchema(linearSpecInputRefs.listProjectLabels.default({ first: 50, includeArchived: false })),
};

export const LinearProjectMethodOutputs = {
	createProject: previewable(linearSpecOutputRefs.LinearProjectSchema),
	updateProject: previewable(linearSpecOutputRefs.LinearProjectSchema),
	archiveProject: previewable(linearSpecOutputRefs.LinearProjectArchiveResultSchema),
	unarchiveProject: previewable(linearSpecOutputRefs.LinearProjectArchiveResultSchema),
	deleteProject: previewable(linearSpecOutputRefs.LinearProjectArchiveResultSchema),
	searchProjects: linearSpecOutputRefs.LinearProjectConnectionSchema,
	listProjectStatuses: linearSpecOutputRefs.LinearProjectStatusConnectionSchema,
	listProjectLabels: linearSpecOutputRefs.LinearProjectLabelConnectionSchema,
};
