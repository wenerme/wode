// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearArchiveReleaseInputSchema,
	LinearCreateReleaseInputSchema,
	LinearGetReleaseInputSchema,
	LinearGetReleasePipelineInputSchema,
	LinearListReleasePipelinesInputSchema,
	LinearListReleasesInputSchema,
	LinearReleaseArchiveResultSchema,
	LinearReleaseConnectionSchema,
	LinearReleasePipelineConnectionSchema,
	LinearReleasePipelineSchema,
	LinearReleaseSchema,
	LinearUpdateReleaseInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear releases and release pipelines. */
export const LinearReleaseGraphql = Object.freeze({
	listReleases: `query LinearReleases($first: Int!, $after: String, $includeArchived: Boolean!) { releases(first: $first, after: $after, includeArchived: $includeArchived, orderBy: updatedAt) { nodes { ${LinearFragments.release} } pageInfo { hasNextPage endCursor } } }`,
	getRelease: `query LinearRelease($id: String!) { release(id: $id) { ${LinearFragments.release} } }`,
	createRelease: `mutation LinearReleaseCreate($input: ReleaseCreateInput!) { releaseCreate(input: $input) { success release { ${LinearFragments.release} } } }`,
	updateRelease: `mutation LinearReleaseUpdate($id: String!, $input: ReleaseUpdateInput!) { releaseUpdate(id: $id, input: $input) { success release { ${LinearFragments.release} } } }`,
	archiveRelease: `mutation LinearReleaseArchive($id: String!) { releaseArchive(id: $id) { success entity { ${LinearFragments.release} } } }`,
	listReleasePipelines: `query LinearReleasePipelines($first: Int!, $after: String, $includeArchived: Boolean!) { releasePipelines(first: $first, after: $after, includeArchived: $includeArchived, orderBy: updatedAt) { nodes { ${LinearFragments.releasePipeline} } pageInfo { hasNextPage endCursor } } }`,
	getReleasePipeline: `query LinearReleasePipeline($id: String!) { releasePipeline(id: $id) { ${LinearFragments.releasePipeline} } }`,
} as const);

export function createLinearReleaseOperations(transport: LinearGraphqlTransport) {
	return {
		async listReleases(input: Parameters<typeof LinearListReleasesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListReleasesInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.listReleases, variables, options);
			return parseLinearDto(LinearReleaseConnectionSchema, unwrapLinearData(data, "releases", false));
		},
		async getRelease(input: Parameters<typeof LinearGetReleaseInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetReleaseInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.getRelease, variables, options);
			return parseLinearDto(LinearReleaseSchema, unwrapLinearData(data, "release", false));
		},
		async createRelease(input: Parameters<typeof LinearCreateReleaseInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateReleaseInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.createRelease, variables, { ...options, retry: false });
			return parseLinearDto(LinearReleaseSchema, unwrapLinearData(data, "releaseCreate.release", true));
		},
		async updateRelease(input: Parameters<typeof LinearUpdateReleaseInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateReleaseInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.updateRelease, variables, { ...options, retry: false });
			return parseLinearDto(LinearReleaseSchema, unwrapLinearData(data, "releaseUpdate.release", true));
		},
		async archiveRelease(input: Parameters<typeof LinearArchiveReleaseInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveReleaseInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.archiveRelease, variables, { ...options, retry: false });
			return parseLinearDto(LinearReleaseArchiveResultSchema, unwrapLinearData(data, "releaseArchive", true));
		},
		async listReleasePipelines(input: Parameters<typeof LinearListReleasePipelinesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListReleasePipelinesInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.listReleasePipelines, variables, options);
			return parseLinearDto(LinearReleasePipelineConnectionSchema, unwrapLinearData(data, "releasePipelines", false));
		},
		async getReleasePipeline(input: Parameters<typeof LinearGetReleasePipelineInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetReleasePipelineInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearReleaseGraphql.getReleasePipeline, variables, options);
			return parseLinearDto(LinearReleasePipelineSchema, unwrapLinearData(data, "releasePipeline", false));
		},
	};
}
