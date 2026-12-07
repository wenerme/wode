import type { FeishuRecord } from '@wener/client/feishu/server';
import type { FeishuCalendarContract } from '../contract/calendar';
import { feishuCalendarBound, feishuCalendarTime, feishuFormatCalendarTime, feishuNextDate } from '../schema/calendar';
import type { FeishuHandlers } from './types';

/**
 * Calendar handlers. Times arrive in any accepted form and are sent as Feishu takes them: event times as Unix seconds
 * (with the event's `timezone`) or dates, ranges as RFC 3339 in the input's zone (UTC without one). `notify` becomes
 * `need_notification` only when given.
 */

/**
 * An event time: a date for an all-day event, otherwise the instant in Unix seconds with the event's zone. Feishu takes
 * an all-day event's last day as its end date and answers the day after it (live 2026-11-28: end 2026-12-17 sent,
 * 2026-12-18 read back); the input end date is exclusive, as reads answer it, so the day before it is sent.
 */
function eventTime(value: string | number, timeZone: string | undefined, bound: 'start' | 'end') {
	const parsed = feishuCalendarTime(value)!;
	if ('date' in parsed) return { date: bound === 'end' ? feishuNextDate(parsed.date, -1) : parsed.date };
	return {
		timestamp: String(feishuCalendarBound(value, timeZone, 'start')!),
		...(timeZone ? { timezone: timeZone } : {}),
	};
}

/** RFC 3339 of a range bound in the input's zone. */
const rfc3339 = (value: string | number, timeZone: string | undefined, bound: 'start' | 'end') =>
	feishuFormatCalendarTime(feishuCalendarBound(value, timeZone, bound)!, timeZone);

type EventInput = {
	summary?: string;
	description?: string;
	start?: string | number;
	end?: string | number;
	timeZone?: string;
	location?: string;
	recurrence?: string;
	reminders?: number[];
	visibility?: string;
	freeBusyStatus?: string;
	attendeeAbility?: string;
	meeting?: 'vc' | 'none';
};

/** The event body of a create or patch: only the fields given. */
function eventBody(input: EventInput): FeishuRecord {
	const body: FeishuRecord = {};
	if (input.summary !== undefined) body.summary = input.summary;
	if (input.description !== undefined) body.description = input.description;
	if (input.start !== undefined && input.end !== undefined) {
		body.start_time = eventTime(input.start, input.timeZone, 'start');
		body.end_time = eventTime(input.end, input.timeZone, 'end');
	}
	if (input.location !== undefined) body.location = { name: input.location };
	if (input.recurrence !== undefined) body.recurrence = input.recurrence;
	if (input.reminders !== undefined) body.reminders = input.reminders.map((minutes) => ({ minutes }));
	if (input.visibility !== undefined) body.visibility = input.visibility;
	if (input.freeBusyStatus !== undefined) body.free_busy_status = input.freeBusyStatus;
	if (input.attendeeAbility !== undefined) body.attendee_ability = input.attendeeAbility;
	if (input.meeting !== undefined) body.vchat = { vc_type: input.meeting === 'vc' ? 'vc' : 'no_meeting' };
	return body;
}

type AttendeeInput = { users?: string[]; chats?: string[]; rooms?: string[]; emails?: string[] };
/** Attendees by kind, as `attendees` (create) or `delete_ids` (remove) take them; duplicates sent once. */
function attendees(input: AttendeeInput, extra: FeishuRecord = {}): FeishuRecord[] {
	const unique = (values: string[] = []) => [...new Set(values)];
	return [
		...unique(input.users).map((user_id) => ({ type: 'user', user_id, ...extra })),
		...unique(input.chats).map((chat_id) => ({ type: 'chat', chat_id })),
		...unique(input.rooms).map((room_id) => ({ type: 'resource', room_id })),
		...unique(input.emails).map((third_party_email) => ({ type: 'third_party', third_party_email })),
	];
}

const notification = (notify: boolean | undefined) => (notify === undefined ? {} : { needNotification: notify });
const list = <T>(key: string, values: T[] | undefined) => (values?.length ? { [key]: values } : {});

export const feishuCalendarHandlers: FeishuHandlers<keyof typeof FeishuCalendarContract> = {
	listCalendars: (client, input, { call }) => client.calendar.listCalendars(input, call),
	getCalendar: (client, input, { call }) => client.calendar.getCalendar(input, call),
	listCalendarEventInstances: (client, input, { call }) => client.calendar.listEventInstances(input, call),
	getCalendarEvent: (client, input, { call }) => client.calendar.getEvent(input, call),
	getPrimaryCalendar: (client, input, { call }) => client.calendar.getPrimaryCalendar(input, call),
	createCalendarEvent: (client, input, { call }) =>
		client.calendar.createEvent(
			{
				calendarId: input.calendarId,
				event: eventBody(input),
				idempotencyKey: input.idempotencyKey,
				userIdType: input.userIdType,
			},
			call,
		),
	updateCalendarEvent: (client, input, { call }) =>
		client.calendar.patchEvent(
			{
				calendarId: input.calendarId,
				eventId: input.eventId,
				event: {
					...eventBody(input),
					...(input.notify === undefined ? {} : { need_notification: input.notify }),
				},
				userIdType: input.userIdType,
			},
			call,
		),
	deleteCalendarEvent: (client, input, { call }) =>
		client.calendar.deleteEvent(
			{ calendarId: input.calendarId, eventId: input.eventId, ...notification(input.notify) },
			call,
		),
	replyCalendarEvent: (client, input, { call }) =>
		client.calendar.replyEvent(
			{ calendarId: input.calendarId, eventId: input.eventId, rsvpStatus: input.rsvpStatus },
			call,
		),
	listCalendarEventAttendees: (client, input, { call }) => client.calendar.listAttendees(input, call),
	addCalendarEventAttendees: (client, input, { call }) =>
		client.calendar.createAttendees(
			{
				calendarId: input.calendarId,
				eventId: input.eventId,
				attendees: attendees(input, input.optional === undefined ? {} : { is_optional: input.optional }),
				...notification(input.notify),
				userIdType: input.userIdType,
			},
			call,
		),
	removeCalendarEventAttendees: (client, input, { call }) =>
		client.calendar.batchDeleteAttendees(
			{
				calendarId: input.calendarId,
				eventId: input.eventId,
				deleteIds: attendees(input),
				attendeeIds: input.attendeeIds ? [...new Set(input.attendeeIds)] : undefined,
				...notification(input.notify),
				userIdType: input.userIdType,
			},
			call,
		),
	searchCalendarEvents(client, input, { call }) {
		const filter = {
			...list('attendee_user_ids', input.users),
			...list('attendee_chat_ids', input.chats),
			...list('meeting_room_ids', input.rooms),
			...(input.start !== undefined && input.end !== undefined
				? {
						time_range: {
							start_time: rfc3339(input.start, input.timeZone, 'start'),
							end_time: rfc3339(input.end, input.timeZone, 'end'),
						},
					}
				: {}),
		};
		return client.calendar.searchEvents(
			{
				calendarId: input.calendarId,
				query: input.query,
				...(Object.keys(filter).length ? { filter } : {}),
				pageSize: input.pageSize,
				pageToken: input.pageToken,
				userIdType: input.userIdType,
			},
			call,
		);
	},
	getCalendarFreebusy: (client, input, { call }) =>
		client.calendar.listFreebusy(
			{
				body: {
					time_min: rfc3339(input.start, input.timeZone, 'start'),
					time_max: rfc3339(input.end, input.timeZone, 'end'),
					...(input.userId ? { user_id: input.userId } : { room_id: input.roomId }),
					include_external_calendar: input.includeExternalCalendar,
					only_busy: input.onlyBusy,
					need_rsvp_status: input.needRsvpStatus,
				},
				userIdType: input.userIdType,
			},
			call,
		),
	batchGetCalendarFreebusy: (client, input, { call }) =>
		client.calendar.batchFreebusy(
			{
				body: {
					time_min: rfc3339(input.start, input.timeZone, 'start'),
					time_max: rfc3339(input.end, input.timeZone, 'end'),
					user_ids: [...new Set(input.userIds)],
					include_external_calendar: input.includeExternalCalendar,
					only_busy: input.onlyBusy,
					need_rsvp_status: input.needRsvpStatus,
				},
				userIdType: input.userIdType,
			},
			call,
		),
	findCalendarRooms: (client, input, { call }) =>
		client.calendar.findRooms(
			{
				body: {
					event_start_time: rfc3339(input.start, input.timeZone, 'start'),
					event_end_time: rfc3339(input.end, input.timeZone, 'end'),
					timezone: input.timeZone,
					city: input.city,
					building: input.building,
					floor: input.floor,
					room_name: input.roomNames?.join(','),
					min_capacity: input.minCapacity,
					max_capacity: input.maxCapacity,
					...list('attendee_user_ids', input.users),
					...list('attendee_chat_ids', input.chats),
					event_rrule: input.recurrence,
				},
			},
			call,
		),
	suggestCalendarTimes: (client, input, { call }) =>
		client.calendar.suggestTimes(
			{
				body: {
					search_start_time: rfc3339(input.start, input.timeZone, 'start'),
					search_end_time: rfc3339(input.end, input.timeZone, 'end'),
					timezone: input.timeZone,
					duration_minutes: input.durationMinutes,
					...list('attendee_user_ids', input.users),
					...list('attendee_chat_ids', input.chats),
					event_rrule: input.recurrence,
					...list(
						'excluded_event_times',
						input.exclude?.map((slot) => ({
							event_start_time: rfc3339(slot.start, input.timeZone, 'start'),
							event_end_time: rfc3339(slot.end, input.timeZone, 'end'),
						})),
					),
				},
			},
			call,
		),
};
