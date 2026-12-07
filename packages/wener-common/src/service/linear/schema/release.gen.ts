// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearReleaseMethodInputs = {
	listReleases: linearInputSchema(linearSpecInputRefs.listReleases.default({ first: 50, includeArchived: false })),
	getRelease: linearInputSchema(linearSpecInputRefs.getRelease),
	createRelease: linearInputSchema(linearSpecInputRefs.createRelease),
	updateRelease: linearInputSchema(linearSpecInputRefs.updateRelease.meta({ anyOf: Object.keys(linearSpecInputRefs.updateRelease.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	archiveRelease: linearInputSchema(linearSpecInputRefs.archiveRelease),
	listReleasePipelines: linearInputSchema(linearSpecInputRefs.listReleasePipelines.default({ first: 50, includeArchived: false })),
	getReleasePipeline: linearInputSchema(linearSpecInputRefs.getReleasePipeline),
};

export const LinearReleaseMethodOutputs = {
	listReleases: linearSpecOutputRefs.LinearReleaseConnectionSchema,
	getRelease: linearSpecOutputRefs.LinearReleaseSchema,
	createRelease: previewable(linearSpecOutputRefs.LinearReleaseSchema),
	updateRelease: previewable(linearSpecOutputRefs.LinearReleaseSchema),
	archiveRelease: previewable(linearSpecOutputRefs.LinearReleaseArchiveResultSchema),
	listReleasePipelines: linearSpecOutputRefs.LinearReleasePipelineConnectionSchema,
	getReleasePipeline: linearSpecOutputRefs.LinearReleasePipelineSchema,
};
