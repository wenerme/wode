// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { z } from 'zod/v4';
import { LinearDryRunField } from '@wener/client/linear';
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecFieldRefs, linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearCommentWriteMethodInputs = {
	updateComment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, body: z.string().trim().min(1).max(100000) })),
	resolveComment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, resolvingCommentId: linearSpecFieldRefs.id.optional() })),
	unresolveComment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id })),
	deleteComment: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id })),
};

export const LinearCommentWriteMethodOutputs = {
	updateComment: previewable(linearSpecOutputRefs.LinearCommentSchema),
	resolveComment: previewable(linearSpecOutputRefs.LinearCommentSchema),
	unresolveComment: previewable(linearSpecOutputRefs.LinearCommentSchema),
	deleteComment: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
};
