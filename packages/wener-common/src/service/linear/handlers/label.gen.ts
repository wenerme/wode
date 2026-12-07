// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearLabelGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearLabelMethodInputs } from '../schema/label.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearLabelGeneratedHandlers = {
	async getLabel(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearLabelMethodInputs.getLabel.parse(input);
		return ctx.read(() => ctx.adapter.getLabel(parsed as never, options), options);
	},
	async createLabel(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearLabelMethodInputs.createLabel.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createLabel", "mutation", LinearLabelGraphql.createLabel, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createLabel(fields as never, options), options);
	},
	async updateLabel(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearLabelMethodInputs.updateLabel.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateLabel", "mutation", LinearLabelGraphql.updateLabel, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateLabel(fields as never, options), options);
	},
	async deleteLabel(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearLabelMethodInputs.deleteLabel.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteLabel", "mutation", LinearLabelGraphql.deleteLabel, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteLabel(fields as never, options), options);
	},
};
