// Generated from larksuite/cli internal/registry/catalog @ b2b43630c560b00b5634e5614826801a94e1ae40 (MIT License, Copyright (c) 2026 Lark Technologies Pte. Ltd.). Do not edit.
// Regenerate: FEISHU_OPENAPI_CATALOG=<internal/registry/catalog> FEISHU_OPENAPI_COMMIT=<sha> node --import tsx packages/wener-client/scripts/generate-feishu-openapi.ts
import { z } from 'zod';
import type { FeishuApiSchemas } from '../types';

export const FeishuApiSheets = {
	'sheets.spreadsheet.sheet.filters.create': {
		pathParams: z.strictObject({
			sheet_id: z.union([z.string(), z.number().transform(String)]).describe('Sheet ID'),
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Spreadsheet token'),
		}),
		body: z.looseObject({
			col: z.string().describe('Column with set filter conditions'),
			condition: z.looseObject({
				compare_type: z.string().describe('Comparison type').optional(),
				expected: z.array(z.unknown()).describe('Filter parameter').optional(),
				filter_type: z.string().describe('Filter type'),
			}).describe('Filter conditions'),
			range: z.string().describe('Range the filter applies to'),
		}),
	},
	'sheets.spreadsheet.sheet.filters.delete': {
		pathParams: z.strictObject({
			sheet_id: z.union([z.string(), z.number().transform(String)]).describe('Sheet ID'),
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Spreadsheet token'),
		}),
	},
	'sheets.spreadsheet.sheet.filters.get': {
		pathParams: z.strictObject({
			sheet_id: z.union([z.string(), z.number().transform(String)]).describe('Sheet ID'),
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Spreadsheet token'),
		}),
		response: z.looseObject({
			sheet_filter_info: z.looseObject({
				filter_infos: z.array(z.looseObject({
					col: z.string().describe('Columns with set filter conditions').optional(),
					conditions: z.array(z.unknown()).describe('Filter conditions').optional(),
				})).describe('Sheet filter conditions').optional(),
				filtered_out_rows: z.array(z.unknown()).describe('Rows filtered out by the filter condition, indexed from 1').optional(),
				range: z.string().describe('Range').optional(),
			}).describe('Filter information').optional(),
		}),
	},
	'sheets.spreadsheet.sheet.filters.update': {
		pathParams: z.strictObject({
			sheet_id: z.union([z.string(), z.number().transform(String)]).describe('Sheet ID'),
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Spreadsheet token'),
		}),
		body: z.looseObject({
			col: z.string().describe('Column with updated filter conditions'),
			condition: z.looseObject({
				compare_type: z.string().describe('Comparison type').optional(),
				expected: z.array(z.unknown()).describe('Filter parameter').optional(),
				filter_type: z.string().describe('Filter type'),
			}).describe('Filter conditions'),
		}),
	},
	'sheets.spreadsheet.sheets.find': {
		pathParams: z.strictObject({
			sheet_id: z.union([z.string(), z.number().transform(String)]).describe('Sheet ID'),
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Spreadsheet token'),
		}),
		body: z.looseObject({
			find: z.string().describe('String to find'),
			find_condition: z.looseObject({
				include_formulas: z.boolean().describe('Whether to search only cell formulas').optional(),
				match_case: z.boolean().describe('Whether to ignore the case of the search string').optional(),
				match_entire_cell: z.boolean().describe('Whether the string must match the entire cell').optional(),
				range: z.string().describe('Search range in the form `<sheetId>!<start>:<end>`: `sheetId` is the worksheet ID (obtained via the Query worksheets AP…'),
				search_by_regex: z.boolean().describe('Whether to search with a regular expression').optional(),
			}).describe('Search conditions'),
		}),
		response: z.looseObject({
			find_result: z.looseObject({
				matched_cells: z.array(z.unknown()).describe('Array of cells that meet the search conditions, not including formulas, such as: ["A1", "A2"...]').optional(),
				matched_formula_cells: z.array(z.unknown()).describe('Array of cells that meet the search conditions including formulas, such as: ["B3", "H7"...]').optional(),
				rows_count: z.number().int().describe('Total rows that meet search conditions').optional(),
			}).describe('Search return information that matches conditions').optional(),
		}),
	},
	'sheets.spreadsheets.create': {
		body: z.looseObject({
			folder_token: z.string().describe('Folder token').optional(),
			title: z.string().describe('Spreadsheet title').optional(),
			without_mount: z.boolean().describe('是否挂载到云空间').optional(),
		}),
		response: z.looseObject({
			spreadsheet: z.looseObject({
				folder_token: z.string().describe('Folder token').optional(),
				spreadsheet_token: z.string().describe('Spreadsheet token').optional(),
				title: z.string().describe('Spreadsheet title').optional(),
				url: z.string().describe('Document URL').optional(),
				without_mount: z.boolean().describe('是否挂载到云空间').optional(),
			}).describe('Spreadsheet\'s information').optional(),
		}),
	},
	'sheets.spreadsheets.get': {
		pathParams: z.strictObject({
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Table token'),
		}),
		query: z.looseObject({
			user_id_type: z.enum(['user_id', 'union_id', 'open_id']).describe('此次调用中使用的用户ID的类型').optional(),
		}),
		response: z.looseObject({
			spreadsheet: z.looseObject({
				owner_id: z.string().describe('Spreadsheet owner ID').optional(),
				title: z.string().describe('Spreadsheet title').optional(),
				token: z.string().describe('Spreadsheet token').optional(),
				url: z.string().describe('Spreadsheet url').optional(),
			}).describe('Spreadsheet information').optional(),
		}),
	},
	'sheets.spreadsheets.patch': {
		pathParams: z.strictObject({
			spreadsheet_token: z.union([z.string(), z.number().transform(String)]).describe('Table token'),
		}),
		body: z.looseObject({
			title: z.string().describe('Table title').optional(),
		}),
	},
} satisfies Record<string, FeishuApiSchemas>;
