// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearIssueWriteMethodInputs, LinearIssueWriteMethodOutputs } from '../schema/issue-write.gen';
import { linear, linearWrite, linearHighRisk } from './meta';

/** Linear issue lifecycle and label mutations: archive, unarchive, delete, add-label, remove-label. */
export const LinearIssueWriteContract = {
	archiveIssue: linear
		.input(LinearIssueWriteMethodInputs.archiveIssue)
		.output(LinearIssueWriteMethodOutputs.archiveIssue)
		.meta(linearHighRisk("Archive an issue; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
	unarchiveIssue: linear
		.input(LinearIssueWriteMethodInputs.unarchiveIssue)
		.output(LinearIssueWriteMethodOutputs.unarchiveIssue)
		.meta(linearHighRisk("Unarchive an issue; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
	deleteIssue: linear
		.input(LinearIssueWriteMethodInputs.deleteIssue)
		.output(LinearIssueWriteMethodOutputs.deleteIssue)
		.meta(linearHighRisk("Delete (trash) an issue; high-risk write requiring a writable service, --yes, and --confirm-high-risk.")),
	addIssueLabel: linear
		.input(LinearIssueWriteMethodInputs.addIssueLabel)
		.output(LinearIssueWriteMethodOutputs.addIssueLabel)
		.meta(linearWrite("Add a label to an issue; requires a writable service.")),
	removeIssueLabel: linear
		.input(LinearIssueWriteMethodInputs.removeIssueLabel)
		.output(LinearIssueWriteMethodOutputs.removeIssueLabel)
		.meta(linearWrite("Remove a label from an issue; requires a writable service.", { destructiveHint: true })),
};
