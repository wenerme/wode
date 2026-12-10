import { defineContractOperation } from '../runtime/contract';
import { LinearServiceCapability } from './ILinearService';
import { LinearServiceContract as contract } from './LinearServiceContract';

export const LinearOperations = {
	whoami: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.whoami,
		invoke: (service, input, options) => service.whoami(input, options),
	}),
	getViewer: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getViewer,
		invoke: (service, input, options) => service.getViewer(input, options),
	}),
	listTeam: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listTeam,
		invoke: (service, input, options) => service.listTeam(input, options),
	}),
	listIssueState: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssueState,
		invoke: (service, input, options) => service.listIssueState(input, options),
	}),
	listUser: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listUser,
		invoke: (service, input, options) => service.listUser(input, options),
	}),
	listProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listProject,
		invoke: (service, input, options) => service.listProject(input, options),
	}),
	listIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssue,
		invoke: (service, input, options) => service.listIssue(input, options),
	}),
	getIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getIssue,
		invoke: (service, input, options) => service.getIssue(input, options),
	}),
	createIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createIssue,
		invoke: (service, input, options) => service.createIssue(input, options),
	}),
	updateIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateIssue,
		invoke: (service, input, options) => service.updateIssue(input, options),
	}),
	archiveIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveIssue,
		invoke: (service, input, options) => service.archiveIssue(input, options),
	}),
	unarchiveIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.unarchiveIssue,
		invoke: (service, input, options) => service.unarchiveIssue(input, options),
	}),
	deleteIssue: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteIssue,
		invoke: (service, input, options) => service.deleteIssue(input, options),
	}),
	addIssueLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.addIssueLabel,
		invoke: (service, input, options) => service.addIssueLabel(input, options),
	}),
	removeIssueLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.removeIssueLabel,
		invoke: (service, input, options) => service.removeIssueLabel(input, options),
	}),
	listComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listComment,
		invoke: (service, input, options) => service.listComment(input, options),
	}),
	createComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createComment,
		invoke: (service, input, options) => service.createComment(input, options),
	}),
	updateComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateComment,
		invoke: (service, input, options) => service.updateComment(input, options),
	}),
	resolveComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.resolveComment,
		invoke: (service, input, options) => service.resolveComment(input, options),
	}),
	unresolveComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.unresolveComment,
		invoke: (service, input, options) => service.unresolveComment(input, options),
	}),
	deleteComment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteComment,
		invoke: (service, input, options) => service.deleteComment(input, options),
	}),
	createAttachment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createAttachment,
		invoke: (service, input, options) => service.createAttachment(input, options),
	}),
	updateAttachment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateAttachment,
		invoke: (service, input, options) => service.updateAttachment(input, options),
	}),
	deleteAttachment: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteAttachment,
		invoke: (service, input, options) => service.deleteAttachment(input, options),
	}),
	createIssueRelation: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createIssueRelation,
		invoke: (service, input, options) => service.createIssueRelation(input, options),
	}),
	deleteIssueRelation: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteIssueRelation,
		invoke: (service, input, options) => service.deleteIssueRelation(input, options),
	}),
	executeReadGraphql: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.executeReadGraphql,
		invoke: (service, input, options) => service.executeReadGraphql(input, options),
	}),
	executeWriteGraphql: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.executeWriteGraphql,
		invoke: (service, input, options) => service.executeWriteGraphql(input, options),
	}),
	introspectSchema: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.introspectSchema,
		invoke: (service, input, options) => service.introspectSchema(input, options),
	}),
	searchIssues: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.searchIssues,
		invoke: (service, input, options) => service.searchIssues(input, options),
	}),
	listMyIssues: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listMyIssues,
		invoke: (service, input, options) => service.listMyIssues(input, options),
	}),
	getTeam: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getTeam,
		invoke: (service, input, options) => service.getTeam(input, options),
	}),
	listTeamMembers: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listTeamMembers,
		invoke: (service, input, options) => service.listTeamMembers(input, options),
	}),
	getUser: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getUser,
		invoke: (service, input, options) => service.getUser(input, options),
	}),
	getProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getProject,
		invoke: (service, input, options) => service.getProject(input, options),
	}),
	listLabels: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listLabels,
		invoke: (service, input, options) => service.listLabels(input, options),
	}),
	listWorkflowStates: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listWorkflowStates,
		invoke: (service, input, options) => service.listWorkflowStates(input, options),
	}),
	listIssueRelations: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssueRelations,
		invoke: (service, input, options) => service.listIssueRelations(input, options),
	}),
	listIssueAttachments: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssueAttachments,
		invoke: (service, input, options) => service.listIssueAttachments(input, options),
	}),
	listIssueChildren: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssueChildren,
		invoke: (service, input, options) => service.listIssueChildren(input, options),
	}),
	listDocuments: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listDocuments,
		invoke: (service, input, options) => service.listDocuments(input, options),
	}),
	searchDocuments: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.searchDocuments,
		invoke: (service, input, options) => service.searchDocuments(input, options),
	}),
	getDocument: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getDocument,
		invoke: (service, input, options) => service.getDocument(input, options),
	}),
	createDocument: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createDocument,
		invoke: (service, input, options) => service.createDocument(input, options),
	}),
	updateDocument: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateDocument,
		invoke: (service, input, options) => service.updateDocument(input, options),
	}),
	deleteDocument: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteDocument,
		invoke: (service, input, options) => service.deleteDocument(input, options),
	}),
	listInitiatives: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listInitiatives,
		invoke: (service, input, options) => service.listInitiatives(input, options),
	}),
	getInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getInitiative,
		invoke: (service, input, options) => service.getInitiative(input, options),
	}),
	createInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createInitiative,
		invoke: (service, input, options) => service.createInitiative(input, options),
	}),
	updateInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateInitiative,
		invoke: (service, input, options) => service.updateInitiative(input, options),
	}),
	archiveInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveInitiative,
		invoke: (service, input, options) => service.archiveInitiative(input, options),
	}),
	unarchiveInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.unarchiveInitiative,
		invoke: (service, input, options) => service.unarchiveInitiative(input, options),
	}),
	deleteInitiative: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteInitiative,
		invoke: (service, input, options) => service.deleteInitiative(input, options),
	}),
	addInitiativeProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.addInitiativeProject,
		invoke: (service, input, options) => service.addInitiativeProject(input, options),
	}),
	removeInitiativeProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.removeInitiativeProject,
		invoke: (service, input, options) => service.removeInitiativeProject(input, options),
	}),
	listInitiativeUpdates: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listInitiativeUpdates,
		invoke: (service, input, options) => service.listInitiativeUpdates(input, options),
	}),
	createInitiativeUpdate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createInitiativeUpdate,
		invoke: (service, input, options) => service.createInitiativeUpdate(input, options),
	}),
	listReleases: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listReleases,
		invoke: (service, input, options) => service.listReleases(input, options),
	}),
	getRelease: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getRelease,
		invoke: (service, input, options) => service.getRelease(input, options),
	}),
	createRelease: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createRelease,
		invoke: (service, input, options) => service.createRelease(input, options),
	}),
	updateRelease: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateRelease,
		invoke: (service, input, options) => service.updateRelease(input, options),
	}),
	archiveRelease: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveRelease,
		invoke: (service, input, options) => service.archiveRelease(input, options),
	}),
	listReleasePipelines: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listReleasePipelines,
		invoke: (service, input, options) => service.listReleasePipelines(input, options),
	}),
	getReleasePipeline: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getReleasePipeline,
		invoke: (service, input, options) => service.getReleasePipeline(input, options),
	}),
	getOrganization: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getOrganization,
		invoke: (service, input, options) => service.getOrganization(input, options),
	}),
	getRateLimitStatus: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getRateLimitStatus,
		invoke: (service, input, options) => service.getRateLimitStatus(input, options),
	}),
	createProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createProject,
		invoke: (service, input, options) => service.createProject(input, options),
	}),
	updateProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateProject,
		invoke: (service, input, options) => service.updateProject(input, options),
	}),
	archiveProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveProject,
		invoke: (service, input, options) => service.archiveProject(input, options),
	}),
	unarchiveProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.unarchiveProject,
		invoke: (service, input, options) => service.unarchiveProject(input, options),
	}),
	deleteProject: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteProject,
		invoke: (service, input, options) => service.deleteProject(input, options),
	}),
	searchProjects: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.searchProjects,
		invoke: (service, input, options) => service.searchProjects(input, options),
	}),
	listProjectStatuses: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listProjectStatuses,
		invoke: (service, input, options) => service.listProjectStatuses(input, options),
	}),
	listProjectLabels: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listProjectLabels,
		invoke: (service, input, options) => service.listProjectLabels(input, options),
	}),
	listProjectUpdates: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listProjectUpdates,
		invoke: (service, input, options) => service.listProjectUpdates(input, options),
	}),
	getProjectUpdate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getProjectUpdate,
		invoke: (service, input, options) => service.getProjectUpdate(input, options),
	}),
	createProjectUpdate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createProjectUpdate,
		invoke: (service, input, options) => service.createProjectUpdate(input, options),
	}),
	updateProjectUpdate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateProjectUpdate,
		invoke: (service, input, options) => service.updateProjectUpdate(input, options),
	}),
	archiveProjectUpdate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveProjectUpdate,
		invoke: (service, input, options) => service.archiveProjectUpdate(input, options),
	}),
	listMilestones: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listMilestones,
		invoke: (service, input, options) => service.listMilestones(input, options),
	}),
	getMilestone: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getMilestone,
		invoke: (service, input, options) => service.getMilestone(input, options),
	}),
	createMilestone: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createMilestone,
		invoke: (service, input, options) => service.createMilestone(input, options),
	}),
	updateMilestone: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateMilestone,
		invoke: (service, input, options) => service.updateMilestone(input, options),
	}),
	deleteMilestone: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteMilestone,
		invoke: (service, input, options) => service.deleteMilestone(input, options),
	}),
	listCycles: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listCycles,
		invoke: (service, input, options) => service.listCycles(input, options),
	}),
	getCycle: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getCycle,
		invoke: (service, input, options) => service.getCycle(input, options),
	}),
	createCycle: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createCycle,
		invoke: (service, input, options) => service.createCycle(input, options),
	}),
	updateCycle: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateCycle,
		invoke: (service, input, options) => service.updateCycle(input, options),
	}),
	archiveCycle: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveCycle,
		invoke: (service, input, options) => service.archiveCycle(input, options),
	}),
	getLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getLabel,
		invoke: (service, input, options) => service.getLabel(input, options),
	}),
	createLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createLabel,
		invoke: (service, input, options) => service.createLabel(input, options),
	}),
	updateLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateLabel,
		invoke: (service, input, options) => service.updateLabel(input, options),
	}),
	deleteLabel: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteLabel,
		invoke: (service, input, options) => service.deleteLabel(input, options),
	}),
	requestFileUpload: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.requestFileUpload,
		invoke: (service, input, options) => service.requestFileUpload(input, options),
	}),
	listNotifications: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listNotifications,
		invoke: (service, input, options) => service.listNotifications(input, options),
	}),
	getUnreadNotificationCount: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getUnreadNotificationCount,
		invoke: (service, input, options) => service.getUnreadNotificationCount(input, options),
	}),
	markNotificationRead: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.markNotificationRead,
		invoke: (service, input, options) => service.markNotificationRead(input, options),
	}),
	archiveNotification: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveNotification,
		invoke: (service, input, options) => service.archiveNotification(input, options),
	}),
	listTemplates: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listTemplates,
		invoke: (service, input, options) => service.listTemplates(input, options),
	}),
	getTemplate: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getTemplate,
		invoke: (service, input, options) => service.getTemplate(input, options),
	}),
	listCustomViews: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listCustomViews,
		invoke: (service, input, options) => service.listCustomViews(input, options),
	}),
	listWebhooks: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listWebhooks,
		invoke: (service, input, options) => service.listWebhooks(input, options),
	}),
	createWebhook: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createWebhook,
		invoke: (service, input, options) => service.createWebhook(input, options),
	}),
	updateWebhook: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateWebhook,
		invoke: (service, input, options) => service.updateWebhook(input, options),
	}),
	deleteWebhook: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteWebhook,
		invoke: (service, input, options) => service.deleteWebhook(input, options),
	}),
	listIssueHistory: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listIssueHistory,
		invoke: (service, input, options) => service.listIssueHistory(input, options),
	}),
	getIssueByBranch: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getIssueByBranch,
		invoke: (service, input, options) => service.getIssueByBranch(input, options),
	}),
	listAgentSessions: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.listAgentSessions,
		invoke: (service, input, options) => service.listAgentSessions(input, options),
	}),
	getAgentSession: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.getAgentSession,
		invoke: (service, input, options) => service.getAgentSession(input, options),
	}),
	createTeam: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createTeam,
		invoke: (service, input, options) => service.createTeam(input, options),
	}),
	updateTeam: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateTeam,
		invoke: (service, input, options) => service.updateTeam(input, options),
	}),
	deleteTeam: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.deleteTeam,
		invoke: (service, input, options) => service.deleteTeam(input, options),
	}),
	createWorkflowState: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.createWorkflowState,
		invoke: (service, input, options) => service.createWorkflowState(input, options),
	}),
	updateWorkflowState: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.updateWorkflowState,
		invoke: (service, input, options) => service.updateWorkflowState(input, options),
	}),
	archiveWorkflowState: defineContractOperation({
		capability: LinearServiceCapability,
		contract: contract.archiveWorkflowState,
		invoke: (service, input, options) => service.archiveWorkflowState(input, options),
	}),
};
