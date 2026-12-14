// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearCycleMethodInputs = {
	listCycles: linearInputSchema(linearSpecInputRefs.listCycles.default({ first: 50, includeArchived: false })),
	getCycle: linearInputSchema(linearSpecInputRefs.getCycle),
	createCycle: linearInputSchema(linearSpecInputRefs.createCycle),
	updateCycle: linearInputSchema(linearSpecInputRefs.updateCycle.meta({ anyOf: Object.keys(linearSpecInputRefs.updateCycle.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveCycle: linearInputSchema(linearSpecInputRefs.archiveCycle),
};

export const LinearCycleMethodOutputs = {
	listCycles: linearSpecOutputRefs.LinearCycleConnectionSchema,
	getCycle: linearSpecOutputRefs.LinearCycleSchema,
	createCycle: previewable(linearSpecOutputRefs.LinearCycleSchema),
	updateCycle: previewable(linearSpecOutputRefs.LinearCycleSchema),
	archiveCycle: previewable(linearSpecOutputRefs.LinearCycleArchiveResultSchema),
};
