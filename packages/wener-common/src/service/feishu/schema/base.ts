import {
	FEISHU_BITABLE_FIELDS_PAGE_MAX,
	FEISHU_BITABLE_RECORDS_PAGE_MAX,
	FEISHU_BITABLE_TABLES_PAGE_MAX,
} from '@wener/client/feishu/server';
import { z } from 'zod';
import { cloudToken, FeishuUserIdTypeSchema, pageOf, pageSize, pageToken } from './common';

/**
 * Base (bitable) reads: an app by its token (the last segment of a `/base/<token>` link), its tables, their fields
 * and records. Nothing here writes. Field names are the table's own and are matched exactly by Feishu, so they are
 * never trimmed.
 */
export { FEISHU_BITABLE_FIELDS_PAGE_MAX, FEISHU_BITABLE_RECORDS_PAGE_MAX, FEISHU_BITABLE_TABLES_PAGE_MAX };

export const FeishuBaseAppTokenSchema = cloudToken;
export const FeishuBaseTableIdSchema = cloudToken;
export const FeishuBaseViewIdSchema = cloudToken;
export const FeishuBaseFieldNameSchema = z.string().min(1).max(1000);

/** A filter or sort object with an unknown key is refused; the message never names the key, which the caller chose. */
const unknownKey = {
	error: (issue: { code?: string }) => (issue.code === 'unrecognized_keys' ? 'has an unknown key' : undefined),
};
export const FeishuBaseFilterOperatorSchema = z.enum([
	'is',
	'isNot',
	'contains',
	'doesNotContain',
	'isEmpty',
	'isNotEmpty',
	'isGreater',
	'isGreaterEqual',
	'isLess',
	'isLessEqual',
	'like',
	'in',
]);
const condition = z.strictObject(
	{
		field_name: FeishuBaseFieldNameSchema,
		operator: FeishuBaseFilterOperatorSchema,
		value: z.array(z.string().max(10_000)).max(1000).optional(),
	},
	unknownKey,
);
const conditionGroup = {
	conjunction: z.enum(['and', 'or']),
	conditions: z.array(condition).max(100).optional(),
};
/** A record search filter as Feishu takes it (`conjunction`, `conditions`, one level of `children`). */
export const FeishuBaseFilterSchema = z.strictObject(
	{ ...conditionGroup, children: z.array(z.strictObject(conditionGroup, unknownKey)).max(100).optional() },
	unknownKey,
);
/** Sort keys in priority order; Feishu takes at most 100. */
export const FeishuBaseSortSchema = z
	.array(z.strictObject({ field_name: FeishuBaseFieldNameSchema, desc: z.boolean().optional() }, unknownKey))
	.min(1)
	.max(100);

export const FeishuBaseAppSchema = z.looseObject({
	app_token: z.string().optional(),
	name: z.string().optional(),
	revision: z.number().optional(),
	is_advanced: z.boolean().optional(),
	time_zone: z.string().optional(),
});
export const FeishuBaseTableSchema = z.looseObject({
	table_id: z.string().optional(),
	name: z.string().optional(),
	revision: z.number().optional(),
});
export const FeishuBaseFieldSchema = z.looseObject({
	field_id: z.string().optional(),
	field_name: z.string().optional(),
	type: z.number().optional(),
	ui_type: z.string().optional(),
	is_primary: z.boolean().optional(),
});
/** A record: its ID and the values it carries, keyed by field name, as returned. */
export const FeishuBaseRecordSchema = z.looseObject({
	record_id: z.string(),
	fields: z.record(z.string(), z.unknown()).optional(),
});

export const FeishuGetBaseAppInputSchema = z.strictObject({ appToken: FeishuBaseAppTokenSchema });
export const FeishuGetBaseAppOutputSchema = z.looseObject({ app: FeishuBaseAppSchema });

export const FeishuListBaseTablesInputSchema = z.strictObject({
	appToken: FeishuBaseAppTokenSchema,
	pageSize: pageSize(FEISHU_BITABLE_TABLES_PAGE_MAX),
	pageToken,
});
export const FeishuListBaseTablesOutputSchema = pageOf(FeishuBaseTableSchema);

export const FeishuListBaseFieldsInputSchema = z.strictObject({
	appToken: FeishuBaseAppTokenSchema,
	tableId: FeishuBaseTableIdSchema,
	/** Only the fields of this view. */
	viewId: FeishuBaseViewIdSchema.optional(),
	pageSize: pageSize(FEISHU_BITABLE_FIELDS_PAGE_MAX),
	pageToken,
});
export const FeishuListBaseFieldsOutputSchema = pageOf(FeishuBaseFieldSchema);

export const FeishuSearchBaseRecordsInputSchema = z
	.strictObject({
		appToken: FeishuBaseAppTokenSchema,
		tableId: FeishuBaseTableIdSchema,
		/** Records of this view, in its order; Feishu ignores it under a filter or sort, so that is refused. */
		viewId: FeishuBaseViewIdSchema.optional(),
		/** Only these fields, by exact name. */
		fieldNames: z.array(FeishuBaseFieldNameSchema).min(1).max(200).optional(),
		filter: FeishuBaseFilterSchema.optional(),
		sort: FeishuBaseSortSchema.optional(),
		/** Also return created/modified time and user fields. */
		automaticFields: z.boolean().optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
		pageSize: pageSize(FEISHU_BITABLE_RECORDS_PAGE_MAX),
		pageToken,
	})
	.refine((input) => input.viewId === undefined || (input.filter === undefined && input.sort === undefined), {
		path: ['viewId'],
		message: 'cannot be combined with filter or sort, which make Feishu ignore the view',
	});
export const FeishuSearchBaseRecordsOutputSchema = pageOf(FeishuBaseRecordSchema).extend({
	total: z.number().optional(),
});

export * from './base-write.gen';
