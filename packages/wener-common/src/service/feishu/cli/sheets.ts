import * as s from '../schema';
import { feishuCommand } from './command';
import { feishuRefArg } from './ref';
import { feishuSheetsStructureCommands } from './sheets-structure.gen';
import { feishuSheetsWriteCommands } from './sheets-write';
import { feishuSheetsXlsxCommands } from './sheets-xlsx';
import { feishuArg, feishuEnum, feishuFlag, feishuOptions, feishuRequired, feishuUserIdType } from './input';

const spreadsheetToken = (context: Parameters<typeof feishuRefArg>[0]) =>
	feishuRefArg(context, 0, 'Spreadsheet token', ['sheet']);

/**
 * Sheets: metadata, the sheet list, range reads, cell search, value writes, appends and new sheets, and local XLSX
 * export, diff and import.
 */
export const feishuSheetsCommands = [
	feishuCommand('getSpreadsheet', {
		group: 'sheets',
		name: 'get',
		argument: 'spreadsheet-token',
		description: 'Get Sheets spreadsheet metadata',
		options: [feishuOptions.userIdType],
		examples: [{ command: 'woctl feishu sheets get sht_xxx --json' }],
		input: ({ args, options, serviceConfig }) => ({
			spreadsheetToken: spreadsheetToken({ args, serviceConfig }),
			userIdType: feishuUserIdType(options),
		}),
	}),
	feishuCommand('listSheets', {
		group: 'sheets',
		name: 'list',
		argument: 'spreadsheet-token',
		description:
			'List the sheets of a spreadsheet with their sheet IDs, titles, positions, hidden flags, kinds and grid sizes ' +
			'(Sheets v3)',
		examples: [{ command: 'woctl feishu sheets list sht_xxx --json' }],
		list: { itemsKey: 'sheets' },
		input: ({ args, serviceConfig }) => ({ spreadsheetToken: spreadsheetToken({ args, serviceConfig }) }),
	}),
	feishuCommand('readSpreadsheetValues', {
		group: 'sheets',
		name: 'read',
		arguments: '<spreadsheet-token> <range>',
		description: 'Read Sheets cell values and revision using the Sheets v2 API',
		options: [
			{ name: 'value-render', description: s.FeishuSheetValueRenderSchema.options.join(', ') },
			{ name: 'date-time-render', description: s.FeishuSheetDateTimeRenderSchema.options.join(', ') },
		],
		examples: [{ command: 'woctl feishu sheets read sht_xxx "sheetId!A1:D10" --json' }],
		input: ({ args, options, serviceConfig }) => ({
			spreadsheetToken: spreadsheetToken({ args, serviceConfig }),
			range: feishuArg(args, 1, 'Range'),
			valueRenderOption: feishuEnum(options, 'value-render', s.FeishuSheetValueRenderSchema.options),
			dateTimeRenderOption: feishuEnum(options, 'date-time-render', s.FeishuSheetDateTimeRenderSchema.options),
		}),
	}),
	feishuCommand('findSheetCells', {
		group: 'sheets',
		name: 'find',
		arguments: '<spreadsheet-token> <sheet-id> <text>',
		description: 'Find cells containing text in a sheet range',
		examples: [{ command: 'woctl feishu sheets find sht_xxx 0b1a2c "total" --range "0b1a2c!A1:D100" --json' }],
		options: [
			{ name: 'range', description: 'Required search range, such as SHEET_ID!A1:D100' },
			{ name: 'match-case', description: 'Match case', type: 'boolean' },
			{ name: 'match-entire-cell', description: 'Match the entire cell content', type: 'boolean' },
			{ name: 'regex', description: 'Treat the text as a regular expression', type: 'boolean' },
			{ name: 'include-formulas', description: 'Also search formulas', type: 'boolean' },
		],
		input: ({ args, options, serviceConfig }) => ({
			spreadsheetToken: spreadsheetToken({ args, serviceConfig }),
			sheetId: feishuArg(args, 1, 'Sheet id'),
			// The search text must not be blank, but is sent as given, including surrounding spaces.
			find: feishuArg(args, 2, 'Text') && args[2],
			range: feishuRequired(options, 'range').trim(),
			matchCase: feishuFlag(options, 'match-case'),
			matchEntireCell: feishuFlag(options, 'match-entire-cell'),
			searchByRegex: feishuFlag(options, 'regex'),
			includeFormulas: feishuFlag(options, 'include-formulas'),
		}),
	}),
	...feishuSheetsWriteCommands,
	...feishuSheetsStructureCommands,
	...feishuSheetsXlsxCommands,
];
