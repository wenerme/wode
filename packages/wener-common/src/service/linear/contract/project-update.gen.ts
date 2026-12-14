// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearProjectUpdateMethodInputs, LinearProjectUpdateMethodOutputs } from '../schema/project-update.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear project updates: list, get, create, update, and archive. */
export const LinearProjectUpdateContract = {
	listProjectUpdates: linear
		.input(LinearProjectUpdateMethodInputs.listProjectUpdates)
		.output(LinearProjectUpdateMethodOutputs.listProjectUpdates)
		.meta(linearRead("List project status updates with cursor pagination and optional project filter.")),
	getProjectUpdate: linear
		.input(LinearProjectUpdateMethodInputs.getProjectUpdate)
		.output(LinearProjectUpdateMethodOutputs.getProjectUpdate)
		.meta(linearRead("Get a single project update by ID.")),
	createProjectUpdate: linear
		.input(LinearProjectUpdateMethodInputs.createProjectUpdate)
		.output(LinearProjectUpdateMethodOutputs.createProjectUpdate)
		.meta(linearWrite("Create a project status update; requires a writable service.")),
	updateProjectUpdate: linear
		.input(LinearProjectUpdateMethodInputs.updateProjectUpdate)
		.output(LinearProjectUpdateMethodOutputs.updateProjectUpdate)
		.meta(linearWrite("Update a project status update; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveProjectUpdate: linear
		.input(LinearProjectUpdateMethodInputs.archiveProjectUpdate)
		.output(LinearProjectUpdateMethodOutputs.archiveProjectUpdate)
		.meta(linearHighRisk("Archive a project status update; high-risk write requiring confirmation.")),
};
