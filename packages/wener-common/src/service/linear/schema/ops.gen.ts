// Generated from packages/wener-common/src/service/linear/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-linear-spec.ts --write
import { linearInputSchema, previewable } from '../contract/meta';
import { linearSpecInputRefs, linearSpecOutputRefs } from '../spec-runtime';

export const LinearOpsMethodInputs = {
	listNotifications: linearInputSchema(linearSpecInputRefs.listNotifications.default({ first: 50, includeArchived: false })),
	getUnreadNotificationCount: linearInputSchema(linearSpecInputRefs.empty.default({})),
	markNotificationRead: linearInputSchema(linearSpecInputRefs.markNotificationRead),
	archiveNotification: linearInputSchema(linearSpecInputRefs.archiveNotification),
	listTemplates: linearInputSchema(linearSpecInputRefs.empty.default({})),
	getTemplate: linearInputSchema(linearSpecInputRefs.getTemplate),
	listCustomViews: linearInputSchema(linearSpecInputRefs.listCustomViews.default({ first: 50, includeArchived: false })),
	listWebhooks: linearInputSchema(linearSpecInputRefs.listWebhooks.default({ first: 50, includeArchived: false })),
	createWebhook: linearInputSchema(linearSpecInputRefs.createWebhook),
	updateWebhook: linearInputSchema(linearSpecInputRefs.updateWebhook.meta({ anyOf: Object.keys(linearSpecInputRefs.updateWebhook.shape).filter((key) => !["id", "dryRun"].includes(key)).map((key) => ({ required: [key] })) })),
	deleteWebhook: linearInputSchema(linearSpecInputRefs.deleteWebhook),
	listIssueHistory: linearInputSchema(linearSpecInputRefs.listIssueHistory),
	getIssueByBranch: linearInputSchema(linearSpecInputRefs.getIssueByBranch),
	listAgentSessions: linearInputSchema(linearSpecInputRefs.listAgentSessions.default({ first: 50, includeArchived: false })),
	getAgentSession: linearInputSchema(linearSpecInputRefs.getAgentSession),
};

export const LinearOpsMethodOutputs = {
	listNotifications: linearSpecOutputRefs.LinearNotificationConnectionSchema,
	getUnreadNotificationCount: linearSpecOutputRefs.LinearUnreadNotificationCountSchema,
	markNotificationRead: previewable(linearSpecOutputRefs.LinearNotificationSchema),
	archiveNotification: previewable(linearSpecOutputRefs.LinearNotificationArchiveResultSchema),
	listTemplates: linearSpecOutputRefs.LinearTemplateListSchema,
	getTemplate: linearSpecOutputRefs.LinearTemplateSchema,
	listCustomViews: linearSpecOutputRefs.LinearCustomViewConnectionSchema,
	listWebhooks: linearSpecOutputRefs.LinearWebhookConnectionSchema,
	createWebhook: previewable(linearSpecOutputRefs.LinearWebhookSchema),
	updateWebhook: previewable(linearSpecOutputRefs.LinearWebhookSchema),
	deleteWebhook: previewable(linearSpecOutputRefs.LinearDeleteResultSchema),
	listIssueHistory: linearSpecOutputRefs.LinearIssueHistoryConnectionSchema,
	getIssueByBranch: linearSpecOutputRefs.LinearIssueByBranchOutputSchema,
	listAgentSessions: linearSpecOutputRefs.LinearAgentSessionConnectionSchema,
	getAgentSession: linearSpecOutputRefs.LinearAgentSessionSchema,
};
