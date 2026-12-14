// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearGovernanceGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearGovernanceMethodInputs } from '../schema/governance.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearGovernanceGeneratedHandlers = {
	async createTeam(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.createTeam.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.teamCreate(parsed);
			return ctx.preview("createTeam", "mutation", LinearGovernanceGraphql.createTeam, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createTeam(fields as never, options), options);
	},
	async updateTeam(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.updateTeam.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateTeam", "mutation", LinearGovernanceGraphql.updateTeam, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateTeam(fields as never, options), options);
	},
	async deleteTeam(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.deleteTeam.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteTeam", "mutation", LinearGovernanceGraphql.deleteTeam, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteTeam(fields as never, options), options);
	},
	async createWorkflowState(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.createWorkflowState.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createWorkflowState", "mutation", LinearGovernanceGraphql.createWorkflowState, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createWorkflowState(fields as never, options), options);
	},
	async updateWorkflowState(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.updateWorkflowState.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateWorkflowState", "mutation", LinearGovernanceGraphql.updateWorkflowState, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateWorkflowState(fields as never, options), options);
	},
	async archiveWorkflowState(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearGovernanceMethodInputs.archiveWorkflowState.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveWorkflowState", "mutation", LinearGovernanceGraphql.archiveWorkflowState, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveWorkflowState(fields as never, options), options);
	},
};
