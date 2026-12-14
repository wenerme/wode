import { z } from 'zod';
import { FEISHU_SHEETS_MAX_CELL, FEISHU_SHEETS_MAX_COLUMNS, FEISHU_SHEETS_MAX_ROWS } from '../sheets-values';
import { cloudToken, dryRun, FeishuUserIdTypeSchema } from './common';

export const FeishuGetSpreadsheetInputSchema = z.strictObject({
	spreadsheetToken: cloudToken,
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuGetSpreadsheetOutputSchema = z.looseObject({
	spreadsheet: z
		.looseObject({ token: z.string().optional(), title: z.string().optional(), owner_id: z.string().optional() })
		.optional(),
});
export const FeishuListSheetsInputSchema = z.strictObject({ spreadsheetToken: cloudToken });
/** A sheet of a spreadsheet as `sheets/query` lists it; `resource_type` is `sheet` for a grid. Commands check the ID. */
export const FeishuSheetSchema = z.looseObject({
	sheet_id: z.string().optional(),
	title: z.string().optional(),
	index: z.number().optional(),
	hidden: z.boolean().optional(),
	resource_type: z.string().optional(),
	grid_properties: z
		.looseObject({
			row_count: z.number().optional(),
			column_count: z.number().optional(),
			frozen_row_count: z.number().optional(),
			frozen_column_count: z.number().optional(),
		})
		.optional(),
});
export const FeishuListSheetsOutputSchema = z.looseObject({ sheets: z.array(FeishuSheetSchema) });
export const FeishuSheetValueRenderSchema = z.enum(['ToString', 'FormattedValue', 'Formula', 'UnformattedValue']);
export const FeishuSheetDateTimeRenderSchema = z.enum(['FormattedString', 'Serial']);
export const FeishuReadSpreadsheetValuesInputSchema = z.strictObject({
	spreadsheetToken: cloudToken,
	range: z
		.string()
		.trim()
		.min(1)
		.max(1024)
		.refine((value) => value !== '.' && value !== '..', 'Invalid cell range'),
	valueRenderOption: FeishuSheetValueRenderSchema.optional(),
	dateTimeRenderOption: FeishuSheetDateTimeRenderSchema.optional(),
});
export const FeishuReadSpreadsheetValuesOutputSchema = z.looseObject({
	revision: z.number().optional(),
	spreadsheetToken: z.string().optional(),
	valueRange: z.looseObject({ range: z.string().optional(), values: z.array(z.array(z.unknown())).optional() }),
});

export const FeishuFindSheetCellsInputSchema = z.strictObject({
	spreadsheetToken: cloudToken,
	sheetId: cloudToken,
	find: z.string().min(1).max(1024),
	range: z.string().trim().min(1).max(1024),
	matchCase: z.boolean().optional(),
	matchEntireCell: z.boolean().optional(),
	searchByRegex: z.boolean().optional(),
	includeFormulas: z.boolean().optional(),
});
export const FeishuFindSheetCellsOutputSchema = z.looseObject({
	find_result: z
		.looseObject({
			matched_cells: z.array(z.unknown()).optional(),
			matched_formula_cells: z.array(z.unknown()).optional(),
			rows_count: z.number().optional(),
		})
		.optional(),
});

/** A write range with a sheet prefix and a start cell, optionally an end cell: `SHEET_ID!A1` or `SHEET_ID!A1:C3`. */
export const FeishuSheetWriteRangeSchema = z
	.string()
	.regex(/^[A-Za-z0-9_-]{1,64}![A-Z]{1,3}[1-9][0-9]{0,6}(?::[A-Z]{1,3}[1-9][0-9]{0,6})?$/u);
/** A cell: text (at most 50000 characters), number, boolean, empty, or a typed object (formula, link, mention). */
export const FeishuSheetCellSchema = z.union([
	z.string().max(FEISHU_SHEETS_MAX_CELL),
	z.number(),
	z.boolean(),
	z.null(),
	z.looseObject({}),
]);
const sheetValues = z
	.array(z.array(FeishuSheetCellSchema).max(FEISHU_SHEETS_MAX_COLUMNS))
	.min(1)
	.max(FEISHU_SHEETS_MAX_ROWS);
export const FeishuSheetInsertDataOptionSchema = z.enum(['OVERWRITE', 'INSERT_ROWS']);
const revisionAndToken = { revision: z.number().optional(), spreadsheetToken: z.string().optional() };
const updated = {
	updatedRange: z.string(),
	updatedRows: z.number().optional(),
	updatedColumns: z.number().optional(),
	updatedCells: z.number().optional(),
};

const valuesShape = { spreadsheetToken: cloudToken, range: FeishuSheetWriteRangeSchema, values: sheetValues };
export const FeishuWriteSpreadsheetValuesInputSchema = z.strictObject({ dryRun, ...valuesShape });
export const FeishuWriteSpreadsheetValuesOutputSchema = z.looseObject({ ...revisionAndToken, ...updated });
export const FeishuAppendSpreadsheetValuesInputSchema = z.strictObject({
	dryRun,
	...valuesShape,
	insertDataOption: FeishuSheetInsertDataOptionSchema.optional(),
});
export const FeishuAppendSpreadsheetValuesOutputSchema = z.looseObject({
	...revisionAndToken,
	tableRange: z.string().optional(),
	updates: z.looseObject(updated),
});
export const FeishuAddSheetInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: cloudToken,
	/** A local bound; the upstream title limit is not documented on the operate-sheets page. */
	title: z.string().trim().min(1).max(255),
	index: z.number().int().min(0).max(10_000).optional(),
});
export const FeishuAddSheetOutputSchema = z.looseObject({
	replies: z.array(
		z.looseObject({
			addSheet: z
				.looseObject({
					properties: z.looseObject({
						sheetId: z.string(),
						title: z.string().optional(),
						index: z.number().optional(),
					}),
				})
				.optional(),
		}),
	),
});

export * from './sheets-structure.gen';
