import { describe, expect, it } from 'vitest';
import { feishuCalendarBound, feishuCalendarDate } from '../schema';
import { feishuCalendarAttendees } from './calendar-write';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** Calendar writes, agenda, search, attendees and free/busy over a fake fetch: requests, gates, flows and previews. */
const EV = 'a1b2c3d4-0000-0000-0000-000000000000_0';
const BASE = 'calendar/v4/calendars/primary';
const event = () => ({ event: { event_id: EV, summary: 'Sync' } });
const page = (seen: Seen) =>
	seen.query.page_token
		? { items: [{ attendee_id: 'user_2' }], has_more: false }
		: { items: [{ attendee_id: 'user_1' }], has_more: true, page_token: 'p2' };
const routes = {
	'POST calendar/v4/calendars/primary': () => ({
		calendars: [{ calendar: { calendar_id: 'cal_me', summary: 'Me', type: 'primary' }, user_id: 'ou_me' }],
	}),
	[`POST ${BASE}/events`]: event,
	[`PATCH ${BASE}/events/${EV}`]: event,
	[`DELETE ${BASE}/events/${EV}`]: () => ({}),
	[`POST ${BASE}/events/${EV}/reply`]: () => ({}),
	[`GET ${BASE}/events/${EV}/attendees`]: page,
	[`POST ${BASE}/events/${EV}/attendees`]: () => ({ attendees: [{ attendee_id: 'user_1', type: 'user' }] }),
	[`POST ${BASE}/events/${EV}/attendees/batch_delete`]: () => ({}),
	[`POST ${BASE}/events/search_event`]: (seen: Seen) =>
		seen.query.page_token
			? { items: [{ meta_data: { event_id: 'e2_0' } }], has_more: false }
			: { items: [{ meta_data: { event_id: 'e1_0' } }], has_more: true, page_token: 'p2' },
	[`GET ${BASE}/events/instance_view`]: () => ({
		items: [
			{ event_id: 'late_0', start_time: { timestamp: '1797310000' } },
			{ event_id: 'gone_0', status: 'cancelled', start_time: { timestamp: '1797300000' } },
			{ event_id: 'early_0', start_time: { timestamp: '1797290000' } },
		],
	}),
	'POST calendar/v4/freebusy/batch': () => ({
		freebusy_lists: [
			{
				user_id: 'ou_a',
				freebusy_items: [{ start_time: '2026-12-15T10:00:00+08:00', end_time: '2026-12-15T11:00:00+08:00' }],
			},
		],
	}),
	'POST calendar/v4/freebusy/list': () => ({
		freebusy_list: [{ start_time: '2026-12-15T02:00:00Z', end_time: '2026-12-15T03:00:00Z' }],
	}),
	'POST calendar/v4/freebusy/room_find': () => ({ available_rooms: [{ room_id: 'omm_1', room_name: 'A' }] }),
	'POST calendar/v4/freebusy/suggestion': () => ({ suggestions: [] }),
};
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const request = ({ method, path, query, body }: Seen) => ({ method, path, query, body });
const tz = { timezone: 'Asia/Shanghai' };
const rejecting = () => Response.json({ code: 99992351, msg: 'secret upstream text' }, { status: 400 });

describe('Feishu calendar attendee IDs', () => {
	it('sorts IDs by prefix as lark-cli does: chats, rooms, emails, else users', () => {
		expect(feishuCalendarAttendees(['ou_a', 'oc_b', 'omm_c', 'x@y.z', 'u1'])).toEqual({
			users: ['ou_a', 'u1'],
			chats: ['oc_b'],
			rooms: ['omm_c'],
			emails: ['x@y.z'],
		});
		expect(feishuCalendarAttendees(undefined)).toBeUndefined();
		expect(() => feishuCalendarAttendees([' '])).toThrow('must not be empty');
	});
});

describe('Feishu calendar event writes', () => {
	it('creates an event in the zone, then invites attendees as the same caller, unnotified by default', async () => {
		for (const [identity, auth] of [
			['user', USER],
			['tenant', TENANT],
		] as const) {
			const { seen, result } = await runCommand(
				'calendar event',
				'create',
				['primary'],
				{
					...yes,
					...tz,
					summary: 'Sync',
					start: '2026-12-15T10:00',
					end: '2026-12-15T10:20',
					attendee: ['ou_a', 'oc_b'],
					reminder: ['5'],
					meeting: 'none',
				},
				routes,
				{ identity },
			);
			expect(seen.map(request)).toEqual([
				{
					method: 'POST',
					path: `${BASE}/events`,
					query: {},
					body: {
						summary: 'Sync',
						start_time: { timestamp: '1797300000', timezone: 'Asia/Shanghai' },
						end_time: { timestamp: '1797301200', timezone: 'Asia/Shanghai' },
						reminders: [{ minutes: 5 }],
						vchat: { vc_type: 'no_meeting' },
					},
				},
				{
					method: 'POST',
					path: `${BASE}/events/${EV}/attendees`,
					query: {},
					body: {
						attendees: [
							{ type: 'user', user_id: 'ou_a' },
							{ type: 'chat', chat_id: 'oc_b' },
						],
						need_notification: false,
					},
				},
			]);
			expect(new Set(seen.map((entry) => entry.auth))).toEqual(new Set([auth]));
			expect(result).toEqual({
				calendarId: 'primary',
				eventId: EV,
				event: { event_id: EV, summary: 'Sync' },
				attendees: [{ attendee_id: 'user_1', type: 'user' }],
			});
		}
		// All day: the end date is exclusive, as reads answer it (a one-day event reads back 12-15..12-16), so the
		// last day is sent: what was read can be written back without growing a day.
		const allDay = await runCommand(
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '2026-12-15', end: '2026-12-16', description: 'notes' },
			routes,
		);
		expect(allDay.seen.map((entry) => entry.body)).toEqual([
			{
				description: 'notes',
				start_time: { date: '2026-12-15' },
				end_time: { date: '2026-12-15' },
			},
		]);
		expect(allDay.result).toMatchObject({ calendarId: 'primary', eventId: EV });
	});

	it('keeps the created event when the invitation fails, reports its ID and never deletes it', async () => {
		const failing = { ...routes, [`POST ${BASE}/events/${EV}/attendees`]: rejecting };
		const test = routeHarness(failing);
		const { createFeishuServiceToolClient } = await import('./client');
		const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: false });
		const ctx = cliContext(['primary'], { ...yes, start: '1797300000', end: '1797301200', attendee: ['ou_a'] });
		const error = (await (await command('calendar event', 'create').prepare(ctx))(client, {}).catch((e) => e)) as Error;
		await test.runtime.close();
		expect(error.message).toContain(`the event ${EV} was created and is kept (not deleted)`);
		expect(error.message).not.toContain('secret upstream text');
		expect(test.seen.map((entry) => entry.method)).toEqual(['POST', 'POST']);
	});

	it('previews locally without values or a request, and admits a preview on a read-only service', async () => {
		const options = {
			'dry-run': true,
			summary: 'secret title',
			start: '2026-12-15T10:00:00+08:00',
			end: '2026-12-15T11:00:00+08:00',
			attendee: ['ou_secret'],
		};
		const { seen, result } = await runCommand('calendar event', 'create', ['primary'], options, routes, {
			readOnly: true,
		});
		expect(seen).toEqual([]);
		expect(JSON.stringify(result)).not.toMatch(/secret|1797/u);
		expect(result).toMatchObject({
			dryRun: true,
			requests: [
				{ method: 'POST', path: '/open-apis/calendar/v4/calendars/{calendar_id}/events' },
				{
					method: 'POST',
					path: '/open-apis/calendar/v4/calendars/{calendar_id}/events/{event_id}/attendees',
					uses: ['event_id from step 1'],
				},
			],
		});
		const update = await runCommand(
			'calendar event',
			'update',
			['primary', EV],
			{ 'dry-run': true, summary: 's', 'remove-attendee': ['ou_x'], 'add-attendee': ['ou_y'] },
			routes,
		);
		expect(update.seen).toEqual([]);
		expect((update.result as { requests: { method: string }[] }).requests.map((entry) => entry.method)).toEqual([
			'PATCH',
			'POST',
			'POST',
		]);
		await expect(
			runCommand('calendar event', 'create', ['primary'], { ...yes, start: '1797300000', end: '1797301200' }, routes, {
				readOnly: true,
			}),
		).rejects.toThrow('read-only');
	});

	it('updates fields, removes then adds attendees; removal and delete are high-risk', async () => {
		const fields = await runCommand(
			'calendar event',
			'update',
			['primary', EV],
			{ ...yes, ...tz, summary: 'New', start: '2026-12-15T11:00', end: '2026-12-15T11:30', notify: true },
			routes,
		);
		expect(fields.seen.map(request)).toEqual([
			{
				method: 'PATCH',
				path: `${BASE}/events/${EV}`,
				query: {},
				body: {
					summary: 'New',
					start_time: { timestamp: '1797303600', timezone: 'Asia/Shanghai' },
					end_time: { timestamp: '1797305400', timezone: 'Asia/Shanghai' },
					need_notification: true,
				},
			},
		]);
		const both = await runCommand(
			'calendar event',
			'update',
			['primary', EV],
			{ ...highRisk, 'remove-attendee': ['ou_b'], 'remove-attendee-id': ['user_9'], 'add-attendee': ['omm_1'] },
			routes,
		);
		expect(both.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: `${BASE}/events/${EV}/attendees/batch_delete`,
				query: {},
				body: { attendee_ids: ['user_9'], delete_ids: [{ type: 'user', user_id: 'ou_b' }], need_notification: false },
			},
			{
				method: 'POST',
				path: `${BASE}/events/${EV}/attendees`,
				query: {},
				body: { attendees: [{ type: 'resource', room_id: 'omm_1' }], need_notification: false },
			},
		]);
		const del = await runCommand('calendar event', 'delete', ['primary', EV], highRisk, routes);
		expect(del.seen.map(request)).toEqual([
			{ method: 'DELETE', path: `${BASE}/events/${EV}`, query: { need_notification: 'false' }, body: undefined },
		]);
		const reply = await runCommand('calendar event', 'rsvp', ['primary', EV], { ...yes, status: 'decline' }, routes);
		expect(reply.seen[0]!.body).toEqual({ rsvp_status: 'decline' });
		const add = await runCommand(
			'calendar attendee',
			'add',
			['primary', EV],
			{ ...yes, attendee: ['a@b.c'], notify: true },
			routes,
		);
		expect(add.seen[0]!.body).toEqual({
			attendees: [{ type: 'third_party', third_party_email: 'a@b.c' }],
			need_notification: true,
		});
		const remove = await runCommand(
			'calendar attendee',
			'remove',
			['primary', EV],
			{ ...highRisk, 'attendee-id': ['user_1'] },
			routes,
		);
		expect(remove.seen[0]!.body).toEqual({ attendee_ids: ['user_1'], need_notification: false });
	});

	it('never takes the host zone for a write, and keeps the event zone when an update moves no time', async () => {
		// New times need the zone even with an offset: Feishu otherwise resets the event's zone (live).
		await expect(
			runCommand(
				'calendar event',
				'update',
				['primary', EV],
				{ ...yes, start: '2026-12-15T10:00:00+08:00', end: '1797301200' },
				routes,
			),
		).rejects.toThrow("Moving an event's times needs --timezone");
		const offset = await runCommand(
			'calendar event',
			'update',
			['primary', EV],
			{ ...yes, start: '2026-12-15T10:00:00+08:00', end: '1797301200000', timezone: 'Asia/Tokyo' },
			routes,
		);
		expect(offset.seen[0]!.body).toEqual({
			start_time: { timestamp: '1797300000', timezone: 'Asia/Tokyo' },
			end_time: { timestamp: '1797301200', timezone: 'Asia/Tokyo' },
			need_notification: false,
		});
		// The same instant from a wall-clock time in another zone, with that zone set on the event.
		const ny = await runCommand(
			'calendar event',
			'update',
			['primary', EV],
			{ ...yes, start: '2026-12-14T21:00', end: '2026-12-14T21:20', timezone: 'America/New_York' },
			routes,
		);
		expect(ny.seen[0]!.body).toMatchObject({
			start_time: { timestamp: '1797300000', timezone: 'America/New_York' },
			end_time: { timestamp: '1797301200', timezone: 'America/New_York' },
		});
		// Fields only: no time and no zone sent, so the event keeps its own.
		const summary = await runCommand('calendar event', 'update', ['primary', EV], { ...yes, summary: 'S' }, routes);
		expect(summary.seen[0]!.body).toEqual({ summary: 'S', need_notification: false });
	});

	it.each([
		['calendar event', 'delete', ['primary', EV], yes, 'requires --confirm-high-risk'],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '2026-12-15T10:00', end: '2026-12-15T10:20' },
			'needs --timezone',
		],
		['calendar event', 'update', ['primary', EV], { ...yes, summary: 'S', timezone: 'UTC' }, '--timezone goes with'],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '2026-12-15', end: '2026-12-16', timezone: 'UTC' },
			'does not apply to an all-day event',
		],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '2026-12-15', end: '2026-12-15' },
			'day after the last day',
		],
		['calendar event', 'create', ['primary'], { ...yes, start: '20261215', end: '20261216' }, '--start must be'],
		[
			'calendar event',
			'update',
			['primary', EV],
			{ ...yes, start: '202612151000', end: '1797301200' },
			'--start must be',
		],
		['calendar attendee', 'remove', ['primary', EV], { ...yes, attendee: ['ou_a'] }, 'requires --confirm-high-risk'],
		[
			'calendar event',
			'update',
			['primary', EV],
			{ ...yes, 'remove-attendee': ['ou_a'] },
			'requires --confirm-high-risk',
		],
		['calendar event', 'update', ['primary', EV], { summary: 'x' }, 'requires --yes'],
		['calendar event', 'update', ['primary', EV], yes, 'Provide an event field'],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '2026-12-15T10:00:00Z' },
			'--start and --end go together',
		],
		['calendar event', 'create', ['primary'], { ...yes, summary: 'x' }, '--start and --end are required'],
		['calendar event', 'create', ['primary'], { ...yes, start: 'soon', end: 'later' }, '--start must be'],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '1797300000', end: '1797301200', timezone: 'Mars/Base' },
			'--timezone must be',
		],
		[
			'calendar event',
			'create',
			['primary'],
			{ ...yes, start: '1797300000', end: '1797301200', notify: true },
			'--notify go with --attendee',
		],
		['calendar event', 'rsvp', ['primary', EV], { ...yes, status: 'maybe' }, '--status must be one of'],
		['calendar attendee', 'add', ['primary', EV], yes, 'Provide at least one --attendee'],
	] as const)('%s %s %j %j is refused before any request or file read', async (group, name, args, options, message) => {
		const test = routeHarness(routes);
		// A description file is never read before a refusal (an update with none has no field to change).
		const file = message.startsWith('Provide an event field') ? {} : { description: '@secret.md' };
		const ctx = cliContext([...args], { ...options, ...file } as never);
		await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		expect(ctx.readText).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});

describe('Feishu calendar reads: agenda, search, attendees, free/busy, rooms', () => {
	it('shows the agenda of today in the zone, sorted, cancelled left out unless asked', async () => {
		const today = feishuCalendarDate(Math.floor(Date.now() / 1000), 'Asia/Shanghai');
		const start = feishuCalendarBound(today, 'Asia/Shanghai', 'start')!;
		const { seen, result } = await runCommand('calendar', 'agenda', [], tz, routes, { identity: 'user' });
		expect(seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
			[`${BASE}/events/instance_view`, { start_time: String(start), end_time: String(start + 86_399) }, USER],
		]);
		expect(result).toEqual({
			calendarId: 'primary',
			start: `${today}T00:00:00+08:00`,
			end: `${today}T23:59:59+08:00`,
			timeZone: 'Asia/Shanghai',
			items: [
				{ event_id: 'early_0', start_time: { timestamp: '1797290000' } },
				{ event_id: 'late_0', start_time: { timestamp: '1797310000' } },
			],
		});
		const all = await runCommand(
			'calendar',
			'agenda',
			['primary'],
			{ ...tz, date: '2026-12-15', days: '2', 'include-cancelled': true },
			routes,
		);
		expect(all.seen[0]!.query).toEqual({ start_time: '1797264000', end_time: '1797436799' });
		expect((all.result as { items: unknown[] }).items).toHaveLength(3);
	});

	it('searches with attendee filters and an RFC 3339 range in the zone, following pages', async () => {
		const { seen, result } = await runCommand(
			'calendar event',
			'search',
			['primary', 'weekly', 'sync'],
			{ ...tz, attendee: ['ou_a', 'omm_r'], start: '2026-12-15', end: '2026-12-15', 'page-all': true },
			routes,
		);
		expect(seen.map(request)).toEqual(
			['', 'p2'].map((token) => ({
				method: 'POST',
				path: `${BASE}/events/search_event`,
				query: token ? { page_token: token } : {},
				body: {
					query: 'weekly sync',
					filter: {
						attendee_user_ids: ['ou_a'],
						meeting_room_ids: ['omm_r'],
						time_range: { start_time: '2026-12-15T00:00:00+08:00', end_time: '2026-12-15T23:59:59+08:00' },
					},
				},
			})),
		);
		expect(result).toMatchObject({
			items: [{ meta_data: { event_id: 'e1_0' } }, { meta_data: { event_id: 'e2_0' } }],
			pages: 2,
		});
		const one = await runCommand('calendar event', 'search', ['primary'], {}, routes);
		expect(one.seen[0]!.body).toEqual({ query: '' });
		expect(command('calendar event', 'search').moreResults!(one.result)).toContain('--page-token p2');
		expect(command('calendar event', 'search').table!(one.result)).toMatchObject({
			footer: 'Next page: --page-token p2',
			rows: [['e1_0', undefined, undefined, undefined, undefined, undefined]],
		});
		// A last page that still hands a cursor gets no hint and no exit 3.
		const last = { items: [], has_more: false, hasMore: false, page_token: 'tail', pageToken: 'tail' };
		expect(command('calendar event', 'search').table!(last)).not.toHaveProperty('footer');
		expect(command('calendar event', 'search').moreResults!(last)).toBeUndefined();
	});

	it('lists attendees with pages and gets the primary calendar', async () => {
		const list = await runCommand(
			'calendar attendee',
			'list',
			['primary', EV],
			{ 'page-all': true, 'page-size': '10' },
			routes,
		);
		expect(list.seen.map((entry) => entry.query)).toEqual([{ page_size: '10' }, { page_size: '10', page_token: 'p2' }]);
		expect(list.result).toMatchObject({ items: [{ attendee_id: 'user_1' }, { attendee_id: 'user_2' }], pages: 2 });
		const primary = await runCommand('calendar', 'primary', [], {}, routes, { identity: 'user' });
		expect(primary.seen.map((entry) => [entry.method, entry.path, entry.auth])).toEqual([
			['POST', 'calendar/v4/calendars/primary', USER],
		]);
		expect(command('calendar', 'primary').table!(primary.result).rows[0]!.slice(0, 2)).toEqual(['cal_me', 'Me']);
	});

	it('reads free/busy of users or a room and answers the requested view', async () => {
		const users = await runCommand(
			'calendar',
			'freebusy',
			[],
			{ ...tz, user: ['ou_a'], start: '2026-12-15T09:00', end: '2026-12-15T12:00', view: 'free', 'min-duration': '1h' },
			routes,
		);
		expect(users.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'calendar/v4/freebusy/batch',
				query: {},
				body: {
					time_min: '2026-12-15T09:00:00+08:00',
					time_max: '2026-12-15T12:00:00+08:00',
					user_ids: ['ou_a'],
					need_rsvp_status: true,
				},
			},
		]);
		expect(users.result).toEqual({
			view: 'free',
			start: '2026-12-15T09:00:00+08:00',
			end: '2026-12-15T12:00:00+08:00',
			subjects: [
				{
					user_id: 'ou_a',
					free: [
						{ start_time: '2026-12-15T09:00:00+08:00', end_time: '2026-12-15T10:00:00+08:00', minutes: 60 },
						{ start_time: '2026-12-15T11:00:00+08:00', end_time: '2026-12-15T12:00:00+08:00', minutes: 60 },
					],
				},
			],
		});
		const room = await runCommand('calendar', 'freebusy', [], { ...tz, room: 'omm_1', date: '2026-12-15' }, routes);
		expect(room.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'calendar/v4/freebusy/list',
				query: {},
				body: {
					time_min: '2026-12-15T00:00:00+08:00',
					time_max: '2026-12-15T23:59:59+08:00',
					room_id: 'omm_1',
					need_rsvp_status: true,
				},
			},
		]);
		expect(command('calendar', 'freebusy').table!(room.result).rows).toEqual([
			['omm_1', '2026-12-15T10:00:00+08:00', '2026-12-15T11:00:00+08:00', undefined],
		]);
	});

	it('finds rooms and suggests times with the lark-cli bodies', async () => {
		const rooms = await runCommand(
			'calendar room',
			'find',
			[],
			{
				...tz,
				start: '2026-12-15T14:00',
				end: '2026-12-15T15:00',
				building: 'A',
				'room-name': ['01', '02'],
				'min-capacity': '6',
			},
			routes,
		);
		expect(rooms.seen[0]!.body).toEqual({
			event_start_time: '2026-12-15T14:00:00+08:00',
			event_end_time: '2026-12-15T15:00:00+08:00',
			timezone: 'Asia/Shanghai',
			building: 'A',
			room_name: '01,02',
			min_capacity: 6,
		});
		expect(command('calendar room', 'find').table!(rooms.result).rows).toEqual([['omm_1', 'A', undefined, undefined]]);
		const suggest = await runCommand(
			'calendar',
			'suggest',
			[],
			{
				...tz,
				start: '2026-12-15T09:00',
				end: '2026-12-15T18:00',
				duration: '30',
				attendee: ['ou_a', 'oc_b'],
				exclude: ['2026-12-15T12:00~2026-12-15T13:00'],
			},
			routes,
		);
		expect(suggest.seen[0]!.body).toEqual({
			search_start_time: '2026-12-15T09:00:00+08:00',
			search_end_time: '2026-12-15T18:00:00+08:00',
			timezone: 'Asia/Shanghai',
			duration_minutes: 30,
			attendee_user_ids: ['ou_a'],
			attendee_chat_ids: ['oc_b'],
			excluded_event_times: [
				{ event_start_time: '2026-12-15T12:00:00+08:00', event_end_time: '2026-12-15T13:00:00+08:00' },
			],
		});
	});

	it.each([
		['calendar', 'freebusy', [], {}, 'Provide at least one --user, or a --room'],
		['calendar', 'freebusy', [], { user: ['ou_a'], room: 'omm_1' }, 'not both'],
		['calendar', 'freebusy', [], { user: ['ou_a'], 'min-duration': '30m' }, '--min-duration goes with --view free'],
		['calendar', 'freebusy', [], { user: ['ou_a'], view: 'all' }, '--view must be one of'],
		['calendar', 'freebusy', [], { user: ['ou_a'], start: '2026-12-01', end: '2026-12-20' }, 'at most 2 weeks'],
		['calendar', 'freebusy', [], { user: Array.from({ length: 11 }, (_, i) => `ou_${i}`) }, 'Invalid userIds'],
		['calendar', 'agenda', [], { days: '41' }, '--days must be an integer between 1 and 40'],
		['calendar', 'agenda', [], { date: '2026-12-15', start: '2026-12-15', end: '2026-12-16' }, 'not both'],
		['calendar event', 'search', ['primary'], { attendee: ['a@b.c'] }, 'not emails'],
		['calendar event', 'search', ['primary'], { timezone: 'UTC' }, '--timezone goes with'],
		['calendar room', 'find', [], { start: '2026-12-15T14:00:00Z' }, '--start and --end are required'],
		['calendar', 'suggest', [], { start: '1797300000', end: '1797301200', exclude: ['x'] }, '--exclude must be'],
		['calendar attendee', 'list', ['primary', EV], { 'page-size': '5' }, 'between 10 and 100'],
	] as const)('calendar %s %s %j %j is refused before any request', async (group, name, args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], options as never);
		await expect(
			Promise.resolve().then(async () => {
				const client = await (await import('./client')).createFeishuServiceToolClient(test.runtime, 'im', {});
				await (await command(group, name).prepare(ctx))(client, {});
			}),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
