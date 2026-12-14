// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCycleGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearCycleMethodInputs } from '../schema/cycle.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearCycleGeneratedHandlers = {
	async listCycles(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCycleMethodInputs.listCycles.parse(input);
		return ctx.read(() => ctx.adapter.listCycles(parsed as never, options), options);
	},
	async getCycle(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCycleMethodInputs.getCycle.parse(input);
		return ctx.read(() => ctx.adapter.getCycle(parsed as never, options), options);
	},
	async createCycle(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCycleMethodInputs.createCycle.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createCycle", "mutation", LinearCycleGraphql.createCycle, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createCycle(fields as never, options), options);
	},
	async updateCycle(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCycleMethodInputs.updateCycle.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateCycle", "mutation", LinearCycleGraphql.updateCycle, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateCycle(fields as never, options), options);
	},
	async archiveCycle(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCycleMethodInputs.archiveCycle.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveCycle", "mutation", LinearCycleGraphql.archiveCycle, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveCycle(fields as never, options), options);
	},
};
