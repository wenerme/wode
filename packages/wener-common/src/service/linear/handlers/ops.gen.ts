// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearOpsGraphql, LinearVariableBuilders } from '@wener/client/linear';
import { LinearOpsMethodInputs } from '../schema/ops.gen';
import type { LinearHandlerContext, LinearHandlerFn } from './types';

export const linearOpsGeneratedHandlers = {
	async listNotifications(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.listNotifications.parse(input);
		return ctx.read(() => ctx.adapter.listNotifications(parsed as never, options), options);
	},
	async getUnreadNotificationCount(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearOpsMethodInputs.getUnreadNotificationCount.parse(input);
		return ctx.read(() => ctx.adapter.getUnreadNotificationCount(options), options);
	},
	async markNotificationRead(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.markNotificationRead.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.notificationMarkRead(parsed);
			return ctx.preview("markNotificationRead", "mutation", LinearOpsGraphql.markNotificationRead, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.markNotificationRead(fields as never, options), options);
	},
	async archiveNotification(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.archiveNotification.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("archiveNotification", "mutation", LinearOpsGraphql.archiveNotification, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.archiveNotification(fields as never, options), options);
	},
	async listTemplates(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		LinearOpsMethodInputs.listTemplates.parse(input);
		return ctx.read(() => ctx.adapter.listTemplates(options), options);
	},
	async getTemplate(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.getTemplate.parse(input);
		return ctx.read(() => ctx.adapter.getTemplate(parsed as never, options), options);
	},
	async listCustomViews(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.listCustomViews.parse(input);
		return ctx.read(() => ctx.adapter.listCustomViews(parsed as never, options), options);
	},
	async listWebhooks(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.listWebhooks.parse(input);
		return ctx.read(() => ctx.adapter.listWebhooks(parsed as never, options), options);
	},
	async createWebhook(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.createWebhook.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.mutationInput(parsed);
			return ctx.preview("createWebhook", "mutation", LinearOpsGraphql.createWebhook, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.createWebhook(fields as never, options), options);
	},
	async updateWebhook(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.updateWebhook.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.updateById(parsed);
			return ctx.preview("updateWebhook", "mutation", LinearOpsGraphql.updateWebhook, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.updateWebhook(fields as never, options), options);
	},
	async deleteWebhook(ctx: LinearHandlerContext, input: unknown, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.deleteWebhook.parse(input) as Record<string, unknown>;
		if (parsed.dryRun === true) {
			const variables = LinearVariableBuilders.plain(parsed);
			return ctx.preview("deleteWebhook", "mutation", LinearOpsGraphql.deleteWebhook, variables, options);
		}
		const { dryRun: _dryRun, ...fields } = parsed;
		return ctx.write(() => ctx.adapter.deleteWebhook(fields as never, options), options);
	},
	async listIssueHistory(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.listIssueHistory.parse(input);
		return ctx.read(() => ctx.adapter.listIssueHistory(parsed as never, options), options);
	},
	async getIssueByBranch(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.getIssueByBranch.parse(input);
		return ctx.read(() => ctx.adapter.getIssueByBranch(parsed as never, options), options);
	},
	async listAgentSessions(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.listAgentSessions.parse(input);
		return ctx.read(() => ctx.adapter.listAgentSessions(parsed as never, options), options);
	},
	async getAgentSession(ctx: LinearHandlerContext, input: unknown = {}, options?: Parameters<LinearHandlerFn>[2]) {
		const parsed = LinearOpsMethodInputs.getAgentSession.parse(input);
		return ctx.read(() => ctx.adapter.getAgentSession(parsed as never, options), options);
	},
};
