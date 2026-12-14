// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearReadExtMethodInputs, LinearReadExtMethodOutputs } from '../schema/read-ext.gen';
import { linear, linearRead } from './meta';

/** Extended Linear read operations: full-text search, assigned issues, labels, relations, attachments, children, and single-entity lookups. */
export const LinearReadExtContract = {
	searchIssues: linear
		.input(LinearReadExtMethodInputs.searchIssues)
		.output(LinearReadExtMethodOutputs.searchIssues)
		.meta(linearRead("Search issues with full-text relevance, optional team boost, comment search, and GraphQL filters.")),
	listMyIssues: linear
		.input(LinearReadExtMethodInputs.listMyIssues)
		.output(LinearReadExtMethodOutputs.listMyIssues)
		.meta(linearRead("List issues assigned to the authenticated user with cursor pagination.")),
	getTeam: linear
		.input(LinearReadExtMethodInputs.getTeam)
		.output(LinearReadExtMethodOutputs.getTeam)
		.meta(linearRead("Get a single team by ID or key.")),
	listTeamMembers: linear
		.input(LinearReadExtMethodInputs.listTeamMembers)
		.output(LinearReadExtMethodOutputs.listTeamMembers)
		.meta(linearRead("List members belonging to a team with cursor pagination.")),
	getUser: linear
		.input(LinearReadExtMethodInputs.getUser)
		.output(LinearReadExtMethodOutputs.getUser)
		.meta(linearRead("Get a single user by ID.")),
	getProject: linear
		.input(LinearReadExtMethodInputs.getProject)
		.output(LinearReadExtMethodOutputs.getProject)
		.meta(linearRead("Get a single project by ID.")),
	listLabels: linear
		.input(LinearReadExtMethodInputs.listLabels)
		.output(LinearReadExtMethodOutputs.listLabels)
		.meta(linearRead("List issue labels across the workspace or for a specific team.")),
	listWorkflowStates: linear
		.input(LinearReadExtMethodInputs.listWorkflowStates)
		.output(LinearReadExtMethodOutputs.listWorkflowStates)
		.meta(linearRead("List workflow states across all teams or filtered by team ID or team key.")),
	listIssueRelations: linear
		.input(LinearReadExtMethodInputs.listIssueRelations)
		.output(LinearReadExtMethodOutputs.listIssueRelations)
		.meta(linearRead("List outgoing and inverse relations for an issue.")),
	listIssueAttachments: linear
		.input(LinearReadExtMethodInputs.listIssueAttachments)
		.output(LinearReadExtMethodOutputs.listIssueAttachments)
		.meta(linearRead("List attachments linked to an issue with cursor pagination.")),
	listIssueChildren: linear
		.input(LinearReadExtMethodInputs.listIssueChildren)
		.output(LinearReadExtMethodOutputs.listIssueChildren)
		.meta(linearRead("List sub-issues (children) of a parent issue with cursor pagination.")),
};
