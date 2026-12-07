// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearAttachmentMethodInputs, LinearAttachmentMethodOutputs } from '../schema/attachment.gen';
import { linear, linearWrite, linearHighRisk } from './meta';

/** Linear issue attachments and external links: create/link, update, and delete. */
export const LinearAttachmentContract = {
	createAttachment: linear
		.input(LinearAttachmentMethodInputs.createAttachment)
		.output(LinearAttachmentMethodOutputs.createAttachment)
		.meta(linearWrite("Link an external URL, PR/MR, or document to a Linear issue; requires a writable service.")),
	updateAttachment: linear
		.input(LinearAttachmentMethodInputs.updateAttachment)
		.output(LinearAttachmentMethodOutputs.updateAttachment)
		.meta(linearWrite("Update an existing issue attachment; requires a writable service.", { destructiveHint: true })),
	deleteAttachment: linear
		.input(LinearAttachmentMethodInputs.deleteAttachment)
		.output(LinearAttachmentMethodOutputs.deleteAttachment)
		.meta(linearHighRisk("Delete an attachment; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
};
