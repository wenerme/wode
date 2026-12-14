// Generated from packages/wener-common/src/service/feishu/specs/*.json. Do not edit.
// Regenerate: node --import tsx packages/wener-common/scripts/generate-feishu-spec.ts --write
import { serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuCliJsonObject, feishuCliTaskTime } from './spec-runtime';
import { feishuCommand } from './command';
import { feishuArg, feishuFlag, feishuInteger, feishuOptions, feishuPageInput, feishuReadText, feishuRequired, feishuUserIdType } from './input';

export const feishuVcGeneratedCommands = {
	getVcMeeting: feishuCommand('getVcMeeting', {
		group: 'vc meeting',
		name: 'get',
		argument: 'meeting-id',
		description: 'Get VC meeting details by meeting ID',
		examples: [
			{ command: 'woctl feishu vc meeting get 6911188411932033028 --with-participants' },
		],
		options: [
			{ name: 'with-participants', description: 'Include participant list', type: 'boolean' },
			{ name: 'with-ability', description: 'Include meeting capability flags', type: 'boolean' },
			{ name: 'query-mode', description: 'Query mode: 0 or 1' },
			feishuOptions.userIdType,
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			const withParticipants = feishuFlag(context.options, 'with-participants');
			const withMeetingAbility = feishuFlag(context.options, 'with-ability');
			const queryMode = feishuInteger(context.options, 'query-mode', 0, 1);
			return { meetingId, withParticipants, withMeetingAbility, queryMode, userIdType: feishuUserIdType(context.options) };
		},
	}),
	searchVcMeetings: feishuCommand('searchVcMeetings', {
		pagination: {},
		group: 'vc meeting',
		name: 'search',
		description: 'Search historical VC meetings',
		examples: [
			{ command: 'woctl feishu vc meeting search --query "standup"' },
		],
		options: [
			{ name: 'query', description: 'Search keyword (up to 50 chars)' },
			{ name: 'participant-id', description: 'Filter by participant open_id; repeat for each', repeatable: true },
			{ name: 'organizer-id', description: 'Filter by organizer open_id; repeat for each', repeatable: true },
			{ name: 'room-id', description: 'Filter by meeting room ID; repeat for each', repeatable: true },
			{ name: 'start', description: 'Start time (RFC 3339, YYYY-MM-DD, or epoch)' },
			{ name: 'end', description: 'End time (RFC 3339, YYYY-MM-DD, or epoch)' },
			...feishuOptions.page(30),
		],
		input(context) {
			const query = serviceCliString(context.options, 'query');
			const participantIds = serviceCliStrings(context.options, 'participant-id');
			const organizerIds = serviceCliStrings(context.options, 'organizer-id');
			const roomIds = serviceCliStrings(context.options, 'room-id');
			const startTime = feishuCliTaskTime(context.options, 'start');
			const endTime = feishuCliTaskTime(context.options, 'end');
			if (query === undefined && participantIds === undefined && organizerIds === undefined && roomIds === undefined && startTime === undefined && endTime === undefined) throw new ServiceCliInputError('Provide at least one search filter');
			return { query, participantIds, organizerIds, roomIds, startTime, endTime, ...feishuPageInput(context.options, 30) };
		},
	}),
	getVcMeetingRecording: feishuCommand('getVcMeetingRecording', {
		group: 'vc meeting',
		name: 'recording',
		argument: 'meeting-id',
		description: 'Get recording metadata for a VC meeting',
		examples: [
			{ command: 'woctl feishu vc meeting recording 6911188411932033028' },
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			return { meetingId };
		},
	}),
	listVcActiveMeetings: feishuCommand('listVcActiveMeetings', {
		group: 'vc meeting',
		name: 'active',
		description: 'Get active VC meeting for a user',
		examples: [
			{ command: 'woctl feishu vc meeting active --user ou_xxx' },
		],
		options: [
			{ name: 'user', description: 'User open_id (required when calling as bot)' },
		],
		input(context) {
			const userId = serviceCliString(context.options, 'user');
			return { userId };
		},
	}),
	listVcMeetingEvents: feishuCommand('listVcMeetingEvents', {
		pagination: { itemsKey: 'events' },
		group: 'vc meeting',
		name: 'events',
		argument: 'meeting-id',
		description: 'List in-meeting events for a VC meeting',
		examples: [
			{ command: 'woctl feishu vc meeting events 6911188411932033028' },
		],
		options: [
			{ name: 'start', description: 'Start timestamp (Unix seconds)' },
			{ name: 'end', description: 'End timestamp (Unix seconds)' },
			...feishuOptions.page(100),
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			const startTime = serviceCliString(context.options, 'start');
			const endTime = serviceCliString(context.options, 'end');
			return { meetingId, startTime, endTime, ...feishuPageInput(context.options, 100) };
		},
	}),
	joinVcMeeting: feishuCommand('joinVcMeeting', {
		group: 'vc meeting',
		name: 'join',
		description: 'Have the bot join a VC meeting by 9-digit meeting number (bot only)',
		examples: [
			{ command: 'woctl feishu vc meeting join --meeting-no 123456789 --yes' },
		],
		options: [
			{ name: 'meeting-no', description: '9-digit meeting number' },
			{ name: 'password', description: 'Optional meeting password' },
			{ name: 'call-id', description: 'Idempotency call ID' },
		],
		input(context) {
			const meetingNo = feishuRequired(context.options, 'meeting-no');
			const password = serviceCliString(context.options, 'password');
			const callId = serviceCliString(context.options, 'call-id');
			return { meetingNo, password, callId };
		},
	}),
	inviteVcMeeting: feishuCommand('inviteVcMeeting', {
		group: 'vc meeting',
		name: 'invite',
		argument: 'meeting-id',
		description: 'Invite participants to an active VC meeting (bot only)',
		examples: [
			{ command: 'woctl feishu vc meeting invite 6911188411932033028 --invitees \'[{"id":"ou_xxx","user_type":1}]\' --yes' },
		],
		options: [
			{ name: 'invitees', description: 'JSON array of {id, user_type} invitees, @file or -' },
			{ name: 'invite-type', description: 'Invite type code (default 1)' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			const inviteType = feishuInteger(context.options, 'invite-type', 1, 10);
			const _raw_invitees = serviceCliString(context.options, 'invitees');
			if (_raw_invitees === undefined) throw new ServiceCliInputError('--invitees is required');
			const invitees = await feishuReadText(context, _raw_invitees, 'Feishu invitees', 16384);
			return { meetingId, inviteType, invitees, userIdType: feishuUserIdType(context.options) };
		},
	}),
	leaveVcMeeting: feishuCommand('leaveVcMeeting', {
		group: 'vc meeting',
		name: 'leave',
		argument: 'meeting-id',
		description: 'Have the bot leave an active VC meeting (bot only)',
		examples: [
			{ command: 'woctl feishu vc meeting leave 6911188411932033028 --yes' },
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			return { meetingId };
		},
	}),
	endVcMeeting: feishuCommand('endVcMeeting', {
		group: 'vc meeting',
		name: 'end',
		argument: 'meeting-id',
		description: 'End an active VC meeting for all participants (bot only)',
		examples: [
			{ command: 'woctl feishu vc meeting end 6911188411932033028 --yes --confirm-high-risk' },
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			return { meetingId };
		},
	}),
	sendVcMeetingMessage: feishuCommand('sendVcMeetingMessage', {
		group: 'vc meeting',
		name: 'send-message',
		argument: 'meeting-id',
		description: 'Send a text or emoji message in an active VC meeting',
		examples: [
			{ command: 'woctl feishu vc meeting send-message 6911188411932033028 --type text --content "Hello" --yes' },
		],
		options: [
			{ name: 'type', description: 'Message type: text or emoji' },
			{ name: 'content', description: 'Message text or emoji type, @file or -' },
			{ name: 'uuid', description: 'Idempotency UUID' },
		],
		async input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			const msgType = feishuRequired(context.options, 'type');
			const uuid = serviceCliString(context.options, 'uuid');
			const _raw_content = serviceCliString(context.options, 'content');
			if (_raw_content === undefined) throw new ServiceCliInputError('--content is required');
			const content = await feishuReadText(context, _raw_content, 'Feishu content', 16384);
			return { meetingId, msgType, uuid, content };
		},
	}),
	controlVcMeetingCountdown: feishuCommand('controlVcMeetingCountdown', {
		group: 'vc meeting',
		name: 'countdown',
		argument: 'meeting-id',
		description: 'Control the countdown timer in an active VC meeting',
		examples: [
			{ command: 'woctl feishu vc meeting countdown 6911188411932033028 --action start --duration 300 --yes' },
		],
		options: [
			{ name: 'action', description: 'Countdown action: start, extend or stop' },
			{ name: 'duration', description: 'Duration in seconds' },
			{ name: 'play-audio', description: 'Play audio when countdown ends', type: 'boolean' },
			{ name: 'reminder-before-end', description: 'Reminder seconds before end' },
		],
		input(context) {
			const meetingId = feishuArg(context.args, 0, 'Meeting ID');
			const action = feishuRequired(context.options, 'action');
			const duration = feishuInteger(context.options, 'duration', 1, 86400);
			const needPlayAudioAtEnd = feishuFlag(context.options, 'play-audio');
			const reminderBeforeEnd = feishuInteger(context.options, 'reminder-before-end', 0, 3600);
			return { meetingId, action, duration, needPlayAudioAtEnd, reminderBeforeEnd };
		},
	}),
	getVcReserve: feishuCommand('getVcReserve', {
		group: 'vc reserve',
		name: 'get',
		argument: 'reserve-id',
		description: 'Get a VC meeting reservation by ID',
		examples: [
			{ command: 'woctl feishu vc reserve get 6911188411932033028' },
		],
		options: [
			feishuOptions.userIdType,
		],
		input(context) {
			const reserveId = feishuArg(context.args, 0, 'Reserve ID');
			return { reserveId, userIdType: feishuUserIdType(context.options) };
		},
	}),
	createVcReserve: feishuCommand('createVcReserve', {
		group: 'vc reserve',
		name: 'create',
		description: 'Create a VC meeting reservation',
		examples: [
			{ command: 'woctl feishu vc reserve create --end-time 1798732800 --settings \'{"topic":"Sync"}\' --yes' },
		],
		options: [
			{ name: 'end-time', description: 'Reservation expiration time (epoch seconds or ms)' },
			{ name: 'owner-id', description: 'Meeting owner user ID (required when calling as bot)' },
			{ name: 'settings', description: 'Meeting settings JSON object, @file or -' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const endTime = feishuRequired(context.options, 'end-time');
			const ownerId = serviceCliString(context.options, 'owner-id');
			const _raw_meetingSettings = serviceCliString(context.options, 'settings');
			const meetingSettings = _raw_meetingSettings === undefined ? undefined : await feishuCliJsonObject(context, _raw_meetingSettings, 'settings', 1048576);
			return { endTime, ownerId, meetingSettings, userIdType: feishuUserIdType(context.options) };
		},
	}),
	updateVcReserve: feishuCommand('updateVcReserve', {
		group: 'vc reserve',
		name: 'update',
		argument: 'reserve-id',
		description: 'Update a VC meeting reservation',
		examples: [
			{ command: 'woctl feishu vc reserve update 6911188411932033028 --end-time 1798736400 --yes' },
		],
		options: [
			{ name: 'end-time', description: 'New expiration time (epoch seconds or ms)' },
			{ name: 'settings', description: 'Updated meeting settings JSON object, @file or -' },
			feishuOptions.userIdType,
		],
		async input(context) {
			const reserveId = feishuArg(context.args, 0, 'Reserve ID');
			const endTime = serviceCliString(context.options, 'end-time');
			const _raw_meetingSettings = serviceCliString(context.options, 'settings');
			if (endTime === undefined && _raw_meetingSettings === undefined) throw new ServiceCliInputError('Provide --end-time or --settings to update');
			const meetingSettings = _raw_meetingSettings === undefined ? undefined : await feishuCliJsonObject(context, _raw_meetingSettings, 'settings', 1048576);
			return { reserveId, endTime, meetingSettings, userIdType: feishuUserIdType(context.options) };
		},
	}),
	deleteVcReserve: feishuCommand('deleteVcReserve', {
		group: 'vc reserve',
		name: 'delete',
		argument: 'reserve-id',
		description: 'Delete a VC meeting reservation permanently',
		examples: [
			{ command: 'woctl feishu vc reserve delete 6911188411932033028 --yes --confirm-high-risk' },
		],
		input(context) {
			const reserveId = feishuArg(context.args, 0, 'Reserve ID');
			return { reserveId };
		},
	}),
};

export const feishuVcCommands = [
	feishuVcGeneratedCommands.getVcMeeting,
	feishuVcGeneratedCommands.searchVcMeetings,
	feishuVcGeneratedCommands.getVcMeetingRecording,
	feishuVcGeneratedCommands.listVcActiveMeetings,
	feishuVcGeneratedCommands.listVcMeetingEvents,
	feishuVcGeneratedCommands.joinVcMeeting,
	feishuVcGeneratedCommands.inviteVcMeeting,
	feishuVcGeneratedCommands.leaveVcMeeting,
	feishuVcGeneratedCommands.endVcMeeting,
	feishuVcGeneratedCommands.sendVcMeetingMessage,
	feishuVcGeneratedCommands.controlVcMeetingCountdown,
	feishuVcGeneratedCommands.getVcReserve,
	feishuVcGeneratedCommands.createVcReserve,
	feishuVcGeneratedCommands.updateVcReserve,
	feishuVcGeneratedCommands.deleteVcReserve,
];
