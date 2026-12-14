// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearProjectUpdateMethodInputs = {
	listProjectUpdates: linearInputSchema(linearSpecInputRefs.listProjectUpdates.default({ first: 50, includeArchived: false })),
	getProjectUpdate: linearInputSchema(linearSpecInputRefs.getProjectUpdate),
	createProjectUpdate: linearInputSchema(linearSpecInputRefs.createProjectUpdate),
	updateProjectUpdate: linearInputSchema(linearSpecInputRefs.updateProjectUpdate.meta({ anyOf: Object.keys(linearSpecInputRefs.updateProjectUpdate.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveProjectUpdate: linearInputSchema(linearSpecInputRefs.archiveProjectUpdate),
};

export const LinearProjectUpdateMethodOutputs = {
	listProjectUpdates: linearSpecOutputRefs.LinearProjectUpdateConnectionSchema,
	getProjectUpdate: linearSpecOutputRefs.LinearProjectUpdateSchema,
	createProjectUpdate: previewable(linearSpecOutputRefs.LinearProjectUpdateSchema),
	updateProjectUpdate: previewable(linearSpecOutputRefs.LinearProjectUpdateSchema),
	archiveProjectUpdate: previewable(linearSpecOutputRefs.LinearProjectUpdateArchiveResultSchema),
};
