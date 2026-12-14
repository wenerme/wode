// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearUploadMethodInputs = {
	requestFileUpload: linearInputSchema(linearSpecInputRefs.requestFileUpload),
};

export const LinearUploadMethodOutputs = {
	requestFileUpload: previewable(linearSpecOutputRefs.LinearUploadFileSchema),
};
