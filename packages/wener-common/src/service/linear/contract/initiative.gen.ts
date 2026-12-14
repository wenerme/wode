// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearInitiativeMethodInputs, LinearInitiativeMethodOutputs } from '../schema/initiative.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear initiatives, project links, and initiative status updates. */
export const LinearInitiativeContract = {
	listInitiatives: linear
		.input(LinearInitiativeMethodInputs.listInitiatives)
		.output(LinearInitiativeMethodOutputs.listInitiatives)
		.meta(linearRead("List initiatives with cursor pagination, status/owner filters, name search, and GraphQL filters.")),
	getInitiative: linear
		.input(LinearInitiativeMethodInputs.getInitiative)
		.output(LinearInitiativeMethodOutputs.getInitiative)
		.meta(linearRead("Get a single initiative by ID.")),
	createInitiative: linear
		.input(LinearInitiativeMethodInputs.createInitiative)
		.output(LinearInitiativeMethodOutputs.createInitiative)
		.meta(linearWrite("Create an initiative; requires a writable service.")),
	updateInitiative: linear
		.input(LinearInitiativeMethodInputs.updateInitiative)
		.output(LinearInitiativeMethodOutputs.updateInitiative)
		.meta(linearWrite("Update initiative fields; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveInitiative: linear
		.input(LinearInitiativeMethodInputs.archiveInitiative)
		.output(LinearInitiativeMethodOutputs.archiveInitiative)
		.meta(linearHighRisk("Archive an initiative; high-risk write requiring confirmation.")),
	unarchiveInitiative: linear
		.input(LinearInitiativeMethodInputs.unarchiveInitiative)
		.output(LinearInitiativeMethodOutputs.unarchiveInitiative)
		.meta(linearHighRisk("Unarchive an initiative; high-risk write requiring confirmation.")),
	deleteInitiative: linear
		.input(LinearInitiativeMethodInputs.deleteInitiative)
		.output(LinearInitiativeMethodOutputs.deleteInitiative)
		.meta(linearHighRisk("Delete an initiative; high-risk write requiring confirmation.")),
	addInitiativeProject: linear
		.input(LinearInitiativeMethodInputs.addInitiativeProject)
		.output(LinearInitiativeMethodOutputs.addInitiativeProject)
		.meta(linearWrite("Link a project to an initiative; requires a writable service.")),
	removeInitiativeProject: linear
		.input(LinearInitiativeMethodInputs.removeInitiativeProject)
		.output(LinearInitiativeMethodOutputs.removeInitiativeProject)
		.meta(linearHighRisk("Remove a project link from an initiative by link ID; high-risk write requiring confirmation.")),
	listInitiativeUpdates: linear
		.input(LinearInitiativeMethodInputs.listInitiativeUpdates)
		.output(LinearInitiativeMethodOutputs.listInitiativeUpdates)
		.meta(linearRead("List status updates posted for an initiative with cursor pagination.")),
	createInitiativeUpdate: linear
		.input(LinearInitiativeMethodInputs.createInitiativeUpdate)
		.output(LinearInitiativeMethodOutputs.createInitiativeUpdate)
		.meta(linearWrite("Post a status update for an initiative; requires a writable service.")),
};
