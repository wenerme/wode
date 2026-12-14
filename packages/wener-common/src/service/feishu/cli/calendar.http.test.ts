import { describe, expect, it } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `calendar list|get|events|event` over a fake fetch: identities, `primary`, pages and time parsing. */
const CALENDAR = 'feishu.cn_abc@group.calendar.feishu.cn';
const CALENDAR_PATH = 'calendar/v4/calendars/feishu.cn_abc%40group.calendar.feishu.cn';
const calendars = (count: number) => (seen: Seen) => {
	const index = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
	const more = index + 1 < count;
	return {
		calendar_list: [{ calendar_id: `cal_${index}`, summary: `Calendar ${index}` }],
		has_more: more,
		...(more ? { page_token: `p${index + 1}` } : { sync_token: 's1' }),
	};
};
const events = { items: [{ event_id: 'ev_1_0', summary: 'Sync' }, { event_id: 'ev_2_0' }] };
const routes = {
	'GET calendar/v4/calendars': calendars(2),
	[`GET ${CALENDAR_PATH}`]: () => ({ calendar_id: CALENDAR, summary: 'Team' }),
	'GET calendar/v4/calendars/primary': () => ({
		calendar_id: 'feishu.cn_me@group.calendar.feishu.cn',
		type: 'primary',
	}),
	[`GET ${CALENDAR_PATH}/events/instance_view`]: () => events,
	'GET calendar/v4/calendars/primary/events/instance_view': () => events,
	[`GET ${CALENDAR_PATH}/events/ev_1_0`]: () => ({ event: { event_id: 'ev_1_0', summary: 'Sync' } }),
	'GET calendar/v4/calendars/primary/events/ev_1_0': () => ({ event: { event_id: 'ev_1_0' } }),
};
const day = { start: '2026-11-20T09:00:00+08:00', end: '2026-11-20T18:00:00+08:00' };

describe('Feishu calendar reads', () => {
	it('pages through calendar_list as one account and projects the table from it', async () => {
		const { seen, result } = await runCommand('calendar', 'list', [], { 'page-all': true, 'page-size': '50' }, routes, {
			identity: 'user',
		});
		expect(seen.map((entry) => [entry.query, entry.auth])).toEqual([
			[{ page_size: '50' }, USER],
			[{ page_size: '50', page_token: 'p1' }, USER],
		]);
		expect(result).toEqual({
			calendar_list: [
				{ calendar_id: 'cal_0', summary: 'Calendar 0' },
				{ calendar_id: 'cal_1', summary: 'Calendar 1' },
			],
			pages: 2,
			hasMore: false,
		});
		const table = command('calendar', 'list').table!(result);
		expect(table.rows.map((row) => row.slice(0, 2))).toEqual([
			['cal_0', 'Calendar 0'],
			['cal_1', 'Calendar 1'],
		]);
		const lines = serviceCliListOutput(command('calendar', 'list'), { output: 'jsonl' }, result);
		expect(lines).toEqual((result as { calendar_list: unknown[] }).calendar_list);
	});

	it('keeps the raw page of a single calendar list request, with the bot bearer by default', async () => {
		const { seen, result } = await runCommand('calendar', 'list', [], { 'page-token': 'p1' }, routes);
		expect(seen.map((entry) => [entry.query, entry.auth])).toEqual([[{ page_token: 'p1' }, TENANT]]);
		expect(result).toEqual({
			calendar_list: [{ calendar_id: 'cal_1', summary: 'Calendar 1' }],
			has_more: false,
			sync_token: 's1',
			hasMore: false,
		});
	});

	it('gets a calendar by an ID that carries @ as one encoded segment, and primary as either identity', async () => {
		const shared = await runCommand('calendar', 'get', [CALENDAR], {}, routes);
		expect(shared.seen.map((entry) => [entry.path, entry.auth])).toEqual([[CALENDAR_PATH, TENANT]]);
		expect(shared.result).toEqual({ calendar_id: CALENDAR, summary: 'Team' });
		// `primary` is the calling identity's own: the user's with --as user, the app's as the bot (auto or explicit).
		for (const [identity, auth] of [
			['user', USER],
			['tenant', TENANT],
			[undefined, TENANT],
		] as const) {
			const primary = await runCommand('calendar', 'get', ['primary'], {}, routes, identity ? { identity } : {});
			expect(primary.seen.map((entry) => [entry.path, entry.auth])).toEqual([['calendar/v4/calendars/primary', auth]]);
		}
		const events = await runCommand('calendar', 'events', ['primary'], day, routes, { identity: 'tenant' });
		expect(events.seen.map((entry) => [entry.path, entry.auth])).toEqual([
			['calendar/v4/calendars/primary/events/instance_view', TENANT],
		]);
		const event = await runCommand('calendar', 'event', ['primary', 'ev_1_0'], {}, routes);
		expect(event.seen.map((entry) => [entry.path, entry.auth])).toEqual([
			['calendar/v4/calendars/primary/events/ev_1_0', TENANT],
		]);
	});

	it('reads the instances between two offset times as Unix seconds, whatever the offset, in one request', async () => {
		const { seen, result } = await runCommand(
			'calendar',
			'events',
			['primary'],
			{ start: day.start, end: '2026-11-20T10:00:00Z', 'user-id-type': 'union_id' },
			routes,
			{ identity: 'user' },
		);
		expect(seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
			[
				'calendar/v4/calendars/primary/events/instance_view',
				{ start_time: '1795136400', end_time: '1795168800', user_id_type: 'union_id' },
				USER,
			],
		]);
		expect(result).toEqual(events);
		expect(serviceCliListOutput(command('calendar', 'events'), { output: 'jsonl' }, result)).toEqual(events.items);
		expect(command('calendar', 'events').table!(result).rows.map((row) => row[0])).toEqual(['ev_1_0', 'ev_2_0']);
	});

	it.each([
		['2026-11-20T01:00:00Z', '1795136400'],
		['2026-11-20t01:00z', '1795136400'],
		['2026-11-20 09:00:00.999+08:00', '1795136400'],
		['2026-11-19T20:00:00-05:30', '1795138200'],
	])('converts --start %s to %s', async (start, seconds) => {
		const { seen } = await runCommand('calendar', 'events', [CALENDAR], { start, end: '2026-11-21T00:00:00Z' }, routes);
		expect(seen[0]!.query.start_time).toBe(seconds);
	});

	it('gets one event with its attendees', async () => {
		const { seen, result } = await runCommand(
			'calendar',
			'event',
			[CALENDAR, 'ev_1_0'],
			{ attendees: true, 'max-attendees': '20' },
			routes,
		);
		expect(seen.map((entry) => [entry.path, entry.query])).toEqual([
			[`${CALENDAR_PATH}/events/ev_1_0`, { need_attendee: 'true', max_attendee_num: '20' }],
		]);
		expect(result).toEqual({ event: { event_id: 'ev_1_0', summary: 'Sync' } });
		expect(command('calendar', 'event').table!(result).rows).toEqual([
			['ev_1_0', 'Sync', undefined, undefined, undefined, undefined, undefined],
		]);
	});

	const offset = 'must be an RFC 3339 date-time with a UTC offset';
	it.each([
		['events', [CALENDAR], { end: day.end }, undefined, '--start is required'],
		['events', [CALENDAR], { ...day, start: '2026-11-20T09:00:00' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { ...day, start: '2026-11-20' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { ...day, end: '1795168800' }, undefined, `--end ${offset}`],
		['events', [CALENDAR], { ...day, start: '2026-02-30T09:00:00Z' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { ...day, start: '2026-11-20T24:00:00Z' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { ...day, start: '2026-11-20T09:00:00+24:00' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { ...day, start: '1969-12-31T23:59:59Z' }, undefined, `--start ${offset}`],
		['events', [CALENDAR], { start: day.end, end: day.start }, undefined, '--end must be after --start'],
		['events', [CALENDAR], { start: day.start, end: day.start }, undefined, '--end must be after --start'],
		[
			'events',
			[CALENDAR],
			{ start: '2026-11-01T00:00:00Z', end: '2026-12-11T00:00:01Z' },
			undefined,
			'--end must be at most 40 days after --start',
		],
		['events', [CALENDAR], { ...day, 'page-all': true }, undefined, '--page-all does not apply'],
		['events', ['a/b'], day, undefined, 'Invalid calendarId'],
		['event', [CALENDAR], {}, undefined, 'Event ID is required'],
		['event', [CALENDAR, 'ev_1_0'], { 'max-attendees': '5' }, undefined, '--max-attendees requires --attendees'],
		['event', [CALENDAR, 'ev_1_0'], { attendees: true, 'max-attendees': '101' }, undefined, 'between 1 and 100'],
		['list', [], { 'page-size': '10' }, undefined, '--page-size must be an integer between 50 and 1000'],
	] as const)(
		'calendar %s %j %j as %s is refused before any request',
		async (name, args, options, identity, message) => {
			const test = routeHarness(routes);
			const ctx = cliContext([...args], options as never, identity ? { identity } : {});
			await expect(Promise.resolve().then(() => command('calendar', name).prepare(ctx))).rejects.toThrow(message);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		},
	);

	it('accepts exactly 40 days', async () => {
		const { seen } = await runCommand(
			'calendar',
			'events',
			[CALENDAR],
			{ start: '2026-11-01T00:00:00Z', end: '2026-12-11T00:00:00Z' },
			routes,
		);
		expect(Number(seen[0]!.query.end_time) - Number(seen[0]!.query.start_time)).toBe(40 * 86_400);
	});
});
