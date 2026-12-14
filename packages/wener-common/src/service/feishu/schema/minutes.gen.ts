// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageOf, pageSize } from './common';

export const FeishuMinuteSchema = z.looseObject({
	token: z.string().optional(),
	title: z.string().optional(),
	owner_id: z.string().optional(),
	create_time: FeishuLooseScalarSchema.optional(),
	duration: FeishuLooseScalarSchema.optional(),
	url: z.string().optional(),
});
export const FeishuMinuteOutputSchema = z.looseObject({
	minute: FeishuMinuteSchema,
});
export const FeishuMinuteArtifactsOutputSchema = z.looseObject({
	summary: z.string().optional(),
	minute_todos: optionalDynamicValue,
	minute_chapters: optionalDynamicValue,
	keywords: optionalDynamicValue,
	transcript: z.string().optional(),
});
export const FeishuMinuteMediaOutputSchema = z.looseObject({
	download_url: z.string().optional(),
});
export const FeishuMinuteStatisticsOutputSchema = z.looseObject({
	statistics: z.looseObject({}).optional(),
});
export const FeishuMinuteSearchItemSchema = z.looseObject({
	token: z.string().optional(),
	display_info: z.string().optional(),
	meta_data: z.looseObject({}).optional(),
});
export const FeishuMinuteSearchPageOutputSchema = pageOf(FeishuMinuteSearchItemSchema);
export const FeishuMinuteUploadOutputSchema = z.looseObject({
	minute_token: z.string().optional(),
	minute_url: z.string().optional(),
});
export const FeishuMinuteEmptyOutputSchema = z.looseObject({});

export const FeishuGetMinuteInputSchema = z.strictObject({
	minuteToken: feishuSpecSchemas.pathId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuGetMinuteArtifactsInputSchema = z.strictObject({
	minuteToken: feishuSpecSchemas.pathId,
});

export const FeishuGetMinuteStatisticsInputSchema = z.strictObject({
	minuteToken: feishuSpecSchemas.pathId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuGetMinuteMediaInputSchema = z.strictObject({
	minuteToken: feishuSpecSchemas.pathId,
});

export const FeishuSearchMinutesInputSchema = z.strictObject({
	query: z.string().trim().min(1).max(50).optional(),
	ownerIds: z.array(feishuSpecSchemas.id).min(1).max(50).optional(),
	participantIds: z.array(feishuSpecSchemas.id).min(1).max(50).optional(),
	startTime: feishuSpecSchemas.taskTime.optional(),
	endTime: feishuSpecSchemas.taskTime.optional(),
	pageSize: pageSize(30),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.refine(
		(value) => (['query', 'ownerIds', 'participantIds', 'startTime', 'endTime'] as const).some((key) => value[key] !== undefined),
		'Provide at least one search filter',
	);

export const FeishuUploadMinuteInputSchema = z.strictObject({
	dryRun,
	fileToken: feishuSpecSchemas.cloudToken,
});

export const FeishuUpdateMinuteInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	topic: z.string().trim().min(1).max(256),
});

export const FeishuApplyMinutePermissionInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	perm: z.string().regex(new RegExp('^(?:view|edit)$', 'u'), 'must be view or edit'),
});

export const FeishuUpdateMinuteSummaryInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	summary: z.string().min(1).max(65536),
});

export const FeishuUpdateMinuteTodosInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	todoItems: feishuSpecSchemas.jsonArrayString,
});

export const FeishuReplaceMinuteSpeakerInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	toUserId: feishuSpecSchemas.id,
	fromSpeakerId: feishuSpecSchemas.id.optional(),
	fromUserId: feishuSpecSchemas.id.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['fromSpeakerId', 'fromUserId'] as const).some((key) => value[key] !== undefined),
		'Provide --from-speaker-id or --from-user-id',
	);

export const FeishuReplaceMinuteWordsInputSchema = z.strictObject({
	dryRun,
	minuteToken: feishuSpecSchemas.pathId,
	replaceWords: feishuSpecSchemas.jsonArrayString,
});
