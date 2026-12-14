// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearProjectUpdateGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearProjectUpdateMethodInputs } from '../schema/project-update.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearProjectUpdateGeneratedHandlers = {
	async listProjectUpdates(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectUpdateMethodInputs.listProjectUpdates.parse(input);
		return ctx.read(() => ctx.adapter.listProjectUpdates(parsed as never, options), options);
	},
	async getProjectUpdate(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectUpdateMethodInputs.getProjectUpdate.parse(input);
		return ctx.read(() => ctx.adapter.getProjectUpdate(parsed as never, options), options);
	},
	async createProjectUpdate(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectUpdateMethodInputs.createProjectUpdate.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createProjectUpdate", "mutation", LinearProjectUpdateGraphql.createProjectUpdate, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createProjectUpdate(fields as never, options), options);
	},
	async updateProjectUpdate(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectUpdateMethodInputs.updateProjectUpdate.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateProjectUpdate", "mutation", LinearProjectUpdateGraphql.updateProjectUpdate, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateProjectUpdate(fields as never, options), options);
	},
	async archiveProjectUpdate(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearProjectUpdateMethodInputs.archiveProjectUpdate.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveProjectUpdate", "mutation", LinearProjectUpdateGraphql.archiveProjectUpdate, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveProjectUpdate(fields as never, options), options);
	},
};
