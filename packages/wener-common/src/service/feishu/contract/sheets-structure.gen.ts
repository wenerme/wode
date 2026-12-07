// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/sheets-structure.gen';
import { both, feishu, highRisk, write } from './meta';

export const FeishuSheetsStructureContract = {
	createSpreadsheet: feishu
		.input(s.FeishuCreateSpreadsheetInputSchema)
		.output(previewable(s.FeishuCreateSpreadsheetOutputSchema))
		.meta(write(both, 'Create a new Sheets spreadsheet (v3), optionally with a title and destination folder.', { catalog: 'sheets.spreadsheets.create' })),
	copySheet: feishu
		.input(s.FeishuCopySheetInputSchema)
		.output(previewable(s.FeishuSheetsBatchUpdateOutputSchema))
		.meta(write(both, 'Copy a worksheet within a spreadsheet (Sheets v2 sheets_batch_update copySheet).')),
	updateSheet: feishu
		.input(s.FeishuUpdateSheetInputSchema)
		.output(previewable(s.FeishuSheetsBatchUpdateOutputSchema))
		.meta(write(both, 'Update worksheet properties: title, zero-based index, hidden flag, or frozen row/column counts (Sheets v2 sheets_batch_update updateSheet).')),
	deleteSheet: feishu
		.input(s.FeishuDeleteSheetInputSchema)
		.output(previewable(s.FeishuSheetsBatchUpdateOutputSchema))
		.meta(highRisk(both, 'Delete a worksheet from a spreadsheet (Sheets v2 sheets_batch_update deleteSheet); a high-risk write.')),
	insertSheetDimension: feishu
		.input(s.FeishuInsertSheetDimensionInputSchema)
		.output(previewable(s.FeishuSheetDimensionEmptyOutputSchema))
		.meta(write(both, 'Insert empty rows or columns at zero-based half-open range [startIndex, endIndex) (up to 5000, Sheets v2 insert_dimension_range).')),
	updateSheetDimension: feishu
		.input(s.FeishuUpdateSheetDimensionInputSchema)
		.output(previewable(s.FeishuSheetDimensionEmptyOutputSchema))
		.meta(write(both, 'Update row or column visibility or pixel size for 1-based inclusive range [startIndex, endIndex] (Sheets v2 PUT dimension_range; hidden maps to visible=!hidden).')),
	moveSheetDimension: feishu
		.input(s.FeishuMoveSheetDimensionInputSchema)
		.output(previewable(s.FeishuSheetDimensionEmptyOutputSchema))
		.meta(write(both, 'Move contiguous rows or columns in zero-based half-open [startIndex, endIndex) to destinationIndex (Sheets v3 move_dimension).')),
	deleteSheetDimension: feishu
		.input(s.FeishuDeleteSheetDimensionInputSchema)
		.output(previewable(s.FeishuDeleteSheetDimensionOutputSchema))
		.meta(highRisk(both, 'Delete rows or columns in 1-based inclusive [startIndex, endIndex] (up to 5000, Sheets v2 DELETE dimension_range); a high-risk write.')),
	replaceSheetCells: feishu
		.input(s.FeishuReplaceSheetCellsInputSchema)
		.output(previewable(s.FeishuReplaceSheetCellsOutputSchema))
		.meta(highRisk(both, 'Find and replace text across matching cells (upstream cap: 5000 matched cells) in a sheet cell range (<sheetId>!A1 or <sheetId>!A1:C3, Sheets v3 replace); marked high-risk write because bulk replacement overwrites many cells at once.')),
	mergeSheetCells: feishu
		.input(s.FeishuMergeSheetCellsInputSchema)
		.output(previewable(s.FeishuSheetTokenOutputSchema))
		.meta(write(both, 'Merge cells in a range (Sheets v2 merge_cells).')),
	unmergeSheetCells: feishu
		.input(s.FeishuUnmergeSheetCellsInputSchema)
		.output(previewable(s.FeishuSheetTokenOutputSchema))
		.meta(write(both, 'Split merged cells in a range (Sheets v2 unmerge_cells).')),
	clearSheetRange: feishu
		.input(s.FeishuClearSheetRangeInputSchema)
		.output(previewable(s.FeishuClearSheetRangeOutputSchema))
		.meta(highRisk(both, 'Clear cell values (and formulas; formatting is kept) in a bounded range up to 5000x100 by writing nulls via Sheets v2 values; a high-risk write.')),
};
