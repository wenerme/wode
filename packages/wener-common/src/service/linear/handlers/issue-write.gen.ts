// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearIssueWriteGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearIssueWriteMethodInputs } from '../schema/issue-write.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearIssueWriteGeneratedHandlers = {
	async archiveIssue(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueWriteMethodInputs.archiveIssue.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveIssue", "mutation", LinearIssueWriteGraphql.archiveIssue, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveIssue(fields as never, options), options);
	},
	async unarchiveIssue(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueWriteMethodInputs.unarchiveIssue.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("unarchiveIssue", "mutation", LinearIssueWriteGraphql.unarchiveIssue, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.unarchiveIssue(fields as never, options), options);
	},
	async deleteIssue(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueWriteMethodInputs.deleteIssue.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteIssue", "mutation", LinearIssueWriteGraphql.deleteIssue, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteIssue(fields as never, options), options);
	},
	async addIssueLabel(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueWriteMethodInputs.addIssueLabel.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("addIssueLabel", "mutation", LinearIssueWriteGraphql.addIssueLabel, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.addIssueLabel(fields as never, options), options);
	},
	async removeIssueLabel(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearIssueWriteMethodInputs.removeIssueLabel.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("removeIssueLabel", "mutation", LinearIssueWriteGraphql.removeIssueLabel, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.removeIssueLabel(fields as never, options), options);
	},
};
