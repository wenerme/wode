// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearMilestoneGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearMilestoneMethodInputs } from '../schema/milestone.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearMilestoneGeneratedHandlers = {
	async listMilestones(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearMilestoneMethodInputs.listMilestones.parse(input);
		return ctx.read(() => ctx.adapter.listMilestones(parsed as never, options), options);
	},
	async getMilestone(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearMilestoneMethodInputs.getMilestone.parse(input);
		return ctx.read(() => ctx.adapter.getMilestone(parsed as never, options), options);
	},
	async createMilestone(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearMilestoneMethodInputs.createMilestone.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createMilestone", "mutation", LinearMilestoneGraphql.createMilestone, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createMilestone(fields as never, options), options);
	},
	async updateMilestone(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearMilestoneMethodInputs.updateMilestone.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateMilestone", "mutation", LinearMilestoneGraphql.updateMilestone, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateMilestone(fields as never, options), options);
	},
	async deleteMilestone(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearMilestoneMethodInputs.deleteMilestone.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteMilestone", "mutation", LinearMilestoneGraphql.deleteMilestone, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteMilestone(fields as never, options), options);
	},
};
