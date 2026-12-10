// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { z } from 'zod/v4';
import { LinearDryRunField } from '@wener/client/linear';
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecFieldRefs, linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearIssueWriteMethodInputs = {
	archiveIssue: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, trash: z.boolean().optional() })),
	unarchiveIssue: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id })),
	deleteIssue: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, permanentlyDelete: z.boolean().optional() })),
	addIssueLabel: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, labelId: linearSpecFieldRefs.id })),
	removeIssueLabel: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id, labelId: linearSpecFieldRefs.id })),
};

export const LinearIssueWriteMethodOutputs = {
	archiveIssue: previewable(linearSpecOutputRefs.LinearIssueArchiveResultSchema),
	unarchiveIssue: previewable(linearSpecOutputRefs.LinearIssueArchiveResultSchema),
	deleteIssue: previewable(linearSpecOutputRefs.LinearIssueArchiveResultSchema),
	addIssueLabel: previewable(linearSpecOutputRefs.LinearIssueSchema),
	removeIssueLabel: previewable(linearSpecOutputRefs.LinearIssueSchema),
};
