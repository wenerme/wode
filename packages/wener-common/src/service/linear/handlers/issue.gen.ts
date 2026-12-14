// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearIssueGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearIssueMethodInputs } from '../schema/issue.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearIssueGeneratedHandlers = {
	async listIssue(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueMethodInputs.listIssue.parse(input);
		return ctx.read(() => ctx.adapter.listIssue(parsed as never, options), options);
	},
	async getIssue(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueMethodInputs.getIssue.parse(input);
		return ctx.read(() => ctx.adapter.getIssue(parsed as never, options), options);
	},
	async createIssue(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueMethodInputs.createIssue.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createIssue", "mutation", LinearIssueGraphql.createIssue, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createIssue(fields as never, options), options);
	},
	async updateIssue(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueMethodInputs.updateIssue.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateIssue", "mutation", LinearIssueGraphql.updateIssue, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateIssue(fields as never, options), options);
	},
};
