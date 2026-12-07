// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { feishuSpecTransforms } from '../spec-runtime';
import type { FeishuHandlers } from './types';

export const feishuVcHandlers: FeishuHandlers<'getVcMeeting' | 'searchVcMeetings' | 'getVcMeetingRecording' | 'listVcActiveMeetings' | 'listVcMeetingEvents' | 'joinVcMeeting' | 'inviteVcMeeting' | 'leaveVcMeeting' | 'endVcMeeting' | 'sendVcMeetingMessage' | 'controlVcMeetingCountdown' | 'getVcReserve' | 'createVcReserve' | 'updateVcReserve' | 'deleteVcReserve'> = {
	getVcMeeting: (client, input, { call }) => client.vc.getVcMeeting({ meetingId: input.meetingId, withParticipants: input.withParticipants, withMeetingAbility: input.withMeetingAbility, userIdType: input.userIdType, queryMode: input.queryMode }, call),
	searchVcMeetings(client, input, { call }) {
		const _val0 = (input.startTime !== undefined || input.endTime !== undefined) ? feishuSpecTransforms.taskTimeRange({ from: input.startTime, to: input.endTime }) : undefined;
		const _obj1 = {
			...(input.participantIds === undefined ? {} : { participant_ids: input.participantIds }),
			...(input.organizerIds === undefined ? {} : { organizer_ids: input.organizerIds }),
			...(input.roomIds === undefined ? {} : { open_room_ids: input.roomIds }),
			...(_val0 !== undefined && (!Array.isArray(_val0) || _val0.length) ? { start_time: _val0 } : {}),
		};
		const body = {
			...(input.query === undefined ? {} : { query: input.query }),
			...(Object.keys(_obj1).length ? { meeting_filter: _obj1 } : {}),
		};
		return client.vc.searchVcMeetings({ pageSize: input.pageSize, pageToken: input.pageToken, body }, call);
	},
	getVcMeetingRecording: (client, input, { call }) => client.vc.getVcMeetingRecording({ meetingId: input.meetingId }, call),
	listVcActiveMeetings: (client, input, { call }) => client.vc.listVcActiveMeetings({ userId: input.userId }, call),
	listVcMeetingEvents: (client, input, { call }) => client.vc.listVcMeetingEvents({ meetingId: input.meetingId, pageSize: input.pageSize, pageToken: input.pageToken, startTime: input.startTime, endTime: input.endTime }, call),
	joinVcMeeting(client, input, { call }) {
		const _obj0 = {
			...(input.meetingNo === undefined ? {} : { meeting_no: input.meetingNo }),
		};
		const body = {
			join_type: 1,
			join_identify: _obj0,
			...(input.password === undefined ? {} : { password: input.password }),
			...(input.callId === undefined ? {} : { call_id: input.callId }),
		};
		return client.vc.joinVcMeeting({ body }, call);
	},
	inviteVcMeeting(client, input, { call }) {
		const body = {
			...(input.meetingId === undefined ? {} : { meeting_id: input.meetingId }),
			invite_type: input.inviteType ?? 1,
			...(input.invitees === undefined ? {} : { invitees: feishuSpecTransforms.parseJson(input.invitees) }),
		};
		return client.vc.inviteVcMeeting({ userIdType: input.userIdType, body }, call);
	},
	leaveVcMeeting(client, input, { call }) {
		const body = {
			...(input.meetingId === undefined ? {} : { meeting_id: input.meetingId }),
		};
		return client.vc.leaveVcMeeting({ body }, call);
	},
	endVcMeeting(client, input, { call }) {
		const body = {
			...(input.meetingId === undefined ? {} : { meeting_id: input.meetingId }),
		};
		return client.vc.endVcMeeting({ body }, call);
	},
	sendVcMeetingMessage(client, input, { call }) {
		const body = {
			...(input.meetingId === undefined ? {} : { meeting_id: input.meetingId }),
			...(input.msgType === undefined ? {} : { msg_type: input.msgType }),
			...(input.content === undefined ? {} : { content: input.content }),
			...(input.uuid === undefined ? {} : { uuid: input.uuid }),
		};
		return client.vc.sendVcMeetingMessage({ body }, call);
	},
	controlVcMeetingCountdown(client, input, { call }) {
		const body = {
			...(input.meetingId === undefined ? {} : { meeting_id: input.meetingId }),
			...(input.action === undefined ? {} : { action: input.action }),
			...(input.duration === undefined ? {} : { duration: input.duration }),
			...(input.needPlayAudioAtEnd === undefined ? {} : { need_play_audio_at_end: input.needPlayAudioAtEnd }),
			...(input.reminderBeforeEnd === undefined ? {} : { reminder_before_end: input.reminderBeforeEnd }),
		};
		return client.vc.controlVcMeetingCountdown({ body }, call);
	},
	getVcReserve: (client, input, { call }) => client.vc.getVcReserve({ reserveId: input.reserveId, userIdType: input.userIdType }, call),
	createVcReserve(client, input, { call }) {
		const body = {
			...(input.endTime === undefined ? {} : { end_time: feishuSpecTransforms.epochSeconds(input.endTime) }),
			...(input.ownerId === undefined ? {} : { owner_id: input.ownerId }),
			...(input.meetingSettings === undefined ? {} : { meeting_settings: input.meetingSettings }),
		};
		return client.vc.createVcReserve({ userIdType: input.userIdType, body }, call);
	},
	updateVcReserve(client, input, { call }) {
		const body = {
			...(input.endTime === undefined ? {} : { end_time: feishuSpecTransforms.epochSeconds(input.endTime) }),
			...(input.meetingSettings === undefined ? {} : { meeting_settings: input.meetingSettings }),
		};
		return client.vc.updateVcReserve({ reserveId: input.reserveId, userIdType: input.userIdType, body }, call);
	},
	deleteVcReserve: (client, input, { call }) => client.vc.deleteVcReserve({ reserveId: input.reserveId }, call),
};
