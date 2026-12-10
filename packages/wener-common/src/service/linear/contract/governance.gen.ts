// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearGovernanceMethodInputs, LinearGovernanceMethodOutputs } from '../schema/governance.gen';
import { linear, linearWrite, linearHighRisk } from './meta';

/** Linear team and workflow state administration. */
export const LinearGovernanceContract = {
	createTeam: linear
		.input(LinearGovernanceMethodInputs.createTeam)
		.output(LinearGovernanceMethodOutputs.createTeam)
		.meta(linearHighRisk("Create a Linear team; high-risk write requiring confirmation.")),
	updateTeam: linear
		.input(LinearGovernanceMethodInputs.updateTeam)
		.output(LinearGovernanceMethodOutputs.updateTeam)
		.meta(linearHighRisk("Update a Linear team; high-risk write requiring confirmation.")),
	deleteTeam: linear
		.input(LinearGovernanceMethodInputs.deleteTeam)
		.output(LinearGovernanceMethodOutputs.deleteTeam)
		.meta(linearHighRisk("Delete a Linear team; high-risk write requiring confirmation.")),
	createWorkflowState: linear
		.input(LinearGovernanceMethodInputs.createWorkflowState)
		.output(LinearGovernanceMethodOutputs.createWorkflowState)
		.meta(linearWrite("Create a workflow state in a team; requires a writable service.")),
	updateWorkflowState: linear
		.input(LinearGovernanceMethodInputs.updateWorkflowState)
		.output(LinearGovernanceMethodOutputs.updateWorkflowState)
		.meta(linearWrite("Update a workflow state; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveWorkflowState: linear
		.input(LinearGovernanceMethodInputs.archiveWorkflowState)
		.output(LinearGovernanceMethodOutputs.archiveWorkflowState)
		.meta(linearHighRisk("Archive a workflow state; high-risk write requiring confirmation.")),
};
