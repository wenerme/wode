// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { z } from 'zod/v4';
import { LinearDryRunField } from '@wener/client/linear';
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecFieldRefs, linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearAttachmentMethodInputs = {
	createAttachment: linearInputSchema(z.object({ dryRun: LinearDryRunField, issueId: linearSpecFieldRefs.id, url: linearSpecFieldRefs.url, title: z.string().trim().min(1).max(512).optional(), subtitle: z.string().trim().min(1).max(512).optional(), iconUrl: linearSpecFieldRefs.url.optional(), groupBySource: z.boolean().optional() })),
	updateAttachment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, title: z.string().trim().min(1).max(512), subtitle: z.string().trim().min(1).max(512).optional(), iconUrl: linearSpecFieldRefs.url.optional() })),
	deleteAttachment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id })),
};

export const LinearAttachmentMethodOutputs = {
	createAttachment: previewable(linearSpecOutputRefs.LinearAttachmentSchema),
	updateAttachment: previewable(linearSpecOutputRefs.LinearAttachmentSchema),
	deleteAttachment: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
};
