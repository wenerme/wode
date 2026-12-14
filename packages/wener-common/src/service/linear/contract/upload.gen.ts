// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearUploadMethodInputs, LinearUploadMethodOutputs } from '../schema/upload.gen';
import { linear, linearWrite } from './meta';

/** Linear presigned file upload requests for attachments. */
export const LinearUploadContract = {
	requestFileUpload: linear
		.input(LinearUploadMethodInputs.requestFileUpload)
		.output(LinearUploadMethodOutputs.requestFileUpload)
		.meta(linearWrite("Request a presigned file upload URL and asset URL from Linear; requires a writable service.")),
};
