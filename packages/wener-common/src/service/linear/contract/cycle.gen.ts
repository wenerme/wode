// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCycleMethodInputs, LinearCycleMethodOutputs } from '../schema/cycle.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear cycles: list, get, create, update, and archive. */
export const LinearCycleContract = {
	listCycles: linear
		.input(LinearCycleMethodInputs.listCycles)
		.output(LinearCycleMethodOutputs.listCycles)
		.meta(linearRead("List team cycles with cursor pagination and optional team or state filters.")),
	getCycle: linear
		.input(LinearCycleMethodInputs.getCycle)
		.output(LinearCycleMethodOutputs.getCycle)
		.meta(linearRead("Get a single cycle by ID.")),
	createCycle: linear
		.input(LinearCycleMethodInputs.createCycle)
		.output(LinearCycleMethodOutputs.createCycle)
		.meta(linearWrite("Create a cycle for a team; requires a writable service.")),
	updateCycle: linear
		.input(LinearCycleMethodInputs.updateCycle)
		.output(LinearCycleMethodOutputs.updateCycle)
		.meta(linearWrite("Update cycle fields; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveCycle: linear
		.input(LinearCycleMethodInputs.archiveCycle)
		.output(LinearCycleMethodOutputs.archiveCycle)
		.meta(linearHighRisk("Archive a cycle; high-risk write requiring confirmation.")),
};
