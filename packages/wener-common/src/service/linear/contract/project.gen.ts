// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearProjectMethodInputs, LinearProjectMethodOutputs } from '../schema/project.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear projects: create, update, archive, unarchive, delete, search, statuses, and labels. */
export const LinearProjectContract = {
	createProject: linear
		.input(LinearProjectMethodInputs.createProject)
		.output(LinearProjectMethodOutputs.createProject)
		.meta(linearWrite("Create a project; requires a writable service.")),
	updateProject: linear
		.input(LinearProjectMethodInputs.updateProject)
		.output(LinearProjectMethodOutputs.updateProject)
		.meta(linearWrite("Update project fields; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveProject: linear
		.input(LinearProjectMethodInputs.archiveProject)
		.output(LinearProjectMethodOutputs.archiveProject)
		.meta(linearHighRisk("Archive a project; high-risk write requiring confirmation.")),
	unarchiveProject: linear
		.input(LinearProjectMethodInputs.unarchiveProject)
		.output(LinearProjectMethodOutputs.unarchiveProject)
		.meta(linearHighRisk("Unarchive a project; high-risk write requiring confirmation.")),
	deleteProject: linear
		.input(LinearProjectMethodInputs.deleteProject)
		.output(LinearProjectMethodOutputs.deleteProject)
		.meta(linearHighRisk("Delete a project; high-risk write requiring confirmation.")),
	searchProjects: linear
		.input(LinearProjectMethodInputs.searchProjects)
		.output(LinearProjectMethodOutputs.searchProjects)
		.meta(linearRead("Search projects with full-text relevance and cursor pagination.")),
	listProjectStatuses: linear
		.input(LinearProjectMethodInputs.listProjectStatuses)
		.output(LinearProjectMethodOutputs.listProjectStatuses)
		.meta(linearRead("List workspace project statuses with cursor pagination.")),
	listProjectLabels: linear
		.input(LinearProjectMethodInputs.listProjectLabels)
		.output(LinearProjectMethodOutputs.listProjectLabels)
		.meta(linearRead("List workspace project labels with cursor pagination.")),
};
