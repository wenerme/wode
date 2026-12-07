import { describe, expect, it } from 'vitest';
import {
	feishuBusySpans,
	feishuCalendarAgenda,
	feishuCalendarAgendaItems,
	feishuCalendarAgendaRange,
	feishuCalendarFreebusy,
	feishuCalendarFreebusyView,
	feishuCreateCalendarEvent,
	feishuFreeSpans,
	feishuMergeSpans,
	feishuUpdateCalendarEvent,
} from './calendar';
import { fixtureService, lost, PROVIDER_USER, type ProviderRequest, providerService, rejected } from './flows.fixture';
import { FeishuFlowError, FeishuFlowInputError } from './report';

const EVENT = 'a1b2c3d4-0000-0000-0000-000000000000_0';
const created = () => ({ event: { event_id: EVENT, summary: 'Sync' } });
const event = { calendarId: 'primary', summary: 'Sync', start: 1797300000, end: 1797301200 };
const tools = (calls: readonly { tool: string }[]) => calls.map((call) => call.tool);

describe('Feishu calendar event flows', () => {
	it('creates the event, then invites the attendees as the same caller, without notifying by default', async () => {
		const { service, calls } = fixtureService({
			createCalendarEvent: created,
			addCalendarEventAttendees: () => ({ attendees: [{ attendee_id: 'user_1', type: 'user' }] }),
		});
		const result = await feishuCreateCalendarEvent(service, { event, attendees: { users: ['ou_a'], chats: ['oc_b'] } });
		expect(result).toEqual({
			calendarId: 'primary',
			eventId: EVENT,
			event: { event_id: EVENT, summary: 'Sync' },
			attendees: [{ attendee_id: 'user_1', type: 'user' }],
		});
		expect(tools(calls)).toEqual(['whoami', 'createCalendarEvent', 'addCalendarEventAttendees']);
		expect(calls.slice(1).every((call) => call.principal === 'cli_app:ou_owner')).toBe(true);
		expect(calls[2]!.input).toEqual({
			calendarId: 'primary',
			eventId: EVENT,
			users: ['ou_a'],
			chats: ['oc_b'],
			notify: false,
		});
	});

	it('keeps the event and reports it when the attendees fail; nothing is deleted', async () => {
		const { service, calls } = fixtureService({
			createCalendarEvent: created,
			addCalendarEventAttendees: () => {
				throw rejected();
			},
		});
		const error = await feishuCreateCalendarEvent(service, { event, attendees: { users: ['ou_a'] } }).catch((e) => e);
		expect(error).toBeInstanceOf(FeishuFlowError);
		expect(error.message).toBe(
			'Feishu calendar event create failed at step 2 of 2 (add the attendees): Feishu OpenAPI request failed (HTTP 400, ' +
				`code=1770001); the event ${EVENT} was created and is kept (not deleted); invite the attendees again with ` +
				'calendar attendee add, or delete the event',
		);
		expect((error as FeishuFlowError).report).toMatchObject({
			status: 'partial',
			steps: [
				{ tool: 'createCalendarEvent', outcome: 'done', produced: { event_id: EVENT } },
				{ tool: 'addCalendarEventAttendees', outcome: 'rejected' },
			],
			detail: { calendarId: 'primary', eventId: EVENT, eventKept: true },
		});
		expect(tools(calls)).not.toContain('deleteCalendarEvent');
		// An attendee request that may have gone through is unknown, the event still kept.
		const unsure = fixtureService({
			createCalendarEvent: created,
			addCalendarEventAttendees: () => {
				throw lost();
			},
		});
		const pending = await feishuCreateCalendarEvent(unsure.service, { event, attendees: { emails: ['a@b.c'] } }).catch(
			(e) => e,
		);
		expect((pending as FeishuFlowError).report).toMatchObject({ status: 'unknown', detail: { eventId: EVENT } });
		expect(pending.message).toContain(
			'the attendees may have been added: check them with calendar attendee list before inviting again',
		);
		expect(pending.message).not.toContain('invite the attendees again');
		// An input the contract refuses stops before the caller is bound or anything is sent.
		const early = fixtureService({});
		await expect(
			feishuCreateCalendarEvent(early.service, {
				event: { ...event, start: '20261201', end: '20261202' },
				attendees: { users: ['ou_a'] },
			}),
		).rejects.toThrow(FeishuFlowInputError);
		await expect(
			feishuUpdateCalendarEvent(early.service, {
				calendarId: 'primary',
				eventId: EVENT,
				changes: { start: '2026-12-15', end: '2026-12-15' },
				addAttendees: { users: ['ou_a'] },
			}),
		).rejects.toThrow(FeishuFlowInputError);
		expect(early.calls).toEqual([]);
		// A create that failed leaves nothing behind and says so.
		const none = fixtureService({
			createCalendarEvent: () => {
				throw rejected();
			},
		});
		const failed = await feishuCreateCalendarEvent(none.service, { event, attendees: { users: ['ou_a'] } }).catch(
			(e) => e,
		);
		expect((failed as FeishuFlowError).report).toMatchObject({ status: 'not-sent', detail: { calendarId: 'primary' } });
		expect(failed.message).toContain('nothing was created');
	});

	it('creates without attendees in one request and previews both requests of a create with attendees', async () => {
		const { service, calls } = fixtureService({ createCalendarEvent: created });
		expect(await feishuCreateCalendarEvent(service, { event })).toEqual({
			calendarId: 'primary',
			eventId: EVENT,
			event: { event_id: EVENT, summary: 'Sync' },
		});
		expect(tools(calls)).toEqual(['whoami', 'createCalendarEvent']);
		const preview = fixtureService({});
		const dry = await feishuCreateCalendarEvent(
			preview.service,
			{ event, attendees: { rooms: ['omm_1'] } },
			{ dryRun: true },
		);
		expect(dry).toEqual({
			dryRun: true,
			requests: [
				{ tool: 'createCalendarEvent' },
				{ tool: 'addCalendarEventAttendees', uses: ['event_id from step 1'] },
			],
		});
		expect(preview.calls.map((call) => call.input.dryRun)).toEqual([true, true]);
	});

	it('updates fields, then removes and adds attendees, reporting what applied when a step fails', async () => {
		const { service, calls } = fixtureService({
			updateCalendarEvent: created,
			removeCalendarEventAttendees: () => {
				throw rejected();
			},
		});
		const error = (await feishuUpdateCalendarEvent(service, {
			calendarId: 'primary',
			eventId: EVENT,
			changes: { summary: 'New' },
			removeAttendees: { users: ['ou_b'] },
			addAttendees: { users: ['ou_a'] },
		}).catch((e) => e)) as FeishuFlowError;
		expect(tools(calls)).toEqual(['whoami', 'updateCalendarEvent', 'removeCalendarEventAttendees']);
		expect(calls[1]!.input).toEqual({ calendarId: 'primary', eventId: EVENT, notify: false, summary: 'New' });
		expect(error.message).toContain(`the event fields were changed for event ${EVENT}; nothing was undone`);
		expect(error.report).toMatchObject({
			status: 'partial',
			detail: { calendarId: 'primary', eventId: EVENT, applied: ['updateCalendarEvent'] },
			steps: [{ outcome: 'done' }, { outcome: 'rejected' }, { outcome: 'not-sent' }],
		});
		// One change is one request, unbound; nothing to change is refused before any call.
		const single = fixtureService({ addCalendarEventAttendees: () => ({ attendees: [] }) });
		await feishuUpdateCalendarEvent(single.service, {
			calendarId: 'primary',
			eventId: EVENT,
			addAttendees: { users: ['ou_a'] },
			notify: true,
		});
		expect(single.calls).toMatchObject([{ tool: 'addCalendarEventAttendees', input: { notify: true } }]);
		await expect(feishuUpdateCalendarEvent(single.service, { calendarId: 'primary', eventId: EVENT })).rejects.toThrow(
			FeishuFlowInputError,
		);
	});
});

describe('Feishu calendar agenda', () => {
	it('defaults to today in the zone and covers whole days, at most 40', () => {
		// 2026-12-14T17:30Z is already 2026-12-15 in Shanghai.
		const now = Date.UTC(2026, 11, 14, 17, 30);
		expect(feishuCalendarAgendaRange({ timeZone: 'Asia/Shanghai', now })).toEqual({
			startTime: 1797264000,
			endTime: 1797350399,
		});
		expect(feishuCalendarAgendaRange({ timeZone: 'UTC', now })).toEqual({
			startTime: 1797206400,
			endTime: 1797292799,
		});
		expect(feishuCalendarAgendaRange({ timeZone: 'Asia/Shanghai', date: '2026-12-15', days: 7 })).toEqual({
			startTime: 1797264000,
			endTime: 1797264000 + 7 * 86_400 - 1,
		});
		expect(
			feishuCalendarAgendaRange({ timeZone: 'Asia/Shanghai', start: '2026-12-15T09:00', end: '2026-12-15T18:00' }),
		).toEqual({ startTime: 1797296400, endTime: 1797328800 });
		for (const bad of [
			{ days: 41 },
			{ date: '2026-12-15T00:00' },
			{ start: '2026-12-15' },
			{ date: '2026-12-15', start: '2026-12-15', end: '2026-12-16' },
			{ start: '2026-12-01', end: '2027-01-15' },
			{ start: '2026-12-15T10:00:00Z', end: '2026-12-15T09:00:00Z' },
		])
			expect(() => feishuCalendarAgendaRange({ timeZone: 'UTC', ...bad }), JSON.stringify(bad)).toThrow(
				FeishuFlowInputError,
			);
	});

	it('sorts instances by start, once each, leaving cancelled ones out unless asked', () => {
		const items = [
			{ event_id: 'b_0', start_time: { timestamp: '200' }, end_time: { timestamp: '300' } },
			{ event_id: 'a_0', start_time: { date: '1970-01-01' }, end_time: { date: '1970-01-02' } },
			{ event_id: 'c_0', status: 'cancelled', start_time: { timestamp: 150 } },
			{ event_id: 'b_0', start_time: { timestamp: '200' }, end_time: { timestamp: '300' } },
		];
		expect(feishuCalendarAgendaItems(items).map((item) => item.event_id)).toEqual(['a_0', 'b_0']);
		expect(feishuCalendarAgendaItems(items, { includeCancelled: true }).map((item) => item.event_id)).toEqual([
			'a_0',
			'c_0',
			'b_0',
		]);
	});
});

describe('Feishu free/busy views', () => {
	const items = [
		{ start_time: '2026-12-15T10:00:00+08:00', end_time: '2026-12-15T11:00:00+08:00' },
		{ start_time: '2026-12-15T10:30:00+08:00', end_time: '2026-12-15T11:30:00+08:00', rsvp_status: 'accept' },
		{ start_time: '2026-12-15T11:30:00+08:00', end_time: '2026-12-15T12:00:00+08:00' },
		{ start_time: 'bad', end_time: '2026-12-15T12:00:00+08:00' },
	];
	const window = { start: 1797296400, end: 1797328800 }; // 09:00..18:00 +08:00

	it('merges overlapping and touching busy spans and computes free spans of one or many people', () => {
		const busy = feishuBusySpans(items);
		expect(busy).toHaveLength(3);
		expect(feishuMergeSpans(busy)).toEqual([{ start: 1797300000, end: 1797307200 }]);
		expect(feishuFreeSpans(busy, window)).toEqual([
			{ start: 1797296400, end: 1797300000 },
			{ start: 1797307200, end: 1797328800 },
		]);
		expect(feishuFreeSpans(busy, window, 2 * 3600)).toEqual([{ start: 1797307200, end: 1797328800 }]);
		// A span outside the window is ignored; one over its edge is clipped.
		expect(feishuFreeSpans([{ start: 0, end: 1797298200 }], window)).toEqual([{ start: 1797298200, end: 1797328800 }]);
		expect(feishuFreeSpans([], window)).toEqual([window]);
	});

	it('answers busy, raw, free and common-free views per subject in the zone', () => {
		const answer = {
			freebusy_lists: [
				{ user_id: 'ou_a', freebusy_items: items },
				{ user_id: 'ou_b', freebusy_items: [{ start_time: '2026-12-15T09:00:00Z', end_time: '2026-12-15T10:00:00Z' }] },
			],
		};
		const input = {
			users: ['ou_a', 'ou_b', 'ou_c'],
			start: '2026-12-15T09:00',
			end: '2026-12-15T18:00',
			timeZone: 'Asia/Shanghai',
		};
		expect(feishuCalendarFreebusyView(input, answer)).toEqual({
			view: 'busy',
			start: '2026-12-15T09:00:00+08:00',
			end: '2026-12-15T18:00:00+08:00',
			subjects: [
				{ user_id: 'ou_a', busy: [{ start_time: '2026-12-15T10:00:00+08:00', end_time: '2026-12-15T12:00:00+08:00' }] },
				{ user_id: 'ou_b', busy: [{ start_time: '2026-12-15T17:00:00+08:00', end_time: '2026-12-15T18:00:00+08:00' }] },
				{ user_id: 'ou_c', busy: [] },
			],
		});
		expect(feishuCalendarFreebusyView({ ...input, view: 'raw' }, answer)).toMatchObject({
			subjects: [{ user_id: 'ou_a', raw: items }, { user_id: 'ou_b' }, { user_id: 'ou_c', raw: [] }],
		});
		expect(feishuCalendarFreebusyView({ ...input, view: 'common-free', minMinutes: 120 }, answer)).toEqual({
			view: 'common-free',
			start: '2026-12-15T09:00:00+08:00',
			end: '2026-12-15T18:00:00+08:00',
			common_free: [{ start_time: '2026-12-15T12:00:00+08:00', end_time: '2026-12-15T17:00:00+08:00', minutes: 300 }],
		});
		const room = feishuCalendarFreebusyView(
			{ room: 'omm_1', start: '2026-12-15', end: '2026-12-15', timeZone: 'Asia/Shanghai', view: 'free' },
			{ freebusy_list: items },
		);
		expect(room).toMatchObject({
			start: '2026-12-15T00:00:00+08:00',
			end: '2026-12-15T23:59:59+08:00',
			subjects: [{ room_id: 'omm_1', free: [{ minutes: 600 }, { minutes: 720 }] }],
		});
	});
});

/** Every exported calendar flow on an in-process provider asked for the user: each request carries the user's token. */
describe('Feishu calendar flows as the user on an in-process provider', () => {
	const USER = { identity: 'user' } as const;
	const asUser = (requests: readonly ProviderRequest[]) => {
		expect(requests.length).toBeGreaterThan(0);
		expect(new Set(requests.map((request) => request.auth))).toEqual(new Set([PROVIDER_USER]));
	};

	it('creates, updates, reads the agenda and free/busy as the user', async () => {
		const { service, requests } = providerService({
			'POST calendar/v4/calendars/primary/events': () => created(),
			[`POST calendar/v4/calendars/primary/events/${EVENT}/attendees`]: () => ({ attendees: [] }),
			[`PATCH calendar/v4/calendars/primary/events/${EVENT}`]: () => created(),
			[`POST calendar/v4/calendars/primary/events/${EVENT}/attendees/batch_delete`]: () => ({}),
			'GET calendar/v4/calendars/primary/events/instance_view': () => ({ items: [{ event_id: EVENT }] }),
			'POST calendar/v4/freebusy/batch': () => ({ freebusy_lists: [] }),
		});
		expect(await feishuCreateCalendarEvent(service, { event, attendees: { users: ['ou_a'] } }, USER)).toMatchObject({
			eventId: EVENT,
		});
		await feishuUpdateCalendarEvent(
			service,
			{ calendarId: 'primary', eventId: EVENT, changes: { summary: 'New' }, removeAttendees: { users: ['ou_a'] } },
			USER,
		);
		expect(
			await feishuCalendarAgenda(service, { calendarId: 'primary', startTime: 1797264000, endTime: 1797350399 }, USER),
		).toMatchObject({ items: [{ event_id: EVENT }] });
		expect(
			await feishuCalendarFreebusy(service, { users: ['ou_a'], start: '2026-12-15', end: '2026-12-15' }, USER),
		).toMatchObject({ view: 'busy', subjects: [{ user_id: 'ou_a', busy: [] }] });
		asUser(requests);
		expect(requests.find((request) => request.route.endsWith('/attendees'))?.body).toEqual({
			attendees: [{ type: 'user', user_id: 'ou_a' }],
			need_notification: false,
		});
		expect(requests.find((request) => request.route === 'POST calendar/v4/freebusy/batch')?.body).toEqual({
			time_min: '2026-12-15T00:00:00Z',
			time_max: '2026-12-15T23:59:59Z',
			user_ids: ['ou_a'],
			need_rsvp_status: true,
		});
	});
});
