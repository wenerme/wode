// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { previewable } from '../schema/common';
import * as s from '../schema/vc.gen';
import { bot, both, feishu, highRisk, read, write } from './meta';

export const FeishuVcContract = {
	getVcMeeting: feishu
		.input(s.FeishuGetVcMeetingInputSchema)
		.output(s.FeishuVcMeetingOutputSchema)
		.meta(read(both, 'Get VC meeting details by meeting ID.', { catalog: 'vc.meeting.get' })),
	searchVcMeetings: feishu
		.input(s.FeishuSearchVcMeetingsInputSchema)
		.output(s.FeishuVcSearchPageOutputSchema)
		.meta(read(both, 'Search historical VC meeting records by keyword, participants, organizers, rooms or time range.')),
	getVcMeetingRecording: feishu
		.input(s.FeishuGetVcMeetingRecordingInputSchema)
		.output(s.FeishuVcRecordingOutputSchema)
		.meta(read(both, 'Get recording metadata (including minute URL/token) for a VC meeting.')),
	listVcActiveMeetings: feishu
		.input(s.FeishuListVcActiveMeetingsInputSchema)
		.output(s.FeishuVcActiveMeetingsOutputSchema)
		.meta(read(both, 'Get active meeting(s) for a user.')),
	listVcMeetingEvents: feishu
		.input(s.FeishuListVcMeetingEventsInputSchema)
		.output(s.FeishuVcEventsPageOutputSchema)
		.meta(read(both, 'List in-meeting events for a VC meeting.')),
	joinVcMeeting: feishu
		.input(s.FeishuJoinVcMeetingInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(write(bot, 'Have the bot join a VC meeting by 9-digit meeting number (bot identity only).')),
	inviteVcMeeting: feishu
		.input(s.FeishuInviteVcMeetingInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(write(bot, 'Have the bot invite users to a VC meeting (bot identity only).')),
	leaveVcMeeting: feishu
		.input(s.FeishuLeaveVcMeetingInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(write(bot, 'Have the bot leave an active VC meeting (bot identity only).')),
	endVcMeeting: feishu
		.input(s.FeishuEndVcMeetingInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(highRisk(bot, 'End an active VC meeting for all participants as the host bot (bot identity only).')),
	sendVcMeetingMessage: feishu
		.input(s.FeishuSendVcMeetingMessageInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(write(both, 'Send a text or emoji message inside an active VC meeting.')),
	controlVcMeetingCountdown: feishu
		.input(s.FeishuControlVcMeetingCountdownInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(write(both, 'Start, extend or stop a countdown timer in an active VC meeting.')),
	getVcReserve: feishu
		.input(s.FeishuGetVcReserveInputSchema)
		.output(s.FeishuVcReserveOutputSchema)
		.meta(read(both, 'Get a VC meeting reservation by ID.')),
	createVcReserve: feishu
		.input(s.FeishuCreateVcReserveInputSchema)
		.output(previewable(s.FeishuVcReserveOutputSchema))
		.meta(write(both, 'Create (apply for) a VC meeting reservation.')),
	updateVcReserve: feishu
		.input(s.FeishuUpdateVcReserveInputSchema)
		.output(previewable(s.FeishuVcReserveOutputSchema))
		.meta(write(both, 'Update a VC meeting reservation.')),
	deleteVcReserve: feishu
		.input(s.FeishuDeleteVcReserveInputSchema)
		.output(previewable(s.FeishuVcGenericOutputSchema))
		.meta(highRisk(both, 'Delete a VC meeting reservation permanently.')),
};
