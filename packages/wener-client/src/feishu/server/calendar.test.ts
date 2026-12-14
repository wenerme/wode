import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

const CALENDAR = 'feishu.cn_abc@group.calendar.feishu.cn';
/** A calendar ID is one encoded path segment: `@` travels as `%40`. */
const CALENDAR_PATH = 'calendar/v4/calendars/feishu.cn_abc%40group.calendar.feishu.cn';

describe('FeishuCalendarApi', () => {
	it('reads calendars, event instances and one event with the documented paths and queries', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL) => {
			seen.push([url.pathname.replace('/open-apis/', ''), Object.fromEntries(url.searchParams)]);
			return ok(data);
		};
		const { client } = fixture({
			'GET calendar/v4/calendars': record({
				calendar_list: [{ calendar_id: CALENDAR, summary: 'Team' }],
				has_more: true,
				page_token: 'p2',
				sync_token: 's1',
			}),
			[`GET ${CALENDAR_PATH}`]: record({ calendar_id: CALENDAR, summary: 'Team', future: 1 }),
			[`GET ${CALENDAR_PATH}/events/instance_view`]: record({ items: [{ event_id: 'ev_1_0', summary: 'Sync' }] }),
			[`GET ${CALENDAR_PATH}/events/ev_1_0`]: record({ event: { event_id: 'ev_1_0', summary: 'Sync' } }),
			'GET calendar/v4/calendars/primary/events/instance_view': record({}),
		});
		await expect(client.calendar.listCalendars({ pageSize: 50, pageToken: 'p1' })).resolves.toEqual({
			calendar_list: [{ calendar_id: CALENDAR, summary: 'Team' }],
			has_more: true,
			page_token: 'p2',
			sync_token: 's1',
			hasMore: true,
			pageToken: 'p2',
		});
		await expect(client.calendar.getCalendar({ calendarId: CALENDAR })).resolves.toEqual({
			calendar_id: CALENDAR,
			summary: 'Team',
			future: 1,
		});
		await expect(
			client.calendar.listEventInstances({
				calendarId: CALENDAR,
				startTime: 1_763_600_400,
				endTime: 1_763_686_800,
				userIdType: 'union_id',
			}),
		).resolves.toEqual({ items: [{ event_id: 'ev_1_0', summary: 'Sync' }] });
		// `primary` is the caller's own primary calendar; an empty view leaves the list out.
		await expect(
			client.calendar.listEventInstances({ calendarId: 'primary', startTime: 0, endTime: 60 }),
		).resolves.toEqual({ items: [] });
		await expect(
			client.calendar.getEvent({ calendarId: CALENDAR, eventId: 'ev_1_0', needAttendee: true, maxAttendeeNum: 5 }),
		).resolves.toEqual({ event: { event_id: 'ev_1_0', summary: 'Sync' } });
		expect(seen).toEqual([
			['calendar/v4/calendars', { page_size: '50', page_token: 'p1' }],
			[CALENDAR_PATH, {}],
			[
				`${CALENDAR_PATH}/events/instance_view`,
				{ start_time: '1763600400', end_time: '1763686800', user_id_type: 'union_id' },
			],
			['calendar/v4/calendars/primary/events/instance_view', { start_time: '0', end_time: '60' }],
			[`${CALENDAR_PATH}/events/ev_1_0`, { need_attendee: 'true', max_attendee_num: '5' }],
		]);
	});

	it('refuses IDs that would leave the route and invalid time ranges before any request', async () => {
		const { client, fetch } = fixture({ [`GET ${CALENDAR_PATH}/events/instance_view`]: () => ok({}) });
		await expect(client.calendar.getCalendar({ calendarId: '../x' })).rejects.toThrow('calendar_id is invalid');
		await expect(client.calendar.getEvent({ calendarId: CALENDAR, eventId: 'a%2Fb' })).rejects.toThrow(
			'event_id is invalid',
		);
		const range = (startTime: number, endTime: number) =>
			client.calendar.listEventInstances({ calendarId: CALENDAR, startTime, endTime });
		await expect(range(100, 100)).rejects.toThrow('calendar time range is invalid');
		await expect(range(0, 40 * 86_400 + 1)).rejects.toThrow('calendar time range is invalid');
		await expect(range(1.5, 10)).rejects.toThrow('start_time is invalid');
		await expect(range(0, -1)).rejects.toThrow('end_time is invalid');
		const calls = () => fetch.mock.calls.filter(([url]) => String(url).includes('/calendar/')).length;
		expect(calls()).toBe(0);
		// Exactly 40 days is accepted.
		await expect(range(0, 40 * 86_400)).resolves.toEqual({ items: [] });
		expect(calls()).toBe(1);
	});

	it('requires the fields each answer is read by', async () => {
		const { client } = fixture({
			'GET calendar/v4/calendars': () => ok({ calendar_list: [1], has_more: false }),
			[`GET ${CALENDAR_PATH}`]: () => ok({ summary: 'no id' }),
			[`GET ${CALENDAR_PATH}/events/instance_view`]: () => ok({ items: { event_id: 'x' } }),
			[`GET ${CALENDAR_PATH}/events/ev_1`]: () => ok({ summary: 'no event' }),
		});
		await expect(client.calendar.listCalendars()).rejects.toThrow('response is invalid');
		await expect(client.calendar.getCalendar({ calendarId: CALENDAR })).rejects.toThrow('response is invalid');
		await expect(
			client.calendar.listEventInstances({ calendarId: CALENDAR, startTime: 0, endTime: 60 }),
		).rejects.toThrow('response is invalid');
		await expect(client.calendar.getEvent({ calendarId: CALENDAR, eventId: 'ev_1' })).rejects.toThrow(
			'response is invalid',
		);
	});

	it('writes events and attendees, replies, searches and reads free/busy with the documented requests', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname.replace('/open-apis/', ''),
				Object.fromEntries(url.searchParams),
				init.body === undefined ? undefined : JSON.parse(String(init.body)),
			]);
			return ok(data);
		};
		const event = { event: { event_id: 'ev_1_0' } };
		const { client } = fixture({
			'POST calendar/v4/calendars/primary': record({ calendars: [{ calendar: { calendar_id: 'c' }, user_id: 'ou' }] }),
			[`POST ${CALENDAR_PATH}/events`]: record(event),
			[`PATCH ${CALENDAR_PATH}/events/ev_1_0`]: record(event),
			[`DELETE ${CALENDAR_PATH}/events/ev_1_0`]: record({}),
			[`POST ${CALENDAR_PATH}/events/ev_1_0/reply`]: record({}),
			[`GET ${CALENDAR_PATH}/events/ev_1_0/attendees`]: record({ items: [{ attendee_id: 'user_1' }], has_more: false }),
			[`POST ${CALENDAR_PATH}/events/ev_1_0/attendees`]: record({ attendees: [{ attendee_id: 'user_1' }] }),
			[`POST ${CALENDAR_PATH}/events/ev_1_0/attendees/batch_delete`]: record({}),
			[`POST ${CALENDAR_PATH}/events/search_event`]: record({
				items: [{ meta_data: {} }],
				has_more: true,
				page_token: 'p2',
			}),
			'POST calendar/v4/freebusy/batch': record({ freebusy_lists: [] }),
			'POST calendar/v4/freebusy/list': record({ freebusy_list: [] }),
			'POST calendar/v4/freebusy/room_find': record({ available_rooms: [] }),
			'POST calendar/v4/freebusy/suggestion': record({ suggestions: [] }),
		});
		const ids = { calendarId: CALENDAR, eventId: 'ev_1_0' };
		await expect(client.calendar.getPrimaryCalendar()).resolves.toMatchObject({ calendars: [{ user_id: 'ou' }] });
		await expect(
			client.calendar.createEvent({ calendarId: CALENDAR, event: { summary: 'S' }, idempotencyKey: 'k'.repeat(32) }),
		).resolves.toEqual(event);
		await client.calendar.patchEvent({
			...ids,
			event: { summary: 'T', need_notification: false },
			userIdType: 'open_id',
		});
		await client.calendar.deleteEvent({ ...ids, needNotification: false });
		await client.calendar.deleteEvent(ids);
		await client.calendar.replyEvent({ ...ids, rsvpStatus: 'accept' });
		await expect(client.calendar.listAttendees({ ...ids, pageSize: 10 })).resolves.toMatchObject({
			items: [{ attendee_id: 'user_1' }],
			hasMore: false,
		});
		await client.calendar.createAttendees({
			...ids,
			attendees: [{ type: 'user', user_id: 'ou_1' }],
			needNotification: false,
		});
		await client.calendar.batchDeleteAttendees({
			...ids,
			deleteIds: [{ type: 'user', user_id: 'ou_1' }],
			attendeeIds: [],
		});
		await expect(client.calendar.searchEvents({ calendarId: CALENDAR, query: '' })).resolves.toMatchObject({
			hasMore: true,
			pageToken: 'p2',
		});
		await client.calendar.batchFreebusy({ body: { user_ids: ['ou_1'] }, userIdType: 'open_id' });
		await client.calendar.listFreebusy({ body: { room_id: 'omm_1' } });
		await client.calendar.findRooms({ body: { city: 'X' } });
		await client.calendar.suggestTimes({ body: { duration_minutes: 30 } });
		expect(seen).toEqual([
			['POST', 'calendar/v4/calendars/primary', {}, undefined],
			['POST', `${CALENDAR_PATH}/events`, { idempotency_key: 'k'.repeat(32) }, { summary: 'S' }],
			[
				'PATCH',
				`${CALENDAR_PATH}/events/ev_1_0`,
				{ user_id_type: 'open_id' },
				{ summary: 'T', need_notification: false },
			],
			['DELETE', `${CALENDAR_PATH}/events/ev_1_0`, { need_notification: 'false' }, undefined],
			['DELETE', `${CALENDAR_PATH}/events/ev_1_0`, {}, undefined],
			['POST', `${CALENDAR_PATH}/events/ev_1_0/reply`, {}, { rsvp_status: 'accept' }],
			['GET', `${CALENDAR_PATH}/events/ev_1_0/attendees`, { page_size: '10' }, undefined],
			[
				'POST',
				`${CALENDAR_PATH}/events/ev_1_0/attendees`,
				{},
				{ attendees: [{ type: 'user', user_id: 'ou_1' }], need_notification: false },
			],
			[
				'POST',
				`${CALENDAR_PATH}/events/ev_1_0/attendees/batch_delete`,
				{},
				{ delete_ids: [{ type: 'user', user_id: 'ou_1' }] },
			],
			['POST', `${CALENDAR_PATH}/events/search_event`, {}, { query: '' }],
			['POST', 'calendar/v4/freebusy/batch', { user_id_type: 'open_id' }, { user_ids: ['ou_1'] }],
			['POST', 'calendar/v4/freebusy/list', {}, { room_id: 'omm_1' }],
			['POST', 'calendar/v4/freebusy/room_find', {}, { city: 'X' }],
			['POST', 'calendar/v4/freebusy/suggestion', {}, { duration_minutes: 30 }],
		]);
	});

	it('requires the event of a write answer and the calendars of the primary answer', async () => {
		const { client } = fixture({
			[`POST ${CALENDAR_PATH}/events`]: () => ok({}),
			'POST calendar/v4/calendars/primary': () => ok({ calendars: {} }),
		});
		await expect(client.calendar.createEvent({ calendarId: CALENDAR, event: {} })).rejects.toThrow(
			'response is invalid',
		);
		await expect(client.calendar.getPrimaryCalendar()).rejects.toThrow('response is invalid');
	});
});
