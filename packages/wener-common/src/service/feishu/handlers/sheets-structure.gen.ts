// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuSheetsStructureHandlers: FeishuHandlers<'createSpreadsheet' | 'copySheet' | 'updateSheet' | 'deleteSheet' | 'insertSheetDimension' | 'updateSheetDimension' | 'moveSheetDimension' | 'deleteSheetDimension' | 'replaceSheetCells' | 'mergeSheetCells' | 'unmergeSheetCells' | 'clearSheetRange'> = {
	createSpreadsheet(client, input, { call }) {
		const body = {
			...(input.title === undefined ? {} : { title: input.title }),
			...(input.folderToken === undefined ? {} : { folder_token: input.folderToken }),
			...(input.withoutMount === undefined ? {} : { without_mount: input.withoutMount }),
		};
		return client.sheetsStructure.createSpreadsheet({ body }, call);
	},
	copySheet(client, input, { call }) {
		const _val0 = (input.sheetId !== undefined || input.title !== undefined) ? feishuSpecTransforms.sheetCopyRequest({ sheetId: input.sheetId, title: input.title }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { requests: _val0 }),
		};
		return client.sheetsStructure.copySheet({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	updateSheet(client, input, { call }) {
		const _val0 = (input.sheetId !== undefined || input.title !== undefined || input.index !== undefined || input.hidden !== undefined || input.frozenRowCount !== undefined || input.frozenColCount !== undefined) ? feishuSpecTransforms.sheetUpdateRequest({ sheetId: input.sheetId, title: input.title, index: input.index, hidden: input.hidden, frozenRowCount: input.frozenRowCount, frozenColCount: input.frozenColCount }) : undefined;
		const body = {
			...(_val0 === undefined ? {} : { requests: _val0 }),
		};
		return client.sheetsStructure.updateSheet({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	deleteSheet(client, input, { call }) {
		const body = {
			...(input.sheetId === undefined ? {} : { requests: feishuSpecTransforms.sheetDeleteRequest(input.sheetId) }),
		};
		return client.sheetsStructure.deleteSheet({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	insertSheetDimension(client, input, { call }) {
		const _obj0 = {
			...(input.sheetId === undefined ? {} : { sheetId: input.sheetId }),
			...(input.majorDimension === undefined ? {} : { majorDimension: input.majorDimension }),
			...(input.startIndex === undefined ? {} : { startIndex: input.startIndex }),
			...(input.endIndex === undefined ? {} : { endIndex: input.endIndex }),
		};
		const body = {
			dimension: _obj0,
			...(input.inheritStyle === undefined ? {} : { inheritStyle: input.inheritStyle }),
		};
		return client.sheetsStructure.insertSheetDimension({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	updateSheetDimension(client, input, { call }) {
		const _obj0 = {
			...(input.sheetId === undefined ? {} : { sheetId: input.sheetId }),
			...(input.majorDimension === undefined ? {} : { majorDimension: input.majorDimension }),
			...(input.startIndex === undefined ? {} : { startIndex: input.startIndex }),
			...(input.endIndex === undefined ? {} : { endIndex: input.endIndex }),
		};
		const _val1 = (input.hidden !== undefined || input.fixedSize !== undefined) ? feishuSpecTransforms.sheetDimensionProperties({ hidden: input.hidden, fixedSize: input.fixedSize }) : undefined;
		const body = {
			dimension: _obj0,
			...(_val1 === undefined ? {} : { dimensionProperties: _val1 }),
		};
		return client.sheetsStructure.updateSheetDimension({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	moveSheetDimension(client, input, { call }) {
		const _obj0 = {
			...(input.majorDimension === undefined ? {} : { major_dimension: input.majorDimension }),
			...(input.startIndex === undefined ? {} : { start_index: input.startIndex }),
			...(input.endIndex === undefined ? {} : { end_index: input.endIndex }),
		};
		const body = {
			source: _obj0,
			...(input.destinationIndex === undefined ? {} : { destination_index: input.destinationIndex }),
		};
		return client.sheetsStructure.moveSheetDimension({ spreadsheetToken: input.spreadsheetToken, sheetId: input.sheetId, body }, call);
	},
	deleteSheetDimension(client, input, { call }) {
		const _obj0 = {
			...(input.sheetId === undefined ? {} : { sheetId: input.sheetId }),
			...(input.majorDimension === undefined ? {} : { majorDimension: input.majorDimension }),
			...(input.startIndex === undefined ? {} : { startIndex: input.startIndex }),
			...(input.endIndex === undefined ? {} : { endIndex: input.endIndex }),
		};
		const body = {
			dimension: _obj0,
		};
		return client.sheetsStructure.deleteSheetDimension({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	replaceSheetCells(client, input, { call }) {
		const _obj0 = {
			...(input.range === undefined ? {} : { range: input.range }),
			...(input.matchCase === undefined ? {} : { match_case: input.matchCase }),
			...(input.matchEntireCell === undefined ? {} : { match_entire_cell: input.matchEntireCell }),
			...(input.searchByRegex === undefined ? {} : { search_by_regex: input.searchByRegex }),
			...(input.includeFormulas === undefined ? {} : { include_formulas: input.includeFormulas }),
		};
		const body = {
			find_condition: _obj0,
			...(input.find === undefined ? {} : { find: input.find }),
			...(input.replacement === undefined ? {} : { replacement: input.replacement }),
		};
		return client.sheetsStructure.replaceSheetCells({ spreadsheetToken: input.spreadsheetToken, sheetId: input.sheetId, body }, call);
	},
	mergeSheetCells(client, input, { call }) {
		const body = {
			...(input.range === undefined ? {} : { range: input.range }),
			...(input.mergeType === undefined ? {} : { mergeType: input.mergeType }),
		};
		return client.sheetsStructure.mergeSheetCells({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	unmergeSheetCells(client, input, { call }) {
		const body = {
			...(input.range === undefined ? {} : { range: input.range }),
		};
		return client.sheetsStructure.unmergeSheetCells({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
	clearSheetRange(client, input, { call }) {
		const body = {
			...(input.range === undefined ? {} : { valueRange: feishuSpecTransforms.sheetClearValueRange(input.range) }),
		};
		return client.sheetsStructure.clearSheetRange({ spreadsheetToken: input.spreadsheetToken, body }, call);
	},
};
