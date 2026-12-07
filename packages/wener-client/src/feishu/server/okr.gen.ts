// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord, withRecords } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuOkrApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `GET okr/v2/categories`. */
	async listOkrCategories(params: { ownerType?: 'user' | 'department'; pageSize?: number; pageToken?: string } = {}, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/categories', {}, { owner_type: params.ownerType, page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/cycles`. */
	async listOkrCycles(params: { userId: string; userIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/cycles', {}, { user_id: params.userId, user_id_type: params.userIdType ?? 'open_id', page_size: params.pageSize, page_token: params.pageToken }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/cycles/{cycle_id}/objectives`. */
	async listOkrObjectives(params: { cycleId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/cycles/{cycle_id}/objectives', { cycle_id: params.cycleId }, { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/objectives/{objective_id}`. */
	async getOkrObjective(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/objectives/{objective_id}', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return withRecord(data, 'objective');
	}

	/** `POST okr/v2/cycles/{cycle_id}/objectives`. */
	createOkrObjective(params: { cycleId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/cycles/{cycle_id}/objectives', { cycle_id: params.cycleId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
	}

	/** `PATCH okr/v2/objectives/{objective_id}`. */
	async updateOkrObjective(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'okr/v2/objectives/{objective_id}', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecord(data, 'objective');
	}

	/** `DELETE okr/v2/objectives/{objective_id}`. */
	deleteOkrObjective(params: { objectiveId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'okr/v2/objectives/{objective_id}', { objective_id: params.objectiveId }, {}, undefined, options);
	}

	/** `PUT okr/v2/cycles/{cycle_id}/objectives_position`. */
	async reorderOkrObjectives(params: { cycleId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'okr/v2/cycles/{cycle_id}/objectives_position', { cycle_id: params.cycleId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecords(data, 'items');
	}

	/** `PUT okr/v2/cycles/{cycle_id}/objectives_weight`. */
	async updateOkrObjectiveWeights(params: { cycleId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'okr/v2/cycles/{cycle_id}/objectives_weight', { cycle_id: params.cycleId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecords(data, 'items');
	}

	/** `GET okr/v2/objectives/{objective_id}/key_results`. */
	async listOkrKeyResults(params: { objectiveId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/objectives/{objective_id}/key_results', { objective_id: params.objectiveId }, { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/key_results/{key_result_id}`. */
	async getOkrKeyResult(params: { keyResultId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/key_results/{key_result_id}', { key_result_id: params.keyResultId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return withRecord(data, 'key_result');
	}

	/** `POST okr/v2/objectives/{objective_id}/key_results`. */
	createOkrKeyResult(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/objectives/{objective_id}/key_results', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
	}

	/** `PATCH okr/v2/key_results/{key_result_id}`. */
	async updateOkrKeyResult(params: { keyResultId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'okr/v2/key_results/{key_result_id}', { key_result_id: params.keyResultId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecord(data, 'key_result');
	}

	/** `DELETE okr/v2/key_results/{key_result_id}`. */
	deleteOkrKeyResult(params: { keyResultId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'okr/v2/key_results/{key_result_id}', { key_result_id: params.keyResultId }, {}, undefined, options);
	}

	/** `PUT okr/v2/objectives/{objective_id}/key_results_position`. */
	async reorderOkrKeyResults(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'okr/v2/objectives/{objective_id}/key_results_position', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecords(data, 'items');
	}

	/** `PUT okr/v2/objectives/{objective_id}/key_results_weight`. */
	async updateOkrKeyResultWeights(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'okr/v2/objectives/{objective_id}/key_results_weight', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecords(data, 'items');
	}

	/** `GET okr/v2/objectives/{objective_id}/alignments`. */
	async listOkrObjectiveAlignments(params: { objectiveId: string; alignType?: 'aligned' | 'aligning'; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/objectives/{objective_id}/alignments', { objective_id: params.objectiveId }, { align_type: params.alignType, page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/alignments/{alignment_id}`. */
	async getOkrAlignment(params: { alignmentId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/alignments/{alignment_id}', { alignment_id: params.alignmentId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return withRecord(data, 'alignment');
	}

	/** `POST okr/v2/objectives/{objective_id}/alignments`. */
	createOkrAlignment(params: { objectiveId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/objectives/{objective_id}/alignments', { objective_id: params.objectiveId }, {}, params.body, options);
	}

	/** `DELETE okr/v2/alignments/{alignment_id}`. */
	deleteOkrAlignment(params: { alignmentId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'okr/v2/alignments/{alignment_id}', { alignment_id: params.alignmentId }, {}, undefined, options);
	}

	/** `GET okr/v2/objectives/{objective_id}/indicators`. */
	listOkrObjectiveIndicators(params: { objectiveId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'okr/v2/objectives/{objective_id}/indicators', { objective_id: params.objectiveId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
	}

	/** `GET okr/v2/key_results/{key_result_id}/indicators`. */
	listOkrKeyResultIndicators(params: { keyResultId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'okr/v2/key_results/{key_result_id}/indicators', { key_result_id: params.keyResultId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
	}

	/** `PATCH okr/v2/indicators/{indicator_id}`. */
	async updateOkrIndicator(params: { indicatorId: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'okr/v2/indicators/{indicator_id}', { indicator_id: params.indicatorId }, { user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, params.body, options);
		return withRecord(data, 'indicator');
	}

	/** `GET okr/v2/objectives/{objective_id}/progresses`. */
	async listOkrObjectiveProgresses(params: { objectiveId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/objectives/{objective_id}/progresses', { objective_id: params.objectiveId }, { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/key_results/{key_result_id}/progresses`. */
	async listOkrKeyResultProgresses(params: { keyResultId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType; departmentIdType?: 'department_id' | 'open_department_id' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/key_results/{key_result_id}/progresses', { key_result_id: params.keyResultId }, { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id', department_id_type: params.departmentIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v1/progress_records/{progress_id}`. */
	getOkrProgress(params: { progressId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'okr/v1/progress_records/{progress_id}', { progress_id: params.progressId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `POST okr/v1/progress_records`. */
	createOkrProgress(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v1/progress_records', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `PUT okr/v1/progress_records/{progress_id}`. */
	updateOkrProgress(params: { progressId: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'okr/v1/progress_records/{progress_id}', { progress_id: params.progressId }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `DELETE okr/v1/progress_records/{progress_id}`. */
	deleteOkrProgress(params: { progressId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'okr/v1/progress_records/{progress_id}', { progress_id: params.progressId }, {}, undefined, options);
	}

	/** `GET okr/v2/comments`. */
	async listOkrComments(params: { targetType: string; targetId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/comments', {}, { target_type: params.targetType, target_id: params.targetId, page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `GET okr/v2/comments/{comment_id}`. */
	async getOkrComment(params: { commentId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'okr/v2/comments/{comment_id}', { comment_id: params.commentId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
		return withRecord(data, 'comment');
	}

	/** `POST okr/v2/comments`. */
	createOkrComment(params: { userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/comments', {}, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
	}

	/** `PATCH okr/v2/comments/{comment_id}`. */
	async updateOkrComment(params: { commentId: string; userIdType?: FeishuUserIdType; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PATCH', 'okr/v2/comments/{comment_id}', { comment_id: params.commentId }, { user_id_type: params.userIdType ?? 'open_id' }, params.body, options);
		return withRecord(data, 'comment');
	}

	/** `POST okr/v2/comments/{comment_id}/solve`. */
	solveOkrComment(params: { commentId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/comments/{comment_id}/solve', { comment_id: params.commentId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `POST okr/v2/comments/{comment_id}/reopen`. */
	reopenOkrComment(params: { commentId: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'okr/v2/comments/{comment_id}/reopen', { comment_id: params.commentId }, { user_id_type: params.userIdType ?? 'open_id' }, undefined, options);
	}

	/** `DELETE okr/v2/comments/{comment_id}`. */
	deleteOkrComment(params: { commentId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'okr/v2/comments/{comment_id}', { comment_id: params.commentId }, {}, undefined, options);
	}
}
