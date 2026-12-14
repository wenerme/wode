// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { LinearFragments } from '../fragments';
import type { LinearCallOptions } from '../interface';
import {
	LinearAgentSessionConnectionSchema,
	LinearAgentSessionSchema,
	LinearArchiveNotificationInputSchema,
	LinearCreateWebhookInputSchema,
	LinearCustomViewConnectionSchema,
	LinearDeleteResultSchema,
	LinearDeleteWebhookInputSchema,
	LinearEmptyInputSchema,
	LinearGetAgentSessionInputSchema,
	LinearGetIssueByBranchInputSchema,
	LinearGetTemplateInputSchema,
	LinearIssueByBranchOutputSchema,
	LinearIssueHistoryConnectionSchema,
	LinearListAgentSessionsInputSchema,
	LinearListCustomViewsInputSchema,
	LinearListIssueHistoryInputSchema,
	LinearListNotificationsInputSchema,
	LinearListWebhooksInputSchema,
	LinearMarkNotificationReadInputSchema,
	LinearNotificationArchiveResultSchema,
	LinearNotificationConnectionSchema,
	LinearNotificationSchema,
	LinearTemplateListSchema,
	LinearTemplateSchema,
	LinearUnreadNotificationCountSchema,
	LinearUpdateWebhookInputSchema,
	LinearWebhookConnectionSchema,
	LinearWebhookSchema,
} from '../schema';
import {
	type LinearGraphqlTransport,
	LinearVariableBuilders,
	parseLinearDto,
	unwrapLinearData,
} from '../transport';

/** Linear operational and auxiliary domains: notifications, templates, custom views, webhooks, issue history/branch lookup, and agent sessions. */
export const LinearOpsGraphql = Object.freeze({
	listNotifications: `query LinearNotifications($first: Int!, $after: String, $includeArchived: Boolean!, $filter: NotificationFilter) { notifications(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.notification} } pageInfo { hasNextPage endCursor } } }`,
	getUnreadNotificationCount: `query LinearUnreadNotificationCount { notificationsUnreadCount }`,
	markNotificationRead: `mutation LinearNotificationMarkRead($id: String!, $input: NotificationUpdateInput!) { notificationUpdate(id: $id, input: $input) { success notification { ${LinearFragments.notification} } } }`,
	archiveNotification: `mutation LinearNotificationArchive($id: String!) { notificationArchive(id: $id) { success entity { ${LinearFragments.notification} } } }`,
	listTemplates: `query LinearTemplates { templates { ${LinearFragments.template} } }`,
	getTemplate: `query LinearTemplate($id: String!) { template(id: $id) { ${LinearFragments.template} } }`,
	listCustomViews: `query LinearCustomViews($first: Int!, $after: String, $includeArchived: Boolean!, $filter: CustomViewFilter) { customViews(first: $first, after: $after, includeArchived: $includeArchived, filter: $filter, orderBy: updatedAt) { nodes { ${LinearFragments.customView} } pageInfo { hasNextPage endCursor } } }`,
	listWebhooks: `query LinearWebhooks($first: Int!, $after: String, $includeArchived: Boolean!) { webhooks(first: $first, after: $after, includeArchived: $includeArchived, orderBy: updatedAt) { nodes { ${LinearFragments.webhook} } pageInfo { hasNextPage endCursor } } }`,
	createWebhook: `mutation LinearWebhookCreate($input: WebhookCreateInput!) { webhookCreate(input: $input) { success webhook { ${LinearFragments.webhook} } } }`,
	updateWebhook: `mutation LinearWebhookUpdate($id: String!, $input: WebhookUpdateInput!) { webhookUpdate(id: $id, input: $input) { success webhook { ${LinearFragments.webhook} } } }`,
	deleteWebhook: `mutation LinearWebhookDelete($id: String!) { webhookDelete(id: $id) { success entityId } }`,
	listIssueHistory: `query LinearIssueHistory($issueId: String!, $first: Int!, $after: String, $includeArchived: Boolean!) { issue(id: $issueId) { history(first: $first, after: $after, includeArchived: $includeArchived) { nodes { ${LinearFragments.issueHistory} } pageInfo { hasNextPage endCursor } } } }`,
	getIssueByBranch: `query LinearIssueByBranch($branchName: String!) { issueVcsBranchSearch(branchName: $branchName) { ${LinearFragments.issue} } }`,
	listAgentSessions: `query LinearAgentSessions($first: Int!, $after: String, $includeArchived: Boolean!) { agentSessions(first: $first, after: $after, includeArchived: $includeArchived, orderBy: updatedAt) { nodes { ${LinearFragments.agentSession} } pageInfo { hasNextPage endCursor } } }`,
	getAgentSession: `query LinearAgentSession($id: String!) { agentSession(id: $id) { ${LinearFragments.agentSession} } }`,
} as const);

export function createLinearOpsOperations(transport: LinearGraphqlTransport) {
	return {
		async listNotifications(input: Parameters<typeof LinearListNotificationsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListNotificationsInputSchema.parse(input);
			const variables = LinearVariableBuilders.notificationList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.listNotifications, variables, options);
			return parseLinearDto(LinearNotificationConnectionSchema, unwrapLinearData(data, "notifications", false));
		},
		async getUnreadNotificationCount(options?: LinearCallOptions) {
			const data = await transport.request(LinearOpsGraphql.getUnreadNotificationCount, {}, options);
			return parseLinearDto(LinearUnreadNotificationCountSchema, unwrapLinearData(data, ".", false));
		},
		async markNotificationRead(input: Parameters<typeof LinearMarkNotificationReadInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearMarkNotificationReadInputSchema.parse(input);
			const variables = LinearVariableBuilders.notificationMarkRead(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.markNotificationRead, variables, { ...options, retry: false });
			return parseLinearDto(LinearNotificationSchema, unwrapLinearData(data, "notificationUpdate.notification", true));
		},
		async archiveNotification(input: Parameters<typeof LinearArchiveNotificationInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearArchiveNotificationInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.archiveNotification, variables, { ...options, retry: false });
			return parseLinearDto(LinearNotificationArchiveResultSchema, unwrapLinearData(data, "notificationArchive", true));
		},
		async listTemplates(options?: LinearCallOptions) {
			const data = await transport.request(LinearOpsGraphql.listTemplates, {}, options);
			return parseLinearDto(LinearTemplateListSchema, unwrapLinearData(data, ".", false));
		},
		async getTemplate(input: Parameters<typeof LinearGetTemplateInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetTemplateInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.getTemplate, variables, options);
			return parseLinearDto(LinearTemplateSchema, unwrapLinearData(data, "template", false));
		},
		async listCustomViews(input: Parameters<typeof LinearListCustomViewsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListCustomViewsInputSchema.parse(input);
			const variables = LinearVariableBuilders.customViewList(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.listCustomViews, variables, options);
			return parseLinearDto(LinearCustomViewConnectionSchema, unwrapLinearData(data, "customViews", false));
		},
		async listWebhooks(input: Parameters<typeof LinearListWebhooksInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListWebhooksInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.listWebhooks, variables, options);
			return parseLinearDto(LinearWebhookConnectionSchema, unwrapLinearData(data, "webhooks", false));
		},
		async createWebhook(input: Parameters<typeof LinearCreateWebhookInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearCreateWebhookInputSchema.parse(input);
			const variables = LinearVariableBuilders.mutationInput(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.createWebhook, variables, { ...options, retry: false });
			return parseLinearDto(LinearWebhookSchema, unwrapLinearData(data, "webhookCreate.webhook", true));
		},
		async updateWebhook(input: Parameters<typeof LinearUpdateWebhookInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearUpdateWebhookInputSchema.parse(input);
			const variables = LinearVariableBuilders.updateById(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.updateWebhook, variables, { ...options, retry: false });
			return parseLinearDto(LinearWebhookSchema, unwrapLinearData(data, "webhookUpdate.webhook", true));
		},
		async deleteWebhook(input: Parameters<typeof LinearDeleteWebhookInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearDeleteWebhookInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.deleteWebhook, variables, { ...options, retry: false });
			return parseLinearDto(LinearDeleteResultSchema, unwrapLinearData(data, "webhookDelete", true));
		},
		async listIssueHistory(input: Parameters<typeof LinearListIssueHistoryInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearListIssueHistoryInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.listIssueHistory, variables, options);
			return parseLinearDto(LinearIssueHistoryConnectionSchema, unwrapLinearData(data, "issue.history", false));
		},
		async getIssueByBranch(input: Parameters<typeof LinearGetIssueByBranchInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetIssueByBranchInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.getIssueByBranch, variables, options);
			return parseLinearDto(LinearIssueByBranchOutputSchema, unwrapLinearData(data, ".", false));
		},
		async listAgentSessions(input: Parameters<typeof LinearListAgentSessionsInputSchema['parse']>[0] = {}, options?: LinearCallOptions) {
			const parsed = LinearListAgentSessionsInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.listAgentSessions, variables, options);
			return parseLinearDto(LinearAgentSessionConnectionSchema, unwrapLinearData(data, "agentSessions", false));
		},
		async getAgentSession(input: Parameters<typeof LinearGetAgentSessionInputSchema['parse']>[0], options?: LinearCallOptions) {
			const parsed = LinearGetAgentSessionInputSchema.parse(input);
			const variables = LinearVariableBuilders.plain(parsed as Record<string, unknown>);
			const data = await transport.request(LinearOpsGraphql.getAgentSession, variables, options);
			return parseLinearDto(LinearAgentSessionSchema, unwrapLinearData(data, "agentSession", false));
		},
	};
}
