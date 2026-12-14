// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearInitiativeMethodInputs = {
	listInitiatives: linearInputSchema(linearSpecInputRefs.listInitiatives.default({ first: 50, includeArchived: false })),
	getInitiative: linearInputSchema(linearSpecInputRefs.getInitiative),
	createInitiative: linearInputSchema(linearSpecInputRefs.createInitiative),
	updateInitiative: linearInputSchema(linearSpecInputRefs.updateInitiative.meta({ anyOf: Object.keys(linearSpecInputRefs.updateInitiative.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveInitiative: linearInputSchema(linearSpecInputRefs.archiveInitiative),
	unarchiveInitiative: linearInputSchema(linearSpecInputRefs.unarchiveInitiative),
	deleteInitiative: linearInputSchema(linearSpecInputRefs.deleteInitiative),
	addInitiativeProject: linearInputSchema(linearSpecInputRefs.addInitiativeProject),
	removeInitiativeProject: linearInputSchema(linearSpecInputRefs.removeInitiativeProject),
	listInitiativeUpdates: linearInputSchema(linearSpecInputRefs.listInitiativeUpdates),
	createInitiativeUpdate: linearInputSchema(linearSpecInputRefs.createInitiativeUpdate),
};

export const LinearInitiativeMethodOutputs = {
	listInitiatives: linearSpecOutputRefs.LinearInitiativeConnectionSchema,
	getInitiative: linearSpecOutputRefs.LinearInitiativeSchema,
	createInitiative: previewable(linearSpecOutputRefs.LinearInitiativeSchema),
	updateInitiative: previewable(linearSpecOutputRefs.LinearInitiativeSchema),
	archiveInitiative: previewable(linearSpecOutputRefs.LinearInitiativeArchiveResultSchema),
	unarchiveInitiative: previewable(linearSpecOutputRefs.LinearInitiativeArchiveResultSchema),
	deleteInitiative: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
	addInitiativeProject: previewable(linearSpecOutputRefs.LinearInitiativeToProjectSchema),
	removeInitiativeProject: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
	listInitiativeUpdates: linearSpecOutputRefs.LinearInitiativeUpdateConnectionSchema,
	createInitiativeUpdate: previewable(linearSpecOutputRefs.LinearInitiativeUpdateSchema),
};
