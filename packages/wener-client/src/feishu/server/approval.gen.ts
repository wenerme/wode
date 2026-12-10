// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage } from './response';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuApprovalApi extends FeishuApiBase {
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

	/** `POST approval/v4/approvals/search_launchable`. */
	async searchApprovalDefinitions(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'approval/v4/approvals/search_launchable', {}, {}, params.body, options);
		return recordPage(data, 'approvals');
	}

	/** `GET approval/v4/approvals/{approval_code}/detail`. */
	getApprovalDefinition(params: { approvalCode: string; locale?: 'zh-CN' | 'en-US' | 'ja-JP' | 'zh-HK' | 'zh-TW' | 'de-DE' | 'es-ES' | 'fr-FR' | 'id-ID' | 'it-IT' | 'ko-KR' | 'pt-BR' | 'th-TH' | 'vi-VN' | 'ms-MY' | 'ru-RU' }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'approval/v4/approvals/{approval_code}/detail', { approval_code: params.approvalCode }, { locale: params.locale }, undefined, options);
	}

	/** `GET approval/v4/instances/detail`. */
	getApprovalInstance(params: { instanceCode: string; locale?: 'zh-CN' | 'en-US' | 'ja-JP' | 'zh-HK' | 'zh-TW' | 'de-DE' | 'es-ES' | 'fr-FR' | 'id-ID' | 'it-IT' | 'ko-KR' | 'pt-BR' | 'th-TH' | 'vi-VN' | 'ms-MY' | 'ru-RU'; userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key' }, options: FeishuCallOptions = {}) {
		return this.#json('GET', 'approval/v4/instances/detail', {}, { instance_code: params.instanceCode, locale: params.locale, user_id_type: params.userIdType }, undefined, options);
	}

	/** `GET approval/v4/instances/initiated`. */
	async listInitiatedApprovalInstances(params: { pageSize?: number; pageToken?: string; locale?: 'zh-CN' | 'en-US' | 'ja-JP'; definitionCode?: string; startTimestamp?: string; endTimestamp?: string; keyword?: string; userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key' } = {}, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'approval/v4/instances/initiated', {}, { page_size: params.pageSize, page_token: params.pageToken, locale: params.locale, definition_code: params.definitionCode, start_timestamp: params.startTimestamp, end_timestamp: params.endTimestamp, keyword: params.keyword, user_id_type: params.userIdType }, undefined, options);
		return recordPage(data, 'instances');
	}

	/** `POST approval/v4/instances/initiate`. */
	createApprovalInstance(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/instances/initiate', {}, {}, params.body, options);
	}

	/** `POST approval/v4/instances/recall`. */
	cancelApprovalInstance(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/instances/recall', {}, {}, params.body, options);
	}

	/** `POST approval/v4/instances/add_cc`. */
	ccApprovalInstance(params: { userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/instances/add_cc', {}, { user_id_type: params.userIdType }, params.body, options);
	}

	/** `GET approval/v4/tasks`. */
	async queryApprovalTasks(params: { topic: string; pageSize?: number; pageToken?: string; locale?: 'zh-CN' | 'en-US' | 'ja-JP'; definitionCode?: string; startTimestamp?: string; endTimestamp?: string; keyword?: string; userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key' }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'approval/v4/tasks', {}, { topic: params.topic, page_size: params.pageSize, page_token: params.pageToken, locale: params.locale, definition_code: params.definitionCode, start_timestamp: params.startTimestamp, end_timestamp: params.endTimestamp, keyword: params.keyword, user_id_type: params.userIdType }, undefined, options);
		return recordPage(data, 'tasks');
	}

	/** `POST approval/v4/tasks/pass`. */
	approveApprovalTask(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/tasks/pass', {}, {}, params.body, options);
	}

	/** `POST approval/v4/tasks/refuse`. */
	rejectApprovalTask(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/tasks/refuse', {}, {}, params.body, options);
	}

	/** `POST approval/v4/tasks/forward`. */
	transferApprovalTask(params: { userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/tasks/forward', {}, { user_id_type: params.userIdType }, params.body, options);
	}

	/** `POST approval/v4/instances/remind`. */
	remindApprovalTasks(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/instances/remind', {}, {}, params.body, options);
	}

	/** `POST approval/v4/tasks/add_sign`. */
	addSignApprovalTask(params: { userIdType?: 'open_id' | 'union_id' | 'user_id' | 'user_key'; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/tasks/add_sign', {}, { user_id_type: params.userIdType }, params.body, options);
	}

	/** `POST approval/v4/tasks/rollback`. */
	rollbackApprovalTask(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'approval/v4/tasks/rollback', {}, {}, params.body, options);
	}
}
