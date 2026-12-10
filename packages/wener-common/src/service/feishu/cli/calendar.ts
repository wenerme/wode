import type { CliTable } from '../../../cli/render/CliTable';
import {
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuAsRecord, feishuCallTool } from '../flows/bind';
import {
	FEISHU_FREEBUSY_VIEWS,
	type FeishuCalendarFreebusyInput,
	feishuCalendarAgenda,
	feishuCalendarAgendaRange,
	feishuCalendarFreebusyRead,
	feishuCalendarFreebusyView,
} from '../flows/calendar';
import * as s from '../schema';
import {
	feishuCalendarAttendees,
	feishuCalendarTimeOption,
	feishuCalendarWriteCommands,
	feishuTimeZoneCliOption,
	feishuTimeZoneOption,
} from './calendar-write';
import { feishuCommand } from './command';
import {
	feishuArg,
	feishuDateTime,
	feishuEnum,
	feishuFlag,
	feishuInteger,
	feishuOptions,
	feishuPageInput,
	feishuUserIdType,
} from './input';
import { feishuCliTable } from './output';

/**
 * Calendar commands, after lark-cli `shortcuts/calendar`: calendars and the primary calendar, event views (`events` with
 * an explicit range, `agenda` with a default day in a time zone), one event, event search, attendees, free/busy, room
 * finding and time suggestions; writes are in `calendar-write.ts`.
 *
 * Times: `calendar events` keeps its strict form (RFC 3339 with an explicit offset, so the host's zone never applies).
 * The newer reads also take epoch seconds (10 digits) or milliseconds (13 digits), dates and date-times without an
 * offset, read in `--timezone` (default: the host's zone, which also names "today"); writes need an explicit
 * `--timezone` for times without an offset (`calendar-write.ts`). Results keep Feishu's fields as returned
 * (`start_time.timestamp` in Unix seconds with the event's `timezone`, or `start_time.date` for an all-day event).
 */

/** A calendar ID argument; `primary` is the calling identity's own primary calendar, as Feishu reads it. */
const calendarId = (context: ServiceCliInputContext) => feishuArg(context.args, 0, 'Calendar ID');

const calendarArgument = 'calendar-id';
const primaryNote =
	"primary is the calling identity's own primary calendar: yours with --as user, the app's as the bot";

export const feishuCalendarCommands = [
	feishuCommand('listCalendars', {
		pagination: { itemsKey: 'calendar_list' },
		group: 'calendar',
		name: 'list',
		description: 'List the calendars the caller can see (calendar_list)',
		examples: [{ command: 'woctl feishu --as user calendar list --page-all --json' }],
		options: [
			{ name: 'page-size', description: 'Page size, 50..1000 (Feishu default 500)' },
			{ name: 'page-token', description: 'Page token from a previous result' },
		],
		table: feishuCliTable('calendars', 'calendar_list'),
		input: ({ options }) => ({
			pageSize: feishuInteger(options, 'page-size', 50, 1000),
			pageToken: serviceCliString(options, 'page-token'),
		}),
	}),
	feishuCommand('getCalendar', {
		group: 'calendar',
		name: 'get',
		argument: calendarArgument,
		description: `Get one calendar by ID; ${primaryNote}`,
		examples: [
			{ command: 'woctl feishu --as user calendar get primary --json' },
			{ command: 'woctl feishu --as bot calendar get primary --json' },
			{ command: "woctl feishu calendar get 'feishu.cn_xxx@group.calendar.feishu.cn'" },
		],
		table: feishuCliTable('calendar'),
		input: (context) => ({ calendarId: calendarId(context) }),
	}),
	feishuCommand('listCalendarEventInstances', {
		list: { itemsKey: 'items' },
		group: 'calendar',
		name: 'events',
		argument: calendarArgument,
		description:
			'List the event instances between --start and --end, at most 40 days apart, with recurring events expanded; ' +
			`one request, not paged (over 1000 instances is an error, never a cut-off list); ${primaryNote}`,
		examples: [
			{
				command:
					'woctl feishu --as user calendar events primary --start 2026-11-20T00:00:00+08:00 --end 2026-11-21T00:00:00+08:00 --json',
			},
			{
				command:
					"woctl feishu calendar events 'feishu.cn_xxx@group.calendar.feishu.cn' --start 2026-11-01T00:00:00Z --end 2026-11-08T00:00:00Z --output jsonl",
			},
		],
		options: [
			{
				name: 'start',
				description:
					'Range start: an RFC 3339 date-time with a UTC offset (2026-11-20T09:00:00+08:00 or ...Z); times without an offset are refused',
			},
			{ name: 'end', description: 'Range end, in the same form, after --start and at most 40 days later' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarEvents'),
		input(context) {
			const id = calendarId(context);
			const startTime = feishuDateTime(context.options, 'start');
			const endTime = feishuDateTime(context.options, 'end');
			if (endTime <= startTime) throw new ServiceCliInputError('--end must be after --start');
			if (endTime - startTime > s.FEISHU_CALENDAR_VIEW_SPAN)
				throw new ServiceCliInputError('--end must be at most 40 days after --start');
			return { calendarId: id, startTime, endTime, userIdType: feishuUserIdType(context.options) };
		},
	}),
	feishuCommand('getCalendarEvent', {
		group: 'calendar',
		name: 'event',
		arguments: '<calendar-id> <event-id>',
		description: `Get one calendar event; ${primaryNote}`,
		examples: [{ command: 'woctl feishu --as user calendar event primary xxxxxxxx_0 --attendees --json' }],
		options: [
			{
				name: 'attendees',
				type: 'boolean',
				description: 'Include attendees, at most --max-attendees (Feishu default 10)',
			},
			{ name: 'max-attendees', description: 'With --attendees: at most this many, 1..100' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarEvent'),
		input(context) {
			const id = calendarId(context);
			const eventId = feishuArg(context.args, 1, 'Event ID');
			const needAttendee = feishuFlag(context.options, 'attendees');
			const maxAttendeeNum = feishuInteger(context.options, 'max-attendees', 1, 100);
			if (maxAttendeeNum !== undefined && !needAttendee)
				throw new ServiceCliInputError('--max-attendees requires --attendees');
			return {
				calendarId: id,
				eventId,
				...(needAttendee ? { needAttendee } : {}),
				...(maxAttendeeNum === undefined ? {} : { maxAttendeeNum }),
				userIdType: feishuUserIdType(context.options),
			};
		},
	}),
	feishuCommand('getPrimaryCalendar', {
		group: 'calendar',
		name: 'primary',
		description: "Get the calling identity's primary calendar: yours with --as user, the app's as the bot",
		examples: [{ command: 'woctl feishu --as user calendar primary --json' }],
		options: [feishuOptions.userIdType],
		table: (value) =>
			feishuCliTable('calendar')({
				items: ((feishuAsRecord(value).calendars as unknown[]) ?? []).map((entry) => feishuAsRecord(entry).calendar),
			}),
		input: ({ options }) => ({ userIdType: feishuUserIdType(options) }),
	}),
	feishuCommand('listCalendarEventInstances', {
		list: { itemsKey: 'items' },
		group: 'calendar',
		name: 'agenda',
		arguments: '[calendar-id]',
		description:
			'The agenda of a calendar (default primary): today in --timezone (the host zone by default), --date and ' +
			'--days, or --start and --end, at most 40 days; instances in start order, recurring events expanded, cancelled ' +
			`ones left out unless --include-cancelled; ${primaryNote}`,
		examples: [
			{ command: 'woctl feishu --as user calendar agenda' },
			{ command: 'woctl feishu --as user calendar agenda primary --date 2026-12-01 --days 7 --timezone Asia/Shanghai' },
			{
				command:
					'woctl feishu calendar agenda primary --start 2026-12-01T09:00+08:00 --end 2026-12-01T18:00+08:00 --json',
			},
		],
		options: [
			{ name: 'date', description: 'First day, YYYY-MM-DD (default: today in --timezone)' },
			{ name: 'days', description: 'Number of days from --date, 1..40 (default 1)' },
			{ name: 'start', description: 'Range start instead of --date: a calendar time (a date is its midnight)' },
			{ name: 'end', description: 'Range end with --start (a date covers its whole day)' },
			feishuTimeZoneCliOption,
			{ name: 'include-cancelled', type: 'boolean', description: 'Keep cancelled instances' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarEvents'),
		input(context) {
			const { options } = context;
			const calendarId = context.args[0]?.trim() || 'primary';
			const timeZone = feishuTimeZoneOption(options);
			const range = feishuCalendarAgendaRange({
				timeZone,
				date: serviceCliString(options, 'date')?.trim(),
				days: feishuInteger(options, 'days', 1, 40),
				start: feishuCalendarTimeOption(options, 'start'),
				end: feishuCalendarTimeOption(options, 'end'),
			});
			return { calendarId, ...range, userIdType: feishuUserIdType(options) };
		},
		run: (context) => (client, input, options) =>
			feishuCalendarAgenda(
				client,
				{
					...input,
					timeZone: feishuTimeZoneOption(context.options),
					...(feishuFlag(context.options, 'include-cancelled') ? { includeCancelled: true } : {}),
				},
				options,
			),
	}),
	feishuCommand('searchCalendarEvents', {
		pagination: {},
		group: 'calendar event',
		name: 'search',
		arguments: '<calendar-id> [query...]',
		description:
			'Search the events of a calendar by title and/or --attendee and a --start/--end range (without one Feishu ' +
			`searches a week either side of now); ${primaryNote}`,
		examples: [
			{
				command:
					'woctl feishu --as user calendar event search primary "weekly sync" --start 2026-12-01 --end 2026-12-31',
			},
			{ command: 'woctl feishu calendar event search primary --attendee ou_xxx --page-all --json' },
		],
		options: [
			{
				name: 'attendee',
				description: 'Events with any of these: oc_ chats, omm_ rooms, else users; repeat',
				repeatable: true,
			},
			{ name: 'start', description: 'Range start: a calendar time (a date is its midnight)' },
			{ name: 'end', description: 'Range end (a date covers its whole day)' },
			feishuTimeZoneCliOption,
			...feishuOptions.page(30),
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarSearch'),
		input(context) {
			const { options } = context;
			const calendarId = feishuArg(context.args, 0, 'Calendar ID');
			const attendees = feishuCalendarAttendees(serviceCliStrings(options, 'attendee'));
			if (attendees?.emails) throw new ServiceCliInputError('Search takes users, oc_ chats and omm_ rooms, not emails');
			const start = feishuCalendarTimeOption(options, 'start');
			const end = feishuCalendarTimeOption(options, 'end');
			if ((start === undefined) !== (end === undefined))
				throw new ServiceCliInputError('--start and --end go together');
			if (start === undefined && serviceCliString(options, 'timezone') !== undefined)
				throw new ServiceCliInputError('--timezone goes with --start and --end');
			return {
				calendarId,
				query: context.args.slice(1).join(' ').trim(),
				...(attendees?.users ? { users: attendees.users } : {}),
				...(attendees?.chats ? { chats: attendees.chats } : {}),
				...(attendees?.rooms ? { rooms: attendees.rooms } : {}),
				...(start !== undefined ? { start, end, timeZone: feishuTimeZoneOption(options) } : {}),
				...feishuPageInput(options, 30),
				userIdType: feishuUserIdType(options),
			};
		},
	}),
	feishuCommand('listCalendarEventAttendees', {
		pagination: {},
		group: 'calendar attendee',
		name: 'list',
		arguments: '<calendar-id> <event-id>',
		description: `List the attendees of an event (users, chats, rooms, emails) with their RSVP; ${primaryNote}`,
		examples: [{ command: 'woctl feishu --as user calendar attendee list primary xxxxxxxx_0 --page-all --json' }],
		options: [
			{ name: 'page-size', description: 'Page size, 10..100 (Feishu default 20)' },
			{ name: 'page-token', description: 'Page token from a previous result' },
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarAttendees'),
		input: (context) => ({
			calendarId: feishuArg(context.args, 0, 'Calendar ID'),
			eventId: feishuArg(context.args, 1, 'Event ID'),
			pageSize: feishuInteger(context.options, 'page-size', 10, 100),
			pageToken: serviceCliString(context.options, 'page-token'),
			userIdType: feishuUserIdType(context.options),
		}),
	}),
	feishuCommand(['batchGetCalendarFreebusy', 'getCalendarFreebusy'], {
		group: 'calendar',
		name: 'freebusy',
		description:
			'Free/busy of 1..10 --user primary calendars (at most 2 weeks) or one --room (at most 90 days), over --start ' +
			'and --end (default: today in --timezone; a date covers its whole day); --view busy merges overlapping times, ' +
			'raw keeps Feishu items with RSVP, free lists free spans per subject, common-free the spans free for everyone',
		examples: [
			{
				command:
					'woctl feishu --as user calendar freebusy --user ou_a --user ou_b --view common-free --min-duration 30m',
			},
			{ command: 'woctl feishu calendar freebusy --room omm_xxx --date 2026-12-01 --json' },
		],
		options: [
			{ name: 'user', description: 'A user in --user-id-type; repeat, 1..10', repeatable: true },
			{ name: 'room', description: 'One meeting room (omm_…) instead of users' },
			{ name: 'date', description: 'One day instead of --start/--end, YYYY-MM-DD' },
			{ name: 'start', description: 'Range start: a calendar time (default: today)' },
			{ name: 'end', description: 'Range end (default: the end of the --start day)' },
			feishuTimeZoneCliOption,
			{ name: 'view', description: `View: ${FEISHU_FREEBUSY_VIEWS.join(', ')} (default busy)` },
			{ name: 'min-duration', description: 'With free or common-free: shortest span, such as 30m or 1h' },
			feishuOptions.userIdType,
		],
		table: freebusyTable,
		select: ({ options }) =>
			serviceCliString(options, 'room') !== undefined ? 'getCalendarFreebusy' : 'batchGetCalendarFreebusy',
		input: ({ options }) => feishuCalendarFreebusyRead(freebusyInput(options)).input,
		// The view reads the range from the request as sent, so "today" is computed once.
		run: (context, tool) => async (client, input, options) => {
			const { users: _users, room: _room, start: _start, end: _end, ...view } = freebusyInput(context.options);
			const sent = input as { userIds?: string[]; roomId?: string; start: string | number; end: string | number };
			return feishuCalendarFreebusyView(
				{
					...view,
					...(sent.roomId === undefined ? { users: sent.userIds } : { room: sent.roomId }),
					start: sent.start,
					end: sent.end,
				},
				await feishuCallTool(client, tool, input, options),
			);
		},
	}),
	feishuCommand('findCalendarRooms', {
		group: 'calendar room',
		name: 'find',
		description:
			'Find meeting rooms free for one --start/--end slot, by city, building, floor, name and capacity (lark-cli ' +
			'+room-find)',
		examples: [
			{
				command:
					'woctl feishu --as user calendar room find --start 2026-12-01T14:00 --end 2026-12-01T15:00 --building A --min-capacity 6',
			},
		],
		options: [
			{ name: 'start', description: 'Slot start: a calendar time' },
			{ name: 'end', description: 'Slot end' },
			feishuTimeZoneCliOption,
			{ name: 'city', description: 'City' },
			{ name: 'building', description: 'Building' },
			{ name: 'floor', description: 'Floor, such as F2' },
			{ name: 'room-name', description: 'Room name; repeat for any of several', repeatable: true },
			{ name: 'min-capacity', description: 'Smallest capacity' },
			{ name: 'max-capacity', description: 'Largest capacity' },
			{ name: 'attendee', description: 'Who the room is for: oc_ chats, else users; repeat', repeatable: true },
			{ name: 'rrule', description: 'RFC 5545 rule of a recurring event' },
		],
		table: feishuCliTable('calendarRooms', 'available_rooms'),
		input({ options }) {
			const { start, end } = requiredRange(options);
			const attendees = feishuCalendarAttendees(serviceCliStrings(options, 'attendee'));
			if (attendees?.emails || attendees?.rooms)
				throw new ServiceCliInputError('--attendee takes users and oc_ chats here');
			const roomNames = serviceCliStrings(options, 'room-name');
			return {
				start,
				end,
				timeZone: feishuTimeZoneOption(options),
				city: serviceCliString(options, 'city'),
				building: serviceCliString(options, 'building'),
				floor: serviceCliString(options, 'floor'),
				...(roomNames ? { roomNames } : {}),
				minCapacity: feishuInteger(options, 'min-capacity', 1, 100000),
				maxCapacity: feishuInteger(options, 'max-capacity', 1, 100000),
				...(attendees?.users ? { users: attendees.users } : {}),
				...(attendees?.chats ? { chats: attendees.chats } : {}),
				recurrence: serviceCliString(options, 'rrule'),
			};
		},
	}),
	feishuCommand('suggestCalendarTimes', {
		group: 'calendar',
		name: 'suggest',
		description:
			'Suggest meeting times for --attendee people within --start/--end (lark-cli +suggestion); --exclude leaves ' +
			'out ranges given as start~end',
		examples: [
			{
				command:
					'woctl feishu --as user calendar suggest --attendee ou_a --start 2026-12-01T09:00 --end 2026-12-01T18:00 --duration 30',
			},
		],
		options: [
			{ name: 'start', description: 'Search start: a calendar time' },
			{ name: 'end', description: 'Search end' },
			feishuTimeZoneCliOption,
			{ name: 'duration', description: 'Meeting length in minutes, 1..1440' },
			{ name: 'attendee', description: 'Attendee: oc_ chats, else users; repeat', repeatable: true },
			{ name: 'rrule', description: 'RFC 5545 rule of a recurring event' },
			{ name: 'exclude', description: 'A range to leave out, start~end; repeat', repeatable: true },
		],
		input({ options }) {
			const { start, end } = requiredRange(options);
			const attendees = feishuCalendarAttendees(serviceCliStrings(options, 'attendee'));
			if (attendees?.emails || attendees?.rooms)
				throw new ServiceCliInputError('--attendee takes users and oc_ chats here');
			const exclude = serviceCliStrings(options, 'exclude')?.map((value) => {
				const [from, to, ...rest] = value.split('~').map((part) => part.trim());
				if (!from || !to || rest.length || !s.feishuCalendarTime(from) || !s.feishuCalendarTime(to))
					throw new ServiceCliInputError('--exclude must be start~end calendar times');
				return { start: from, end: to };
			});
			return {
				start,
				end,
				timeZone: feishuTimeZoneOption(options),
				durationMinutes: feishuInteger(options, 'duration', 1, 1440),
				...(attendees?.users ? { users: attendees.users } : {}),
				...(attendees?.chats ? { chats: attendees.chats } : {}),
				recurrence: serviceCliString(options, 'rrule'),
				...(exclude ? { exclude } : {}),
			};
		},
	}),
	...feishuCalendarWriteCommands,
];

/** `--start` and `--end`, both required. */
function requiredRange(options: ServiceCliOptions) {
	const start = feishuCalendarTimeOption(options, 'start');
	const end = feishuCalendarTimeOption(options, 'end');
	if (start === undefined || end === undefined) throw new ServiceCliInputError('--start and --end are required');
	return { start, end };
}

/** `--min-duration 30m|2h|90`: minutes. */
function minDuration(options: ServiceCliOptions): number | undefined {
	const value = serviceCliString(options, 'min-duration')?.trim();
	if (value === undefined) return undefined;
	const match = /^(\d{1,4})([mh]?)$/u.exec(value);
	if (!match) throw new ServiceCliInputError('--min-duration must be minutes, or a number with m or h (30m, 1h)');
	return Number(match[1]) * (match[2] === 'h' ? 60 : 1);
}

/**
 * The free/busy request from options: users or one room, the range (default today; `--date` one day; an `--end`
 * defaulting to the `--start` day), the zone and the view.
 */
function freebusyInput(options: ServiceCliOptions): FeishuCalendarFreebusyInput {
	const timeZone = feishuTimeZoneOption(options);
	const users = serviceCliStrings(options, 'user')?.map((value) => value.trim());
	const room = serviceCliString(options, 'room')?.trim();
	if (users?.some((value) => !value)) throw new ServiceCliInputError('--user must not be empty');
	if (room !== undefined && users) throw new ServiceCliInputError('Provide --user or --room, not both');
	if (room === undefined && !users) throw new ServiceCliInputError('Provide at least one --user, or a --room');
	const date = serviceCliString(options, 'date')?.trim();
	let start = feishuCalendarTimeOption(options, 'start');
	let end = feishuCalendarTimeOption(options, 'end');
	if (date !== undefined) {
		if (start !== undefined || end !== undefined) throw new ServiceCliInputError('--date replaces --start and --end');
		const parsed = s.feishuCalendarTime(date);
		if (!parsed || !('date' in parsed)) throw new ServiceCliInputError('--date must be YYYY-MM-DD');
		start = end = date;
	}
	if (start === undefined && end !== undefined) throw new ServiceCliInputError('--end needs --start');
	start ??= s.feishuCalendarDate(Math.floor(Date.now() / 1000), timeZone);
	if (end === undefined) {
		const parsed = s.feishuCalendarTime(start)!;
		end = 'date' in parsed ? start : s.feishuCalendarDate(s.feishuCalendarBound(start, timeZone, 'start')!, timeZone);
	}
	const view = feishuEnum(options, 'view', FEISHU_FREEBUSY_VIEWS);
	const minMinutes = minDuration(options);
	if (minMinutes !== undefined && view !== 'free' && view !== 'common-free')
		throw new ServiceCliInputError('--min-duration goes with --view free or common-free');
	const userIdType = feishuUserIdType(options);
	return {
		...(room !== undefined ? { room } : { users }),
		start,
		end,
		timeZone,
		...(view ? { view } : {}),
		...(minMinutes !== undefined ? { minMinutes } : {}),
		...(userIdType ? { userIdType } : {}),
	};
}

/** A free/busy view as rows: subject, start, end and the minutes or RSVP of each span. */
function freebusyTable(value: unknown): CliTable {
	const result = feishuAsRecord(value);
	const rows: unknown[][] = [];
	if (Array.isArray(result.common_free))
		for (const span of result.common_free.map(feishuAsRecord))
			rows.push(['everyone', span.start_time, span.end_time, span.minutes]);
	for (const subject of (Array.isArray(result.subjects) ? result.subjects : []).map(feishuAsRecord)) {
		const name = subject.user_id ?? subject.room_id;
		const spans = (subject.busy ?? subject.free ?? subject.raw) as unknown[] | undefined;
		for (const span of (spans ?? []).map(feishuAsRecord))
			rows.push([name, span.start_time, span.end_time, span.minutes ?? span.rsvp_status]);
	}
	return { kind: 'list', headers: ['subject', 'start_time', 'end_time', 'detail'], rows };
}
