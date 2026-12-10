// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageOf, pageSize } from './common';

export const FeishuBaseWriteAppSchema = z.looseObject({
	app_token: z.string().optional(),
	name: z.string().optional(),
	revision: FeishuLooseScalarSchema.optional(),
	folder_token: z.string().optional(),
	url: z.string().optional(),
	default_table_id: z.string().optional(),
	is_advanced: z.boolean().optional(),
	time_zone: z.string().optional(),
});
export const FeishuBaseWriteAppOutputSchema = z.looseObject({
	app: FeishuBaseWriteAppSchema,
});
export const FeishuBaseCreateTableOutputSchema = z.looseObject({
	table_id: z.string().optional(),
	default_view_id: z.string().optional(),
	field_id_list: optionalDynamicValue,
});
export const FeishuBaseRenameTableOutputSchema = z.looseObject({
	name: z.string().optional(),
});
export const FeishuBaseDeleteTableOutputSchema = z.looseObject({});
export const FeishuBaseWriteFieldSchema = z.looseObject({
	field_id: z.string().optional(),
	field_name: z.string().optional(),
	type: FeishuLooseScalarSchema.optional(),
	ui_type: z.string().optional(),
	is_primary: z.boolean().optional(),
	property: optionalDynamicValue,
	description: optionalDynamicValue,
});
export const FeishuBaseWriteFieldOutputSchema = z.looseObject({
	field: FeishuBaseWriteFieldSchema,
});
export const FeishuBaseDeleteFieldOutputSchema = z.looseObject({
	field_id: z.string().optional(),
	deleted: z.boolean().optional(),
});
export const FeishuBaseViewSchema = z.looseObject({
	view_id: z.string().optional(),
	view_name: z.string().optional(),
	view_type: z.string().optional(),
	property: optionalDynamicValue,
});
export const FeishuBaseViewOutputSchema = z.looseObject({
	view: FeishuBaseViewSchema,
});
export const FeishuBaseViewPageOutputSchema = pageOf(FeishuBaseViewSchema);
export const FeishuBaseDeleteViewOutputSchema = z.looseObject({});
export const FeishuBaseWriteRecordSchema = z.looseObject({
	record_id: z.string().optional(),
	fields: optionalDynamicValue,
	shared_url: z.string().optional(),
	record_url: z.string().optional(),
});
export const FeishuBaseWriteRecordOutputSchema = z.looseObject({
	record: FeishuBaseWriteRecordSchema,
});
export const FeishuBaseRecordsOutputSchema = z.looseObject({
	records: optionalDynamicValue,
	forbidden_record_ids: optionalDynamicValue,
	absent_record_ids: optionalDynamicValue,
});
export const FeishuBaseDeleteRecordOutputSchema = z.looseObject({
	deleted: z.boolean().optional(),
	record_id: z.string().optional(),
});
export const FeishuBaseBatchDeleteRecordsOutputSchema = z.looseObject({
	records: optionalDynamicValue,
});

export const FeishuCreateBaseAppInputSchema = z.strictObject({
	dryRun,
	name: z.string().trim().min(1).max(255).optional(),
	folderToken: feishuSpecSchemas.cloudToken.optional(),
	timeZone: z.string().trim().min(1).max(64).optional(),
})
	.default({});

export const FeishuCopyBaseAppInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	name: z.string().trim().min(1).max(255).optional(),
	folderToken: feishuSpecSchemas.cloudToken.optional(),
	withoutContent: z.boolean().optional(),
	timeZone: z.string().trim().min(1).max(64).optional(),
});

export const FeishuUpdateBaseAppInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	name: z.string().trim().min(1).max(255).optional(),
	isAdvanced: z.boolean().optional(),
})
	.refine(
		(value) => (['name', 'isAdvanced'] as const).some((key) => value[key] !== undefined),
		'Provide name or isAdvanced to update',
	);

export const FeishuCreateBaseTableInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	name: z.string().trim().min(1).max(100),
	defaultViewName: z.string().trim().min(1).max(100).optional(),
	fields: feishuSpecSchemas.baseTableFields.optional(),
});

export const FeishuRenameBaseTableInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	name: z.string().trim().min(1).max(100),
});

export const FeishuDeleteBaseTableInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
});

export const FeishuCreateBaseFieldInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	fieldName: z.string().trim().min(1).max(1000),
	type: z.number().int().min(1).max(10000),
	uiType: z.string().trim().min(1).max(64).optional(),
	property: feishuSpecSchemas.jsonObject.optional(),
	description: feishuSpecSchemas.jsonObject.optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuUpdateBaseFieldInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	fieldId: feishuSpecSchemas.cloudToken,
	fieldName: z.string().trim().min(1).max(1000),
	type: z.number().int().min(1).max(10000),
	uiType: z.string().trim().min(1).max(64).optional(),
	property: feishuSpecSchemas.jsonObject.optional(),
	description: feishuSpecSchemas.jsonObject.optional(),
});

export const FeishuDeleteBaseFieldInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	fieldId: feishuSpecSchemas.cloudToken,
});

export const FeishuListBaseViewsInputSchema = z.strictObject({
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateBaseViewInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	viewName: z.string().trim().min(1).max(100),
	viewType: z.enum(['grid', 'kanban', 'gallery', 'gantt', 'form']).optional(),
});

export const FeishuDeleteBaseViewInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	viewId: feishuSpecSchemas.cloudToken,
});

export const FeishuBatchGetBaseRecordsInputSchema = z.strictObject({
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	recordIds: z.array(feishuSpecSchemas.cloudToken).min(1).max(100),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	withSharedUrl: z.boolean().optional(),
	automaticFields: z.boolean().optional(),
});

export const FeishuCreateBaseRecordInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	fields: feishuSpecSchemas.jsonObject,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
	ignoreConsistencyCheck: z.boolean().optional(),
});

export const FeishuUpdateBaseRecordInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	recordId: feishuSpecSchemas.cloudToken,
	fields: feishuSpecSchemas.jsonObject,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	ignoreConsistencyCheck: z.boolean().optional(),
});

export const FeishuDeleteBaseRecordInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	recordId: feishuSpecSchemas.cloudToken,
});

export const FeishuBatchCreateBaseRecordsInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	records: feishuSpecSchemas.baseBatchCreateRecords,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	clientToken: feishuSpecSchemas.clientToken.optional(),
	ignoreConsistencyCheck: z.boolean().optional(),
});

export const FeishuBatchUpdateBaseRecordsInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	records: feishuSpecSchemas.baseBatchUpdateRecords,
	userIdType: feishuSpecSchemas.userIdType.optional(),
	ignoreConsistencyCheck: z.boolean().optional(),
});

export const FeishuBatchDeleteBaseRecordsInputSchema = z.strictObject({
	dryRun,
	appToken: feishuSpecSchemas.cloudToken,
	tableId: feishuSpecSchemas.cloudToken,
	records: z.array(feishuSpecSchemas.cloudToken).min(1).max(500),
});
