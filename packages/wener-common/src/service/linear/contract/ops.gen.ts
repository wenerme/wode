// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearOpsMethodInputs, LinearOpsMethodOutputs } from '../schema/ops.gen';
import { linear, linearRead, linearWrite, linearHighRisk } from './meta';

/** Linear operational and auxiliary domains: notifications, templates, custom views, webhooks, issue history/branch lookup, and agent sessions. */
export const LinearOpsContract = {
	listNotifications: linear
		.input(LinearOpsMethodInputs.listNotifications)
		.output(LinearOpsMethodOutputs.listNotifications)
		.meta(linearRead("List workspace notifications for the authenticated user with cursor pagination.")),
	getUnreadNotificationCount: linear
		.input(LinearOpsMethodInputs.getUnreadNotificationCount)
		.output(LinearOpsMethodOutputs.getUnreadNotificationCount)
		.meta(linearRead("Get the count of unread notifications for the authenticated user.")),
	markNotificationRead: linear
		.input(LinearOpsMethodInputs.markNotificationRead)
		.output(LinearOpsMethodOutputs.markNotificationRead)
		.meta(linearWrite("Mark a notification as read; requires a writable service.")),
	archiveNotification: linear
		.input(LinearOpsMethodInputs.archiveNotification)
		.output(LinearOpsMethodOutputs.archiveNotification)
		.meta(linearHighRisk("Archive a notification; high-risk write requiring confirmation.")),
	listTemplates: linear
		.input(LinearOpsMethodInputs.listTemplates)
		.output(LinearOpsMethodOutputs.listTemplates)
		.meta(linearRead("List all issue and project templates available in the workspace.")),
	getTemplate: linear
		.input(LinearOpsMethodInputs.getTemplate)
		.output(LinearOpsMethodOutputs.getTemplate)
		.meta(linearRead("Get a single template by ID.")),
	listCustomViews: linear
		.input(LinearOpsMethodInputs.listCustomViews)
		.output(LinearOpsMethodOutputs.listCustomViews)
		.meta(linearRead("List custom views with cursor pagination and optional filters.")),
	listWebhooks: linear
		.input(LinearOpsMethodInputs.listWebhooks)
		.output(LinearOpsMethodOutputs.listWebhooks)
		.meta(linearRead("List configured workspace webhooks with cursor pagination.")),
	createWebhook: linear
		.input(LinearOpsMethodInputs.createWebhook)
		.output(LinearOpsMethodOutputs.createWebhook)
		.meta(linearHighRisk("Create a webhook that emits workspace events to an external URL; high-risk write requiring confirmation.")),
	updateWebhook: linear
		.input(LinearOpsMethodInputs.updateWebhook)
		.output(LinearOpsMethodOutputs.updateWebhook)
		.meta(linearHighRisk("Update an existing webhook's destination, subscribed resources, or status; high-risk write requiring confirmation.")),
	deleteWebhook: linear
		.input(LinearOpsMethodInputs.deleteWebhook)
		.output(LinearOpsMethodOutputs.deleteWebhook)
		.meta(linearHighRisk("Delete a webhook; high-risk write requiring confirmation.")),
	listIssueHistory: linear
		.input(LinearOpsMethodInputs.listIssueHistory)
		.output(LinearOpsMethodOutputs.listIssueHistory)
		.meta(linearRead("List audit history entries for an issue with cursor pagination.")),
	getIssueByBranch: linear
		.input(LinearOpsMethodInputs.getIssueByBranch)
		.output(LinearOpsMethodOutputs.getIssueByBranch)
		.meta(linearRead("Find a Linear issue associated with a git/VCS branch name.")),
	listAgentSessions: linear
		.input(LinearOpsMethodInputs.listAgentSessions)
		.output(LinearOpsMethodOutputs.listAgentSessions)
		.meta(linearRead("List Linear agent sessions with cursor pagination.")),
	getAgentSession: linear
		.input(LinearOpsMethodInputs.getAgentSession)
		.output(LinearOpsMethodOutputs.getAgentSession)
		.meta(linearRead("Get a single Linear agent session by ID.")),
};
