import { FeishuApiBase } from './core';
import { feishuRoute } from './path';
import { invalidResponse } from './errors';
import { withRecord, withRecords, withString } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType, isRecord } from './types';

/** A Sheets v2 cell value: text, number, boolean, empty, or a typed object (formula, link, mention). */
export type FeishuSheetCell = string | number | boolean | null | FeishuRecord;

/** Sheets spreadsheets and values (`client.sheets`). */
export class FeishuSheetsApi extends FeishuApiBase {
	async getSpreadsheet(
		params: { spreadsheetToken: string; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('sheets/v3/spreadsheets/{spreadsheet_token}', { spreadsheet_token: params.spreadsheetToken }),
				query: { user_id_type: params.userIdType },
			},
			options,
		);
	}

	/**
	 * `GET sheets/v3/spreadsheets/{spreadsheet_token}/sheets/query`: every sheet of the spreadsheet with its `sheet_id`,
	 * `title`, `index`, `hidden`, `resource_type` and `grid_properties` (row and column counts, frozen rows and columns).
	 */
	async querySheets(
		params: { spreadsheetToken: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { sheets: FeishuRecord[] }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('sheets/v3/spreadsheets/{spreadsheet_token}/sheets/query', {
					spreadsheet_token: params.spreadsheetToken,
				}),
			},
			options,
		);
		return withRecords(data, 'sheets');
	}

	async readValues(
		params: {
			spreadsheetToken: string;
			range: string;
			valueRenderOption?: 'ToString' | 'FormattedValue' | 'Formula' | 'UnformattedValue';
			dateTimeRenderOption?: 'FormattedString' | 'Serial';
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { valueRange: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('sheets/v2/spreadsheets/{spreadsheet_token}/values/{range}', {
					spreadsheet_token: params.spreadsheetToken,
					range: params.range,
				}),
				query: { valueRenderOption: params.valueRenderOption, dateTimeRenderOption: params.dateTimeRenderOption },
			},
			options,
		);
		return withRecord(data, 'valueRange');
	}

	/** `POST sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/find`: a read despite the POST. */
	async findCells(
		params: {
			spreadsheetToken: string;
			sheetId: string;
			find: string;
			range: string;
			matchCase?: boolean;
			matchEntireCell?: boolean;
			searchByRegex?: boolean;
			includeFormulas?: boolean;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('sheets/v3/spreadsheets/{spreadsheet_token}/sheets/{sheet_id}/find', {
					spreadsheet_token: params.spreadsheetToken,
					sheet_id: params.sheetId,
				}),
				json: {
					find: params.find,
					find_condition: {
						range: params.range,
						match_case: params.matchCase,
						match_entire_cell: params.matchEntireCell,
						search_by_regex: params.searchByRegex,
						include_formulas: params.includeFormulas,
					},
				},
			},
			options,
		);
	}

	/**
	 * `PUT sheets/v2/spreadsheets/{spreadsheet_token}/values`: overwrite one range (at most 5000 rows and 100
	 * columns, 50000 characters a cell); returns `updatedRange` and the counts.
	 */
	async writeValues(
		params: { spreadsheetToken: string; range: string; values: readonly (readonly FeishuSheetCell[])[] },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { updatedRange: string }> {
		const data = await this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('sheets/v2/spreadsheets/{spreadsheet_token}/values', {
					spreadsheet_token: params.spreadsheetToken,
				}),
				json: { valueRange: { range: params.range, values: params.values } },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withString(data, 'updatedRange');
	}

	/**
	 * `POST sheets/v2/spreadsheets/{spreadsheet_token}/values_append`: write into the first empty rows from the top
	 * of the range (same limits as `writeValues`); returns `tableRange` and `updates`.
	 */
	async appendValues(
		params: {
			spreadsheetToken: string;
			range: string;
			values: readonly (readonly FeishuSheetCell[])[];
			insertDataOption?: 'OVERWRITE' | 'INSERT_ROWS';
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { updates: FeishuRecord & { updatedRange: string } }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('sheets/v2/spreadsheets/{spreadsheet_token}/values_append', {
					spreadsheet_token: params.spreadsheetToken,
				}),
				query: { insertDataOption: params.insertDataOption },
				json: { valueRange: { range: params.range, values: params.values } },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		const result = withRecord(data, 'updates');
		withString(result.updates, 'updatedRange');
		return result as FeishuRecord & { updates: FeishuRecord & { updatedRange: string } };
	}

	/**
	 * `POST sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update` with one `addSheet`; returns the
	 * `replies`, whose first `addSheet.properties.sheetId` is the new sheet.
	 */
	async addSheet(
		params: { spreadsheetToken: string; title: string; index?: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { replies: FeishuRecord[] }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('sheets/v2/spreadsheets/{spreadsheet_token}/sheets_batch_update', {
					spreadsheet_token: params.spreadsheetToken,
				}),
				json: { requests: [{ addSheet: { properties: { title: params.title, index: params.index } } }] },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		const replies = data.replies;
		const added = Array.isArray(replies) && isRecord(replies[0]) ? replies[0].addSheet : undefined;
		const properties = isRecord(added) ? added.properties : undefined;
		if (!isRecord(properties) || typeof properties.sheetId !== 'string') throw invalidResponse();
		return data as FeishuRecord & { replies: FeishuRecord[] };
	}
}
