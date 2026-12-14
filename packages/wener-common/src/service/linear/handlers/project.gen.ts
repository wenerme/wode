// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearProjectGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearProjectMethodInputs } from '../schema/project.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearProjectGeneratedHandlers = {
	async createProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.createProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createProject", "mutation", LinearProjectGraphql.createProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createProject(fields as never, options), options);
	},
	async updateProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.updateProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateProject", "mutation", LinearProjectGraphql.updateProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateProject(fields as never, options), options);
	},
	async archiveProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.archiveProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveProject", "mutation", LinearProjectGraphql.archiveProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveProject(fields as never, options), options);
	},
	async unarchiveProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.unarchiveProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("unarchiveProject", "mutation", LinearProjectGraphql.unarchiveProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.unarchiveProject(fields as never, options), options);
	},
	async deleteProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.deleteProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteProject", "mutation", LinearProjectGraphql.deleteProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteProject(fields as never, options), options);
	},
	async searchProjects(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.searchProjects.parse(input);
		return ctx.read(() => ctx.adapter.searchProjects(parsed as never, options), options);
	},
	async listProjectStatuses(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.listProjectStatuses.parse(input);
		return ctx.read(() => ctx.adapter.listProjectStatuses(parsed as never, options), options);
	},
	async listProjectLabels(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectMethodInputs.listProjectLabels.parse(input);
		return ctx.read(() => ctx.adapter.listProjectLabels(parsed as never, options), options);
	},
};
