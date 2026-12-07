import { z } from 'zod/v4';

export const LinearEmptyInputSchema = z.object({});
export const LinearWhoamiInputSchema = LinearEmptyInputSchema;

export const LinearRiskSchema = z.enum(['read', 'write', 'high-risk-write']);
export type LinearRisk = z.output<typeof LinearRiskSchema>;

/** Optional preview flag accepted by write operations; never sent to Linear GraphQL. */
export const LinearDryRunField = z.boolean().optional();

/** Redacted local or remote preview returned when a write is invoked with `dryRun: true`. */
export const LinearDryRunPreviewSchema = z.looseObject({
	dryRun: z.literal(true),
	operation: z.string(),
	kind: z.enum(['query', 'mutation']),
	risk: LinearRiskSchema,
	endpoint: z.string(),
	query: z.string(),
	variables: z.record(z.string(), z.unknown()),
});
export type LinearDryRunPreview = z.output<typeof LinearDryRunPreviewSchema>;

export const LinearPageInfoSchema = z.looseObject({
	hasNextPage: z.boolean(),
	endCursor: z.string().nullish(),
});
export const LinearPageInputSchema = z.object({
	first: z.number().int().min(1).max(100).default(50),
	after: z.string().min(1).optional(),
	includeArchived: z.boolean().default(false),
});
export const LinearUserSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	displayName: z.string().nullish(),
	email: z.string().nullish(),
	active: z.boolean().nullish(),
});
export const LinearViewerSchema = LinearUserSchema;
export const LinearWhoamiOutputSchema = LinearViewerSchema;
export const LinearTeamSchema = z.looseObject({
	id: z.string(),
	key: z.string(),
	name: z.string(),
	description: z.string().nullish(),
});
export const LinearTeamRefSchema = z.looseObject({
	id: z.string(),
	key: z.string(),
	name: z.string(),
});
export const LinearIssueRefSchema = z.looseObject({
	id: z.string(),
	identifier: z.string(),
	title: z.string().nullish(),
});
export const LinearCycleRefSchema = z.looseObject({
	id: z.string(),
	number: z.number().nullish(),
	name: z.string().nullish(),
	startsAt: z.string().nullish(),
	endsAt: z.string().nullish(),
});
export const LinearProjectMilestoneRefSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	targetDate: z.string().nullish(),
});
export const LinearMilestoneRefSchema = LinearProjectMilestoneRefSchema;
export const LinearIssueStateSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	type: z.string(),
	color: z.string().nullish(),
	position: z.number().nullish(),
	team: LinearTeamRefSchema.nullish(),
});
export const LinearProjectSchema = z.looseObject({
	id: z.string(),
	slugId: z.string().nullish(),
	name: z.string(),
	description: z.string().nullish(),
	status: z.looseObject({ id: z.string(), name: z.string(), type: z.string(), color: z.string().nullish() }).nullish(),
	priority: z.number().nullish(),
	health: z.string().nullish(),
	startDate: z.string().nullish(),
	targetDate: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	url: z.string(),
	teams: z.looseObject({ nodes: z.array(LinearTeamSchema) }),
});
export const LinearLabelSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	color: z.string().nullish(),
	isGroup: z.boolean().nullish(),
	team: LinearTeamRefSchema.nullish(),
});
export const LinearAttachmentSchema = z.looseObject({
	id: z.string(),
	title: z.string(),
	subtitle: z.string().nullish(),
	url: z.string(),
	sourceType: z.string().nullish(),
	groupBySource: z.boolean().nullish(),
	createdAt: z.string().nullish(),
	updatedAt: z.string().nullish(),
	creator: LinearUserSchema.nullish(),
});
export const LinearIssueRelationTypeSchema = z.enum(['blocks', 'duplicate', 'related', 'similar']);
export const LinearIssueRelationSchema = z.looseObject({
	id: z.string(),
	type: z.string(),
	createdAt: z.string().nullish(),
	updatedAt: z.string().nullish(),
	issue: LinearIssueRefSchema.nullish(),
	relatedIssue: LinearIssueRefSchema.nullish(),
});
export const LinearIssueSchema = z.looseObject({
	id: z.string(),
	identifier: z.string(),
	title: z.string(),
	description: z.string().nullish(),
	url: z.string(),
	branchName: z.string().nullish(),
	priority: z.number().int(),
	estimate: z.number().nullish(),
	dueDate: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	completedAt: z.string().nullish(),
	canceledAt: z.string().nullish(),
	team: LinearTeamSchema,
	state: LinearIssueStateSchema.nullish(),
	assignee: LinearUserSchema.nullish(),
	creator: LinearUserSchema.nullish(),
	project: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	parent: LinearIssueRefSchema.nullish(),
	cycle: LinearCycleRefSchema.nullish(),
	projectMilestone: LinearProjectMilestoneRefSchema.nullish(),
	labels: z.looseObject({ nodes: z.array(LinearLabelSchema) }),
});
export const LinearCommentSchema = z.looseObject({
	id: z.string(),
	body: z.string(),
	parentId: z.string().nullish(),
	resolvedAt: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	user: LinearUserSchema.nullish(),
});
export const LinearDeleteResultSchema = z.looseObject({
	success: z.boolean(),
	entityId: z.string(),
});
export const LinearIssueArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearIssueSchema.nullish(),
});
export const LinearDocumentSchema = z.looseObject({
	id: z.string(),
	title: z.string(),
	slugId: z.string().nullish(),
	content: z.string().nullish(),
	icon: z.string().nullish(),
	color: z.string().nullish(),
	url: z.string().nullish(),
	trashed: z.boolean().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	creator: LinearUserSchema.nullish(),
	updatedBy: LinearUserSchema.nullish(),
	project: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	initiative: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	issue: LinearIssueRefSchema.nullish(),
});
export const LinearDocumentArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearDocumentSchema.nullish(),
});
export const LinearInitiativeStatusSchema = z.enum(['Planned', 'Active', 'Completed']);
export const LinearInitiativeUpdateHealthSchema = z.enum(['onTrack', 'atRisk', 'offTrack']);
export const LinearInitiativeSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	content: z.string().nullish(),
	slugId: z.string().nullish(),
	status: z.string().nullish(),
	health: z.string().nullish(),
	color: z.string().nullish(),
	icon: z.string().nullish(),
	targetDate: z.string().nullish(),
	url: z.string().nullish(),
	trashed: z.boolean().nullish(),
	startedAt: z.string().nullish(),
	completedAt: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	owner: LinearUserSchema.nullish(),
	creator: LinearUserSchema.nullish(),
});
export const LinearInitiativeArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearInitiativeSchema.nullish(),
});
export const LinearInitiativeToProjectSchema = z.looseObject({
	id: z.string(),
	sortOrder: z.union([z.string(), z.number()]).nullish(),
	createdAt: z.string().nullish(),
	updatedAt: z.string().nullish(),
	initiative: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	project: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
});
export const LinearInitiativeUpdateSchema = z.looseObject({
	id: z.string(),
	body: z.string(),
	health: z.string().nullish(),
	slugId: z.string().nullish(),
	url: z.string().nullish(),
	isDiffHidden: z.boolean().nullish(),
	isStale: z.boolean().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	editedAt: z.string().nullish(),
	archivedAt: z.string().nullish(),
	user: LinearUserSchema.nullish(),
	initiative: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
});
export const LinearReleaseStageSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	color: z.string().nullish(),
	type: z.string().nullish(),
	position: z.number().nullish(),
});
export const LinearReleasePipelineRefSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	slugId: z.string().nullish(),
});
export const LinearReleaseSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	version: z.string().nullish(),
	commitSha: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	pipeline: LinearReleasePipelineRefSchema.nullish(),
	stage: LinearReleaseStageSchema.nullish(),
});
export const LinearReleaseArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearReleaseSchema.nullish(),
});
export const LinearReleasePipelineSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	slugId: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	stages: z.looseObject({ nodes: z.array(LinearReleaseStageSchema) }).nullish(),
});
export const LinearOrganizationSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	urlKey: z.string(),
	logoUrl: z.string().nullish(),
	userCount: z.number().int().nullish(),
	createdIssueCount: z.number().int().nullish(),
	releaseChannel: z.string().nullish(),
	roadmapEnabled: z.boolean().nullish(),
	samlEnabled: z.boolean().nullish(),
	scimEnabled: z.boolean().nullish(),
	customersEnabled: z.boolean().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
});
export const LinearRateLimitResultSchema = z.looseObject({
	type: z.string(),
	requestedAmount: z.number().nullish(),
	allowedAmount: z.number().nullish(),
	period: z.number().nullish(),
	remainingAmount: z.number().nullish(),
	reset: z.number().nullish(),
});
export const LinearRateLimitStatusSchema = z.looseObject({
	identifier: z.string().nullish(),
	kind: z.string(),
	limits: z.array(LinearRateLimitResultSchema),
});
export const LinearProjectArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearProjectSchema.nullish(),
});
export const LinearProjectStatusSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	type: z.string(),
	color: z.string().nullish(),
	description: z.string().nullish(),
	position: z.number().nullish(),
	indefinite: z.boolean().nullish(),
});
export const LinearProjectLabelSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	color: z.string().nullish(),
	isGroup: z.boolean().nullish(),
	parent: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
});
export const LinearProjectUpdateHealthSchema = z.enum(['onTrack', 'atRisk', 'offTrack']);
export const LinearProjectUpdateSchema = z.looseObject({
	id: z.string(),
	body: z.string(),
	health: z.string().nullish(),
	isDiffHidden: z.boolean().nullish(),
	isStale: z.boolean().nullish(),
	slugId: z.string().nullish(),
	url: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	editedAt: z.string().nullish(),
	project: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	user: LinearUserSchema.nullish(),
});
export const LinearProjectUpdateArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearProjectUpdateSchema.nullish(),
});
export const LinearProjectMilestoneSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	targetDate: z.string().nullish(),
	status: z.string().nullish(),
	progress: z.number().nullish(),
	sortOrder: z.number().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	project: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
});
export const LinearCycleStateSchema = z.enum(['active', 'next', 'previous', 'future', 'past']);
export const LinearCycleSchema = z.looseObject({
	id: z.string(),
	number: z.number(),
	name: z.string().nullish(),
	description: z.string().nullish(),
	startsAt: z.string(),
	endsAt: z.string(),
	completedAt: z.string().nullish(),
	progress: z.number().nullish(),
	isActive: z.boolean().nullish(),
	isFuture: z.boolean().nullish(),
	isPast: z.boolean().nullish(),
	isNext: z.boolean().nullish(),
	isPrevious: z.boolean().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	team: LinearTeamSchema.nullish(),
});
export const LinearCycleArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearCycleSchema.nullish(),
});
export const LINEAR_MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const LinearUploadFileHeaderSchema = z.looseObject({
	key: z.string(),
	value: z.string(),
});
export const LinearUploadFileSchema = z.looseObject({
	filename: z.string(),
	contentType: z.string(),
	size: z.number().int(),
	uploadUrl: z.string(),
	assetUrl: z.string(),
	headers: z.array(LinearUploadFileHeaderSchema),
});
export const LinearNotificationSchema = z.looseObject({
	id: z.string(),
	type: z.string(),
	category: z.string().nullish(),
	title: z.string().nullish(),
	subtitle: z.string().nullish(),
	url: z.string().nullish(),
	inboxUrl: z.string().nullish(),
	readAt: z.string().nullish(),
	snoozedUntilAt: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	actor: LinearUserSchema.nullish(),
	user: LinearUserSchema.nullish(),
});
export const LinearNotificationArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearNotificationSchema.nullish(),
});
export const LinearUnreadNotificationCountSchema = z.looseObject({
	notificationsUnreadCount: z.number().int(),
});
export const LinearTemplateSchema = z.looseObject({
	id: z.string(),
	type: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	sortOrder: z.number().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	team: LinearTeamRefSchema.nullish(),
	creator: LinearUserSchema.nullish(),
});
export const LinearTemplateListSchema = z.looseObject({
	templates: z.array(LinearTemplateSchema),
});
export const LinearCustomViewSchema = z.looseObject({
	id: z.string(),
	name: z.string(),
	description: z.string().nullish(),
	icon: z.string().nullish(),
	color: z.string().nullish(),
	slugId: z.string().nullish(),
	modelName: z.string().nullish(),
	shared: z.boolean().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	team: LinearTeamRefSchema.nullish(),
	creator: LinearUserSchema.nullish(),
	owner: LinearUserSchema.nullish(),
});
export const LinearWebhookSchema = z.looseObject({
	id: z.string(),
	label: z.string().nullish(),
	url: z.string().nullish(),
	enabled: z.boolean(),
	allPublicTeams: z.boolean().nullish(),
	teamIds: z.array(z.string()).nullish(),
	resourceTypes: z.array(z.string()),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	team: LinearTeamRefSchema.nullish(),
	creator: LinearUserSchema.nullish(),
});
export const LinearIssueHistorySchema = z.looseObject({
	id: z.string(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	actorId: z.string().nullish(),
	updatedDescription: z.boolean().nullish(),
	fromTitle: z.string().nullish(),
	toTitle: z.string().nullish(),
	fromPriority: z.number().nullish(),
	toPriority: z.number().nullish(),
	fromEstimate: z.number().nullish(),
	toEstimate: z.number().nullish(),
	fromDueDate: z.string().nullish(),
	toDueDate: z.string().nullish(),
	archived: z.boolean().nullish(),
	trashed: z.boolean().nullish(),
	autoClosed: z.boolean().nullish(),
	autoArchived: z.boolean().nullish(),
	addedLabelIds: z.array(z.string()).nullish(),
	removedLabelIds: z.array(z.string()).nullish(),
	actor: LinearUserSchema.nullish(),
	fromState: z.looseObject({ id: z.string(), name: z.string(), type: z.string() }).nullish(),
	toState: z.looseObject({ id: z.string(), name: z.string(), type: z.string() }).nullish(),
	fromAssignee: LinearUserSchema.nullish(),
	toAssignee: LinearUserSchema.nullish(),
	fromTeam: LinearTeamRefSchema.nullish(),
	toTeam: LinearTeamRefSchema.nullish(),
	fromProject: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
	toProject: z.looseObject({ id: z.string(), name: z.string() }).nullish(),
});
export const LinearIssueByBranchOutputSchema = z.looseObject({
	issueVcsBranchSearch: LinearIssueSchema.nullish(),
});
export const LinearAgentSessionSchema = z.looseObject({
	id: z.string(),
	status: z.string(),
	type: z.string(),
	summary: z.string().nullish(),
	externalLink: z.string().nullish(),
	startedAt: z.string().nullish(),
	endedAt: z.string().nullish(),
	dismissedAt: z.string().nullish(),
	createdAt: z.string(),
	updatedAt: z.string(),
	archivedAt: z.string().nullish(),
	creator: LinearUserSchema.nullish(),
	appUser: LinearUserSchema.nullish(),
	issue: LinearIssueRefSchema.nullish(),
});
export const LinearWorkflowStateTypeSchema = z.enum([
	'triage',
	'backlog',
	'unstarted',
	'started',
	'completed',
	'canceled',
]);
export const LinearWorkflowStateArchiveResultSchema = z.looseObject({
	success: z.boolean(),
	entity: LinearIssueStateSchema.nullish(),
});
export function linearConnectionSchema<T extends z.ZodType>(node: T) {
	return z.looseObject({ nodes: z.array(node), pageInfo: LinearPageInfoSchema });
}

export const LinearListTeamInputSchema = LinearPageInputSchema;
export const LinearListIssueStateInputSchema = LinearPageInputSchema.omit({ includeArchived: true }).extend({
	teamId: z.string().min(1),
});
export const LinearListUserInputSchema = LinearPageInputSchema.extend({ query: z.string().trim().min(1).optional() });
export const LinearListProjectInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().min(1).optional(),
	query: z.string().trim().min(1).optional(),
});
export const LinearListIssueInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().min(1).optional(),
	assigneeId: z.string().min(1).optional(),
	projectId: z.string().min(1).optional(),
	stateId: z.string().min(1).optional(),
	labelId: z.string().min(1).optional(),
	cycleId: z.string().min(1).optional(),
	priority: z.number().int().min(0).max(4).optional(),
	query: z.string().trim().min(1).optional(),
	updatedAfter: z.string().datetime().optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearGetIssueInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearCreateIssueInputSchema = z.object({
	dryRun: LinearDryRunField,
	teamId: z.string().min(1),
	title: z.string().trim().min(1).max(512),
	description: z.string().max(100_000).optional(),
	stateId: z.string().min(1).optional(),
	assigneeId: z.string().min(1).optional(),
	projectId: z.string().min(1).optional(),
	parentId: z.string().trim().min(1).optional(),
	cycleId: z.string().trim().min(1).optional(),
	projectMilestoneId: z.string().trim().min(1).optional(),
	priority: z.number().int().min(0).max(4).optional(),
	estimate: z.number().int().min(0).optional(),
	dueDate: z.string().date().optional(),
	labelIds: z.array(z.string().min(1)).max(100).optional(),
});
export const LinearUpdateIssueInputSchema = LinearCreateIssueInputSchema.omit({ teamId: true })
	.partial()
	.extend({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		assigneeId: z.string().min(1).nullish(),
		projectId: z.string().min(1).nullish(),
		parentId: z.string().trim().min(1).nullish(),
		cycleId: z.string().trim().min(1).nullish(),
		projectMilestoneId: z.string().trim().min(1).nullish(),
		estimate: z.number().int().min(0).nullish(),
		dueDate: z.string().date().nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear issue update requires at least one change' });
		}
	});
export const LinearListCommentInputSchema = LinearPageInputSchema.omit({ includeArchived: true }).extend({
	issueId: z.string().trim().min(1),
});
export const LinearCreateCommentInputSchema = z.object({
	dryRun: LinearDryRunField,
	issueId: z.string().trim().min(1),
	body: z.string().trim().min(1).max(100_000),
	parentId: z.string().trim().min(1).optional(),
});
export const LinearSearchIssuesInputSchema = LinearPageInputSchema.extend({
	term: z.string().trim().min(1),
	teamId: z.string().min(1).optional(),
	includeComments: z.boolean().optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearListMyIssuesInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().min(1).optional(),
	stateId: z.string().min(1).optional(),
	projectId: z.string().min(1).optional(),
	labelId: z.string().min(1).optional(),
	cycleId: z.string().min(1).optional(),
	priority: z.number().int().min(0).max(4).optional(),
	includeCompleted: z.boolean().optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearGetTeamInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearListTeamMembersInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().trim().min(1),
	query: z.string().trim().min(1).optional(),
});
export const LinearGetUserInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearGetProjectInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearListLabelsInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().min(1).optional(),
	teamKey: z.string().min(1).optional(),
	query: z.string().trim().min(1).optional(),
});
export const LinearListWorkflowStatesInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().min(1).optional(),
	teamKey: z.string().min(1).optional(),
});
export const LinearListIssueRelationsInputSchema = LinearPageInputSchema.omit({ includeArchived: true }).extend({
	issueId: z.string().trim().min(1),
});
export const LinearListIssueAttachmentsInputSchema = LinearPageInputSchema.omit({ includeArchived: true }).extend({
	issueId: z.string().trim().min(1),
});
export const LinearListIssueChildrenInputSchema = LinearPageInputSchema.extend({
	issueId: z.string().trim().min(1),
});
export const LinearListDocumentsInputSchema = LinearPageInputSchema.extend({
	projectId: z.string().min(1).optional(),
	initiativeId: z.string().min(1).optional(),
	issueId: z.string().min(1).optional(),
	creatorId: z.string().min(1).optional(),
	query: z.string().trim().min(1).optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearSearchDocumentsInputSchema = LinearPageInputSchema.extend({
	term: z.string().trim().min(1),
	teamId: z.string().min(1).optional(),
	includeComments: z.boolean().optional(),
});
export const LinearCreateProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	name: z.string().trim().min(1).max(255),
	teamIds: z.array(z.string().trim().min(1)).min(1).max(100),
	description: z.string().max(100_000).optional(),
	content: z.string().max(100_000).optional(),
	statusId: z.string().trim().min(1).optional(),
	leadId: z.string().trim().min(1).optional(),
	memberIds: z.array(z.string().trim().min(1)).max(100).optional(),
	labelIds: z.array(z.string().trim().min(1)).max(100).optional(),
	priority: z.number().int().min(0).max(4).optional(),
	startDate: z.string().date().optional(),
	targetDate: z.string().date().optional(),
	color: z.string().trim().min(1).max(32).optional(),
	icon: z.string().trim().min(1).max(64).optional(),
});
export const LinearUpdateProjectInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(255).optional(),
		description: z.string().max(100_000).optional(),
		content: z.string().max(100_000).nullish(),
		statusId: z.string().trim().min(1).optional(),
		teamIds: z.array(z.string().trim().min(1)).min(1).max(100).optional(),
		leadId: z.string().trim().min(1).nullish(),
		memberIds: z.array(z.string().trim().min(1)).max(100).optional(),
		labelIds: z.array(z.string().trim().min(1)).max(100).optional(),
		priority: z.number().int().min(0).max(4).optional(),
		startDate: z.string().date().nullish(),
		targetDate: z.string().date().nullish(),
		color: z.string().trim().min(1).max(32).optional(),
		icon: z.string().trim().min(1).max(64).nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear project update requires at least one change' });
		}
	});
export const LinearArchiveProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
	trash: z.boolean().optional(),
});
export const LinearUnarchiveProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearDeleteProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearSearchProjectsInputSchema = LinearPageInputSchema.extend({
	term: z.string().trim().min(1),
	teamId: z.string().min(1).optional(),
	includeComments: z.boolean().optional(),
});
export const LinearGetDocumentInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearCreateDocumentInputSchema = z.object({
	dryRun: LinearDryRunField,
	title: z.string().trim().min(1).max(512),
	content: z.string().max(100_000).optional(),
	projectId: z.string().min(1).optional(),
	initiativeId: z.string().min(1).optional(),
	issueId: z.string().min(1).optional(),
	teamId: z.string().min(1).optional(),
	icon: z.string().min(1).optional(),
	color: z.string().min(1).optional(),
});
export const LinearUpdateDocumentInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		title: z.string().trim().min(1).max(512).optional(),
		content: z.string().max(100_000).optional(),
		projectId: z.string().min(1).nullish(),
		initiativeId: z.string().min(1).nullish(),
		issueId: z.string().min(1).nullish(),
		icon: z.string().min(1).nullish(),
		color: z.string().min(1).nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear document update requires at least one change' });
		}
	});
export const LinearDeleteDocumentInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListInitiativesInputSchema = LinearPageInputSchema.extend({
	status: LinearInitiativeStatusSchema.optional(),
	ownerId: z.string().min(1).optional(),
	query: z.string().trim().min(1).optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearGetInitiativeInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearCreateInitiativeInputSchema = z.object({
	dryRun: LinearDryRunField,
	name: z.string().trim().min(1).max(512),
	description: z.string().max(100_000).optional(),
	content: z.string().max(100_000).optional(),
	ownerId: z.string().min(1).optional(),
	status: LinearInitiativeStatusSchema.optional(),
	targetDate: z.string().date().optional(),
	color: z.string().min(1).optional(),
	icon: z.string().min(1).optional(),
});
export const LinearUpdateInitiativeInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(512).optional(),
		description: z.string().max(100_000).nullish(),
		content: z.string().max(100_000).nullish(),
		ownerId: z.string().min(1).nullish(),
		status: LinearInitiativeStatusSchema.optional(),
		targetDate: z.string().date().nullish(),
		color: z.string().min(1).nullish(),
		icon: z.string().min(1).nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear initiative update requires at least one change' });
		}
	});
export const LinearArchiveInitiativeInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearUnarchiveInitiativeInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearDeleteInitiativeInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearAddInitiativeProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	initiativeId: z.string().trim().min(1),
	projectId: z.string().trim().min(1),
});
export const LinearRemoveInitiativeProjectInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListInitiativeUpdatesInputSchema = LinearPageInputSchema.extend({
	initiativeId: z.string().trim().min(1),
});
export const LinearCreateInitiativeUpdateInputSchema = z.object({
	dryRun: LinearDryRunField,
	initiativeId: z.string().trim().min(1),
	body: z.string().max(100_000).optional(),
	health: LinearInitiativeUpdateHealthSchema.optional(),
	isDiffHidden: z.boolean().optional(),
});
export const LinearListReleasesInputSchema = LinearPageInputSchema;
export const LinearGetReleaseInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearCreateReleaseInputSchema = z.object({
	dryRun: LinearDryRunField,
	name: z.string().trim().min(1).max(512),
	pipelineId: z.string().trim().min(1),
	stageId: z.string().trim().min(1).optional(),
	version: z.string().trim().min(1).optional(),
	commitSha: z.string().trim().min(1).optional(),
	issueIdentifiers: z.array(z.string().trim().min(1)).max(100).optional(),
});
export const LinearUpdateReleaseInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(512).optional(),
		pipelineId: z.string().trim().min(1).optional(),
		stageId: z.string().trim().min(1).optional(),
		version: z.string().trim().min(1).nullish(),
		commitSha: z.string().trim().min(1).nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear release update requires at least one change' });
		}
	});
export const LinearArchiveReleaseInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListReleasePipelinesInputSchema = LinearPageInputSchema;
export const LinearGetReleasePipelineInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearListProjectStatusesInputSchema = LinearPageInputSchema;
export const LinearListProjectLabelsInputSchema = LinearPageInputSchema.extend({
	query: z.string().trim().min(1).optional(),
});
export const LinearListProjectUpdatesInputSchema = LinearPageInputSchema.extend({
	projectId: z.string().trim().min(1).optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearGetProjectUpdateInputSchema = z.object({
	id: z.string().trim().min(1),
});
export const LinearCreateProjectUpdateInputSchema = z.object({
	dryRun: LinearDryRunField,
	projectId: z.string().trim().min(1),
	body: z.string().max(100_000).optional(),
	health: LinearProjectUpdateHealthSchema.optional(),
	isDiffHidden: z.boolean().optional(),
});
export const LinearUpdateProjectUpdateInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		body: z.string().max(100_000).optional(),
		health: LinearProjectUpdateHealthSchema.optional(),
		isDiffHidden: z.boolean().optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear project update requires at least one change' });
		}
	});
export const LinearArchiveProjectUpdateInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListMilestonesInputSchema = LinearPageInputSchema.extend({
	projectId: z.string().trim().min(1),
});
export const LinearGetMilestoneInputSchema = z.object({
	id: z.string().trim().min(1),
});
export const LinearCreateMilestoneInputSchema = z.object({
	dryRun: LinearDryRunField,
	projectId: z.string().trim().min(1),
	name: z.string().trim().min(1).max(255),
	description: z.string().max(100_000).optional(),
	targetDate: z.string().date().optional(),
	sortOrder: z.number().optional(),
});
export const LinearUpdateMilestoneInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(255).optional(),
		description: z.string().max(100_000).nullish(),
		targetDate: z.string().date().nullish(),
		projectId: z.string().trim().min(1).optional(),
		sortOrder: z.number().optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear milestone update requires at least one change' });
		}
	});
export const LinearDeleteMilestoneInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListCyclesInputSchema = LinearPageInputSchema.extend({
	teamId: z.string().trim().min(1).optional(),
	teamKey: z.string().trim().min(1).optional(),
	state: LinearCycleStateSchema.optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearGetCycleInputSchema = z.object({
	id: z.string().trim().min(1),
});
export const LinearCreateCycleInputSchema = z.object({
	dryRun: LinearDryRunField,
	teamId: z.string().trim().min(1),
	startsAt: z.string().datetime(),
	endsAt: z.string().datetime(),
	name: z.string().trim().min(1).max(255).optional(),
	description: z.string().max(100_000).optional(),
	completedAt: z.string().datetime().optional(),
});
export const LinearUpdateCycleInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(255).nullish(),
		description: z.string().max(100_000).nullish(),
		startsAt: z.string().datetime().optional(),
		endsAt: z.string().datetime().optional(),
		completedAt: z.string().datetime().nullish(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear cycle update requires at least one change' });
		}
	});
export const LinearArchiveCycleInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearGetLabelInputSchema = z.object({
	id: z.string().trim().min(1),
});
export const LinearCreateLabelInputSchema = z.object({
	dryRun: LinearDryRunField,
	name: z.string().trim().min(1).max(255),
	description: z.string().max(100_000).optional(),
	color: z.string().trim().min(1).max(32).optional(),
	teamId: z.string().trim().min(1).optional(),
	parentId: z.string().trim().min(1).optional(),
	isGroup: z.boolean().optional(),
});
export const LinearUpdateLabelInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(255).optional(),
		description: z.string().max(100_000).nullish(),
		color: z.string().trim().min(1).max(32).optional(),
		parentId: z.string().trim().min(1).nullish(),
		isGroup: z.boolean().optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear label update requires at least one change' });
		}
	});
export const LinearDeleteLabelInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
const LinearHttpUrlSchema = z
	.string()
	.trim()
	.url()
	.refine((value) => /^https?:\/\//iu.test(value), 'URL must use http or https');
export const LinearRequestFileUploadInputSchema = z.object({
	dryRun: LinearDryRunField,
	contentType: z.string().trim().min(1).max(255),
	filename: z.string().trim().min(1).max(512),
	size: z.number().int().min(1).max(LINEAR_MAX_UPLOAD_BYTES),
	makePublic: z.boolean().optional(),
});
export const LinearListNotificationsInputSchema = LinearPageInputSchema.extend({
	type: z.string().trim().min(1).optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearMarkNotificationReadInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
	readAt: z.string().datetime().optional(),
});
export const LinearArchiveNotificationInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearGetTemplateInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearListCustomViewsInputSchema = LinearPageInputSchema.extend({
	query: z.string().trim().min(1).optional(),
	modelName: z.string().trim().min(1).optional(),
	shared: z.boolean().optional(),
	filter: z.record(z.string(), z.json()).optional(),
});
export const LinearListWebhooksInputSchema = LinearPageInputSchema;
export const LinearCreateWebhookInputSchema = z.object({
	dryRun: LinearDryRunField,
	url: LinearHttpUrlSchema,
	resourceTypes: z.array(z.string().trim().min(1)).min(1).max(50),
	label: z.string().trim().min(1).max(256).optional(),
	teamId: z.string().trim().min(1).optional(),
	allPublicTeams: z.boolean().optional(),
	enabled: z.boolean().optional(),
	secret: z.string().min(1).max(512).optional(),
});
export const LinearUpdateWebhookInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		url: LinearHttpUrlSchema.optional(),
		resourceTypes: z.array(z.string().trim().min(1)).min(1).max(50).optional(),
		label: z.string().trim().min(1).max(256).nullish(),
		enabled: z.boolean().optional(),
		secret: z.string().min(1).max(512).optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear webhook update requires at least one change' });
		}
	});
export const LinearDeleteWebhookInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearListIssueHistoryInputSchema = LinearPageInputSchema.extend({
	issueId: z.string().trim().min(1),
});
export const LinearGetIssueByBranchInputSchema = z.object({
	branchName: z.string().trim().min(1),
});
export const LinearListAgentSessionsInputSchema = LinearPageInputSchema;
export const LinearGetAgentSessionInputSchema = z.object({ id: z.string().trim().min(1) });
export const LinearCreateTeamInputSchema = z.object({
	dryRun: LinearDryRunField,
	name: z.string().trim().min(1).max(256),
	key: z.string().trim().min(1).max(16).optional(),
	description: z.string().max(10_000).optional(),
	icon: z.string().trim().min(1).optional(),
	color: z.string().trim().min(1).optional(),
	timezone: z.string().trim().min(1).optional(),
	private: z.boolean().optional(),
	copySettingsFromTeamId: z.string().trim().min(1).optional(),
});
export const LinearUpdateTeamInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(256).optional(),
		key: z.string().trim().min(1).max(16).optional(),
		description: z.string().max(10_000).nullish(),
		icon: z.string().trim().min(1).nullish(),
		color: z.string().trim().min(1).nullish(),
		timezone: z.string().trim().min(1).nullish(),
		private: z.boolean().optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear team update requires at least one change' });
		}
	});
export const LinearDeleteTeamInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearCreateWorkflowStateInputSchema = z.object({
	dryRun: LinearDryRunField,
	teamId: z.string().trim().min(1),
	name: z.string().trim().min(1).max(256),
	type: LinearWorkflowStateTypeSchema,
	color: z.string().trim().min(1).max(32),
	description: z.string().max(10_000).optional(),
	position: z.number().finite().optional(),
});
export const LinearUpdateWorkflowStateInputSchema = z
	.object({
		dryRun: LinearDryRunField,
		id: z.string().trim().min(1),
		name: z.string().trim().min(1).max(256).optional(),
		color: z.string().trim().min(1).max(32).optional(),
		description: z.string().max(10_000).nullish(),
		position: z.number().finite().optional(),
	})
	.superRefine((value, context) => {
		if (Object.entries(value).every(([key, item]) => key === 'id' || key === 'dryRun' || item === undefined)) {
			context.addIssue({ code: 'custom', message: 'Linear workflow state update requires at least one change' });
		}
	});
export const LinearArchiveWorkflowStateInputSchema = z.object({
	dryRun: LinearDryRunField,
	id: z.string().trim().min(1),
});
export const LinearNotificationConnectionSchema = linearConnectionSchema(LinearNotificationSchema);
export const LinearCustomViewConnectionSchema = linearConnectionSchema(LinearCustomViewSchema);
export const LinearWebhookConnectionSchema = linearConnectionSchema(LinearWebhookSchema);
export const LinearIssueHistoryConnectionSchema = linearConnectionSchema(LinearIssueHistorySchema);
export const LinearAgentSessionConnectionSchema = linearConnectionSchema(LinearAgentSessionSchema);
export const LinearTeamConnectionSchema = linearConnectionSchema(LinearTeamSchema);
export const LinearIssueStateConnectionSchema = linearConnectionSchema(LinearIssueStateSchema);
export const LinearUserConnectionSchema = linearConnectionSchema(LinearUserSchema);
export const LinearProjectConnectionSchema = linearConnectionSchema(LinearProjectSchema);
export const LinearLabelConnectionSchema = linearConnectionSchema(LinearLabelSchema);
export const LinearAttachmentConnectionSchema = linearConnectionSchema(LinearAttachmentSchema);
export const LinearIssueRelationConnectionSchema = linearConnectionSchema(LinearIssueRelationSchema);
export const LinearIssueRelationsOutputSchema = z.looseObject({
	id: z.string().optional(),
	identifier: z.string().optional(),
	relations: LinearIssueRelationConnectionSchema,
	inverseRelations: LinearIssueRelationConnectionSchema,
});
export const LinearIssueConnectionSchema = linearConnectionSchema(LinearIssueSchema);
export const LinearCommentConnectionSchema = linearConnectionSchema(LinearCommentSchema);
export const LinearDocumentConnectionSchema = linearConnectionSchema(LinearDocumentSchema);
export const LinearInitiativeConnectionSchema = linearConnectionSchema(LinearInitiativeSchema);
export const LinearInitiativeUpdateConnectionSchema = linearConnectionSchema(LinearInitiativeUpdateSchema);
export const LinearReleaseConnectionSchema = linearConnectionSchema(LinearReleaseSchema);
export const LinearReleasePipelineConnectionSchema = linearConnectionSchema(LinearReleasePipelineSchema);
export const LinearProjectStatusConnectionSchema = linearConnectionSchema(LinearProjectStatusSchema);
export const LinearProjectLabelConnectionSchema = linearConnectionSchema(LinearProjectLabelSchema);
export const LinearProjectUpdateConnectionSchema = linearConnectionSchema(LinearProjectUpdateSchema);
export const LinearProjectMilestoneConnectionSchema = linearConnectionSchema(LinearProjectMilestoneSchema);
export const LinearCycleConnectionSchema = linearConnectionSchema(LinearCycleSchema);

export type LinearViewer = z.output<typeof LinearViewerSchema>;
export type LinearWhoamiInput = z.input<typeof LinearWhoamiInputSchema>;
export type LinearWhoamiOutput = z.output<typeof LinearWhoamiOutputSchema>;
export type LinearTeam = z.output<typeof LinearTeamSchema>;
export type LinearIssueState = z.output<typeof LinearIssueStateSchema>;
export type LinearUser = z.output<typeof LinearUserSchema>;
export type LinearProject = z.output<typeof LinearProjectSchema>;
export type LinearLabel = z.output<typeof LinearLabelSchema>;
export type LinearAttachment = z.output<typeof LinearAttachmentSchema>;
export type LinearIssueRelation = z.output<typeof LinearIssueRelationSchema>;
export type LinearIssueRelationsOutput = z.output<typeof LinearIssueRelationsOutputSchema>;
export type LinearIssue = z.output<typeof LinearIssueSchema>;
export type LinearComment = z.output<typeof LinearCommentSchema>;
export type LinearDeleteResult = z.output<typeof LinearDeleteResultSchema>;
export type LinearIssueArchiveResult = z.output<typeof LinearIssueArchiveResultSchema>;
export type LinearIssueRelationType = z.output<typeof LinearIssueRelationTypeSchema>;
export type LinearListTeamInput = z.input<typeof LinearListTeamInputSchema>;
export type LinearListIssueStateInput = z.input<typeof LinearListIssueStateInputSchema>;
export type LinearListUserInput = z.input<typeof LinearListUserInputSchema>;
export type LinearListProjectInput = z.input<typeof LinearListProjectInputSchema>;
export type LinearListIssueInput = z.input<typeof LinearListIssueInputSchema>;
export type LinearGetIssueInput = z.input<typeof LinearGetIssueInputSchema>;
export type LinearCreateIssueInput = z.input<typeof LinearCreateIssueInputSchema>;
export type LinearUpdateIssueInput = z.input<typeof LinearUpdateIssueInputSchema>;
export type LinearListCommentInput = z.input<typeof LinearListCommentInputSchema>;
export type LinearCreateCommentInput = z.input<typeof LinearCreateCommentInputSchema>;
export type LinearSearchIssuesInput = z.input<typeof LinearSearchIssuesInputSchema>;
export type LinearListMyIssuesInput = z.input<typeof LinearListMyIssuesInputSchema>;
export type LinearGetTeamInput = z.input<typeof LinearGetTeamInputSchema>;
export type LinearListTeamMembersInput = z.input<typeof LinearListTeamMembersInputSchema>;
export type LinearGetUserInput = z.input<typeof LinearGetUserInputSchema>;
export type LinearGetProjectInput = z.input<typeof LinearGetProjectInputSchema>;
export type LinearListLabelsInput = z.input<typeof LinearListLabelsInputSchema>;
export type LinearListWorkflowStatesInput = z.input<typeof LinearListWorkflowStatesInputSchema>;
export type LinearListIssueRelationsInput = z.input<typeof LinearListIssueRelationsInputSchema>;
export type LinearListIssueAttachmentsInput = z.input<typeof LinearListIssueAttachmentsInputSchema>;
export type LinearListIssueChildrenInput = z.input<typeof LinearListIssueChildrenInputSchema>;
export type LinearTeamConnection = z.output<typeof LinearTeamConnectionSchema>;
export type LinearIssueStateConnection = z.output<typeof LinearIssueStateConnectionSchema>;
export type LinearUserConnection = z.output<typeof LinearUserConnectionSchema>;
export type LinearProjectConnection = z.output<typeof LinearProjectConnectionSchema>;
export type LinearLabelConnection = z.output<typeof LinearLabelConnectionSchema>;
export type LinearAttachmentConnection = z.output<typeof LinearAttachmentConnectionSchema>;
export type LinearIssueRelationConnection = z.output<typeof LinearIssueRelationConnectionSchema>;
export type LinearIssueConnection = z.output<typeof LinearIssueConnectionSchema>;
export type LinearCommentConnection = z.output<typeof LinearCommentConnectionSchema>;
export type LinearDocument = z.output<typeof LinearDocumentSchema>;
export type LinearDocumentConnection = z.output<typeof LinearDocumentConnectionSchema>;
export type LinearDocumentArchiveResult = z.output<typeof LinearDocumentArchiveResultSchema>;
export type LinearInitiative = z.output<typeof LinearInitiativeSchema>;
export type LinearInitiativeConnection = z.output<typeof LinearInitiativeConnectionSchema>;
export type LinearInitiativeArchiveResult = z.output<typeof LinearInitiativeArchiveResultSchema>;
export type LinearInitiativeToProject = z.output<typeof LinearInitiativeToProjectSchema>;
export type LinearInitiativeUpdate = z.output<typeof LinearInitiativeUpdateSchema>;
export type LinearInitiativeUpdateConnection = z.output<typeof LinearInitiativeUpdateConnectionSchema>;
export type LinearListDocumentsInput = z.input<typeof LinearListDocumentsInputSchema>;
export type LinearSearchDocumentsInput = z.input<typeof LinearSearchDocumentsInputSchema>;
export type LinearGetDocumentInput = z.input<typeof LinearGetDocumentInputSchema>;
export type LinearCreateDocumentInput = z.input<typeof LinearCreateDocumentInputSchema>;
export type LinearUpdateDocumentInput = z.input<typeof LinearUpdateDocumentInputSchema>;
export type LinearDeleteDocumentInput = z.input<typeof LinearDeleteDocumentInputSchema>;
export type LinearListInitiativesInput = z.input<typeof LinearListInitiativesInputSchema>;
export type LinearGetInitiativeInput = z.input<typeof LinearGetInitiativeInputSchema>;
export type LinearCreateInitiativeInput = z.input<typeof LinearCreateInitiativeInputSchema>;
export type LinearUpdateInitiativeInput = z.input<typeof LinearUpdateInitiativeInputSchema>;
export type LinearArchiveInitiativeInput = z.input<typeof LinearArchiveInitiativeInputSchema>;
export type LinearUnarchiveInitiativeInput = z.input<typeof LinearUnarchiveInitiativeInputSchema>;
export type LinearDeleteInitiativeInput = z.input<typeof LinearDeleteInitiativeInputSchema>;
export type LinearAddInitiativeProjectInput = z.input<typeof LinearAddInitiativeProjectInputSchema>;
export type LinearRemoveInitiativeProjectInput = z.input<typeof LinearRemoveInitiativeProjectInputSchema>;
export type LinearListInitiativeUpdatesInput = z.input<typeof LinearListInitiativeUpdatesInputSchema>;
export type LinearCreateInitiativeUpdateInput = z.input<typeof LinearCreateInitiativeUpdateInputSchema>;
export type LinearReleaseStage = z.output<typeof LinearReleaseStageSchema>;
export type LinearRelease = z.output<typeof LinearReleaseSchema>;
export type LinearReleaseConnection = z.output<typeof LinearReleaseConnectionSchema>;
export type LinearReleaseArchiveResult = z.output<typeof LinearReleaseArchiveResultSchema>;
export type LinearReleasePipeline = z.output<typeof LinearReleasePipelineSchema>;
export type LinearReleasePipelineConnection = z.output<typeof LinearReleasePipelineConnectionSchema>;
export type LinearOrganization = z.output<typeof LinearOrganizationSchema>;
export type LinearRateLimitResult = z.output<typeof LinearRateLimitResultSchema>;
export type LinearRateLimitStatus = z.output<typeof LinearRateLimitStatusSchema>;
export type LinearListReleasesInput = z.input<typeof LinearListReleasesInputSchema>;
export type LinearGetReleaseInput = z.input<typeof LinearGetReleaseInputSchema>;
export type LinearCreateReleaseInput = z.input<typeof LinearCreateReleaseInputSchema>;
export type LinearUpdateReleaseInput = z.input<typeof LinearUpdateReleaseInputSchema>;
export type LinearArchiveReleaseInput = z.input<typeof LinearArchiveReleaseInputSchema>;
export type LinearListReleasePipelinesInput = z.input<typeof LinearListReleasePipelinesInputSchema>;
export type LinearGetReleasePipelineInput = z.input<typeof LinearGetReleasePipelineInputSchema>;
export type LinearProjectArchiveResult = z.output<typeof LinearProjectArchiveResultSchema>;
export type LinearProjectStatus = z.output<typeof LinearProjectStatusSchema>;
export type LinearProjectLabel = z.output<typeof LinearProjectLabelSchema>;
export type LinearProjectUpdateHealth = z.output<typeof LinearProjectUpdateHealthSchema>;
export type LinearProjectUpdate = z.output<typeof LinearProjectUpdateSchema>;
export type LinearProjectUpdateArchiveResult = z.output<typeof LinearProjectUpdateArchiveResultSchema>;
export type LinearProjectMilestone = z.output<typeof LinearProjectMilestoneSchema>;
export type LinearProjectStatusConnection = z.output<typeof LinearProjectStatusConnectionSchema>;
export type LinearProjectLabelConnection = z.output<typeof LinearProjectLabelConnectionSchema>;
export type LinearProjectUpdateConnection = z.output<typeof LinearProjectUpdateConnectionSchema>;
export type LinearProjectMilestoneConnection = z.output<typeof LinearProjectMilestoneConnectionSchema>;
export type LinearCreateProjectInput = z.input<typeof LinearCreateProjectInputSchema>;
export type LinearUpdateProjectInput = z.input<typeof LinearUpdateProjectInputSchema>;
export type LinearArchiveProjectInput = z.input<typeof LinearArchiveProjectInputSchema>;
export type LinearUnarchiveProjectInput = z.input<typeof LinearUnarchiveProjectInputSchema>;
export type LinearDeleteProjectInput = z.input<typeof LinearDeleteProjectInputSchema>;
export type LinearSearchProjectsInput = z.input<typeof LinearSearchProjectsInputSchema>;
export type LinearListProjectStatusesInput = z.input<typeof LinearListProjectStatusesInputSchema>;
export type LinearListProjectLabelsInput = z.input<typeof LinearListProjectLabelsInputSchema>;
export type LinearListProjectUpdatesInput = z.input<typeof LinearListProjectUpdatesInputSchema>;
export type LinearGetProjectUpdateInput = z.input<typeof LinearGetProjectUpdateInputSchema>;
export type LinearCreateProjectUpdateInput = z.input<typeof LinearCreateProjectUpdateInputSchema>;
export type LinearUpdateProjectUpdateInput = z.input<typeof LinearUpdateProjectUpdateInputSchema>;
export type LinearArchiveProjectUpdateInput = z.input<typeof LinearArchiveProjectUpdateInputSchema>;
export type LinearListMilestonesInput = z.input<typeof LinearListMilestonesInputSchema>;
export type LinearGetMilestoneInput = z.input<typeof LinearGetMilestoneInputSchema>;
export type LinearCreateMilestoneInput = z.input<typeof LinearCreateMilestoneInputSchema>;
export type LinearUpdateMilestoneInput = z.input<typeof LinearUpdateMilestoneInputSchema>;
export type LinearDeleteMilestoneInput = z.input<typeof LinearDeleteMilestoneInputSchema>;
export type LinearCycleState = z.output<typeof LinearCycleStateSchema>;
export type LinearCycle = z.output<typeof LinearCycleSchema>;
export type LinearCycleArchiveResult = z.output<typeof LinearCycleArchiveResultSchema>;
export type LinearCycleConnection = z.output<typeof LinearCycleConnectionSchema>;
export type LinearListCyclesInput = z.input<typeof LinearListCyclesInputSchema>;
export type LinearGetCycleInput = z.input<typeof LinearGetCycleInputSchema>;
export type LinearCreateCycleInput = z.input<typeof LinearCreateCycleInputSchema>;
export type LinearUpdateCycleInput = z.input<typeof LinearUpdateCycleInputSchema>;
export type LinearArchiveCycleInput = z.input<typeof LinearArchiveCycleInputSchema>;
export type LinearGetLabelInput = z.input<typeof LinearGetLabelInputSchema>;
export type LinearCreateLabelInput = z.input<typeof LinearCreateLabelInputSchema>;
export type LinearUpdateLabelInput = z.input<typeof LinearUpdateLabelInputSchema>;
export type LinearDeleteLabelInput = z.input<typeof LinearDeleteLabelInputSchema>;
export type LinearUploadFileHeader = z.output<typeof LinearUploadFileHeaderSchema>;
export type LinearUploadFile = z.output<typeof LinearUploadFileSchema>;
export type LinearNotification = z.output<typeof LinearNotificationSchema>;
export type LinearNotificationConnection = z.output<typeof LinearNotificationConnectionSchema>;
export type LinearNotificationArchiveResult = z.output<typeof LinearNotificationArchiveResultSchema>;
export type LinearUnreadNotificationCount = z.output<typeof LinearUnreadNotificationCountSchema>;
export type LinearTemplate = z.output<typeof LinearTemplateSchema>;
export type LinearTemplateList = z.output<typeof LinearTemplateListSchema>;
export type LinearCustomView = z.output<typeof LinearCustomViewSchema>;
export type LinearCustomViewConnection = z.output<typeof LinearCustomViewConnectionSchema>;
export type LinearWebhook = z.output<typeof LinearWebhookSchema>;
export type LinearWebhookConnection = z.output<typeof LinearWebhookConnectionSchema>;
export type LinearIssueHistory = z.output<typeof LinearIssueHistorySchema>;
export type LinearIssueHistoryConnection = z.output<typeof LinearIssueHistoryConnectionSchema>;
export type LinearIssueByBranchOutput = z.output<typeof LinearIssueByBranchOutputSchema>;
export type LinearAgentSession = z.output<typeof LinearAgentSessionSchema>;
export type LinearAgentSessionConnection = z.output<typeof LinearAgentSessionConnectionSchema>;
export type LinearWorkflowStateType = z.output<typeof LinearWorkflowStateTypeSchema>;
export type LinearWorkflowStateArchiveResult = z.output<typeof LinearWorkflowStateArchiveResultSchema>;
export type LinearRequestFileUploadInput = z.input<typeof LinearRequestFileUploadInputSchema>;
export type LinearListNotificationsInput = z.input<typeof LinearListNotificationsInputSchema>;
export type LinearMarkNotificationReadInput = z.input<typeof LinearMarkNotificationReadInputSchema>;
export type LinearArchiveNotificationInput = z.input<typeof LinearArchiveNotificationInputSchema>;
export type LinearGetTemplateInput = z.input<typeof LinearGetTemplateInputSchema>;
export type LinearListCustomViewsInput = z.input<typeof LinearListCustomViewsInputSchema>;
export type LinearListWebhooksInput = z.input<typeof LinearListWebhooksInputSchema>;
export type LinearCreateWebhookInput = z.input<typeof LinearCreateWebhookInputSchema>;
export type LinearUpdateWebhookInput = z.input<typeof LinearUpdateWebhookInputSchema>;
export type LinearDeleteWebhookInput = z.input<typeof LinearDeleteWebhookInputSchema>;
export type LinearListIssueHistoryInput = z.input<typeof LinearListIssueHistoryInputSchema>;
export type LinearGetIssueByBranchInput = z.input<typeof LinearGetIssueByBranchInputSchema>;
export type LinearListAgentSessionsInput = z.input<typeof LinearListAgentSessionsInputSchema>;
export type LinearGetAgentSessionInput = z.input<typeof LinearGetAgentSessionInputSchema>;
export type LinearCreateTeamInput = z.input<typeof LinearCreateTeamInputSchema>;
export type LinearUpdateTeamInput = z.input<typeof LinearUpdateTeamInputSchema>;
export type LinearDeleteTeamInput = z.input<typeof LinearDeleteTeamInputSchema>;
export type LinearCreateWorkflowStateInput = z.input<typeof LinearCreateWorkflowStateInputSchema>;
export type LinearUpdateWorkflowStateInput = z.input<typeof LinearUpdateWorkflowStateInputSchema>;
export type LinearArchiveWorkflowStateInput = z.input<typeof LinearArchiveWorkflowStateInputSchema>;
