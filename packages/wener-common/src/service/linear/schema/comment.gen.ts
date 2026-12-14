// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearCommentMethodInputs = {
	listComment: linearInputSchema(linearSpecInputRefs.listComment),
	createComment: linearInputSchema(linearSpecInputRefs.createComment),
};

export const LinearCommentMethodOutputs = {
	listComment: linearSpecOutputRefs.LinearCommentConnectionSchema,
	createComment: previewable(linearSpecOutputRefs.LinearCommentSchema),
};
