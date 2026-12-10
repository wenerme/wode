// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearReleaseMethodInputs, LinearReleaseMethodOutputs } from '../schema/release.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear releases and release pipelines. */
export const LinearReleaseContract = {
	listReleases: linear
		.input(LinearReleaseMethodInputs.listReleases)
		.output(LinearReleaseMethodOutputs.listReleases)
		.meta(linearRead("List releases with cursor pagination and optional archived releases.")),
	getRelease: linear
		.input(LinearReleaseMethodInputs.getRelease)
		.output(LinearReleaseMethodOutputs.getRelease)
		.meta(linearRead("Get a single release by ID.")),
	createRelease: linear
		.input(LinearReleaseMethodInputs.createRelease)
		.output(LinearReleaseMethodOutputs.createRelease)
		.meta(linearWrite("Create a release in a release pipeline; requires a writable service.")),
	updateRelease: linear
		.input(LinearReleaseMethodInputs.updateRelease)
		.output(LinearReleaseMethodOutputs.updateRelease)
		.meta(linearWrite("Update release fields; requires a writable service and at least one change.", { destructiveHint: true })),
	archiveRelease: linear
		.input(LinearReleaseMethodInputs.archiveRelease)
		.output(LinearReleaseMethodOutputs.archiveRelease)
		.meta(linearHighRisk("Archive a release; high-risk write requiring confirmation.")),
	listReleasePipelines: linear
		.input(LinearReleaseMethodInputs.listReleasePipelines)
		.output(LinearReleaseMethodOutputs.listReleasePipelines)
		.meta(linearRead("List release pipelines with cursor pagination and stage definitions.")),
	getReleasePipeline: linear
		.input(LinearReleaseMethodInputs.getReleasePipeline)
		.output(LinearReleaseMethodOutputs.getReleasePipeline)
		.meta(linearRead("Get a single release pipeline by ID.")),
};
