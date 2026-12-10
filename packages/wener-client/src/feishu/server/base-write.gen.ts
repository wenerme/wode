// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType } from './types';

export class FeishuBaseWriteApi extends FeishuApiBase {
	#json(
		method: string,
		template: string,
		params: Record<string, string>,
		query: Record<string, string | number | boolean | undefined>,
		json: unknown,
		options: FeishuCallOptions,
		idempotent?: boolean,
	) {
		return this.transport.json(
			{
				method,
				...feishuRoute(template, params),
				...(idempotent ? { idempotent: true } : {}),
				query,
				...(json === undefined ? {} : { json }),
			},
			options,
		);
	}

	/** `POST bitable/v1/apps`. */
	async createBaseApp(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'bitable/v1/apps', {}, {}, params.body, options);
		return withRecord(data, 'app');
	}

	/** `POST bitable/v1/apps/{app_token}/copy`. */
	async copyBaseApp(params: { appToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'bitable/v1/apps/{app_token}/copy', { app_token: params.appToken }, {}, params.body, options);
		return withRecord(data, 'app');
	}

	/** `PUT bitable/v1/apps/{app_token}`. */
	async updateBaseApp(params: { appToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'bitable/v1/apps/{app_token}', { app_token: params.appToken }, {}, params.body, options);
		return withRecord(data, 'app');
	}

	/** `POST bitable/v1/apps/{app_token}/tables`. */
	createBaseTable(params: { appToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'bitable/v1/apps/{app_token}/tables', { app_token: params.appToken }, {}, params.body, options);
	}

	/** `PATCH bitable/v1/apps/{app_token}/tables/{table_id}`. */
	renameBaseTable(params: { appToken: string; tableId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PATCH', 'bitable/v1/apps/{app_token}/tables/{table_id}', { app_token: params.appToken, table_id: params.tableId }, {}, params.body, options);
	}

	/** `DELETE bitable/v1/apps/{app_token}/tables/{table_id}`. */
	deleteBaseTable(params: { appToken: string; tableId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'bitable/v1/apps/{app_token}/tables/{table_id}', { app_token: params.appToken, table_id: params.tableId }, {}, undefined, options);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/fields`. */
	async createBaseField(params: { appToken: string; tableId: string; clientToken?: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/fields', { app_token: params.appToken, table_id: params.tableId }, { client_token: params.clientToken }, params.body, options);
		return withRecord(data, 'field');
	}

	/** `PUT bitable/v1/apps/{app_token}/tables/{table_id}/fields/{field_id}`. */
	async updateBaseField(params: { appToken: string; tableId: string; fieldId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'bitable/v1/apps/{app_token}/tables/{table_id}/fields/{field_id}', { app_token: params.appToken, table_id: params.tableId, field_id: params.fieldId }, {}, params.body, options);
		return withRecord(data, 'field');
	}

	/** `DELETE bitable/v1/apps/{app_token}/tables/{table_id}/fields/{field_id}`. */
	deleteBaseField(params: { appToken: string; tableId: string; fieldId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'bitable/v1/apps/{app_token}/tables/{table_id}/fields/{field_id}', { app_token: params.appToken, table_id: params.tableId, field_id: params.fieldId }, {}, undefined, options);
	}

	/** `GET bitable/v1/apps/{app_token}/tables/{table_id}/views`. */
	async listBaseViews(params: { appToken: string; tableId: string; pageSize?: number; pageToken?: string; userIdType?: FeishuUserIdType }, options: FeishuCallOptions = {}) {
		const data = await this.#json('GET', 'bitable/v1/apps/{app_token}/tables/{table_id}/views', { app_token: params.appToken, table_id: params.tableId }, { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType }, undefined, options);
		return recordPage(data, 'items');
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/views`. */
	async createBaseView(params: { appToken: string; tableId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/views', { app_token: params.appToken, table_id: params.tableId }, {}, params.body, options);
		return withRecord(data, 'view');
	}

	/** `DELETE bitable/v1/apps/{app_token}/tables/{table_id}/views/{view_id}`. */
	deleteBaseView(params: { appToken: string; tableId: string; viewId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'bitable/v1/apps/{app_token}/tables/{table_id}/views/{view_id}', { app_token: params.appToken, table_id: params.tableId, view_id: params.viewId }, {}, undefined, options);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_get`. */
	batchGetBaseRecords(params: { appToken: string; tableId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_get', { app_token: params.appToken, table_id: params.tableId }, {}, params.body, options, true);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/records`. */
	async createBaseRecord(params: { appToken: string; tableId: string; userIdType?: FeishuUserIdType; clientToken?: string; ignoreConsistencyCheck?: boolean; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/records', { app_token: params.appToken, table_id: params.tableId }, { user_id_type: params.userIdType, client_token: params.clientToken, ignore_consistency_check: params.ignoreConsistencyCheck }, params.body, options);
		return withRecord(data, 'record');
	}

	/** `PUT bitable/v1/apps/{app_token}/tables/{table_id}/records/{record_id}`. */
	async updateBaseRecord(params: { appToken: string; tableId: string; recordId: string; userIdType?: FeishuUserIdType; ignoreConsistencyCheck?: boolean; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('PUT', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/{record_id}', { app_token: params.appToken, table_id: params.tableId, record_id: params.recordId }, { user_id_type: params.userIdType, ignore_consistency_check: params.ignoreConsistencyCheck }, params.body, options);
		return withRecord(data, 'record');
	}

	/** `DELETE bitable/v1/apps/{app_token}/tables/{table_id}/records/{record_id}`. */
	deleteBaseRecord(params: { appToken: string; tableId: string; recordId: string }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/{record_id}', { app_token: params.appToken, table_id: params.tableId, record_id: params.recordId }, {}, undefined, options);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_create`. */
	batchCreateBaseRecords(params: { appToken: string; tableId: string; userIdType?: FeishuUserIdType; clientToken?: string; ignoreConsistencyCheck?: boolean; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_create', { app_token: params.appToken, table_id: params.tableId }, { user_id_type: params.userIdType, client_token: params.clientToken, ignore_consistency_check: params.ignoreConsistencyCheck }, params.body, options);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_update`. */
	batchUpdateBaseRecords(params: { appToken: string; tableId: string; userIdType?: FeishuUserIdType; ignoreConsistencyCheck?: boolean; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_update', { app_token: params.appToken, table_id: params.tableId }, { user_id_type: params.userIdType, ignore_consistency_check: params.ignoreConsistencyCheck }, params.body, options);
	}

	/** `POST bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_delete`. */
	batchDeleteBaseRecords(params: { appToken: string; tableId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'bitable/v1/apps/{app_token}/tables/{table_id}/records/batch_delete', { app_token: params.appToken, table_id: params.tableId }, {}, params.body, options);
	}
}
