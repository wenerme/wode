// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { z } from 'zod/v4';
import { LinearDryRunField } from '@wener/client/linear';
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecFieldRefs, linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearRelationMethodInputs = {
	createIssueRelation: linearInputSchema(z.object({ dryRun: LinearDryRunField, issueId: linearSpecFieldRefs.id, type: linearSpecFieldRefs.issueRelationType, relatedIssueId: linearSpecFieldRefs.id })),
	deleteIssueRelation: linearInputSchema(z.object({ dryRun: LinearDryRunField, id: linearSpecFieldRefs.id })),
};

export const LinearRelationMethodOutputs = {
	createIssueRelation: previewable(linearSpecOutputRefs.LinearIssueRelationSchema),
	deleteIssueRelation: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
};
