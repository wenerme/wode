// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearMilestoneMethodInputs, LinearMilestoneMethodOutputs } from '../schema/milestone.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear project milestones: list, get, create, update, and delete. */
export const LinearMilestoneContract = {
	listMilestones: linear
		.input(LinearMilestoneMethodInputs.listMilestones)
		.output(LinearMilestoneMethodOutputs.listMilestones)
		.meta(linearRead("List milestones belonging to a project with cursor pagination.")),
	getMilestone: linear
		.input(LinearMilestoneMethodInputs.getMilestone)
		.output(LinearMilestoneMethodOutputs.getMilestone)
		.meta(linearRead("Get a single project milestone by ID.")),
	createMilestone: linear
		.input(LinearMilestoneMethodInputs.createMilestone)
		.output(LinearMilestoneMethodOutputs.createMilestone)
		.meta(linearWrite("Create a project milestone; requires a writable service.")),
	updateMilestone: linear
		.input(LinearMilestoneMethodInputs.updateMilestone)
		.output(LinearMilestoneMethodOutputs.updateMilestone)
		.meta(linearWrite("Update a project milestone; requires a writable service and at least one change.", { destructiveHint: true })),
	deleteMilestone: linear
		.input(LinearMilestoneMethodInputs.deleteMilestone)
		.output(LinearMilestoneMethodOutputs.deleteMilestone)
		.meta(linearHighRisk("Delete a project milestone; high-risk write requiring confirmation.")),
};
