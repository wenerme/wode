// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearReleaseGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearReleaseMethodInputs } from '../schema/release.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearReleaseGeneratedHandlers = {
	async listReleases(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.listReleases.parse(input);
		return ctx.read(() => ctx.adapter.listReleases(parsed as never, options), options);
	},
	async getRelease(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.getRelease.parse(input);
		return ctx.read(() => ctx.adapter.getRelease(parsed as never, options), options);
	},
	async createRelease(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.createRelease.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createRelease", "mutation", LinearReleaseGraphql.createRelease, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createRelease(fields as never, options), options);
	},
	async updateRelease(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.updateRelease.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateRelease", "mutation", LinearReleaseGraphql.updateRelease, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateRelease(fields as never, options), options);
	},
	async archiveRelease(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.archiveRelease.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveRelease", "mutation", LinearReleaseGraphql.archiveRelease, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveRelease(fields as never, options), options);
	},
	async listReleasePipelines(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.listReleasePipelines.parse(input);
		return ctx.read(() => ctx.adapter.listReleasePipelines(parsed as never, options), options);
	},
	async getReleasePipeline(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearReleaseMethodInputs.getReleasePipeline.parse(input);
		return ctx.read(() => ctx.adapter.getReleasePipeline(parsed as never, options), options);
	},
};
