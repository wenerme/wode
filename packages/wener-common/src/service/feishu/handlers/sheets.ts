import type { FeishuSheetsContract } from '../contract/sheets';
import { feishuSheetsStructureHandlers } from './sheets-structure.gen';
import type { FeishuHandlers } from './types';

export const feishuSheetsHandlers: FeishuHandlers<keyof typeof FeishuSheetsContract> = {
	getSpreadsheet: (client, input, { call }) => client.sheets.getSpreadsheet(input, call),
	listSheets: (client, input, { call }) => client.sheets.querySheets(input, call),
	readSpreadsheetValues: (client, input, { call }) => client.sheets.readValues(input, call),
	findSheetCells: (client, input, { call }) => client.sheets.findCells(input, call),
	writeSpreadsheetValues: (client, input, { call }) => client.sheets.writeValues(input, call),
	appendSpreadsheetValues: (client, input, { call }) => client.sheets.appendValues(input, call),
	addSheet: (client, input, { call }) => client.sheets.addSheet(input, call),
	...feishuSheetsStructureHandlers,
};
