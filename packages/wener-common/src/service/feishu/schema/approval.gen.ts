// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageSize } from './common';

export const FeishuApprovalDefinitionSearchOutputSchema = z.looseObject({
	approvals: optionalDynamicValue,
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuApprovalDefinitionOutputSchema = z.looseObject({
	approval_name: z.string().optional(),
	form: z.string().optional(),
	node_list: optionalDynamicValue,
});
export const FeishuApprovalInstanceOutputSchema = z.looseObject({
	instance_code: z.string().optional(),
	definition_code: z.string().optional(),
	definition_name: z.string().optional(),
	status: z.string().optional(),
	user_id: z.string().optional(),
	serial_number: z.string().optional(),
	start_time: FeishuLooseScalarSchema.optional(),
	end_time: FeishuLooseScalarSchema.optional(),
});
export const FeishuApprovalCreateInstanceOutputSchema = z.looseObject({
	instance_code: z.string().optional(),
	instance_link: z.string().optional(),
});
export const FeishuApprovalInstancePageOutputSchema = z.looseObject({
	instances: optionalDynamicValue,
	count: FeishuLooseScalarSchema.optional(),
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuApprovalTaskPageOutputSchema = z.looseObject({
	tasks: optionalDynamicValue,
	count: FeishuLooseScalarSchema.optional(),
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuApprovalEmptyOutputSchema = z.looseObject({});

export const FeishuSearchApprovalDefinitionsInputSchema = z.strictObject({
	dryRun,
	keyword: z.string().trim().min(1).max(256).optional(),
	locale: z.enum(['zh-CN', 'en-US', 'ja-JP']).optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.default({});

export const FeishuGetApprovalDefinitionInputSchema = z.strictObject({
	approvalCode: feishuSpecSchemas.pathId,
	locale: z.enum(['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU']).optional(),
});

export const FeishuGetApprovalInstanceInputSchema = z.strictObject({
	instanceCode: feishuSpecSchemas.pathId,
	locale: z.enum(['zh-CN', 'en-US', 'ja-JP', 'zh-HK', 'zh-TW', 'de-DE', 'es-ES', 'fr-FR', 'id-ID', 'it-IT', 'ko-KR', 'pt-BR', 'th-TH', 'vi-VN', 'ms-MY', 'ru-RU']).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
});

export const FeishuListInitiatedApprovalInstancesInputSchema = z.strictObject({
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	locale: z.enum(['zh-CN', 'en-US', 'ja-JP']).optional(),
	definitionCode: feishuSpecSchemas.pathId.optional(),
	startTimestamp: feishuSpecSchemas.unixSeconds.optional(),
	endTimestamp: feishuSpecSchemas.unixSeconds.optional(),
	keyword: z.string().trim().min(1).max(256).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
})
	.default({});

export const FeishuCreateApprovalInstanceInputSchema = z.strictObject({
	dryRun,
	approvalCode: feishuSpecSchemas.pathId,
	form: z.string().min(1).max(262144).optional(),
	nodeApproverList: feishuSpecSchemas.jsonArrayString.optional(),
	nodeCcList: feishuSpecSchemas.jsonArrayString.optional(),
	uuid: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuCancelApprovalInstanceInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
});

export const FeishuCcApprovalInstanceInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	ccUserIds: z.array(feishuSpecSchemas.id).min(1).max(50),
	comment: z.string().min(1).max(2000).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
});

export const FeishuQueryApprovalTasksInputSchema = z.strictObject({
	topic: z.string().regex(new RegExp('^(?:1|2|17|18)$', 'u'), 'must be one of 1, 2, 17, 18'),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
	locale: z.enum(['zh-CN', 'en-US', 'ja-JP']).optional(),
	definitionCode: feishuSpecSchemas.pathId.optional(),
	startTimestamp: feishuSpecSchemas.unixSeconds.optional(),
	endTimestamp: feishuSpecSchemas.unixSeconds.optional(),
	keyword: z.string().trim().min(1).max(256).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
});

export const FeishuApproveApprovalTaskInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
	form: z.string().min(1).max(262144).optional(),
	comment: z.string().min(1).max(2000).optional(),
});

export const FeishuRejectApprovalTaskInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
	comment: z.string().min(1).max(2000).optional(),
});

export const FeishuTransferApprovalTaskInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
	transferUserId: feishuSpecSchemas.id,
	comment: z.string().min(1).max(2000).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
});

export const FeishuRemindApprovalTasksInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskIds: z.array(feishuSpecSchemas.pathId).min(1).max(50),
	comment: z.string().min(1).max(2000).optional(),
});

export const FeishuAddSignApprovalTaskInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
	addSignUserIds: z.array(feishuSpecSchemas.id).min(1).max(50),
	addSignType: z.string().regex(new RegExp('^[123]$', 'u'), 'must be 1 (before), 2 (after) or 3 (parallel)'),
	approvalMethod: z.number().int().min(1).max(3).optional(),
	comment: z.string().min(1).max(2000).optional(),
	userIdType: z.enum(['open_id', 'union_id', 'user_id', 'user_key']).optional(),
});

export const FeishuRollbackApprovalTaskInputSchema = z.strictObject({
	dryRun,
	instanceCode: feishuSpecSchemas.pathId,
	taskId: feishuSpecSchemas.pathId,
	nodeIds: z.array(feishuSpecSchemas.pathId).min(1).max(50),
	comment: z.string().min(1).max(2000).optional(),
});
