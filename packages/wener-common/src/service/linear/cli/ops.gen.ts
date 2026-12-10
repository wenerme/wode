// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import type { ServiceCliOption, ServiceCliOperation } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearOpsMethodInputs } from '../schema/ops.gen';
import { linearCommand } from './command';
import { linearParseInput, linearReadText } from './input';
import { linearCliTable } from './output';
import {
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
} from './spec-runtime';

// Keep generated helper references live even when a domain omits some parsers.
void [
	LinearOpsMethodInputs,
	linearParseInput,
	linearReadText,
	linearCliAssertNoClearConflict,
	linearCliJsonObject,
	linearCliPageInput,
	linearCliReadInteger,
	linearCliReadNumber,
	linearCliReadOptionalBoolean,
	linearCliReadOptionalString,
	linearCliReadRequiredString,
	linearCliReadStringArray,
	linearCliTeamWithDefault,
];

export const linearOpsGeneratedCommands: Record<string, ServiceCliOperation<LinearServiceClient>> = {
	listNotifications: linearCommand("listNotifications" as never, {
		group: "notification",
		name: "list",
		aliases: ["ls"],
		description: "List notifications",
		examples: [
			{ command: "woctl linear notification list --limit 20", description: "List recent notifications." },
		],
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "type", description: "Filter by notification type" },
			{ name: "filter", description: "Linear NotificationFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("notifications"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_type = linearCliReadOptionalString(context.options, "type");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearOpsMethodInputs.listNotifications, { ..._page, type: _opt_type });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear notification filter");
			return { ..._page, type: _opt_type, filter: _val_filter } as never;
		},
	}),
	getUnreadNotificationCount: linearCommand("getUnreadNotificationCount" as never, {
		group: "notification",
		name: "unread-count",
		description: "Get unread notification count",
		examples: [
			{ command: "woctl linear notification unread-count", description: "Show unread notification count." },
		],
		table: linearCliTable("unreadNotificationCount"),
		input(context) {
			return {  } as never;
		},
	}),
	markNotificationRead: linearCommand("markNotificationRead" as never, {
		group: "notification",
		name: "mark-read",
		description: "Mark a notification as read",
		argument: "id",
		options: [
			{ name: "read-at", description: "ISO-8601 timestamp to record as readAt (defaults to now)" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("notification"),
		input(context) {
			const _arg_id = context.args[0];
			const _opt_readAt = linearCliReadOptionalString(context.options, "read-at");
			return { id: _arg_id, readAt: _opt_readAt } as never;
		},
	}),
	archiveNotification: linearCommand("archiveNotification" as never, {
		group: "notification",
		name: "archive",
		description: "Archive a notification",
		argument: "id",
		table: linearCliTable("archiveResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listTemplates: linearCommand("listTemplates" as never, {
		group: "template",
		name: "list",
		aliases: ["ls"],
		description: "List templates",
		examples: [
			{ command: "woctl linear template list", description: "List workspace templates." },
		],
		table: linearCliTable("templates"),
		input(context) {
			return {  } as never;
		},
	}),
	getTemplate: linearCommand("getTemplate" as never, {
		group: "template",
		name: "get",
		aliases: ["view"],
		description: "Get one template",
		argument: "id",
		table: linearCliTable("template"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listCustomViews: linearCommand("listCustomViews" as never, {
		group: "view",
		name: "list",
		aliases: ["ls"],
		description: "List custom views",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
			{ name: "query", description: "Filter by view name" },
			{ name: "model", description: "Filter by model name (e.g. Issue, Project)" },
			{ name: "shared", description: "Filter by shared state (true or false)" },
			{ name: "filter", description: "Linear CustomViewFilter JSON or @file" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("customViews"),
		async input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _opt_query = linearCliReadOptionalString(context.options, "query");
			const _opt_modelName = linearCliReadOptionalString(context.options, "model");
			const _opt_shared = linearCliReadOptionalBoolean(context.options, "shared");
			const _raw_filter = linearCliReadOptionalString(context.options, "filter");
			linearParseInput(LinearOpsMethodInputs.listCustomViews, { ..._page, query: _opt_query, modelName: _opt_modelName, shared: _opt_shared });
			const _val_filter = _raw_filter === undefined ? undefined : await linearCliJsonObject(context, _raw_filter, "Linear custom view filter");
			return { ..._page, query: _opt_query, modelName: _opt_modelName, shared: _opt_shared, filter: _val_filter } as never;
		},
	}),
	listWebhooks: linearCommand("listWebhooks" as never, {
		group: "webhook",
		name: "list",
		aliases: ["ls"],
		description: "List webhooks",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("webhooks"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	createWebhook: linearCommand("createWebhook" as never, {
		group: "webhook",
		name: "create",
		description: "Create a webhook",
		examples: [
			{ command: "woctl linear webhook create --url https://hooks.example.com/linear --resource-type Issue --yes --confirm-high-risk", description: "Register a webhook for Issue events." },
		],
		options: [
			{ name: "url", description: "Target webhook URL" },
			{ name: "resource-type", description: "Resource type to subscribe (e.g. Issue, Comment); repeatable", repeatable: true },
			{ name: "label", description: "Human-readable webhook label" },
			{ name: "team", description: "Limit webhook to a team ID" },
			{ name: "all-public-teams", description: "Subscribe to all public teams (true or false)" },
			{ name: "enabled", description: "Whether webhook starts enabled (true or false)" },
			{ name: "secret", description: "Optional HMAC signing secret" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("webhook"),
		input(context) {
			const _opt_url = linearCliReadRequiredString(context.options, "url");
			const _opt_resourceTypes = linearCliReadStringArray(context.options, "resource-type");
			const _opt_label = linearCliReadOptionalString(context.options, "label");
			const _opt_teamId = linearCliReadOptionalString(context.options, "team");
			const _opt_allPublicTeams = linearCliReadOptionalBoolean(context.options, "all-public-teams");
			const _opt_enabled = linearCliReadOptionalBoolean(context.options, "enabled");
			const _opt_secret = linearCliReadOptionalString(context.options, "secret");
			return { url: _opt_url, resourceTypes: _opt_resourceTypes, label: _opt_label, teamId: _opt_teamId, allPublicTeams: _opt_allPublicTeams, enabled: _opt_enabled, secret: _opt_secret } as never;
		},
	}),
	updateWebhook: linearCommand("updateWebhook" as never, {
		group: "webhook",
		name: "update",
		description: "Update a webhook",
		argument: "id",
		options: [
			{ name: "url", description: "Target webhook URL" },
			{ name: "resource-type", description: "Replace subscribed resource types; repeatable", repeatable: true },
			{ name: "label", description: "Webhook label" },
			{ name: "clear-label", description: "Clear webhook label", type: 'boolean' },
			{ name: "enabled", description: "Enable or disable webhook (true or false)" },
			{ name: "secret", description: "Replace HMAC signing secret" },
		] as readonly ServiceCliOption[],
		table: linearCliTable("webhook"),
		input(context) {
			linearCliAssertNoClearConflict(context.options, "clear-label", "label");
			const _arg_id = context.args[0];
			const _opt_url = linearCliReadOptionalString(context.options, "url");
			const _opt_resourceTypes = linearCliReadStringArray(context.options, "resource-type");
			const _opt_label = context.options["clear-label"] ? null : linearCliReadOptionalString(context.options, "label");
			const _opt_enabled = linearCliReadOptionalBoolean(context.options, "enabled");
			const _opt_secret = linearCliReadOptionalString(context.options, "secret");
			return { id: _arg_id, url: _opt_url, resourceTypes: _opt_resourceTypes, label: _opt_label, enabled: _opt_enabled, secret: _opt_secret } as never;
		},
	}),
	deleteWebhook: linearCommand("deleteWebhook" as never, {
		group: "webhook",
		name: "delete",
		description: "Delete a webhook",
		argument: "id",
		table: linearCliTable("deleteResult"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
	listIssueHistory: linearCommand("listIssueHistory" as never, {
		group: "issue",
		name: "history",
		description: "List change history of an issue",
		argument: "id",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("issueHistory"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			const _arg_issueId = context.args[0];
			return { ..._page, issueId: _arg_issueId } as never;
		},
	}),
	getIssueByBranch: linearCommand("getIssueByBranch" as never, {
		group: "issue",
		name: "branch",
		aliases: ["branch-lookup"],
		description: "Find the issue linked to a VCS branch name",
		argument: "branch",
		table: linearCliTable("issueByBranch"),
		input(context) {
			const _arg_branchName = context.args[0];
			return { branchName: _arg_branchName } as never;
		},
	}),
	listAgentSessions: linearCommand("listAgentSessions" as never, {
		group: "agent-session",
		name: "list",
		aliases: ["ls"],
		description: "List agent sessions",
		pagination: true,
		options: [
			{ name: 'limit', description: 'Result limit, max 100', default: '50' },
			{ name: 'after', description: 'Relay cursor' },
			{ name: 'include-archived', description: 'Include archived resources', type: 'boolean' },
		] as readonly ServiceCliOption[],
		table: linearCliTable("agentSessions"),
		input(context) {
			const _page = linearCliPageInput(context.options, true);
			return { ..._page } as never;
		},
	}),
	getAgentSession: linearCommand("getAgentSession" as never, {
		group: "agent-session",
		name: "get",
		aliases: ["view"],
		description: "Get one agent session",
		argument: "id",
		table: linearCliTable("agentSession"),
		input(context) {
			const _arg_id = context.args[0];
			return { id: _arg_id } as never;
		},
	}),
};

export const linearOpsCliCommands: readonly ServiceCliOperation<LinearServiceClient>[] = [
	linearOpsGeneratedCommands.listNotifications!,
	linearOpsGeneratedCommands.getUnreadNotificationCount!,
	linearOpsGeneratedCommands.markNotificationRead!,
	linearOpsGeneratedCommands.archiveNotification!,
	linearOpsGeneratedCommands.listTemplates!,
	linearOpsGeneratedCommands.getTemplate!,
	linearOpsGeneratedCommands.listCustomViews!,
	linearOpsGeneratedCommands.listWebhooks!,
	linearOpsGeneratedCommands.createWebhook!,
	linearOpsGeneratedCommands.updateWebhook!,
	linearOpsGeneratedCommands.deleteWebhook!,
	linearOpsGeneratedCommands.listIssueHistory!,
	linearOpsGeneratedCommands.getIssueByBranch!,
	linearOpsGeneratedCommands.listAgentSessions!,
	linearOpsGeneratedCommands.getAgentSession!,
];
