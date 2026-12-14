// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearMilestoneMethodInputs = {
	listMilestones: linearInputSchema(linearSpecInputRefs.listMilestones),
	getMilestone: linearInputSchema(linearSpecInputRefs.getMilestone),
	createMilestone: linearInputSchema(linearSpecInputRefs.createMilestone),
	updateMilestone: linearInputSchema(linearSpecInputRefs.updateMilestone.meta({ anyOf: Object.keys(linearSpecInputRefs.updateMilestone.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	deleteMilestone: linearInputSchema(linearSpecInputRefs.deleteMilestone),
};

export const LinearMilestoneMethodOutputs = {
	listMilestones: linearSpecOutputRefs.LinearProjectMilestoneConnectionSchema,
	getMilestone: linearSpecOutputRefs.LinearProjectMilestoneSchema,
	createMilestone: previewable(linearSpecOutputRefs.LinearProjectMilestoneSchema),
	updateMilestone: previewable(linearSpecOutputRefs.LinearProjectMilestoneSchema),
	deleteMilestone: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
};
