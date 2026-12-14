// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearCoreMethodInputs } from '../schema/core.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearCoreGeneratedHandlers = {
	async whoami(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearCoreMethodInputs.whoami.parse(input);
		return ctx.read(() => ctx.adapter.whoami(options), options);
	},
	async getViewer(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearCoreMethodInputs.getViewer.parse(input);
		return ctx.read(() => ctx.adapter.getViewer(options), options);
	},
	async listTeam(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCoreMethodInputs.listTeam.parse(input);
		return ctx.read(() => ctx.adapter.listTeam(parsed as never, options), options);
	},
	async listIssueState(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCoreMethodInputs.listIssueState.parse(input);
		return ctx.read(() => ctx.adapter.listIssueState(parsed as never, options), options);
	},
	async listUser(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCoreMethodInputs.listUser.parse(input);
		return ctx.read(() => ctx.adapter.listUser(parsed as never, options), options);
	},
	async listProject(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearCoreMethodInputs.listProject.parse(input);
		return ctx.read(() => ctx.adapter.listProject(parsed as never, options), options);
	},
};
