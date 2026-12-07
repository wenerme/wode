// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuApprovalHandlers: FeishuHandlers<'searchApprovalDefinitions' | 'getApprovalDefinition' | 'getApprovalInstance' | 'listInitiatedApprovalInstances' | 'createApprovalInstance' | 'cancelApprovalInstance' | 'ccApprovalInstance' | 'queryApprovalTasks' | 'approveApprovalTask' | 'rejectApprovalTask' | 'transferApprovalTask' | 'remindApprovalTasks' | 'addSignApprovalTask' | 'rollbackApprovalTask'> = {
	searchApprovalDefinitions(client, input, { call }) {
		const body = {
			...(input.keyword === undefined ? {} : { keyword: input.keyword }),
			...(input.locale === undefined ? {} : { locale: input.locale }),
			...(input.pageSize === undefined ? {} : { page_size: input.pageSize }),
			...(input.pageToken === undefined ? {} : { page_token: input.pageToken }),
		};
		return client.approval.searchApprovalDefinitions({ body }, call);
	},
	getApprovalDefinition: (client, input, { call }) => client.approval.getApprovalDefinition({ approvalCode: input.approvalCode, locale: input.locale }, call),
	getApprovalInstance: (client, input, { call }) => client.approval.getApprovalInstance({ instanceCode: input.instanceCode, locale: input.locale, userIdType: input.userIdType }, call),
	listInitiatedApprovalInstances: (client, input, { call }) => client.approval.listInitiatedApprovalInstances({ pageSize: input.pageSize, pageToken: input.pageToken, locale: input.locale, definitionCode: input.definitionCode, startTimestamp: input.startTimestamp, endTimestamp: input.endTimestamp, keyword: input.keyword, userIdType: input.userIdType }, call),
	createApprovalInstance(client, input, { call }) {
		const body = {
			...(input.approvalCode === undefined ? {} : { approval_code: input.approvalCode }),
			...(input.form === undefined ? {} : { form: input.form }),
			...(input.nodeApproverList === undefined ? {} : { node_approver_list: feishuSpecTransforms.parseJson(input.nodeApproverList) }),
			...(input.nodeCcList === undefined ? {} : { node_cc_list: feishuSpecTransforms.parseJson(input.nodeCcList) }),
			...(input.uuid === undefined ? {} : { uuid: input.uuid }),
		};
		return client.approval.createApprovalInstance({ body }, call);
	},
	cancelApprovalInstance(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
		};
		return client.approval.cancelApprovalInstance({ body }, call);
	},
	ccApprovalInstance(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.ccUserIds === undefined ? {} : { cc_user_ids: input.ccUserIds }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.ccApprovalInstance({ userIdType: input.userIdType, body }, call);
	},
	queryApprovalTasks: (client, input, { call }) => client.approval.queryApprovalTasks({ topic: input.topic, pageSize: input.pageSize, pageToken: input.pageToken, locale: input.locale, definitionCode: input.definitionCode, startTimestamp: input.startTimestamp, endTimestamp: input.endTimestamp, keyword: input.keyword, userIdType: input.userIdType }, call),
	approveApprovalTask(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskId === undefined ? {} : { task_id: input.taskId }),
			...(input.form === undefined ? {} : { form: input.form }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.approveApprovalTask({ body }, call);
	},
	rejectApprovalTask(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskId === undefined ? {} : { task_id: input.taskId }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.rejectApprovalTask({ body }, call);
	},
	transferApprovalTask(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskId === undefined ? {} : { task_id: input.taskId }),
			...(input.transferUserId === undefined ? {} : { transfer_user_id: input.transferUserId }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.transferApprovalTask({ userIdType: input.userIdType, body }, call);
	},
	remindApprovalTasks(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskIds === undefined ? {} : { task_ids: input.taskIds }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.remindApprovalTasks({ body }, call);
	},
	addSignApprovalTask(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskId === undefined ? {} : { task_id: input.taskId }),
			...(input.addSignUserIds === undefined ? {} : { add_sign_user_ids: input.addSignUserIds }),
			...(input.addSignType === undefined ? {} : { add_sign_type: feishuSpecTransforms.parseInteger(input.addSignType) }),
			...(input.approvalMethod === undefined ? {} : { approval_method: input.approvalMethod }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.addSignApprovalTask({ userIdType: input.userIdType, body }, call);
	},
	rollbackApprovalTask(client, input, { call }) {
		const body = {
			...(input.instanceCode === undefined ? {} : { instance_code: input.instanceCode }),
			...(input.taskId === undefined ? {} : { task_id: input.taskId }),
			...(input.nodeIds === undefined ? {} : { node_ids: input.nodeIds }),
			...(input.comment === undefined ? {} : { comment: input.comment }),
		};
		return client.approval.rollbackApprovalTask({ body }, call);
	},
};
