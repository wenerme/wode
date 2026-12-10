import {
	createLinearHttpAdapter,
	DefaultLinearBaseUrl,
	type LinearConnectionConfig,
	LinearConnectionConfigSchema,
	type LinearHttpAdapterOptions,
	LinearServiceError,
	LinearServiceErrorCodes,
} from '@wener/client/linear';
import { linearAttachmentGeneratedHandlers } from '../handlers/attachment.gen';
import { linearCommentGeneratedHandlers } from '../handlers/comment.gen';
import { linearCommentWriteGeneratedHandlers } from '../handlers/comment-write.gen';
import { linearCoreGeneratedHandlers } from '../handlers/core.gen';
import { linearCycleGeneratedHandlers } from '../handlers/cycle.gen';
import { linearDocumentGeneratedHandlers } from '../handlers/document.gen';
import { linearGovernanceGeneratedHandlers } from '../handlers/governance.gen';
import { linearGraphqlHandlers } from '../handlers/graphql';
import { linearInitiativeGeneratedHandlers } from '../handlers/initiative.gen';
import { linearIssueGeneratedHandlers } from '../handlers/issue.gen';
import { linearIssueWriteGeneratedHandlers } from '../handlers/issue-write.gen';
import { linearLabelGeneratedHandlers } from '../handlers/label.gen';
import { linearMilestoneGeneratedHandlers } from '../handlers/milestone.gen';
import { linearOpsGeneratedHandlers } from '../handlers/ops.gen';
import { linearOrgGeneratedHandlers } from '../handlers/org.gen';
import { linearProjectGeneratedHandlers } from '../handlers/project.gen';
import { linearProjectUpdateGeneratedHandlers } from '../handlers/project-update.gen';
import { linearReadExtGeneratedHandlers } from '../handlers/read-ext.gen';
import { linearRelationGeneratedHandlers } from '../handlers/relation.gen';
import { linearReleaseGeneratedHandlers } from '../handlers/release.gen';
import type { LinearHandlerContext } from '../handlers/types';
import { linearUploadGeneratedHandlers } from '../handlers/upload.gen';
import type { ILinearService, LinearAdapter, LinearAdapterFactory, LinearCallOptions } from '../ILinearService';
import {
	type LinearOperationName,
	type LinearServiceCallOptions,
	type LinearServiceInputs,
	linearOperationMeta,
} from '../LinearServiceContract';
import type * as s from '../schema';
import { buildLinearDryRunPreview } from './preview';

export interface CreateLinearServiceOptions extends LinearHttpAdapterOptions {
	createAdapter?: LinearAdapterFactory;
}

const handlers = {
	...linearCoreGeneratedHandlers,
	...linearIssueGeneratedHandlers,
	...linearIssueWriteGeneratedHandlers,
	...linearCommentGeneratedHandlers,
	...linearCommentWriteGeneratedHandlers,
	...linearAttachmentGeneratedHandlers,
	...linearRelationGeneratedHandlers,
	...linearGraphqlHandlers,
	...linearReadExtGeneratedHandlers,
	...linearDocumentGeneratedHandlers,
	...linearInitiativeGeneratedHandlers,
	...linearReleaseGeneratedHandlers,
	...linearOrgGeneratedHandlers,
	...linearProjectGeneratedHandlers,
	...linearProjectUpdateGeneratedHandlers,
	...linearMilestoneGeneratedHandlers,
	...linearCycleGeneratedHandlers,
	...linearLabelGeneratedHandlers,
	...linearUploadGeneratedHandlers,
	...linearOpsGeneratedHandlers,
	...linearGovernanceGeneratedHandlers,
};

class LinearService implements ILinearService {
	readonly type = 'linear' as const;
	readonly readOnly: boolean;
	readonly #adapter: LinearAdapter;
	readonly #ctx: LinearHandlerContext;
	readonly #active = new Set<Promise<unknown>>();
	#closed = false;
	#closePromise: Promise<void> | undefined;

	constructor(config: LinearConnectionConfig, adapter: LinearAdapter) {
		this.readOnly = config.readOnly;
		this.#adapter = adapter;
		this.#ctx = {
			adapter,
			read: (op, opts) => this.#read(op, opts),
			write: (op, opts) => this.#write(op, opts),
			preview: (op, kind, query, variables, opts) =>
				this.#preview(op as LinearOperationName, kind, query, variables, opts),
		};
	}
	whoami(input: Record<string, never> = {}, options?: LinearServiceCallOptions) {
		return handlers.whoami(this.#ctx, input, options);
	}
	getViewer(input: {} = {}, options?: LinearServiceCallOptions) {
		// Keep the original options-only call working while contract calls use (input, options).
		const adapterOptions: LinearCallOptions | undefined =
			options ?? ('signal' in input ? (input as LinearCallOptions) : undefined);
		return handlers.getViewer(this.#ctx, input, adapterOptions);
	}
	listTeam(input: s.LinearListTeamInput = {}, options?: LinearCallOptions) {
		return handlers.listTeam(this.#ctx, input, options);
	}
	listIssueState(input: s.LinearListIssueStateInput, options?: LinearCallOptions) {
		return handlers.listIssueState(this.#ctx, input, options);
	}
	listUser(input: s.LinearListUserInput = {}, options?: LinearCallOptions) {
		return handlers.listUser(this.#ctx, input, options);
	}
	listProject(input: s.LinearListProjectInput = {}, options?: LinearCallOptions) {
		return handlers.listProject(this.#ctx, input, options);
	}
	listIssue(input: s.LinearListIssueInput = {}, options?: LinearCallOptions) {
		return handlers.listIssue(this.#ctx, input, options);
	}
	getIssue(input: s.LinearGetIssueInput, options?: LinearCallOptions) {
		return handlers.getIssue(this.#ctx, input, options);
	}
	createIssue(input: s.LinearCreateIssueInput, options?: LinearCallOptions) {
		return handlers.createIssue(this.#ctx, input, options);
	}
	updateIssue(input: s.LinearUpdateIssueInput, options?: LinearCallOptions) {
		return handlers.updateIssue(this.#ctx, input, options);
	}
	archiveIssue(input: LinearServiceInputs['archiveIssue'], options?: LinearCallOptions) {
		return handlers.archiveIssue(this.#ctx, input, options);
	}
	unarchiveIssue(input: LinearServiceInputs['unarchiveIssue'], options?: LinearCallOptions) {
		return handlers.unarchiveIssue(this.#ctx, input, options);
	}
	deleteIssue(input: LinearServiceInputs['deleteIssue'], options?: LinearCallOptions) {
		return handlers.deleteIssue(this.#ctx, input, options);
	}
	addIssueLabel(input: LinearServiceInputs['addIssueLabel'], options?: LinearCallOptions) {
		return handlers.addIssueLabel(this.#ctx, input, options);
	}
	removeIssueLabel(input: LinearServiceInputs['removeIssueLabel'], options?: LinearCallOptions) {
		return handlers.removeIssueLabel(this.#ctx, input, options);
	}
	listComment(input: s.LinearListCommentInput, options?: LinearCallOptions) {
		return handlers.listComment(this.#ctx, input, options);
	}
	createComment(input: s.LinearCreateCommentInput, options?: LinearCallOptions) {
		return handlers.createComment(this.#ctx, input, options);
	}
	updateComment(input: LinearServiceInputs['updateComment'], options?: LinearCallOptions) {
		return handlers.updateComment(this.#ctx, input, options);
	}
	resolveComment(input: LinearServiceInputs['resolveComment'], options?: LinearCallOptions) {
		return handlers.resolveComment(this.#ctx, input, options);
	}
	unresolveComment(input: LinearServiceInputs['unresolveComment'], options?: LinearCallOptions) {
		return handlers.unresolveComment(this.#ctx, input, options);
	}
	deleteComment(input: LinearServiceInputs['deleteComment'], options?: LinearCallOptions) {
		return handlers.deleteComment(this.#ctx, input, options);
	}
	createAttachment(input: LinearServiceInputs['createAttachment'], options?: LinearCallOptions) {
		return handlers.createAttachment(this.#ctx, input, options);
	}
	updateAttachment(input: LinearServiceInputs['updateAttachment'], options?: LinearCallOptions) {
		return handlers.updateAttachment(this.#ctx, input, options);
	}
	deleteAttachment(input: LinearServiceInputs['deleteAttachment'], options?: LinearCallOptions) {
		return handlers.deleteAttachment(this.#ctx, input, options);
	}
	createIssueRelation(input: LinearServiceInputs['createIssueRelation'], options?: LinearCallOptions) {
		return handlers.createIssueRelation(this.#ctx, input, options);
	}
	deleteIssueRelation(input: LinearServiceInputs['deleteIssueRelation'], options?: LinearCallOptions) {
		return handlers.deleteIssueRelation(this.#ctx, input, options);
	}
	executeReadGraphql(input: s.LinearExecuteReadGraphqlInput, options?: LinearCallOptions) {
		return handlers.executeReadGraphql(this.#ctx, input, options);
	}
	executeWriteGraphql(input: s.LinearExecuteWriteGraphqlInput, options?: LinearCallOptions) {
		return handlers.executeWriteGraphql(this.#ctx, input, options);
	}
	introspectSchema(input: s.LinearIntrospectSchemaInput = {}, options?: LinearCallOptions) {
		return handlers.introspectSchema(this.#ctx, input, options);
	}
	searchIssues(input: s.LinearSearchIssuesInput, options?: LinearCallOptions) {
		return handlers.searchIssues(this.#ctx, input, options);
	}
	listMyIssues(input: s.LinearListMyIssuesInput = {}, options?: LinearCallOptions) {
		return handlers.listMyIssues(this.#ctx, input, options);
	}
	getTeam(input: s.LinearGetTeamInput, options?: LinearCallOptions) {
		return handlers.getTeam(this.#ctx, input, options);
	}
	listTeamMembers(input: s.LinearListTeamMembersInput, options?: LinearCallOptions) {
		return handlers.listTeamMembers(this.#ctx, input, options);
	}
	getUser(input: s.LinearGetUserInput, options?: LinearCallOptions) {
		return handlers.getUser(this.#ctx, input, options);
	}
	getProject(input: s.LinearGetProjectInput, options?: LinearCallOptions) {
		return handlers.getProject(this.#ctx, input, options);
	}
	listLabels(input: s.LinearListLabelsInput = {}, options?: LinearCallOptions) {
		return handlers.listLabels(this.#ctx, input, options);
	}
	listWorkflowStates(input: s.LinearListWorkflowStatesInput = {}, options?: LinearCallOptions) {
		return handlers.listWorkflowStates(this.#ctx, input, options);
	}
	listIssueRelations(input: s.LinearListIssueRelationsInput, options?: LinearCallOptions) {
		return handlers.listIssueRelations(this.#ctx, input, options);
	}
	listIssueAttachments(input: s.LinearListIssueAttachmentsInput, options?: LinearCallOptions) {
		return handlers.listIssueAttachments(this.#ctx, input, options);
	}
	listIssueChildren(input: s.LinearListIssueChildrenInput, options?: LinearCallOptions) {
		return handlers.listIssueChildren(this.#ctx, input, options);
	}
	listDocuments(input: s.LinearListDocumentsInput = {}, options?: LinearCallOptions) {
		return handlers.listDocuments(this.#ctx, input, options);
	}
	searchDocuments(input: s.LinearSearchDocumentsInput, options?: LinearCallOptions) {
		return handlers.searchDocuments(this.#ctx, input, options);
	}
	getDocument(input: s.LinearGetDocumentInput, options?: LinearCallOptions) {
		return handlers.getDocument(this.#ctx, input, options);
	}
	createDocument(input: s.LinearCreateDocumentInput, options?: LinearCallOptions) {
		return handlers.createDocument(this.#ctx, input, options);
	}
	updateDocument(input: s.LinearUpdateDocumentInput, options?: LinearCallOptions) {
		return handlers.updateDocument(this.#ctx, input, options);
	}
	deleteDocument(input: s.LinearDeleteDocumentInput, options?: LinearCallOptions) {
		return handlers.deleteDocument(this.#ctx, input, options);
	}
	listInitiatives(input: s.LinearListInitiativesInput = {}, options?: LinearCallOptions) {
		return handlers.listInitiatives(this.#ctx, input, options);
	}
	getInitiative(input: s.LinearGetInitiativeInput, options?: LinearCallOptions) {
		return handlers.getInitiative(this.#ctx, input, options);
	}
	createInitiative(input: s.LinearCreateInitiativeInput, options?: LinearCallOptions) {
		return handlers.createInitiative(this.#ctx, input, options);
	}
	updateInitiative(input: s.LinearUpdateInitiativeInput, options?: LinearCallOptions) {
		return handlers.updateInitiative(this.#ctx, input, options);
	}
	archiveInitiative(input: s.LinearArchiveInitiativeInput, options?: LinearCallOptions) {
		return handlers.archiveInitiative(this.#ctx, input, options);
	}
	unarchiveInitiative(input: s.LinearUnarchiveInitiativeInput, options?: LinearCallOptions) {
		return handlers.unarchiveInitiative(this.#ctx, input, options);
	}
	deleteInitiative(input: s.LinearDeleteInitiativeInput, options?: LinearCallOptions) {
		return handlers.deleteInitiative(this.#ctx, input, options);
	}
	addInitiativeProject(input: s.LinearAddInitiativeProjectInput, options?: LinearCallOptions) {
		return handlers.addInitiativeProject(this.#ctx, input, options);
	}
	removeInitiativeProject(input: s.LinearRemoveInitiativeProjectInput, options?: LinearCallOptions) {
		return handlers.removeInitiativeProject(this.#ctx, input, options);
	}
	listInitiativeUpdates(input: s.LinearListInitiativeUpdatesInput, options?: LinearCallOptions) {
		return handlers.listInitiativeUpdates(this.#ctx, input, options);
	}
	createInitiativeUpdate(input: s.LinearCreateInitiativeUpdateInput, options?: LinearCallOptions) {
		return handlers.createInitiativeUpdate(this.#ctx, input, options);
	}
	listReleases(input: s.LinearListReleasesInput = {}, options?: LinearCallOptions) {
		return handlers.listReleases(this.#ctx, input, options);
	}
	getRelease(input: s.LinearGetReleaseInput, options?: LinearCallOptions) {
		return handlers.getRelease(this.#ctx, input, options);
	}
	createRelease(input: s.LinearCreateReleaseInput, options?: LinearCallOptions) {
		return handlers.createRelease(this.#ctx, input, options);
	}
	updateRelease(input: s.LinearUpdateReleaseInput, options?: LinearCallOptions) {
		return handlers.updateRelease(this.#ctx, input, options);
	}
	archiveRelease(input: s.LinearArchiveReleaseInput, options?: LinearCallOptions) {
		return handlers.archiveRelease(this.#ctx, input, options);
	}
	listReleasePipelines(input: s.LinearListReleasePipelinesInput = {}, options?: LinearCallOptions) {
		return handlers.listReleasePipelines(this.#ctx, input, options);
	}
	getReleasePipeline(input: s.LinearGetReleasePipelineInput, options?: LinearCallOptions) {
		return handlers.getReleasePipeline(this.#ctx, input, options);
	}
	getOrganization(input: Record<string, never> = {}, options?: LinearServiceCallOptions) {
		return handlers.getOrganization(this.#ctx, input, options);
	}
	getRateLimitStatus(input: Record<string, never> = {}, options?: LinearServiceCallOptions) {
		return handlers.getRateLimitStatus(this.#ctx, input, options);
	}
	createProject(input: s.LinearCreateProjectInput, options?: LinearCallOptions) {
		return handlers.createProject(this.#ctx, input, options);
	}
	updateProject(input: s.LinearUpdateProjectInput, options?: LinearCallOptions) {
		return handlers.updateProject(this.#ctx, input, options);
	}
	archiveProject(input: s.LinearArchiveProjectInput, options?: LinearCallOptions) {
		return handlers.archiveProject(this.#ctx, input, options);
	}
	unarchiveProject(input: s.LinearUnarchiveProjectInput, options?: LinearCallOptions) {
		return handlers.unarchiveProject(this.#ctx, input, options);
	}
	deleteProject(input: s.LinearDeleteProjectInput, options?: LinearCallOptions) {
		return handlers.deleteProject(this.#ctx, input, options);
	}
	searchProjects(input: s.LinearSearchProjectsInput, options?: LinearCallOptions) {
		return handlers.searchProjects(this.#ctx, input, options);
	}
	listProjectStatuses(input: s.LinearListProjectStatusesInput = {}, options?: LinearCallOptions) {
		return handlers.listProjectStatuses(this.#ctx, input, options);
	}
	listProjectLabels(input: s.LinearListProjectLabelsInput = {}, options?: LinearCallOptions) {
		return handlers.listProjectLabels(this.#ctx, input, options);
	}
	listProjectUpdates(input: s.LinearListProjectUpdatesInput = {}, options?: LinearCallOptions) {
		return handlers.listProjectUpdates(this.#ctx, input, options);
	}
	getProjectUpdate(input: s.LinearGetProjectUpdateInput, options?: LinearCallOptions) {
		return handlers.getProjectUpdate(this.#ctx, input, options);
	}
	createProjectUpdate(input: s.LinearCreateProjectUpdateInput, options?: LinearCallOptions) {
		return handlers.createProjectUpdate(this.#ctx, input, options);
	}
	updateProjectUpdate(input: s.LinearUpdateProjectUpdateInput, options?: LinearCallOptions) {
		return handlers.updateProjectUpdate(this.#ctx, input, options);
	}
	archiveProjectUpdate(input: s.LinearArchiveProjectUpdateInput, options?: LinearCallOptions) {
		return handlers.archiveProjectUpdate(this.#ctx, input, options);
	}
	listMilestones(input: s.LinearListMilestonesInput, options?: LinearCallOptions) {
		return handlers.listMilestones(this.#ctx, input, options);
	}
	getMilestone(input: s.LinearGetMilestoneInput, options?: LinearCallOptions) {
		return handlers.getMilestone(this.#ctx, input, options);
	}
	createMilestone(input: s.LinearCreateMilestoneInput, options?: LinearCallOptions) {
		return handlers.createMilestone(this.#ctx, input, options);
	}
	updateMilestone(input: s.LinearUpdateMilestoneInput, options?: LinearCallOptions) {
		return handlers.updateMilestone(this.#ctx, input, options);
	}
	deleteMilestone(input: s.LinearDeleteMilestoneInput, options?: LinearCallOptions) {
		return handlers.deleteMilestone(this.#ctx, input, options);
	}
	listCycles(input: s.LinearListCyclesInput = {}, options?: LinearCallOptions) {
		return handlers.listCycles(this.#ctx, input, options);
	}
	getCycle(input: s.LinearGetCycleInput, options?: LinearCallOptions) {
		return handlers.getCycle(this.#ctx, input, options);
	}
	createCycle(input: s.LinearCreateCycleInput, options?: LinearCallOptions) {
		return handlers.createCycle(this.#ctx, input, options);
	}
	updateCycle(input: s.LinearUpdateCycleInput, options?: LinearCallOptions) {
		return handlers.updateCycle(this.#ctx, input, options);
	}
	archiveCycle(input: s.LinearArchiveCycleInput, options?: LinearCallOptions) {
		return handlers.archiveCycle(this.#ctx, input, options);
	}
	getLabel(input: s.LinearGetLabelInput, options?: LinearCallOptions) {
		return handlers.getLabel(this.#ctx, input, options);
	}
	createLabel(input: s.LinearCreateLabelInput, options?: LinearCallOptions) {
		return handlers.createLabel(this.#ctx, input, options);
	}
	updateLabel(input: s.LinearUpdateLabelInput, options?: LinearCallOptions) {
		return handlers.updateLabel(this.#ctx, input, options);
	}
	deleteLabel(input: s.LinearDeleteLabelInput, options?: LinearCallOptions) {
		return handlers.deleteLabel(this.#ctx, input, options);
	}
	requestFileUpload(input: s.LinearRequestFileUploadInput, options?: LinearCallOptions) {
		return handlers.requestFileUpload(this.#ctx, input, options);
	}
	listNotifications(input: s.LinearListNotificationsInput = {}, options?: LinearCallOptions) {
		return handlers.listNotifications(this.#ctx, input, options);
	}
	getUnreadNotificationCount(input: Record<string, never> = {}, options?: LinearServiceCallOptions) {
		return handlers.getUnreadNotificationCount(this.#ctx, input, options);
	}
	markNotificationRead(input: s.LinearMarkNotificationReadInput, options?: LinearCallOptions) {
		return handlers.markNotificationRead(this.#ctx, input, options);
	}
	archiveNotification(input: s.LinearArchiveNotificationInput, options?: LinearCallOptions) {
		return handlers.archiveNotification(this.#ctx, input, options);
	}
	listTemplates(input: Record<string, never> = {}, options?: LinearServiceCallOptions) {
		return handlers.listTemplates(this.#ctx, input, options);
	}
	getTemplate(input: s.LinearGetTemplateInput, options?: LinearCallOptions) {
		return handlers.getTemplate(this.#ctx, input, options);
	}
	listCustomViews(input: s.LinearListCustomViewsInput = {}, options?: LinearCallOptions) {
		return handlers.listCustomViews(this.#ctx, input, options);
	}
	listWebhooks(input: s.LinearListWebhooksInput = {}, options?: LinearCallOptions) {
		return handlers.listWebhooks(this.#ctx, input, options);
	}
	createWebhook(input: s.LinearCreateWebhookInput, options?: LinearCallOptions) {
		return handlers.createWebhook(this.#ctx, input, options);
	}
	updateWebhook(input: s.LinearUpdateWebhookInput, options?: LinearCallOptions) {
		return handlers.updateWebhook(this.#ctx, input, options);
	}
	deleteWebhook(input: s.LinearDeleteWebhookInput, options?: LinearCallOptions) {
		return handlers.deleteWebhook(this.#ctx, input, options);
	}
	listIssueHistory(input: s.LinearListIssueHistoryInput, options?: LinearCallOptions) {
		return handlers.listIssueHistory(this.#ctx, input, options);
	}
	getIssueByBranch(input: s.LinearGetIssueByBranchInput, options?: LinearCallOptions) {
		return handlers.getIssueByBranch(this.#ctx, input, options);
	}
	listAgentSessions(input: s.LinearListAgentSessionsInput = {}, options?: LinearCallOptions) {
		return handlers.listAgentSessions(this.#ctx, input, options);
	}
	getAgentSession(input: s.LinearGetAgentSessionInput, options?: LinearCallOptions) {
		return handlers.getAgentSession(this.#ctx, input, options);
	}
	createTeam(input: s.LinearCreateTeamInput, options?: LinearCallOptions) {
		return handlers.createTeam(this.#ctx, input, options);
	}
	updateTeam(input: s.LinearUpdateTeamInput, options?: LinearCallOptions) {
		return handlers.updateTeam(this.#ctx, input, options);
	}
	deleteTeam(input: s.LinearDeleteTeamInput, options?: LinearCallOptions) {
		return handlers.deleteTeam(this.#ctx, input, options);
	}
	createWorkflowState(input: s.LinearCreateWorkflowStateInput, options?: LinearCallOptions) {
		return handlers.createWorkflowState(this.#ctx, input, options);
	}
	updateWorkflowState(input: s.LinearUpdateWorkflowStateInput, options?: LinearCallOptions) {
		return handlers.updateWorkflowState(this.#ctx, input, options);
	}
	archiveWorkflowState(input: s.LinearArchiveWorkflowStateInput, options?: LinearCallOptions) {
		return handlers.archiveWorkflowState(this.#ctx, input, options);
	}
	close(): Promise<void> {
		if (this.#closePromise) return this.#closePromise;
		this.#closed = true;
		this.#closePromise = Promise.allSettled([
			Promise.resolve().then(() => this.#adapter.close()),
			...this.#active,
		]).then((results) => {
			if (results[0].status === 'rejected') throw operationFailed();
		});
		return this.#closePromise;
	}
	[Symbol.asyncDispose](): Promise<void> {
		return this.close();
	}
	#assertOpen(): void {
		if (this.#closed) throw new LinearServiceError(LinearServiceErrorCodes.Closed, 'Linear service is closed');
	}
	async #preview(
		operation: LinearOperationName,
		kind: 'query' | 'mutation',
		query: string,
		variables: Record<string, unknown>,
		options?: LinearCallOptions,
	): Promise<s.LinearDryRunPreview> {
		this.#assertOpen();
		options?.signal?.throwIfAborted();
		return buildLinearDryRunPreview({
			operation,
			kind,
			risk: linearOperationMeta(operation).risk,
			endpoint: DefaultLinearBaseUrl,
			query,
			variables,
		});
	}
	async #read<T>(operation: () => Promise<T>, options?: LinearCallOptions): Promise<T> {
		this.#assertOpen();
		options?.signal?.throwIfAborted();
		let pending: Promise<T> | undefined;
		try {
			pending = operation();
			this.#active.add(pending);
			const result = await pending;
			options?.signal?.throwIfAborted();
			return result;
		} catch (error) {
			options?.signal?.throwIfAborted();
			if (error instanceof LinearServiceError) throw error;
			throw operationFailed();
		} finally {
			if (pending) this.#active.delete(pending);
		}
	}
	async #write<T>(operation: () => Promise<T>, options?: LinearCallOptions): Promise<T> {
		this.#assertOpen();
		if (this.readOnly) throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
		return this.#read(operation, options);
	}
}

export async function createLinearService(
	config: LinearConnectionConfig,
	options: CreateLinearServiceOptions = {},
): Promise<ILinearService> {
	const parsed = LinearConnectionConfigSchema.safeParse(config);
	if (!parsed.success)
		throw new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, 'Linear service configuration is invalid');
	try {
		const adapter = await (options.createAdapter ?? ((connection) => createLinearHttpAdapter(connection, options)))(
			parsed.data,
		);
		return new LinearService(parsed.data, adapter);
	} catch (error) {
		if (error instanceof LinearServiceError) throw error;
		throw new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear service initialization failed');
	}
}
function operationFailed(): LinearServiceError {
	return new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear service operation failed');
}
