// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearAddInitiativeProjectInputSchema,
	LinearArchiveInitiativeInputSchema,
	LinearCreateInitiativeInputSchema,
	LinearCreateInitiativeUpdateInputSchema,
	LinearDeleteInitiativeInputSchema,
	LinearDeleteResultSchema,
	LinearGetInitiativeInputSchema,
	LinearInitiativeArchiveResultSchema,
	LinearInitiativeConnectionSchema,
	LinearInitiativeSchema,
	LinearInitiativeToProjectSchema,
	LinearInitiativeUpdateConnectionSchema,
	LinearInitiativeUpdateSchema,
	LinearListInitiativeUpdatesInputSchema,
	LinearListInitiativesInputSchema,
	LinearRemoveInitiativeProjectInputSchema,
	LinearUnarchiveInitiativeInputSchema,
	LinearUpdateInitiativeInputSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear initiatives, project links, and initiative status updates. */
export const LinearInitiativeGraphql = Object.freeze({
	listInitiatives: `query LinearInitiatives($first: Int!, $after: String, $includeArchived: Boolean!, $filter: InitiativeFilter) { initiatives(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.initiative} } pageInfo { hasNextPage endCursor } } }`,
	getInitiative: `query LinearInitiative($id: String!) { initiative(id: $id) { ${LinearFragments.initiative} } }`,
	createInitiative: `mutation LinearInitiativeCreate($input: InitiativeCreateInput!) { initiativeCreate(input: $input) { success initiative { ${LinearFragments.initiative} } } }`,
	updateInitiative: `mutation LinearInitiativeUpdate($id: String!, $input: InitiativeUpdateInput!) { initiativeUpdate(id: $id, input: $input) { success initiative { ${LinearFragments.initiative} } } }`,
	archiveInitiative: `mutation LinearInitiativeArchive($id: String!) { initiativeArchive(id: $id) { success entity { ${LinearFragments.initiative} } } }`,
	unarchiveInitiative: `mutation LinearInitiativeUnarchive($id: String!) { initiativeUnarchive(id: $id) { success entity { ${LinearFragments.initiative} } } }`,
	deleteInitiative: `mutation LinearInitiativeDelete($id: String!) { initiativeDelete(id: $id) { success entityId } }`,
	addInitiativeProject: `mutation LinearInitiativeToProjectCreate($input: InitiativeToProjectCreateInput!) { initiativeToProjectCreate(input: $input) { success initiativeToProject { ${LinearFragments.initiativeToProject} } } }`,
	removeInitiativeProject: `mutation LinearInitiativeToProjectDelete($id: String!) { initiativeToProjectDelete(id: $id) { success entityId } }`,
	listInitiativeUpdates: `query LinearInitiativeUpdates($initiativeId: String!, $first: Int!, $after: String, $includeArchived: Boolean!) { initiative(id: $initiativeId) { initiativeUpdates(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.initiativeUpdate} } pageInfo { hasNextPage endCursor } } } }`,
	createInitiativeUpdate: `mutation LinearInitiativeUpdateCreate($input: InitiativeUpdateCreateInput!) { initiativeUpdateCreate(input: $input) { success initiativeUpdate { ${LinearFragments.initiativeUpdate} } } }`,
} as const);

export function createLinearInitiativeOperations(transport: LinearGraphqlTransport) {
	return {
		async listInitiatives(input: Parameters<typeof LinearListInitiativesInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListInitiativesInputSchema.parse(input);
			const variables = LinearVariableBuilders.initiativeList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.listInitiatives, variables, options);
			return parseLinearDto(LinearInitiativeConnectionSchema, unwrapLinearData(data, "initiatives", false));
		},
		async getInitiative(input: Parameters<typeof LinearGetInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.getInitiative, variables, options);
			return parseLinearDto(LinearInitiativeSchema, unwrapLinearData(data, "initiative", false));
		},
		async createInitiative(input: Parameters<typeof LinearCreateInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.createInitiative, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeSchema, unwrapLinearData(data, "initiativeCreate.initiative", true));
		},
		async updateInitiative(input: Parameters<typeof LinearUpdateInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.updateInitiative, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeSchema, unwrapLinearData(data, "initiativeUpdate.initiative", true));
		},
		async archiveInitiative(input: Parameters<typeof LinearArchiveInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.archiveInitiative, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeArchiveResultSchema, unwrapLinearData(data, "initiativeArchive", true));
		},
		async unarchiveInitiative(input: Parameters<typeof LinearUnarchiveInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUnarchiveInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.unarchiveInitiative, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeArchiveResultSchema, unwrapLinearData(data, "initiativeUnarchive", true));
		},
		async deleteInitiative(input: Parameters<typeof LinearDeleteInitiativeInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteInitiativeInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.deleteInitiative, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "initiativeDelete", true));
		},
		async addInitiativeProject(input: Parameters<typeof LinearAddInitiativeProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearAddInitiativeProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.addInitiativeProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeToProjectSchema, unwrapLinearData(data, "initiativeToProjectCreate.initiativeToProject", true));
		},
		async removeInitiativeProject(input: Parameters<typeof LinearRemoveInitiativeProjectInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearRemoveInitiativeProjectInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.removeInitiativeProject, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "initiativeToProjectDelete", true));
		},
		async listInitiativeUpdates(input: Parameters<typeof LinearListInitiativeUpdatesInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListInitiativeUpdatesInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.listInitiativeUpdates, variables, options);
			return parseLinearDto(LinearInitiativeUpdateConnectionSchema, unwrapLinearData(data, "initiative.initiativeUpdates", false));
		},
		async createInitiativeUpdate(input: Parameters<typeof LinearCreateInitiativeUpdateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateInitiativeUpdateInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearInitiativeGraphql.createInitiativeUpdate, variables, { ...options, retry: false });
			return parseLinearDto(LinearInitiativeUpdateSchema, unwrapLinearData(data, "initiativeUpdateCreate.initiativeUpdate", true));
		},
	};
}
