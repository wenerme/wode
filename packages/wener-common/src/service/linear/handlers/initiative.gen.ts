// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearInitiativeGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearInitiativeMethodInputs } from '../schema/initiative.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearInitiativeGeneratedHandlers = {
	async listInitiatives(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.listInitiatives.parse(input);
		return ctx.read(() => ctx.adapter.listInitiatives(parsed as never, options), options);
	},
	async getInitiative(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.getInitiative.parse(input);
		return ctx.read(() => ctx.adapter.getInitiative(parsed as never, options), options);
	},
	async createInitiative(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.createInitiative.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createInitiative", "mutation", LinearInitiativeGraphql.createInitiative, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createInitiative(fields as never, options), options);
	},
	async updateInitiative(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.updateInitiative.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateInitiative", "mutation", LinearInitiativeGraphql.updateInitiative, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateInitiative(fields as never, options), options);
	},
	async archiveInitiative(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.archiveInitiative.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveInitiative", "mutation", LinearInitiativeGraphql.archiveInitiative, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveInitiative(fields as never, options), options);
	},
	async unarchiveInitiative(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.unarchiveInitiative.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("unarchiveInitiative", "mutation", LinearInitiativeGraphql.unarchiveInitiative, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.unarchiveInitiative(fields as never, options), options);
	},
	async deleteInitiative(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.deleteInitiative.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteInitiative", "mutation", LinearInitiativeGraphql.deleteInitiative, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteInitiative(fields as never, options), options);
	},
	async addInitiativeProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.addInitiativeProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("addInitiativeProject", "mutation", LinearInitiativeGraphql.addInitiativeProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.addInitiativeProject(fields as never, options), options);
	},
	async removeInitiativeProject(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.removeInitiativeProject.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("removeInitiativeProject", "mutation", LinearInitiativeGraphql.removeInitiativeProject, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.removeInitiativeProject(fields as never, options), options);
	},
	async listInitiativeUpdates(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.listInitiativeUpdates.parse(input);
		return ctx.read(() => ctx.adapter.listInitiativeUpdates(parsed as never, options), options);
	},
	async createInitiativeUpdate(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearInitiativeMethodInputs.createInitiativeUpdate.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createInitiativeUpdate", "mutation", LinearInitiativeGraphql.createInitiativeUpdate, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createInitiativeUpdate(fields as never, options), options);
	},
};
