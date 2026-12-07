import type { LinearConnectionConfig } from './config';
import type { LinearExecuteGraphqlParams, LinearIntrospectSchemaParams } from './operations/graphql';
import type { LinearRequestOptions } from './transport';
import type {
	LinearAddInitiativeProjectInput,
	LinearAgentSession,
	LinearAgentSessionConnection,
	LinearArchiveCycleInput,
	LinearArchiveInitiativeInput,
	LinearArchiveNotificationInput,
	LinearArchiveProjectInput,
	LinearArchiveProjectUpdateInput,
	LinearArchiveReleaseInput,
	LinearArchiveWorkflowStateInput,
	LinearAttachment,
	LinearAttachmentConnection,
	LinearComment,
	LinearCommentConnection,
	LinearCreateCommentInput,
	LinearCreateCycleInput,
	LinearCreateDocumentInput,
	LinearCreateInitiativeInput,
	LinearCreateInitiativeUpdateInput,
	LinearCreateIssueInput,
	LinearCreateLabelInput,
	LinearCreateMilestoneInput,
	LinearCreateProjectInput,
	LinearCreateProjectUpdateInput,
	LinearCreateReleaseInput,
	LinearCreateTeamInput,
	LinearCreateWebhookInput,
	LinearCreateWorkflowStateInput,
	LinearCustomViewConnection,
	LinearCycle,
	LinearCycleArchiveResult,
	LinearCycleConnection,
	LinearDeleteDocumentInput,
	LinearDeleteInitiativeInput,
	LinearDeleteLabelInput,
	LinearDeleteMilestoneInput,
	LinearDeleteProjectInput,
	LinearDeleteResult,
	LinearDeleteTeamInput,
	LinearDeleteWebhookInput,
	LinearDocument,
	LinearDocumentArchiveResult,
	LinearDocumentConnection,
	LinearGetAgentSessionInput,
	LinearGetCycleInput,
	LinearGetDocumentInput,
	LinearGetInitiativeInput,
	LinearGetIssueByBranchInput,
	LinearGetIssueInput,
	LinearGetLabelInput,
	LinearGetMilestoneInput,
	LinearGetProjectInput,
	LinearGetProjectUpdateInput,
	LinearGetReleaseInput,
	LinearGetReleasePipelineInput,
	LinearGetTeamInput,
	LinearGetTemplateInput,
	LinearGetUserInput,
	LinearInitiative,
	LinearInitiativeArchiveResult,
	LinearInitiativeConnection,
	LinearInitiativeToProject,
	LinearInitiativeUpdate,
	LinearInitiativeUpdateConnection,
	LinearIssue,
	LinearIssueArchiveResult,
	LinearIssueByBranchOutput,
	LinearIssueConnection,
	LinearIssueHistoryConnection,
	LinearIssueRelation,
	LinearIssueRelationsOutput,
	LinearIssueRelationType,
	LinearIssueState,
	LinearIssueStateConnection,
	LinearLabel,
	LinearLabelConnection,
	LinearListAgentSessionsInput,
	LinearListCommentInput,
	LinearListCustomViewsInput,
	LinearListCyclesInput,
	LinearListDocumentsInput,
	LinearListInitiativesInput,
	LinearListInitiativeUpdatesInput,
	LinearListIssueAttachmentsInput,
	LinearListIssueChildrenInput,
	LinearListIssueHistoryInput,
	LinearListIssueInput,
	LinearListIssueRelationsInput,
	LinearListIssueStateInput,
	LinearListLabelsInput,
	LinearListMilestonesInput,
	LinearListMyIssuesInput,
	LinearListNotificationsInput,
	LinearListProjectInput,
	LinearListProjectLabelsInput,
	LinearListProjectStatusesInput,
	LinearListProjectUpdatesInput,
	LinearListReleasePipelinesInput,
	LinearListReleasesInput,
	LinearListTeamInput,
	LinearListTeamMembersInput,
	LinearListUserInput,
	LinearListWebhooksInput,
	LinearListWorkflowStatesInput,
	LinearMarkNotificationReadInput,
	LinearNotification,
	LinearNotificationArchiveResult,
	LinearNotificationConnection,
	LinearOrganization,
	LinearProject,
	LinearProjectArchiveResult,
	LinearProjectConnection,
	LinearProjectLabelConnection,
	LinearProjectMilestone,
	LinearProjectMilestoneConnection,
	LinearProjectStatusConnection,
	LinearProjectUpdate,
	LinearProjectUpdateArchiveResult,
	LinearProjectUpdateConnection,
	LinearRateLimitStatus,
	LinearRelease,
	LinearReleaseArchiveResult,
	LinearReleaseConnection,
	LinearReleasePipeline,
	LinearReleasePipelineConnection,
	LinearRemoveInitiativeProjectInput,
	LinearRequestFileUploadInput,
	LinearSearchDocumentsInput,
	LinearSearchIssuesInput,
	LinearSearchProjectsInput,
	LinearTeam,
	LinearTeamConnection,
	LinearTemplate,
	LinearTemplateList,
	LinearUnarchiveInitiativeInput,
	LinearUnarchiveProjectInput,
	LinearUnreadNotificationCount,
	LinearUpdateCycleInput,
	LinearUpdateDocumentInput,
	LinearUpdateInitiativeInput,
	LinearUpdateIssueInput,
	LinearUpdateLabelInput,
	LinearUpdateMilestoneInput,
	LinearUpdateProjectInput,
	LinearUpdateProjectUpdateInput,
	LinearUpdateReleaseInput,
	LinearUpdateTeamInput,
	LinearUpdateWebhookInput,
	LinearUpdateWorkflowStateInput,
	LinearUploadFile,
	LinearUser,
	LinearUserConnection,
	LinearViewer,
	LinearWebhook,
	LinearWebhookConnection,
	LinearWorkflowStateArchiveResult,
} from './schema';

export interface LinearCallOptions {
	signal?: AbortSignal;
}

/** Transport-neutral operations; no service registry, configuration host or CLI dependency. */
export interface LinearAdapter extends AsyncDisposable {
	whoami(options?: LinearCallOptions): Promise<LinearViewer>;
	getViewer(options?: LinearCallOptions): Promise<LinearViewer>;
	listTeam(input?: LinearListTeamInput, options?: LinearCallOptions): Promise<LinearTeamConnection>;
	listIssueState(input: LinearListIssueStateInput, options?: LinearCallOptions): Promise<LinearIssueStateConnection>;
	listUser(input?: LinearListUserInput, options?: LinearCallOptions): Promise<LinearUserConnection>;
	listProject(input?: LinearListProjectInput, options?: LinearCallOptions): Promise<LinearProjectConnection>;
	listIssue(input?: LinearListIssueInput, options?: LinearCallOptions): Promise<LinearIssueConnection>;
	getIssue(input: LinearGetIssueInput, options?: LinearCallOptions): Promise<LinearIssue>;
	createIssue(input: LinearCreateIssueInput, options?: LinearCallOptions): Promise<LinearIssue>;
	updateIssue(input: LinearUpdateIssueInput, options?: LinearCallOptions): Promise<LinearIssue>;
	archiveIssue(input: { id: string; trash?: boolean }, options?: LinearCallOptions): Promise<LinearIssueArchiveResult>;
	unarchiveIssue(input: { id: string }, options?: LinearCallOptions): Promise<LinearIssueArchiveResult>;
	deleteIssue(
		input: { id: string; permanentlyDelete?: boolean },
		options?: LinearCallOptions,
	): Promise<LinearIssueArchiveResult>;
	addIssueLabel(input: { id: string; labelId: string }, options?: LinearCallOptions): Promise<LinearIssue>;
	removeIssueLabel(input: { id: string; labelId: string }, options?: LinearCallOptions): Promise<LinearIssue>;
	listComment(input: LinearListCommentInput, options?: LinearCallOptions): Promise<LinearCommentConnection>;
	createComment(input: LinearCreateCommentInput, options?: LinearCallOptions): Promise<LinearComment>;
	updateComment(input: { id: string; body: string }, options?: LinearCallOptions): Promise<LinearComment>;
	resolveComment(
		input: { id: string; resolvingCommentId?: string },
		options?: LinearCallOptions,
	): Promise<LinearComment>;
	unresolveComment(input: { id: string }, options?: LinearCallOptions): Promise<LinearComment>;
	deleteComment(input: { id: string }, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	createAttachment(
		input: {
			issueId: string;
			url: string;
			title?: string;
			subtitle?: string;
			iconUrl?: string;
			groupBySource?: boolean;
		},
		options?: LinearCallOptions,
	): Promise<LinearAttachment>;
	updateAttachment(
		input: { id: string; title: string; subtitle?: string; iconUrl?: string },
		options?: LinearCallOptions,
	): Promise<LinearAttachment>;
	deleteAttachment(input: { id: string }, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	createIssueRelation(
		input: { issueId: string; type: LinearIssueRelationType; relatedIssueId: string },
		options?: LinearCallOptions,
	): Promise<LinearIssueRelation>;
	deleteIssueRelation(input: { id: string }, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	executeGraphql(
		input: LinearExecuteGraphqlParams,
		options?: LinearRequestOptions,
	): Promise<{ data: Record<string, unknown> }>;
	introspectSchema(
		input?: LinearIntrospectSchemaParams,
		options?: LinearCallOptions,
	): Promise<{ schema?: Record<string, unknown>; type?: Record<string, unknown> }>;
	searchIssues(input: LinearSearchIssuesInput, options?: LinearCallOptions): Promise<LinearIssueConnection>;
	listMyIssues(input?: LinearListMyIssuesInput, options?: LinearCallOptions): Promise<LinearIssueConnection>;
	getTeam(input: LinearGetTeamInput, options?: LinearCallOptions): Promise<LinearTeam>;
	listTeamMembers(input: LinearListTeamMembersInput, options?: LinearCallOptions): Promise<LinearUserConnection>;
	getUser(input: LinearGetUserInput, options?: LinearCallOptions): Promise<LinearUser>;
	getProject(input: LinearGetProjectInput, options?: LinearCallOptions): Promise<LinearProject>;
	listLabels(input?: LinearListLabelsInput, options?: LinearCallOptions): Promise<LinearLabelConnection>;
	listWorkflowStates(
		input?: LinearListWorkflowStatesInput,
		options?: LinearCallOptions,
	): Promise<LinearIssueStateConnection>;
	listIssueRelations(
		input: LinearListIssueRelationsInput,
		options?: LinearCallOptions,
	): Promise<LinearIssueRelationsOutput>;
	listIssueAttachments(
		input: LinearListIssueAttachmentsInput,
		options?: LinearCallOptions,
	): Promise<LinearAttachmentConnection>;
	listIssueChildren(input: LinearListIssueChildrenInput, options?: LinearCallOptions): Promise<LinearIssueConnection>;
	listDocuments(input?: LinearListDocumentsInput, options?: LinearCallOptions): Promise<LinearDocumentConnection>;
	searchDocuments(input: LinearSearchDocumentsInput, options?: LinearCallOptions): Promise<LinearDocumentConnection>;
	getDocument(input: LinearGetDocumentInput, options?: LinearCallOptions): Promise<LinearDocument>;
	createDocument(input: LinearCreateDocumentInput, options?: LinearCallOptions): Promise<LinearDocument>;
	updateDocument(input: LinearUpdateDocumentInput, options?: LinearCallOptions): Promise<LinearDocument>;
	deleteDocument(input: LinearDeleteDocumentInput, options?: LinearCallOptions): Promise<LinearDocumentArchiveResult>;
	listInitiatives(input?: LinearListInitiativesInput, options?: LinearCallOptions): Promise<LinearInitiativeConnection>;
	getInitiative(input: LinearGetInitiativeInput, options?: LinearCallOptions): Promise<LinearInitiative>;
	createInitiative(input: LinearCreateInitiativeInput, options?: LinearCallOptions): Promise<LinearInitiative>;
	updateInitiative(input: LinearUpdateInitiativeInput, options?: LinearCallOptions): Promise<LinearInitiative>;
	archiveInitiative(
		input: LinearArchiveInitiativeInput,
		options?: LinearCallOptions,
	): Promise<LinearInitiativeArchiveResult>;
	unarchiveInitiative(
		input: LinearUnarchiveInitiativeInput,
		options?: LinearCallOptions,
	): Promise<LinearInitiativeArchiveResult>;
	deleteInitiative(input: LinearDeleteInitiativeInput, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	addInitiativeProject(
		input: LinearAddInitiativeProjectInput,
		options?: LinearCallOptions,
	): Promise<LinearInitiativeToProject>;
	removeInitiativeProject(
		input: LinearRemoveInitiativeProjectInput,
		options?: LinearCallOptions,
	): Promise<LinearDeleteResult>;
	listInitiativeUpdates(
		input: LinearListInitiativeUpdatesInput,
		options?: LinearCallOptions,
	): Promise<LinearInitiativeUpdateConnection>;
	createInitiativeUpdate(
		input: LinearCreateInitiativeUpdateInput,
		options?: LinearCallOptions,
	): Promise<LinearInitiativeUpdate>;
	listReleases(input?: LinearListReleasesInput, options?: LinearCallOptions): Promise<LinearReleaseConnection>;
	getRelease(input: LinearGetReleaseInput, options?: LinearCallOptions): Promise<LinearRelease>;
	createRelease(input: LinearCreateReleaseInput, options?: LinearCallOptions): Promise<LinearRelease>;
	updateRelease(input: LinearUpdateReleaseInput, options?: LinearCallOptions): Promise<LinearRelease>;
	archiveRelease(input: LinearArchiveReleaseInput, options?: LinearCallOptions): Promise<LinearReleaseArchiveResult>;
	listReleasePipelines(
		input?: LinearListReleasePipelinesInput,
		options?: LinearCallOptions,
	): Promise<LinearReleasePipelineConnection>;
	getReleasePipeline(input: LinearGetReleasePipelineInput, options?: LinearCallOptions): Promise<LinearReleasePipeline>;
	getOrganization(options?: LinearCallOptions): Promise<LinearOrganization>;
	getRateLimitStatus(options?: LinearCallOptions): Promise<LinearRateLimitStatus>;
	createProject(input: LinearCreateProjectInput, options?: LinearCallOptions): Promise<LinearProject>;
	updateProject(input: LinearUpdateProjectInput, options?: LinearCallOptions): Promise<LinearProject>;
	archiveProject(input: LinearArchiveProjectInput, options?: LinearCallOptions): Promise<LinearProjectArchiveResult>;
	unarchiveProject(
		input: LinearUnarchiveProjectInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectArchiveResult>;
	deleteProject(input: LinearDeleteProjectInput, options?: LinearCallOptions): Promise<LinearProjectArchiveResult>;
	searchProjects(input: LinearSearchProjectsInput, options?: LinearCallOptions): Promise<LinearProjectConnection>;
	listProjectStatuses(
		input?: LinearListProjectStatusesInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectStatusConnection>;
	listProjectLabels(
		input?: LinearListProjectLabelsInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectLabelConnection>;
	listProjectUpdates(
		input?: LinearListProjectUpdatesInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectUpdateConnection>;
	getProjectUpdate(input: LinearGetProjectUpdateInput, options?: LinearCallOptions): Promise<LinearProjectUpdate>;
	createProjectUpdate(input: LinearCreateProjectUpdateInput, options?: LinearCallOptions): Promise<LinearProjectUpdate>;
	updateProjectUpdate(input: LinearUpdateProjectUpdateInput, options?: LinearCallOptions): Promise<LinearProjectUpdate>;
	archiveProjectUpdate(
		input: LinearArchiveProjectUpdateInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectUpdateArchiveResult>;
	listMilestones(
		input: LinearListMilestonesInput,
		options?: LinearCallOptions,
	): Promise<LinearProjectMilestoneConnection>;
	getMilestone(input: LinearGetMilestoneInput, options?: LinearCallOptions): Promise<LinearProjectMilestone>;
	createMilestone(input: LinearCreateMilestoneInput, options?: LinearCallOptions): Promise<LinearProjectMilestone>;
	updateMilestone(input: LinearUpdateMilestoneInput, options?: LinearCallOptions): Promise<LinearProjectMilestone>;
	deleteMilestone(input: LinearDeleteMilestoneInput, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	listCycles(input?: LinearListCyclesInput, options?: LinearCallOptions): Promise<LinearCycleConnection>;
	getCycle(input: LinearGetCycleInput, options?: LinearCallOptions): Promise<LinearCycle>;
	createCycle(input: LinearCreateCycleInput, options?: LinearCallOptions): Promise<LinearCycle>;
	updateCycle(input: LinearUpdateCycleInput, options?: LinearCallOptions): Promise<LinearCycle>;
	archiveCycle(input: LinearArchiveCycleInput, options?: LinearCallOptions): Promise<LinearCycleArchiveResult>;
	getLabel(input: LinearGetLabelInput, options?: LinearCallOptions): Promise<LinearLabel>;
	createLabel(input: LinearCreateLabelInput, options?: LinearCallOptions): Promise<LinearLabel>;
	updateLabel(input: LinearUpdateLabelInput, options?: LinearCallOptions): Promise<LinearLabel>;
	deleteLabel(input: LinearDeleteLabelInput, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	requestFileUpload(input: LinearRequestFileUploadInput, options?: LinearCallOptions): Promise<LinearUploadFile>;
	listNotifications(
		input?: LinearListNotificationsInput,
		options?: LinearCallOptions,
	): Promise<LinearNotificationConnection>;
	getUnreadNotificationCount(options?: LinearCallOptions): Promise<LinearUnreadNotificationCount>;
	markNotificationRead(
		input: LinearMarkNotificationReadInput,
		options?: LinearCallOptions,
	): Promise<LinearNotification>;
	archiveNotification(
		input: LinearArchiveNotificationInput,
		options?: LinearCallOptions,
	): Promise<LinearNotificationArchiveResult>;
	listTemplates(options?: LinearCallOptions): Promise<LinearTemplateList>;
	getTemplate(input: LinearGetTemplateInput, options?: LinearCallOptions): Promise<LinearTemplate>;
	listCustomViews(input?: LinearListCustomViewsInput, options?: LinearCallOptions): Promise<LinearCustomViewConnection>;
	listWebhooks(input?: LinearListWebhooksInput, options?: LinearCallOptions): Promise<LinearWebhookConnection>;
	createWebhook(input: LinearCreateWebhookInput, options?: LinearCallOptions): Promise<LinearWebhook>;
	updateWebhook(input: LinearUpdateWebhookInput, options?: LinearCallOptions): Promise<LinearWebhook>;
	deleteWebhook(input: LinearDeleteWebhookInput, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	listIssueHistory(
		input: LinearListIssueHistoryInput,
		options?: LinearCallOptions,
	): Promise<LinearIssueHistoryConnection>;
	getIssueByBranch(input: LinearGetIssueByBranchInput, options?: LinearCallOptions): Promise<LinearIssueByBranchOutput>;
	listAgentSessions(
		input?: LinearListAgentSessionsInput,
		options?: LinearCallOptions,
	): Promise<LinearAgentSessionConnection>;
	getAgentSession(input: LinearGetAgentSessionInput, options?: LinearCallOptions): Promise<LinearAgentSession>;
	createTeam(input: LinearCreateTeamInput, options?: LinearCallOptions): Promise<LinearTeam>;
	updateTeam(input: LinearUpdateTeamInput, options?: LinearCallOptions): Promise<LinearTeam>;
	deleteTeam(input: LinearDeleteTeamInput, options?: LinearCallOptions): Promise<LinearDeleteResult>;
	createWorkflowState(input: LinearCreateWorkflowStateInput, options?: LinearCallOptions): Promise<LinearIssueState>;
	updateWorkflowState(input: LinearUpdateWorkflowStateInput, options?: LinearCallOptions): Promise<LinearIssueState>;
	archiveWorkflowState(
		input: LinearArchiveWorkflowStateInput,
		options?: LinearCallOptions,
	): Promise<LinearWorkflowStateArchiveResult>;
	close(): Promise<void>;
}
export type LinearAdapterFactory = (config: LinearConnectionConfig) => LinearAdapter | Promise<LinearAdapter>;
