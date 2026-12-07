import * as s from '../schema';
import { previewable } from '../schema/common';
import { both, feishu, read, write } from './meta';
import { FeishuSheetsStructureContract } from './sheets-structure.gen';

export const FeishuSheetsContract = {
	getSpreadsheet: feishu
		.input(s.FeishuGetSpreadsheetInputSchema)
		.output(s.FeishuGetSpreadsheetOutputSchema)
		.meta(read(both, 'Get Sheets spreadsheet metadata.', { catalog: 'sheets.spreadsheets.get' })),
	// `sheets/query` is not in the generated catalog; lark-cli `sheets +workbook-info` (and the hidden `+sheet-list`)
	// list the sheets as a read with AuthTypes user and bot, and the v3 page accepts tenant and user tokens.
	listSheets: feishu
		.input(s.FeishuListSheetsInputSchema)
		.output(s.FeishuListSheetsOutputSchema)
		.meta(read(both, 'List the sheets of a spreadsheet with their IDs, titles, positions and grid sizes.')),
	readSpreadsheetValues: feishu
		.input(s.FeishuReadSpreadsheetValuesInputSchema)
		.output(s.FeishuReadSpreadsheetValuesOutputSchema)
		.meta(read(both, 'Read a Sheets range and its revision.')),
	findSheetCells: feishu
		.input(s.FeishuFindSheetCellsInputSchema)
		.output(s.FeishuFindSheetCellsOutputSchema)
		.meta(
			read(both, 'Find cells containing text in a sheet range; a read despite the POST.', {
				catalog: 'sheets.spreadsheet.sheets.find',
			}),
		),
	// Sheets v2 writes are not in the generated catalog; risks follow lark-cli `sheets +cells-set`/`+csv-put`/
	// `+sheet-create` (write, AuthTypes user and bot) and the identities the v2 pages document (tenant and user).
	writeSpreadsheetValues: feishu
		.input(s.FeishuWriteSpreadsheetValuesInputSchema)
		.output(previewable(s.FeishuWriteSpreadsheetValuesOutputSchema))
		.meta(write(both, 'Overwrite one Sheets range with up to 5000 rows and 100 columns (Sheets v2).')),
	appendSpreadsheetValues: feishu
		.input(s.FeishuAppendSpreadsheetValuesInputSchema)
		.output(previewable(s.FeishuAppendSpreadsheetValuesOutputSchema))
		.meta(
			write(both, 'Append up to 5000 rows into the first empty rows of a Sheets range (Sheets v2); not idempotent.', {
				previewFields: { values: ['insertDataOption'] },
			}),
		),
	addSheet: feishu
		.input(s.FeishuAddSheetInputSchema)
		.output(previewable(s.FeishuAddSheetOutputSchema))
		.meta(write(both, 'Add a sheet with a title and optional position to a spreadsheet (Sheets v2).')),
	...FeishuSheetsStructureContract,
};
