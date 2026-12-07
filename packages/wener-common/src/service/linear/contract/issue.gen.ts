// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearIssueMethodInputs, LinearIssueMethodOutputs } from '../schema/issue.gen';
import { linear, linearRead, linearWrite } from './meta';

/** Linear issues: list, get, create, and update. */
export const LinearIssueContract = {
	listIssue: linear
		.input(LinearIssueMethodInputs.listIssue)
		.output(LinearIssueMethodOutputs.listIssue)
		.meta(linearRead("List issues with cursor pagination, field filters, text search and nested GraphQL filters.")),
	getIssue: linear
		.input(LinearIssueMethodInputs.getIssue)
		.output(LinearIssueMethodOutputs.getIssue)
		.meta(linearRead("Get an issue by ID or identifier.")),
	createIssue: linear
		.input(LinearIssueMethodInputs.createIssue)
		.output(LinearIssueMethodOutputs.createIssue)
		.meta(linearWrite("Create an issue; requires a writable service.")),
	updateIssue: linear
		.input(LinearIssueMethodInputs.updateIssue)
		.output(LinearIssueMethodOutputs.updateIssue)
		.meta(linearWrite("Update issue fields; requires a writable service and at least one change.", { destructiveHint: true })),
};
