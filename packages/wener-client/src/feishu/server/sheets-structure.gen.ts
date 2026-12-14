// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { withRecord, withRecords } from './response';
import { type FeishuCallOptions, type FeishuRecord } from './types';

export class FeishuSheetsStructureApi extends FeishuApiBase {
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

	/** `POST sheets/v3/spreadsheets`. */
	async createSpreadsheet(params: { body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'sheets/v3/spreadsheets', {}, {}, params.body, options);
		return withRecord(data, 'spreadsheet');
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update`. */
	async copySheet(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
		return withRecords(data, 'replies');
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update`. */
	async updateSheet(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
		return withRecords(data, 'replies');
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update`. */
	async deleteSheet(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		const data = await this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
		return withRecords(data, 'replies');
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/insert_dimension_range`. */
	insertSheetDimension(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/insert_dimension_range', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}

	/** `PUT sheets/v2/spreadsheets/{spreadsheet_token}/dimension_range`. */
	updateSheetDimension(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'sheets/v2/spreadsheets/{spreadsheet_token}/dimension_range', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}

	/** `POST sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/move_dimension`. */
	moveSheetDimension(params: { spreadsheetToken: string; sheetId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/move_dimension', { spreadsheet_token: params.spreadsheetToken, sheet_id: params.sheetId }, {}, params.body, options);
	}

	/** `DELETE sheets/v2/spreadsheets/{spreadsheet_token}/dimension_range`. */
	deleteSheetDimension(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('DELETE', 'sheets/v2/spreadsheets/{spreadsheet_token}/dimension_range', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}

	/** `POST sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/replace`. */
	replaceSheetCells(params: { spreadsheetToken: string; sheetId: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/replace', { spreadsheet_token: params.spreadsheetToken, sheet_id: params.sheetId }, {}, params.body, options);
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/merge_cells`. */
	mergeSheetCells(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/merge_cells', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}

	/** `POST sheets/v2/spreadsheets/{spreadsheet_token}/unmerge_cells`. */
	unmergeSheetCells(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('POST', 'sheets/v2/spreadsheets/{spreadsheet_token}/unmerge_cells', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}

	/** `PUT sheets/v2/spreadsheets/{spreadsheet_token}/values`. */
	clearSheetRange(params: { spreadsheetToken: string; body: FeishuRecord }, options: FeishuCallOptions = {}) {
		return this.#json('PUT', 'sheets/v2/spreadsheets/{spreadsheet_token}/values', { spreadsheet_token: params.spreadsheetToken }, {}, params.body, options);
	}
}
