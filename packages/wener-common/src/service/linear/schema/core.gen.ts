// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearCoreMethodInputs = {
	whoami: linearInputSchema(linearSpecInputRefs.whoami.default({})),
	getViewer: linearInputSchema(linearSpecInputRefs.empty.default({})),
	listTeam: linearInputSchema(linearSpecInputRefs.listTeam.default({ first: 50, includeArchived: false })),
	listIssueState: linearInputSchema(linearSpecInputRefs.listIssueState),
	listUser: linearInputSchema(linearSpecInputRefs.listUser.default({ first: 50, includeArchived: false })),
	listProject: linearInputSchema(linearSpecInputRefs.listProject.default({ first: 50, includeArchived: false })),
};

export const LinearCoreMethodOutputs = {
	whoami: linearSpecOutputRefs.LinearWhoamiOutputSchema,
	getViewer: linearSpecOutputRefs.LinearViewerSchema,
	listTeam: linearSpecOutputRefs.LinearTeamConnectionSchema,
	listIssueState: linearSpecOutputRefs.LinearIssueStateConnectionSchema,
	listUser: linearSpecOutputRefs.LinearUserConnectionSchema,
	listProject: linearSpecOutputRefs.LinearProjectConnectionSchema,
};
