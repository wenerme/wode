// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearReadExtMethodInputs = {
	searchIssues: linearInputSchema(linearSpecInputRefs.searchIssues),
	listMyIssues: linearInputSchema(linearSpecInputRefs.listMyIssues.default({ first: 50, includeArchived: false })),
	getTeam: linearInputSchema(linearSpecInputRefs.getTeam),
	listTeamMembers: linearInputSchema(linearSpecInputRefs.listTeamMembers),
	getUser: linearInputSchema(linearSpecInputRefs.getUser),
	getProject: linearInputSchema(linearSpecInputRefs.getProject),
	listLabels: linearInputSchema(linearSpecInputRefs.listLabels.default({ first: 50, includeArchived: false })),
	listWorkflowStates: linearInputSchema(linearSpecInputRefs.listWorkflowStates.default({ first: 50, includeArchived: false })),
	listIssueRelations: linearInputSchema(linearSpecInputRefs.listIssueRelations),
	listIssueAttachments: linearInputSchema(linearSpecInputRefs.listIssueAttachments),
	listIssueChildren: linearInputSchema(linearSpecInputRefs.listIssueChildren),
};

export const LinearReadExtMethodOutputs = {
	searchIssues: linearSpecOutputRefs.LinearIssueConnectionSchema,
	listMyIssues: linearSpecOutputRefs.LinearIssueConnectionSchema,
	getTeam: linearSpecOutputRefs.LinearTeamSchema,
	listTeamMembers: linearSpecOutputRefs.LinearUserConnectionSchema,
	getUser: linearSpecOutputRefs.LinearUserSchema,
	getProject: linearSpecOutputRefs.LinearProjectSchema,
	listLabels: linearSpecOutputRefs.LinearLabelConnectionSchema,
	listWorkflowStates: linearSpecOutputRefs.LinearIssueStateConnectionSchema,
	listIssueRelations: linearSpecOutputRefs.LinearIssueRelationsOutputSchema,
	listIssueAttachments: linearSpecOutputRefs.LinearAttachmentConnectionSchema,
	listIssueChildren: linearSpecOutputRefs.LinearIssueConnectionSchema,
};
