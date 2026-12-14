// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/approval.gen';
import { feishu, highRisk, read, write } from './meta';

const user = ['user'] as const;

export const FeishuApprovalContract = {
	searchApprovalDefinitions: feishu
		.input(s.FeishuSearchApprovalDefinitionsInputSchema)
		.output(previewable(s.FeishuApprovalDefinitionSearchOutputSchema))
		.meta(write(user, 'Search launchable approval definitions for the current user.', { catalog: 'approval.approvals.search' })),
	getApprovalDefinition: feishu
		.input(s.FeishuGetApprovalDefinitionInputSchema)
		.output(s.FeishuApprovalDefinitionOutputSchema)
		.meta(read(user, 'Get approval definition details and form schema by approval code.', { catalog: 'approval.approvals.get' })),
	getApprovalInstance: feishu
		.input(s.FeishuGetApprovalInstanceInputSchema)
		.output(s.FeishuApprovalInstanceOutputSchema)
		.meta(read(user, 'Get approval instance details by instance code.', { catalog: 'approval.instances.get' })),
	listInitiatedApprovalInstances: feishu
		.input(s.FeishuListInitiatedApprovalInstancesInputSchema)
		.output(s.FeishuApprovalInstancePageOutputSchema)
		.meta(read(user, 'List approval instances initiated by the current user.', { catalog: 'approval.instances.initiated' })),
	createApprovalInstance: feishu
		.input(s.FeishuCreateApprovalInstanceInputSchema)
		.output(previewable(s.FeishuApprovalCreateInstanceOutputSchema))
		.meta(highRisk(user, 'Initiate a new approval instance as the current user.', { catalog: 'approval.instances.create' })),
	cancelApprovalInstance: feishu
		.input(s.FeishuCancelApprovalInstanceInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Recall (cancel) an approval instance initiated by the current user.', { catalog: 'approval.instances.cancel' })),
	ccApprovalInstance: feishu
		.input(s.FeishuCcApprovalInstanceInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Add CC recipients to an approval instance.', { catalog: 'approval.instances.cc' })),
	queryApprovalTasks: feishu
		.input(s.FeishuQueryApprovalTasksInputSchema)
		.output(s.FeishuApprovalTaskPageOutputSchema)
		.meta(read(user, 'Query approval tasks for the current user by topic.', { catalog: 'approval.tasks.query' })),
	approveApprovalTask: feishu
		.input(s.FeishuApproveApprovalTaskInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Approve an approval task.', { catalog: 'approval.tasks.approve' })),
	rejectApprovalTask: feishu
		.input(s.FeishuRejectApprovalTaskInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Reject an approval task.', { catalog: 'approval.tasks.reject' })),
	transferApprovalTask: feishu
		.input(s.FeishuTransferApprovalTaskInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Transfer (forward) an approval task to another user.', { catalog: 'approval.tasks.transfer' })),
	remindApprovalTasks: feishu
		.input(s.FeishuRemindApprovalTasksInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Send a reminder for pending approval tasks on an instance.', { catalog: 'approval.tasks.remind' })),
	addSignApprovalTask: feishu
		.input(s.FeishuAddSignApprovalTaskInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Add signers (before/after/parallel) to an approval task.', { catalog: 'approval.tasks.add_sign' })),
	rollbackApprovalTask: feishu
		.input(s.FeishuRollbackApprovalTaskInputSchema)
		.output(previewable(s.FeishuApprovalEmptyOutputSchema))
		.meta(highRisk(user, 'Roll back an approval task to earlier node(s).', { catalog: 'approval.tasks.rollback' })),
};
