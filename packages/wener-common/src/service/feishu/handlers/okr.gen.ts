// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuOkrHandlers: FeishuHandlers<'listOkrCategories' | 'listOkrCycles' | 'listOkrObjectives' | 'getOkrObjective' | 'createOkrObjective' | 'updateOkrObjective' | 'deleteOkrObjective' | 'reorderOkrObjectives' | 'updateOkrObjectiveWeights' | 'listOkrKeyResults' | 'getOkrKeyResult' | 'createOkrKeyResult' | 'updateOkrKeyResult' | 'deleteOkrKeyResult' | 'reorderOkrKeyResults' | 'updateOkrKeyResultWeights' | 'listOkrObjectiveAlignments' | 'getOkrAlignment' | 'createOkrAlignment' | 'deleteOkrAlignment' | 'listOkrObjectiveIndicators' | 'listOkrKeyResultIndicators' | 'updateOkrIndicator' | 'listOkrObjectiveProgresses' | 'listOkrKeyResultProgresses' | 'getOkrProgress' | 'createOkrProgress' | 'updateOkrProgress' | 'deleteOkrProgress' | 'listOkrComments' | 'getOkrComment' | 'createOkrComment' | 'updateOkrComment' | 'solveOkrComment' | 'reopenOkrComment' | 'deleteOkrComment'> = {
	listOkrCategories: (client, input, { call }) => client.okr.listOkrCategories({ ownerType: input.ownerType, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	listOkrCycles: (client, input, { call }) => client.okr.listOkrCycles({ userId: input.userId, userIdType: input.userIdType, pageSize: input.pageSize, pageToken: input.pageToken }, call),
	listOkrObjectives: (client, input, { call }) => client.okr.listOkrObjectives({ cycleId: input.cycleId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	getOkrObjective: (client, input, { call }) => client.okr.getOkrObjective({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	createOkrObjective(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
			...(input.notes === undefined ? {} : { notes: feishuSpecTransforms.okrContentBlock(input.notes) }),
			...(input.deadline === undefined ? {} : { deadline: feishuSpecTransforms.epochMs(input.deadline) }),
			...(input.weight === undefined ? {} : { weight: feishuSpecTransforms.parseNumber(input.weight) }),
			...(input.categoryId === undefined ? {} : { category_id: input.categoryId }),
			...(input.score === undefined ? {} : { score: feishuSpecTransforms.parseNumber(input.score) }),
		};
		return client.okr.createOkrObjective({ cycleId: input.cycleId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	updateOkrObjective(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
			...(input.notes === undefined ? {} : { notes: feishuSpecTransforms.okrContentBlock(input.notes) }),
			...(input.deadline === undefined ? {} : { deadline: feishuSpecTransforms.epochMs(input.deadline) }),
			...(input.categoryId === undefined ? {} : { category_id: input.categoryId }),
			...(input.score === undefined ? {} : { score: feishuSpecTransforms.parseNumber(input.score) }),
		};
		return client.okr.updateOkrObjective({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	deleteOkrObjective: (client, input, { call }) => client.okr.deleteOkrObjective({ objectiveId: input.objectiveId }, call),
	reorderOkrObjectives(client, input, { call }) {
		const body = {
			...(input.objectiveIds === undefined ? {} : { objective_ids: input.objectiveIds }),
		};
		return client.okr.reorderOkrObjectives({ cycleId: input.cycleId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	updateOkrObjectiveWeights(client, input, { call }) {
		const body = {
			...(input.weights === undefined ? {} : { objective_weights: feishuSpecTransforms.parseJson(input.weights) }),
		};
		return client.okr.updateOkrObjectiveWeights({ cycleId: input.cycleId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	listOkrKeyResults: (client, input, { call }) => client.okr.listOkrKeyResults({ objectiveId: input.objectiveId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	getOkrKeyResult: (client, input, { call }) => client.okr.getOkrKeyResult({ keyResultId: input.keyResultId, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	createOkrKeyResult(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
			...(input.deadline === undefined ? {} : { deadline: feishuSpecTransforms.epochMs(input.deadline) }),
			...(input.score === undefined ? {} : { score: feishuSpecTransforms.parseNumber(input.score) }),
		};
		return client.okr.createOkrKeyResult({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	updateOkrKeyResult(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
			...(input.deadline === undefined ? {} : { deadline: feishuSpecTransforms.epochMs(input.deadline) }),
			...(input.score === undefined ? {} : { score: feishuSpecTransforms.parseNumber(input.score) }),
		};
		return client.okr.updateOkrKeyResult({ keyResultId: input.keyResultId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	deleteOkrKeyResult: (client, input, { call }) => client.okr.deleteOkrKeyResult({ keyResultId: input.keyResultId }, call),
	reorderOkrKeyResults(client, input, { call }) {
		const body = {
			...(input.keyResultIds === undefined ? {} : { key_result_ids: input.keyResultIds }),
		};
		return client.okr.reorderOkrKeyResults({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	updateOkrKeyResultWeights(client, input, { call }) {
		const body = {
			...(input.weights === undefined ? {} : { key_result_weights: feishuSpecTransforms.parseJson(input.weights) }),
		};
		return client.okr.updateOkrKeyResultWeights({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	listOkrObjectiveAlignments: (client, input, { call }) => client.okr.listOkrObjectiveAlignments({ objectiveId: input.objectiveId, alignType: input.alignType, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	getOkrAlignment: (client, input, { call }) => client.okr.getOkrAlignment({ alignmentId: input.alignmentId, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	createOkrAlignment(client, input, { call }) {
		const body = {
			to_entity_type: 2,
			...(input.toObjectiveId === undefined ? {} : { to_entity_id: input.toObjectiveId }),
		};
		return client.okr.createOkrAlignment({ objectiveId: input.objectiveId, body }, call);
	},
	deleteOkrAlignment: (client, input, { call }) => client.okr.deleteOkrAlignment({ alignmentId: input.alignmentId }, call),
	listOkrObjectiveIndicators: (client, input, { call }) => client.okr.listOkrObjectiveIndicators({ objectiveId: input.objectiveId, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	listOkrKeyResultIndicators: (client, input, { call }) => client.okr.listOkrKeyResultIndicators({ keyResultId: input.keyResultId, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	updateOkrIndicator(client, input, { call }) {
		const body = {
			...(input.currentValueCalculateType === undefined ? {} : { current_value_calculate_type: input.currentValueCalculateType }),
			...(input.statusCalculateType === undefined ? {} : { status_calculate_type: input.statusCalculateType }),
			...(input.startValue === undefined ? {} : { start_value: feishuSpecTransforms.parseNumber(input.startValue) }),
			...(input.targetValue === undefined ? {} : { target_value: feishuSpecTransforms.parseNumber(input.targetValue) }),
			...(input.currentValue === undefined ? {} : { current_value: feishuSpecTransforms.parseNumber(input.currentValue) }),
			...(input.unit === undefined ? {} : { unit: input.unit }),
			...(input.indicatorStatus === undefined ? {} : { indicator_status: input.indicatorStatus }),
		};
		return client.okr.updateOkrIndicator({ indicatorId: input.indicatorId, userIdType: input.userIdType, departmentIdType: input.departmentIdType, body }, call);
	},
	listOkrObjectiveProgresses: (client, input, { call }) => client.okr.listOkrObjectiveProgresses({ objectiveId: input.objectiveId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	listOkrKeyResultProgresses: (client, input, { call }) => client.okr.listOkrKeyResultProgresses({ keyResultId: input.keyResultId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType, departmentIdType: input.departmentIdType }, call),
	getOkrProgress: (client, input, { call }) => client.okr.getOkrProgress({ progressId: input.progressId, userIdType: input.userIdType }, call),
	createOkrProgress(client, input, { call }) {
		const _val0 = (input.progressPercent !== undefined || input.progressStatus !== undefined) ? feishuSpecTransforms.okrProgressRate({ progressPercent: input.progressPercent, progressStatus: input.progressStatus }) : undefined;
		const body = {
			...(input.targetId === undefined ? {} : { target_id: input.targetId }),
			...(input.targetType === undefined ? {} : { target_type: feishuSpecTransforms.okrTargetTypeCode(input.targetType) }),
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrProgressV1Content(input.content) }),
			source_title: input.sourceTitle ?? 'created by woctl',
			...(input.sourceUrl === undefined ? {} : { source_url: input.sourceUrl }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { progress_rate: _val0 } : {}),
		};
		return client.okr.createOkrProgress({ userIdType: input.userIdType, body }, call);
	},
	updateOkrProgress(client, input, { call }) {
		const _val0 = (input.progressPercent !== undefined || input.progressStatus !== undefined) ? feishuSpecTransforms.okrProgressRate({ progressPercent: input.progressPercent, progressStatus: input.progressStatus }) : undefined;
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrProgressV1Content(input.content) }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { progress_rate: _val0 } : {}),
		};
		return client.okr.updateOkrProgress({ progressId: input.progressId, userIdType: input.userIdType, body }, call);
	},
	deleteOkrProgress: (client, input, { call }) => client.okr.deleteOkrProgress({ progressId: input.progressId }, call),
	listOkrComments: (client, input, { call }) => client.okr.listOkrComments({ targetType: input.targetType, targetId: input.targetId, pageSize: input.pageSize, pageToken: input.pageToken, userIdType: input.userIdType }, call),
	getOkrComment: (client, input, { call }) => client.okr.getOkrComment({ commentId: input.commentId, userIdType: input.userIdType }, call),
	createOkrComment(client, input, { call }) {
		const _obj0 = {
			...(input.targetType === undefined ? {} : { target_type: input.targetType }),
			...(input.targetId === undefined ? {} : { target_id: input.targetId }),
		};
		const body = {
			target: _obj0,
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
			...(input.selectedText === undefined ? {} : { selected_text: input.selectedText }),
			...(input.refCommentId === undefined ? {} : { ref_comment_id: input.refCommentId }),
		};
		return client.okr.createOkrComment({ userIdType: input.userIdType, body }, call);
	},
	updateOkrComment(client, input, { call }) {
		const body = {
			...(input.content === undefined ? {} : { content: feishuSpecTransforms.okrContentBlock(input.content) }),
		};
		return client.okr.updateOkrComment({ commentId: input.commentId, userIdType: input.userIdType, body }, call);
	},
	solveOkrComment: (client, input, { call }) => client.okr.solveOkrComment({ commentId: input.commentId, userIdType: input.userIdType }, call),
	reopenOkrComment: (client, input, { call }) => client.okr.reopenOkrComment({ commentId: input.commentId, userIdType: input.userIdType }, call),
	deleteOkrComment: (client, input, { call }) => client.okr.deleteOkrComment({ commentId: input.commentId }, call),
};
