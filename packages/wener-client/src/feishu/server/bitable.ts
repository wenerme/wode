import { FeishuApiBase } from './core';
import { invalidResponse } from './errors';
import { feishuRoute } from './path';
import { recordPage, withRecord } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType, isRecord } from './types';

/**
 * Base (bitable) reads over the public `bitable/v1` API. The generated OpenAPI catalog (lark-cli
 * `internal/registry/catalog`) lists no Base service, and lark-cli's own `base +…` shortcuts call the newer `base/v3`
 * API with offset paging; v1 is the documented API with `page_token` paging, which the shared page follower handles.
 */

/** Documented `page_size` maxima: tables and fields 100, a record search 500. */
export const FEISHU_BITABLE_TABLES_PAGE_MAX = 100;
export const FEISHU_BITABLE_FIELDS_PAGE_MAX = 100;
export const FEISHU_BITABLE_RECORDS_PAGE_MAX = 500;

/** Filter operators of a record search (`like` and `in` are listed upstream as not yet supported). */
export type FeishuBitableFilterOperator =
	| 'is'
	| 'isNot'
	| 'contains'
	| 'doesNotContain'
	| 'isEmpty'
	| 'isNotEmpty'
	| 'isGreater'
	| 'isGreaterEqual'
	| 'isLess'
	| 'isLessEqual'
	| 'like'
	| 'in';
export interface FeishuBitableCondition {
	field_name: string;
	operator: FeishuBitableFilterOperator;
	value?: readonly string[];
}
export interface FeishuBitableConditionGroup {
	conjunction: 'and' | 'or';
	conditions?: readonly FeishuBitableCondition[];
}
/** A record search filter as Feishu takes it: conditions joined by `conjunction`, with one level of `children`. */
export interface FeishuBitableFilter extends FeishuBitableConditionGroup {
	children?: readonly FeishuBitableConditionGroup[];
}
export interface FeishuBitableSort {
	field_name: string;
	desc?: boolean;
}

/** A record as a search returns it: its `record_id` and the `fields` it carries, keyed by field name. */
export type FeishuBitableRecord = FeishuRecord & { record_id: string; fields?: FeishuRecord };

/** Base apps, tables, fields and records, read only (`client.bitable`). */
export class FeishuBitableApi extends FeishuApiBase {
	/** `GET bitable/v1/apps/{app_token}`: the app's metadata (`app`: name, revision, time zone …). */
	async getApp(
		params: { appToken: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { app: FeishuRecord }> {
		const data = await this.transport.json(
			{ method: 'GET', ...feishuRoute('bitable/v1/apps/{app_token}', { app_token: params.appToken }) },
			options,
		);
		return withRecord(data, 'app');
	}

	/** `GET bitable/v1/apps/{app_token}/tables`: one page of the app's tables (`items`, `has_more`, `page_token`). */
	async listTables(
		params: { appToken: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	) {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('bitable/v1/apps/{app_token}/tables', { app_token: params.appToken }),
				query: { page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `GET bitable/v1/apps/{app_token}/tables/{table_id}/fields`: one page of a table's fields (`items` with
	 * `field_id`, `field_name`, `type`, `ui_type` …), only those of `viewId` when given.
	 */
	async listFields(
		params: { appToken: string; tableId: string; viewId?: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	) {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('bitable/v1/apps/{app_token}/tables/{table_id}/fields', {
					app_token: params.appToken,
					table_id: params.tableId,
				}),
				query: { view_id: params.viewId, page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `POST bitable/v1/apps/{app_token}/tables/{table_id}/records/search`: one page of records (`items`, `has_more`,
	 * `page_token`, `total`), a read despite the POST, so it is replayed once after a token-invalid answer as a GET is.
	 * Feishu ignores `viewId` when a filter or sort is given. Every item must name its `record_id`, and its `fields`
	 * (when present) must be an object.
	 */
	async searchRecords(
		params: {
			appToken: string;
			tableId: string;
			viewId?: string;
			fieldNames?: readonly string[];
			filter?: FeishuBitableFilter;
			sort?: readonly FeishuBitableSort[];
			automaticFields?: boolean;
			userIdType?: FeishuUserIdType;
			pageSize?: number;
			pageToken?: string;
		},
		options: FeishuCallOptions = {},
	) {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('bitable/v1/apps/{app_token}/tables/{table_id}/records/search', {
					app_token: params.appToken,
					table_id: params.tableId,
				}),
				idempotent: true,
				query: { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType },
				json: {
					view_id: params.viewId,
					field_names: params.fieldNames,
					filter: params.filter,
					sort: params.sort,
					automatic_fields: params.automaticFields,
				},
			},
			options,
		);
		const page = recordPage(data, 'items');
		if (
			!page.items.every(
				(item) => typeof item.record_id === 'string' && (item.fields === undefined || isRecord(item.fields)),
			)
		)
			throw invalidResponse();
		return page as typeof page & { items: FeishuBitableRecord[] };
	}
}
