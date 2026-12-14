// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCoreMethodInputs, LinearCoreMethodOutputs } from '../schema/core.gen';
import { linear, linearRead } from './meta';

/** Core Linear identity, teams, workflow states, users, and projects. */
export const LinearCoreContract = {
	whoami: linear
		.input(LinearCoreMethodInputs.whoami)
		.output(LinearCoreMethodOutputs.whoami)
		.meta(linearRead("Get the authenticated Linear user.")),
	getViewer: linear
		.input(LinearCoreMethodInputs.getViewer)
		.output(LinearCoreMethodOutputs.getViewer)
		.meta(linearRead("Get the authenticated Linear user.")),
	listTeam: linear
		.input(LinearCoreMethodInputs.listTeam)
		.output(LinearCoreMethodOutputs.listTeam)
		.meta(linearRead("List teams with cursor pagination and optional archived teams.")),
	listIssueState: linear
		.input(LinearCoreMethodInputs.listIssueState)
		.output(LinearCoreMethodOutputs.listIssueState)
		.meta(linearRead("List workflow states for a team with cursor pagination.")),
	listUser: linear
		.input(LinearCoreMethodInputs.listUser)
		.output(LinearCoreMethodOutputs.listUser)
		.meta(linearRead("List users, optionally filtered by name or email.")),
	listProject: linear
		.input(LinearCoreMethodInputs.listProject)
		.output(LinearCoreMethodOutputs.listProject)
		.meta(linearRead("List projects, optionally filtered by team and name.")),
};
