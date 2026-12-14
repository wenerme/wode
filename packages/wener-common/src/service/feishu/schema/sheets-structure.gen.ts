// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemaChecks, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue } from './common';

export const FeishuCreatedSpreadsheetSchema = z.looseObject({
	spreadsheet_token: z.string().optional(),
	title: z.string().optional(),
	folder_token: z.string().optional(),
	url: z.string().optional(),
});
export const FeishuCreateSpreadsheetOutputSchema = z.looseObject({
	spreadsheet: FeishuCreatedSpreadsheetSchema,
});
export const FeishuSheetsBatchUpdateOutputSchema = z.looseObject({
	replies: optionalDynamicValue,
});
export const FeishuSheetDimensionEmptyOutputSchema = z.looseObject({});
export const FeishuDeleteSheetDimensionOutputSchema = z.looseObject({
	delCount: FeishuLooseScalarSchema.optional(),
	majorDimension: z.string().optional(),
});
export const FeishuReplaceSheetCellsResultSchema = z.looseObject({
	matched_cells: optionalDynamicValue,
	matched_formula_cells: optionalDynamicValue,
	rows_count: FeishuLooseScalarSchema.optional(),
});
export const FeishuReplaceSheetCellsOutputSchema = z.looseObject({
	replace_result: FeishuReplaceSheetCellsResultSchema.optional(),
});
export const FeishuSheetTokenOutputSchema = z.looseObject({
	spreadsheetToken: z.string().optional(),
});
export const FeishuClearSheetRangeOutputSchema = z.looseObject({
	revision: FeishuLooseScalarSchema.optional(),
	spreadsheetToken: z.string().optional(),
	updatedRange: z.string().optional(),
	updatedRows: FeishuLooseScalarSchema.optional(),
	updatedColumns: FeishuLooseScalarSchema.optional(),
	updatedCells: FeishuLooseScalarSchema.optional(),
});

export const FeishuCreateSpreadsheetInputSchema = z.strictObject({
	dryRun,
	title: z.string().trim().min(1).max(255).optional(),
	folderToken: feishuSpecSchemas.cloudToken.optional(),
	withoutMount: z.boolean().optional(),
})
	.default({});

export const FeishuCopySheetInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	title: z.string().trim().min(1).max(255).optional(),
});

export const FeishuUpdateSheetInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	title: z.string().trim().min(1).max(100).optional(),
	index: z.number().int().min(0).max(10000).optional(),
	hidden: z.boolean().optional(),
	frozenRowCount: z.number().int().min(0).max(10000).optional(),
	frozenColCount: z.number().int().min(0).max(10000).optional(),
})
	.refine(
		(value) => (['title', 'index', 'hidden', 'frozenRowCount', 'frozenColCount'] as const).some((key) => value[key] !== undefined),
		'Provide at least one sheet property to update',
	);

export const FeishuDeleteSheetInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
});

export const FeishuInsertSheetDimensionInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	majorDimension: z.enum(['ROWS', 'COLUMNS']),
	startIndex: z.number().int().min(0).max(1000000),
	endIndex: z.number().int().min(1).max(1000000),
	inheritStyle: z.enum(['BEFORE', 'AFTER']).optional(),
})
	.refine(feishuSpecSchemaChecks.sheetHalfOpenDimensionRange, 'endIndex must be greater than startIndex and span at most 5000 rows or columns');

export const FeishuUpdateSheetDimensionInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	majorDimension: z.enum(['ROWS', 'COLUMNS']),
	startIndex: z.number().int().min(1).max(1000000),
	endIndex: z.number().int().min(1).max(1000000),
	hidden: z.boolean().optional(),
	fixedSize: z.number().int().min(0).max(10000).optional(),
})
	.refine(feishuSpecSchemaChecks.sheetInclusiveDimensionRange, 'endIndex must be at least startIndex and span at most 5000 rows or columns')
	.refine(
		(value) => (['hidden', 'fixedSize'] as const).some((key) => value[key] !== undefined),
		'Provide hidden or fixedSize',
	);

export const FeishuMoveSheetDimensionInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	majorDimension: z.enum(['ROWS', 'COLUMNS']),
	startIndex: z.number().int().min(0).max(1000000),
	endIndex: z.number().int().min(1).max(1000000),
	destinationIndex: z.number().int().min(0).max(1000000),
})
	.refine(feishuSpecSchemaChecks.sheetHalfOpenDimensionRange, 'endIndex must be greater than startIndex and span at most 5000 rows or columns')
	.refine(feishuSpecSchemaChecks.sheetMoveDestinationOutsideSource, 'destinationIndex must fall outside the source range [startIndex, endIndex]');

export const FeishuDeleteSheetDimensionInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	majorDimension: z.enum(['ROWS', 'COLUMNS']),
	startIndex: z.number().int().min(1).max(1000000),
	endIndex: z.number().int().min(1).max(1000000),
})
	.refine(feishuSpecSchemaChecks.sheetInclusiveDimensionRange, 'endIndex must be at least startIndex and span at most 5000 rows or columns');

export const FeishuReplaceSheetCellsInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	sheetId: feishuSpecSchemas.cloudToken,
	range: feishuSpecSchemas.sheetCellRange,
	find: z.string().min(1).max(1024),
	replacement: z.string().min(0).max(1024),
	matchCase: z.boolean().optional(),
	matchEntireCell: z.boolean().optional(),
	searchByRegex: z.boolean().optional(),
	includeFormulas: z.boolean().optional(),
})
	.refine(feishuSpecSchemaChecks.sheetRangeMatchesSheetId, 'range sheet prefix must match sheetId');

export const FeishuMergeSheetCellsInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	range: feishuSpecSchemas.sheetCellRange,
	mergeType: z.enum(['MERGE_ALL', 'MERGE_ROWS', 'MERGE_COLUMNS']),
});

export const FeishuUnmergeSheetCellsInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	range: feishuSpecSchemas.sheetCellRange,
});

export const FeishuClearSheetRangeInputSchema = z.strictObject({
	dryRun,
	spreadsheetToken: feishuSpecSchemas.cloudToken,
	range: feishuSpecSchemas.sheetClearRange,
});
