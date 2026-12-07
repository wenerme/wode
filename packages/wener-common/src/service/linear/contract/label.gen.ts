// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearLabelMethodInputs, LinearLabelMethodOutputs } from '../schema/label.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear issue labels: get, create, update, and delete. */
export const LinearLabelContract = {
	getLabel: linear
		.input(LinearLabelMethodInputs.getLabel)
		.output(LinearLabelMethodOutputs.getLabel)
		.meta(linearRead("Get a single issue label by ID.")),
	createLabel: linear
		.input(LinearLabelMethodInputs.createLabel)
		.output(LinearLabelMethodOutputs.createLabel)
		.meta(linearWrite("Create an issue label (workspace-wide or team-scoped); requires a writable service.")),
	updateLabel: linear
		.input(LinearLabelMethodInputs.updateLabel)
		.output(LinearLabelMethodOutputs.updateLabel)
		.meta(linearWrite("Update an issue label; requires a writable service and at least one change.", { destructiveHint: true })),
	deleteLabel: linear
		.input(LinearLabelMethodInputs.deleteLabel)
		.output(LinearLabelMethodOutputs.deleteLabel)
		.meta(linearHighRisk("Delete an issue label; high-risk write requiring confirmation.")),
};
