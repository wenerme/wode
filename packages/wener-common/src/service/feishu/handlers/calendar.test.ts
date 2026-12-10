import { describe, expect, it } from 'vitest';
import { local, ok } from '../provider.fixture';

const CALENDAR = 'feishu.cn_abc@group.calendar.feishu.cn';
const CALENDAR_PATH = 'calendar/v4/calendars/feishu.cn_abc%40group.calendar.feishu.cn';

describe('Feishu calendar handlers (local service)', () => {
	it('reads calendars, a view of event instances and one event on a read-only service', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL) => {
			seen.push([url.pathname.replace('/open-apis/', ''), Object.fromEntries(url.searchParams)]);
			return ok(data);
		};
		const { feishu } = local(
			{
				'GET calendar/v4/calendars': record({
					calendar_list: [{ calendar_id: CALENDAR, summary: 'Team', type: 'shared' }],
					has_more: false,
					sync_token: 's1',
				}),
				[`GET ${CALENDAR_PATH}`]: record({ calendar_id: CALENDAR, summary: 'Team', future: 1 }),
				[`GET ${CALENDAR_PATH}/events/instance_view`]: record({
					items: [{ event_id: 'ev_1_1763600400', summary: 'Sync', start_time: { timestamp: '1763600400' } }],
				}),
				[`GET ${CALENDAR_PATH}/events/ev_1_0`]: record({ event: { event_id: 'ev_1_0', attendees: [] } }),
				// As the bot, `primary` is the app's own primary calendar; Feishu resolves it, nothing is refused here.
				'GET calendar/v4/calendars/primary': record({ calendar_id: 'app_primary', type: 'primary' }),
			},
			true,
		);
		await expect(feishu.listCalendars({ pageSize: 50 })).resolves.toEqual({
			calendar_list: [{ calendar_id: CALENDAR, summary: 'Team', type: 'shared' }],
			has_more: false,
			sync_token: 's1',
			hasMore: false,
		});
		await expect(feishu.getCalendar({ calendarId: CALENDAR })).resolves.toEqual({
			calendar_id: CALENDAR,
			summary: 'Team',
			future: 1,
		});
		await expect(
			feishu.listCalendarEventInstances({ calendarId: CALENDAR, startTime: 1_763_596_800, endTime: 1_763_683_200 }),
		).resolves.toEqual({
			items: [{ event_id: 'ev_1_1763600400', summary: 'Sync', start_time: { timestamp: '1763600400' } }],
		});
		await expect(
			feishu.getCalendarEvent({ calendarId: CALENDAR, eventId: 'ev_1_0', needAttendee: true, maxAttendeeNum: 20 }),
		).resolves.toEqual({ event: { event_id: 'ev_1_0', attendees: [] } });
		await expect(feishu.getCalendar({ calendarId: 'primary' })).resolves.toEqual({
			calendar_id: 'app_primary',
			type: 'primary',
		});
		expect(seen.at(-1)).toEqual(['calendar/v4/calendars/primary', {}]);
		seen.pop();
		expect(seen).toEqual([
			['calendar/v4/calendars', { page_size: '50' }],
			[CALENDAR_PATH, {}],
			[`${CALENDAR_PATH}/events/instance_view`, { start_time: '1763596800', end_time: '1763683200' }],
			[`${CALENDAR_PATH}/events/ev_1_0`, { need_attendee: 'true', max_attendee_num: '20' }],
		]);
	});

	it('refuses invalid ranges and IDs before credentials or a request', async () => {
		const { feishu, fetch } = local({});
		const day = { startTime: 1_763_596_800, endTime: 1_763_683_200 };
		await expect(
			feishu.listCalendarEventInstances({ calendarId: CALENDAR, startTime: day.endTime, endTime: day.startTime }),
		).rejects.toThrow('Invalid Feishu service input: check endTime');
		await expect(
			feishu.listCalendarEventInstances({ calendarId: CALENDAR, startTime: 0, endTime: 40 * 86_400 + 1 }),
		).rejects.toThrow('Invalid Feishu service input: check endTime');
		await expect(feishu.getCalendar({ calendarId: 'a/b' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(feishu.getCalendarEvent({ calendarId: CALENDAR, eventId: 'ev%2F1' })).rejects.toMatchObject({
			code: 'INVALID_INPUT',
		});
		await expect(feishu.listCalendars({ pageSize: 10 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		expect(fetch).not.toHaveBeenCalled();
	});
});
