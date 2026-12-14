// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { z } from 'zod';
import { FeishuLooseScalarSchema, feishuSpecSchemas } from '../spec-runtime';
import { dryRun, optionalDynamicValue, pageOf, pageSize } from './common';

export const FeishuVcMeetingSchema = z.looseObject({
	id: z.string().optional(),
	topic: z.string().optional(),
	meeting_no: z.string().optional(),
	start_time: FeishuLooseScalarSchema.optional(),
	end_time: FeishuLooseScalarSchema.optional(),
	status: FeishuLooseScalarSchema.optional(),
});
export const FeishuVcMeetingOutputSchema = z.looseObject({
	meeting: FeishuVcMeetingSchema,
	related_artifacts: z.looseObject({}).optional(),
});
export const FeishuVcSearchItemSchema = z.looseObject({
	id: z.string().optional(),
	display_info: z.string().optional(),
	meta_data: z.looseObject({}).optional(),
});
export const FeishuVcSearchPageOutputSchema = pageOf(FeishuVcSearchItemSchema);
export const FeishuVcRecordingOutputSchema = z.looseObject({
	recording: z.looseObject({}).optional(),
});
export const FeishuVcActiveMeetingsOutputSchema = z.looseObject({
	meeting: z.looseObject({}).optional(),
	meetings: optionalDynamicValue,
});
export const FeishuVcEventsPageOutputSchema = z.looseObject({
	meeting: z.looseObject({}).optional(),
	events: optionalDynamicValue,
	hasMore: z.boolean().optional(),
	pageToken: z.string().optional(),
	has_more: z.boolean().optional(),
	page_token: z.string().optional(),
});
export const FeishuVcReserveOutputSchema = z.looseObject({
	reserve: z.looseObject({}).optional(),
});
export const FeishuVcGenericOutputSchema = z.looseObject({});

export const FeishuGetVcMeetingInputSchema = z.strictObject({
	meetingId: feishuSpecSchemas.positiveIntId,
	withParticipants: z.boolean().optional(),
	withMeetingAbility: z.boolean().optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
	queryMode: z.number().int().min(0).max(1).optional(),
});

export const FeishuSearchVcMeetingsInputSchema = z.strictObject({
	query: z.string().trim().min(1).max(50).optional(),
	participantIds: z.array(feishuSpecSchemas.id).min(1).max(50).optional(),
	organizerIds: z.array(feishuSpecSchemas.id).min(1).max(50).optional(),
	roomIds: z.array(feishuSpecSchemas.id).min(1).max(50).optional(),
	startTime: feishuSpecSchemas.taskTime.optional(),
	endTime: feishuSpecSchemas.taskTime.optional(),
	pageSize: pageSize(30),
	pageToken: feishuSpecSchemas.pageToken.optional(),
})
	.refine(
		(value) => (['query', 'participantIds', 'organizerIds', 'roomIds', 'startTime', 'endTime'] as const).some((key) => value[key] !== undefined),
		'Provide at least one search filter',
	);

export const FeishuGetVcMeetingRecordingInputSchema = z.strictObject({
	meetingId: feishuSpecSchemas.positiveIntId,
});

export const FeishuListVcActiveMeetingsInputSchema = z.strictObject({
	userId: feishuSpecSchemas.id.optional(),
})
	.default({});

export const FeishuListVcMeetingEventsInputSchema = z.strictObject({
	meetingId: feishuSpecSchemas.positiveIntId,
	startTime: feishuSpecSchemas.unixSeconds.optional(),
	endTime: feishuSpecSchemas.unixSeconds.optional(),
	pageSize: pageSize(100),
	pageToken: feishuSpecSchemas.pageToken.optional(),
});

export const FeishuJoinVcMeetingInputSchema = z.strictObject({
	dryRun,
	meetingNo: z.string().trim().regex(new RegExp('^\\d{9}$', 'u'), 'must be a 9-digit meeting number'),
	password: z.string().trim().min(1).max(32).optional(),
	callId: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuInviteVcMeetingInputSchema = z.strictObject({
	dryRun,
	meetingId: feishuSpecSchemas.positiveIntId,
	invitees: feishuSpecSchemas.jsonArrayString,
	inviteType: z.number().int().min(1).max(10).optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuLeaveVcMeetingInputSchema = z.strictObject({
	dryRun,
	meetingId: feishuSpecSchemas.positiveIntId,
});

export const FeishuEndVcMeetingInputSchema = z.strictObject({
	dryRun,
	meetingId: feishuSpecSchemas.positiveIntId,
});

export const FeishuSendVcMeetingMessageInputSchema = z.strictObject({
	dryRun,
	meetingId: feishuSpecSchemas.positiveIntId,
	msgType: z.string().regex(new RegExp('^(?:text|emoji)$', 'u'), 'must be text or emoji'),
	content: z.string().min(1).max(4000),
	uuid: feishuSpecSchemas.clientToken.optional(),
});

export const FeishuControlVcMeetingCountdownInputSchema = z.strictObject({
	dryRun,
	meetingId: feishuSpecSchemas.positiveIntId,
	action: z.string().regex(new RegExp('^(?:start|extend|stop)$', 'u'), 'must be start, extend or stop'),
	duration: z.number().int().min(1).max(86400).optional(),
	needPlayAudioAtEnd: z.boolean().optional(),
	reminderBeforeEnd: z.number().int().min(0).max(3600).optional(),
});

export const FeishuGetVcReserveInputSchema = z.strictObject({
	reserveId: feishuSpecSchemas.positiveIntId,
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuCreateVcReserveInputSchema = z.strictObject({
	dryRun,
	endTime: feishuSpecSchemas.epochSeconds,
	ownerId: feishuSpecSchemas.id.optional(),
	meetingSettings: feishuSpecSchemas.jsonObject.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
});

export const FeishuUpdateVcReserveInputSchema = z.strictObject({
	dryRun,
	reserveId: feishuSpecSchemas.positiveIntId,
	endTime: feishuSpecSchemas.epochSeconds.optional(),
	meetingSettings: feishuSpecSchemas.jsonObject.optional(),
	userIdType: feishuSpecSchemas.userIdType.optional(),
})
	.refine(
		(value) => (['endTime', 'meetingSettings'] as const).some((key) => value[key] !== undefined),
		'Provide --end-time or --settings to update',
	);

export const FeishuDeleteVcReserveInputSchema = z.strictObject({
	dryRun,
	reserveId: feishuSpecSchemas.positiveIntId,
});
