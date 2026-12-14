// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearGovernanceMethodInputs = {
	createTeam: linearInputSchema(linearSpecInputRefs.createTeam),
	updateTeam: linearInputSchema(linearSpecInputRefs.updateTeam.meta({ anyOf: Object.keys(linearSpecInputRefs.updateTeam.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	deleteTeam: linearInputSchema(linearSpecInputRefs.deleteTeam),
	createWorkflowState: linearInputSchema(linearSpecInputRefs.createWorkflowState),
	updateWorkflowState: linearInputSchema(linearSpecInputRefs.updateWorkflowState.meta({ anyOf: Object.keys(linearSpecInputRefs.updateWorkflowState.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveWorkflowState: linearInputSchema(linearSpecInputRefs.archiveWorkflowState),
};

export const LinearGovernanceMethodOutputs = {
	createTeam: previewable(linearSpecOutputRefs.LinearTeamSchema),
	updateTeam: previewable(linearSpecOutputRefs.LinearTeamSchema),
	deleteTeam: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
	createWorkflowState: previewable(linearSpecOutputRefs.LinearIssueStateSchema),
	updateWorkflowState: previewable(linearSpecOutputRefs.LinearIssueStateSchema),
	archiveWorkflowState: previewable(linearSpecOutputRefs.LinearWorkflowStateArchiveResultSchema),
};
