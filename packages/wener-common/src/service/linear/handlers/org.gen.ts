// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearOrgMethodInputs } from '../schema/org.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearOrgGeneratedHandlers = {
	async getOrganization(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearOrgMethodInputs.getOrganization.parse(input);
		return ctx.read(() => ctx.adapter.getOrganization(options), options);
	},
	async getRateLimitStatus(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearOrgMethodInputs.getRateLimitStatus.parse(input);
		return ctx.read(() => ctx.adapter.getRateLimitStatus(options), options);
	},
};
