// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearRelationGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearRelationMethodInputs } from '../schema/relation.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearRelationGeneratedHandlers = {
	async createIssueRelation(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearRelationMethodInputs.createIssueRelation.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createIssueRelation", "mutation", LinearRelationGraphql.createIssueRelation, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createIssueRelation(fields as never, options), options);
	},
	async deleteIssueRelation(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearRelationMethodInputs.deleteIssueRelation.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteIssueRelation", "mutation", LinearRelationGraphql.deleteIssueRelation, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteIssueRelation(fields as never, options), options);
	},
};
