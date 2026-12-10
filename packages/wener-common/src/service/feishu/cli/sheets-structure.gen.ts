// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliBoolChoice, feishuCliFolderRef, feishuCliSheetRef } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuFlag, feishuInteger, feishuRequired } from './input';
import { feishuCliTable } from './output';

export const feishuSheetsStructureGeneratedCommands = {
	createSpreadsheet: feishuCommand('createSpreadsheet', {
		group: 'sheets',
		name: 'create',
		description: 'Create a Sheets spreadsheet (v3)',
		examples: [
			{ command: 'woctl feishu sheets create --title "Q4 Plan" --yes --json' },
			{ command: 'woctl feishu sheets create --title "Budget" --folder fldcnXXXX --yes' },
		],
		options: [
			{ name: 'title', description: 'Spreadsheet title' },
			{ name: 'folder', description: 'Destination Drive folder token or link (default: caller\'s root folder)' },
			{ name: 'without-mount', description: 'Do not mount the new spreadsheet into My Space', type: 'boolean' },
		],
		table: feishuCliTable('spreadsheet'),
		input(context) {
			if (context.args.length > 0) throw new ServiceCliInputError('sheets create takes options, not positional arguments');
			const title = serviceCliString(context.options, 'title');
			const folderToken = feishuCliFolderRef(context, 'folder');
			const withoutMount = feishuFlag(context.options, 'without-mount');
			return { title, folderToken, withoutMount };
		},
	}),
	copySheet: feishuCommand('copySheet', {
		group: 'sheets sheet',
		name: 'copy',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Copy a worksheet in a spreadsheet (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets sheet copy sht_xxx 0b1a2c --title "Copy" --yes --json' },
		],
		options: [
			{ name: 'title', description: 'Optional title for the copied sheet' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const title = serviceCliString(context.options, 'title');
			return { spreadsheetToken, sheetId, title };
		},
	}),
	updateSheet: feishuCommand('updateSheet', {
		group: 'sheets sheet',
		name: 'update',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Update worksheet title, index, hidden flag or frozen row/column counts (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets sheet update sht_xxx 0b1a2c --title "Summary" --frozen-rows 1 --yes --json' },
			{ command: 'woctl feishu sheets sheet update sht_xxx 0b1a2c --hidden true --yes' },
		],
		options: [
			{ name: 'title', description: 'New worksheet title (at most 100 characters)' },
			{ name: 'index', description: 'New zero-based worksheet position' },
			{ name: 'hidden', description: 'Hide (true) or show (false) the worksheet' },
			{ name: 'frozen-rows', description: 'Number of frozen leading rows (0 to unfreeze)' },
			{ name: 'frozen-cols', description: 'Number of frozen leading columns (0 to unfreeze)' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const title = serviceCliString(context.options, 'title');
			const index = feishuInteger(context.options, 'index', 0, 10000);
			const hidden = feishuCliBoolChoice(context.options, 'hidden');
			const frozenRowCount = feishuInteger(context.options, 'frozen-rows', 0, 10000);
			const frozenColCount = feishuInteger(context.options, 'frozen-cols', 0, 10000);
			if (title === undefined && index === undefined && hidden === undefined && frozenRowCount === undefined && frozenColCount === undefined) throw new ServiceCliInputError('Provide at least one property: --title, --index, --hidden, --frozen-rows or --frozen-cols');
			return { spreadsheetToken, sheetId, title, index, hidden, frozenRowCount, frozenColCount };
		},
	}),
	deleteSheet: feishuCommand('deleteSheet', {
		group: 'sheets sheet',
		name: 'delete',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Delete a worksheet from a spreadsheet (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets sheet delete sht_xxx 0b1a2c --yes --confirm-high-risk' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			return { spreadsheetToken, sheetId };
		},
	}),
	insertSheetDimension: feishuCommand('insertSheetDimension', {
		group: 'sheets dimension',
		name: 'insert',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Insert empty rows or columns at 0-based [start, end) (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets dimension insert sht_xxx 0b1a2c --dimension ROWS --start 1 --end 3 --inherit-style BEFORE --yes' },
		],
		options: [
			{ name: 'dimension', description: 'ROWS or COLUMNS' },
			{ name: 'start', description: 'Zero-based start index (inclusive)' },
			{ name: 'end', description: 'Zero-based end index (exclusive; at most 5000 inserted)' },
			{ name: 'inherit-style', description: 'Inherit style from BEFORE or AFTER cell' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const majorDimension = feishuEnum(context.options, 'dimension', ['ROWS', 'COLUMNS'] as const);
			if (majorDimension === undefined) throw new ServiceCliInputError('--dimension is required');
			const startIndex = feishuInteger(context.options, 'start', 0, 1000000);
			if (startIndex === undefined) throw new ServiceCliInputError('--start is required');
			const endIndex = feishuInteger(context.options, 'end', 1, 1000000);
			if (endIndex === undefined) throw new ServiceCliInputError('--end is required');
			const inheritStyle = feishuEnum(context.options, 'inherit-style', ['BEFORE', 'AFTER'] as const);
			return { spreadsheetToken, sheetId, majorDimension, startIndex, endIndex, inheritStyle };
		},
	}),
	updateSheetDimension: feishuCommand('updateSheetDimension', {
		group: 'sheets dimension',
		name: 'update',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Hide/unhide or resize rows or columns in 1-based inclusive [start, end] (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets dimension update sht_xxx 0b1a2c --dimension ROWS --start 2 --end 4 --size 40 --yes' },
			{ command: 'woctl feishu sheets dimension update sht_xxx 0b1a2c --dimension COLUMNS --start 1 --end 2 --hidden true --yes' },
		],
		options: [
			{ name: 'dimension', description: 'ROWS or COLUMNS' },
			{ name: 'start', description: 'One-based start index (inclusive)' },
			{ name: 'end', description: 'One-based end index (inclusive; at most 5000 updated)' },
			{ name: 'hidden', description: 'Hide (true) or show (false) the rows or columns' },
			{ name: 'size', description: 'Row height or column width in pixels (0 hides)' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const majorDimension = feishuEnum(context.options, 'dimension', ['ROWS', 'COLUMNS'] as const);
			if (majorDimension === undefined) throw new ServiceCliInputError('--dimension is required');
			const startIndex = feishuInteger(context.options, 'start', 1, 1000000);
			if (startIndex === undefined) throw new ServiceCliInputError('--start is required');
			const endIndex = feishuInteger(context.options, 'end', 1, 1000000);
			if (endIndex === undefined) throw new ServiceCliInputError('--end is required');
			const hidden = feishuCliBoolChoice(context.options, 'hidden');
			const fixedSize = feishuInteger(context.options, 'size', 0, 10000);
			if (hidden === undefined && fixedSize === undefined) throw new ServiceCliInputError('Provide --hidden or --size');
			return { spreadsheetToken, sheetId, majorDimension, startIndex, endIndex, hidden, fixedSize };
		},
	}),
	moveSheetDimension: feishuCommand('moveSheetDimension', {
		group: 'sheets dimension',
		name: 'move',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Move contiguous rows or columns in 0-based [start, end) to destination (Sheets v3)',
		examples: [
			{ command: 'woctl feishu sheets dimension move sht_xxx 0b1a2c --dimension ROWS --start 0 --end 1 --destination 3 --yes' },
		],
		options: [
			{ name: 'dimension', description: 'ROWS or COLUMNS' },
			{ name: 'start', description: 'Zero-based source start index (inclusive)' },
			{ name: 'end', description: 'Zero-based source end index (exclusive)' },
			{ name: 'destination', description: 'Zero-based destination index' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const majorDimension = feishuEnum(context.options, 'dimension', ['ROWS', 'COLUMNS'] as const);
			if (majorDimension === undefined) throw new ServiceCliInputError('--dimension is required');
			const startIndex = feishuInteger(context.options, 'start', 0, 1000000);
			if (startIndex === undefined) throw new ServiceCliInputError('--start is required');
			const endIndex = feishuInteger(context.options, 'end', 1, 1000000);
			if (endIndex === undefined) throw new ServiceCliInputError('--end is required');
			const destinationIndex = feishuInteger(context.options, 'destination', 0, 1000000);
			if (destinationIndex === undefined) throw new ServiceCliInputError('--destination is required');
			return { spreadsheetToken, sheetId, majorDimension, startIndex, endIndex, destinationIndex };
		},
	}),
	deleteSheetDimension: feishuCommand('deleteSheetDimension', {
		group: 'sheets dimension',
		name: 'delete',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Delete rows or columns in 1-based inclusive [start, end] (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets dimension delete sht_xxx 0b1a2c --dimension ROWS --start 2 --end 3 --yes --confirm-high-risk' },
		],
		options: [
			{ name: 'dimension', description: 'ROWS or COLUMNS' },
			{ name: 'start', description: 'One-based start index (inclusive)' },
			{ name: 'end', description: 'One-based end index (inclusive; at most 5000 deleted)' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const majorDimension = feishuEnum(context.options, 'dimension', ['ROWS', 'COLUMNS'] as const);
			if (majorDimension === undefined) throw new ServiceCliInputError('--dimension is required');
			const startIndex = feishuInteger(context.options, 'start', 1, 1000000);
			if (startIndex === undefined) throw new ServiceCliInputError('--start is required');
			const endIndex = feishuInteger(context.options, 'end', 1, 1000000);
			if (endIndex === undefined) throw new ServiceCliInputError('--end is required');
			return { spreadsheetToken, sheetId, majorDimension, startIndex, endIndex };
		},
	}),
	replaceSheetCells: feishuCommand('replaceSheetCells', {
		group: 'sheets cells',
		name: 'replace',
		arguments: '<spreadsheet-token-or-link> <sheet-id>',
		description: 'Find and replace text in a sheet cell range (Sheets v3, up to 5000 matched cells)',
		examples: [
			{ command: 'woctl feishu sheets cells replace sht_xxx 0b1a2c --range \'0b1a2c!A1:D20\' --find old --replacement new --yes --confirm-high-risk --json' },
		],
		options: [
			{ name: 'range', description: 'Target range, e.g. SHEET_ID!A1:D20' },
			{ name: 'find', description: 'Text or regex pattern to find' },
			{ name: 'replacement', description: 'Replacement text (may be empty)' },
			{ name: 'match-case', description: 'Ignore case when true (matches Feishu Sheets v3 match_case)', type: 'boolean' },
			{ name: 'match-entire-cell', description: 'Match the entire cell content', type: 'boolean' },
			{ name: 'regex', description: 'Treat --find as a regular expression', type: 'boolean' },
			{ name: 'include-formulas', description: 'Search and replace inside formulas', type: 'boolean' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a sheet ID');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const sheetId = feishuArg(context.args, 1, 'Sheet ID');
			const range = feishuRequired(context.options, 'range');
			const find = serviceCliString(context.options, 'find');
			if (find === undefined) throw new ServiceCliInputError('--find is required');
			const replacement = serviceCliString(context.options, 'replacement');
			if (replacement === undefined) throw new ServiceCliInputError('--replacement is required');
			const matchCase = feishuFlag(context.options, 'match-case');
			const matchEntireCell = feishuFlag(context.options, 'match-entire-cell');
			const searchByRegex = feishuFlag(context.options, 'regex');
			const includeFormulas = feishuFlag(context.options, 'include-formulas');
			return { spreadsheetToken, sheetId, range, find, replacement, matchCase, matchEntireCell, searchByRegex, includeFormulas };
		},
	}),
	mergeSheetCells: feishuCommand('mergeSheetCells', {
		group: 'sheets cells',
		name: 'merge',
		arguments: '<spreadsheet-token-or-link> <range>',
		description: 'Merge cells in a range (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets cells merge sht_xxx \'0b1a2c!A1:C2\' --type MERGE_ALL --yes --json' },
		],
		options: [
			{ name: 'type', description: 'Merge mode: MERGE_ALL, MERGE_ROWS or MERGE_COLUMNS' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a cell range');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const range = feishuArg(context.args, 1, 'Range');
			const mergeType = feishuEnum(context.options, 'type', ['MERGE_ALL', 'MERGE_ROWS', 'MERGE_COLUMNS'] as const);
			if (mergeType === undefined) throw new ServiceCliInputError('--type is required');
			return { spreadsheetToken, range, mergeType };
		},
	}),
	unmergeSheetCells: feishuCommand('unmergeSheetCells', {
		group: 'sheets cells',
		name: 'unmerge',
		arguments: '<spreadsheet-token-or-link> <range>',
		description: 'Split merged cells in a range (Sheets v2)',
		examples: [
			{ command: 'woctl feishu sheets cells unmerge sht_xxx \'0b1a2c!A1:C2\' --yes --json' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a cell range');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const range = feishuArg(context.args, 1, 'Range');
			return { spreadsheetToken, range };
		},
	}),
	clearSheetRange: feishuCommand('clearSheetRange', {
		group: 'sheets cells',
		name: 'clear',
		arguments: '<spreadsheet-token-or-link> <range>',
		description: 'Clear cell values and formulas in a bounded range (Sheets v2 values write of nulls, up to 5000x100)',
		examples: [
			{ command: 'woctl feishu sheets cells clear sht_xxx \'0b1a2c!A1:C3\' --yes --confirm-high-risk --json' },
		],
		input(context) {
			if (context.args.length > 2) throw new ServiceCliInputError('Give a spreadsheet token or link and a cell range');
			const spreadsheetToken = feishuCliSheetRef(context, feishuArg(context.args, 0, 'Spreadsheet token'), 'Spreadsheet token');
			const range = feishuArg(context.args, 1, 'Range');
			return { spreadsheetToken, range };
		},
	}),
};

export const feishuSheetsStructureCommands = [
	feishuSheetsStructureGeneratedCommands.createSpreadsheet,
	feishuSheetsStructureGeneratedCommands.copySheet,
	feishuSheetsStructureGeneratedCommands.updateSheet,
	feishuSheetsStructureGeneratedCommands.deleteSheet,
	feishuSheetsStructureGeneratedCommands.insertSheetDimension,
	feishuSheetsStructureGeneratedCommands.updateSheetDimension,
	feishuSheetsStructureGeneratedCommands.moveSheetDimension,
	feishuSheetsStructureGeneratedCommands.deleteSheetDimension,
	feishuSheetsStructureGeneratedCommands.replaceSheetCells,
	feishuSheetsStructureGeneratedCommands.mergeSheetCells,
	feishuSheetsStructureGeneratedCommands.unmergeSheetCells,
	feishuSheetsStructureGeneratedCommands.clearSheetRange,
];
