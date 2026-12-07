// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearReadExtMethodInputs } from '../schema/read-ext.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearReadExtGeneratedHandlers = {
	async searchIssues(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.searchIssues.parse(input);
		return ctx.read(() => ctx.adapter.searchIssues(parsed as never, options), options);
	},
	async listMyIssues(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listMyIssues.parse(input);
		return ctx.read(() => ctx.adapter.listMyIssues(parsed as never, options), options);
	},
	async getTeam(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.getTeam.parse(input);
		return ctx.read(() => ctx.adapter.getTeam(parsed as never, options), options);
	},
	async listTeamMembers(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listTeamMembers.parse(input);
		return ctx.read(() => ctx.adapter.listTeamMembers(parsed as never, options), options);
	},
	async getUser(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.getUser.parse(input);
		return ctx.read(() => ctx.adapter.getUser(parsed as never, options), options);
	},
	async getProject(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.getProject.parse(input);
		return ctx.read(() => ctx.adapter.getProject(parsed as never, options), options);
	},
	async listLabels(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listLabels.parse(input);
		return ctx.read(() => ctx.adapter.listLabels(parsed as never, options), options);
	},
	async listWorkflowStates(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listWorkflowStates.parse(input);
		return ctx.read(() => ctx.adapter.listWorkflowStates(parsed as never, options), options);
	},
	async listIssueRelations(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listIssueRelations.parse(input);
		return ctx.read(() => ctx.adapter.listIssueRelations(parsed as never, options), options);
	},
	async listIssueAttachments(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listIssueAttachments.parse(input);
		return ctx.read(() => ctx.adapter.listIssueAttachments(parsed as never, options), options);
	},
	async listIssueChildren(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReadExtMethodInputs.listIssueChildren.parse(input);
		return ctx.read(() => ctx.adapter.listIssueChildren(parsed as never, options), options);
	},
};
