// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearLabelMethodInputs = {
	getLabel: linearInputSchema(linearSpecInputRefs.getLabel),
	createLabel: linearInputSchema(linearSpecInputRefs.createLabel),
	updateLabel: linearInputSchema(linearSpecInputRefs.updateLabel.meta({ anyOf: Object.keys(linearSpecInputRefs.updateLabel.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	deleteLabel: linearInputSchema(linearSpecInputRefs.deleteLabel),
};

export const LinearLabelMethodOutputs = {
	getLabel: linearSpecOutputRefs.LinearLabelSchema,
	createLabel: previewable(linearSpecOutputRefs.LinearLabelSchema),
	updateLabel: previewable(linearSpecOutputRefs.LinearLabelSchema),
	deleteLabel: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
};
