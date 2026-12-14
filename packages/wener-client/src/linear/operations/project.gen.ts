// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearArchiveProjectInputSchema,
	LinearCreateProjectInputSchema,
	LinearDeleteProjectInputSchema,
	LinearListProjectLabelsInputSchema,
	LinearListProjectStatusesInputSchema,
	LinearProjectArchiveResultSchema,
	LinearProjectConnectionSchema,
	LinearProjectLabelConnectionSchema,
	LinearProjectSchema,
	LinearProjectStatusConnectionSchema,
	LinearSearchProjectsInputSchema,
	LinearUnarchiveProjectInputSchema,
	LinearUpdateProjectInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear projects: create, update, archive, unarchive, delete, search, statuses, and labels. */
export const LinearProjectGraphql = Object.freeze({
	createProject: `mutation LinearProjectCreate($input: ProjectCreateInput!) { projectCreate(input: $input) { success project { ${LinearFragments.project} } } }`,
	updateProject: `mutation LinearProjectUpdate($id: String!, $input: ProjectUpdateInput!) { projectUpdate(id: $id, input: $input) { success project { ${LinearFragments.project} } } }`,
	archiveProject: `mutation LinearProjectArchive($id: String!, $trash: Boolean) { projectArchive(id: $id, trash: $trash) { success entity { ${LinearFragments.project} } } }`,
	unarchiveProject: `mutation LinearProjectUnarchive($id: String!) { projectUnarchive(id: $id) { success entity { ${LinearFragments.project} } } }`,
	deleteProject: `mutation LinearProjectDelete($id: String!) { projectDelete(id: $id) { success entity { ${LinearFragments.project} } } }`,
	searchProjects: `query LinearSearchProjects($term: String!, $first: Int!, $after: String, $includeArchived: Boolean!, $includeComments: Boolean, $teamId: String) { searchProjects(term: $term, first: $first, after: $after, includeArchived: $includeArchived, includeComments: $includeComments, teamId: $teamId) { nodes { ${LinearFragments.project} } pageInfo { hasNextPage endCursor } totalCount } }`,
	listProjectStatuses: `query LinearProjectStatuses($first: Int!, $after: String, $includeArchived: Boolean!) { projectStatuses(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.projectStatus} } pageInfo { hasNextPage endCursor } } }`,
	listProjectLabels: `query LinearProjectLabels($first: Int!, $after: String, $includeArchived: Boolean!, $filter: ProjectLabelFilter) { projectLabels(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter) { nodes { ${LinearFragments.projectLabel} } pageInfo { hasNextPage endCursor } } }`,
} as const);

export function createLinearProjectOperations(transport: LinearGraphqlTransport) {
	return {
		async createProject(input: Parameters<typeof LinearCreateProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.createProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectSchema, unwrapLinearData(data, "projectCreate.project", true));
		},
		async updateProject(input: Parameters<typeof LinearUpdateProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.updateProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectSchema, unwrapLinearData(data, "projectUpdate.project", true));
		},
		async archiveProject(input: Parameters<typeof LinearArchiveProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.archiveProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectArchiveResultSchema, unwrapLinearData(data, "projectArchive", true));
		},
		async unarchiveProject(input: Parameters<typeof LinearUnarchiveProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUnarchiveProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.unarchiveProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectArchiveResultSchema, unwrapLinearData(data, "projectUnarchive", true));
		},
		async deleteProject(input: Parameters<typeof LinearDeleteProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.deleteProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearProjectArchiveResultSchema, unwrapLinearData(data, "projectDelete", true));
		},
		async searchProjects(input: Parameters<typeof LinearSearchProjectsInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearSearchProjectsInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.searchProjects, variables, options);
			return parseLinearDto(LinearProjectConnectionSchema, unwrapLinearData(data, "searchProjects", false));
		},
		async listProjectStatuses(input: Parameters<typeof LinearListProjectStatusesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListProjectStatusesInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.listProjectStatuses, variables, options);
			return parseLinearDto(LinearProjectStatusConnectionSchema, unwrapLinearData(data, "projectStatuses", false));
		},
		async listProjectLabels(input: Parameters<typeof LinearListProjectLabelsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListProjectLabelsInputSchema.parse(input);
			const variables = LinearVariableBuilders.projectLabelList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearProjectGraphql.listProjectLabels, variables, options);
			return parseLinearDto(LinearProjectLabelConnectionSchema, unwrapLinearData(data, "projectLabels", false));
		},
	};
}
