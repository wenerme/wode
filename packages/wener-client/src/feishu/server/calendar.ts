import { FeishuApiBase } from './core';
import { FeishuOpenApiError, invalidResponse } from './errors';
import { feishuRoute } from './path';
import { recordPage, withRecord, withRecords, withString } from './response';
import { type FeishuCallOptions, type FeishuRecord, type FeishuUserIdType, isRecord } from './types';

/**
 * The calendar ID Feishu reads as the calling identity's own primary calendar, in any `calendar_id` path parameter:
 * the user's with a user token, the app's with a tenant token (lark-cli passes it the same way).
 */
export const FEISHU_PRIMARY_CALENDAR = 'primary';
/** `instance_view` answers at most this span (40 days, in seconds); a longer one is refused upstream (193103). */
export const FEISHU_CALENDAR_VIEW_SPAN = 40 * 24 * 60 * 60;

/** A Unix time in whole seconds, as the calendar APIs take it: a non-negative safe integer. */
function unixSeconds(name: string, value: number): string {
	if (!Number.isSafeInteger(value) || value < 0) throw new FeishuOpenApiError(`Feishu ${name} is invalid`);
	return String(value);
}

/** `freebusy/batch` takes 1..10 users and spans at most 2 weeks. */
export const FEISHU_FREEBUSY_BATCH_USERS = 10;
export const FEISHU_FREEBUSY_BATCH_SPAN = 14 * 24 * 60 * 60;
/** `freebusy/list` (one user or one room) spans at most 90 days. */
export const FEISHU_FREEBUSY_LIST_SPAN = 90 * 24 * 60 * 60;

type IdType = { userIdType?: FeishuUserIdType };
type Event = { calendarId: string; eventId: string };
type AttendeePage = FeishuRecord & { items: FeishuRecord[]; hasMore: boolean; pageToken?: string };

/** An optional `need_notification` query value, as the delete API takes it (a string). */
const notification = (value: boolean | undefined) => (value === undefined ? undefined : String(value));

/**
 * Calendars, events, attendees and free/busy (`client.calendar`). Writing an event or its attendees can notify them:
 * every write takes the caller's `need_notification` choice as given (Feishu's default is to notify).
 */
export class FeishuCalendarApi extends FeishuApiBase {
	#event(params: Event) {
		return { calendar_id: params.calendarId, event_id: params.eventId };
	}

	/**
	 * `GET calendar/v4/calendars`: one page of the calendars the caller can see (`calendar_list`, `has_more`,
	 * `page_token`, and `sync_token` on the last page). Feishu takes `page_size` 50..1000.
	 */
	async listCalendars(
		params: { pageSize?: number; pageToken?: string } = {},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { calendar_list: FeishuRecord[]; hasMore: boolean; pageToken?: string }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('calendar/v4/calendars'),
				query: { page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return recordPage(data, 'calendar_list');
	}

	/** `GET calendar/v4/calendars/{calendar_id}`: one calendar, which must name its `calendar_id`. */
	async getCalendar(
		params: { calendarId: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { calendar_id: string }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('calendar/v4/calendars/{calendar_id}', { calendar_id: params.calendarId }),
			},
			options,
		);
		return withString(data, 'calendar_id');
	}

	/**
	 * `GET calendar/v4/calendars/{calendar_id}/events/instance_view`: the event instances between two Unix times, with
	 * recurring events expanded (`items`). It is not paged: a span over 40 days or more than 1000 instances is refused
	 * upstream rather than cut short, so the answer is either complete or an error.
	 */
	async listEventInstances(
		params: { calendarId: string; startTime: number; endTime: number; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { items: FeishuRecord[] }> {
		const start = unixSeconds('start_time', params.startTime);
		const end = unixSeconds('end_time', params.endTime);
		if (params.endTime <= params.startTime || params.endTime - params.startTime > FEISHU_CALENDAR_VIEW_SPAN)
			throw new FeishuOpenApiError('Feishu calendar time range is invalid');
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/instance_view', {
					calendar_id: params.calendarId,
				}),
				query: { start_time: start, end_time: end, user_id_type: params.userIdType },
			},
			options,
		);
		const items = data.items ?? [];
		if (!Array.isArray(items) || !items.every(isRecord)) throw invalidResponse();
		return { ...data, items };
	}

	/** `GET calendar/v4/calendars/{calendar_id}/events/{event_id}`: one event (`event`). */
	async getEvent(
		params: {
			calendarId: string;
			eventId: string;
			needAttendee?: boolean;
			maxAttendeeNum?: number;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { event: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}', {
					calendar_id: params.calendarId,
					event_id: params.eventId,
				}),
				query: {
					need_attendee: params.needAttendee,
					max_attendee_num: params.maxAttendeeNum,
					user_id_type: params.userIdType,
				},
			},
			options,
		);
		return withRecord(data, 'event');
	}

	/**
	 * `POST calendar/v4/calendars/primary`: the caller's primary calendar (`calendars`: entries of `calendar` and
	 * `user_id`); the app's own as the bot.
	 */
	async getPrimaryCalendar(params: IdType = {}, options: FeishuCallOptions = {}) {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/calendars/primary'),
				query: { user_id_type: params.userIdType },
			},
			options,
		);
		return withRecords(data, 'calendars');
	}

	/** `POST calendar/v4/calendars/{calendar_id}/events`: create an event (`event`); attendees are added separately. */
	async createEvent(
		params: { calendarId: string; event: FeishuRecord; idempotencyKey?: string } & IdType,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { event: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events', { calendar_id: params.calendarId }),
				query: { idempotency_key: params.idempotencyKey, user_id_type: params.userIdType },
				json: params.event,
			},
			options,
		);
		return withRecord(data, 'event');
	}

	/** `PATCH calendar/v4/calendars/{calendar_id}/events/{event_id}`: change the fields given (`event`). */
	async patchEvent(
		params: Event & { event: FeishuRecord } & IdType,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { event: FeishuRecord }> {
		const data = await this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}', this.#event(params)),
				query: { user_id_type: params.userIdType },
				json: params.event,
			},
			options,
		);
		return withRecord(data, 'event');
	}

	/**
	 * `DELETE calendar/v4/calendars/{calendar_id}/events/{event_id}`: a recurring series' master deletes the whole series
	 * (live 2026-11-28); a plain occurrence's instance ID (`{uid}_{start}`) answered 404/193001. Answers an empty `data`.
	 */
	deleteEvent(params: Event & { needNotification?: boolean }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}', this.#event(params)),
				query: { need_notification: notification(params.needNotification) },
			},
			options,
		);
	}

	/** `POST …/events/{event_id}/reply`: the caller's RSVP (`accept`, `decline` or `tentative`). */
	replyEvent(params: Event & { rsvpStatus: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}/reply', this.#event(params)),
				json: { rsvp_status: params.rsvpStatus },
			},
			options,
		);
	}

	/** `GET …/events/{event_id}/attendees`: one page of attendees (`items`); Feishu takes `page_size` 10..100. */
	async listAttendees(
		params: Event & { pageSize?: number; pageToken?: string; needResourceCustomization?: boolean } & IdType,
		options: FeishuCallOptions = {},
	): Promise<AttendeePage> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}/attendees', this.#event(params)),
				query: {
					page_size: params.pageSize,
					page_token: params.pageToken,
					need_resource_customization: params.needResourceCustomization,
					user_id_type: params.userIdType,
				},
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `POST …/events/{event_id}/attendees`: add attendees (users, chats, rooms or third-party emails), at most 1000 per
	 * request and 100 rooms; answers the added `attendees`.
	 */
	createAttendees(
		params: Event & { attendees: FeishuRecord[]; needNotification?: boolean } & IdType,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/{event_id}/attendees', this.#event(params)),
				query: { user_id_type: params.userIdType },
				json: {
					attendees: params.attendees,
					...(params.needNotification === undefined ? {} : { need_notification: params.needNotification }),
				},
			},
			options,
		);
	}

	/**
	 * `POST …/events/{event_id}/attendees/batch_delete`: remove attendees by type and ID (`delete_ids`) and/or attendee ID
	 * (`attendee_ids`), at most 500 together. Answers an empty `data`.
	 */
	batchDeleteAttendees(
		params: Event & { deleteIds?: FeishuRecord[]; attendeeIds?: string[]; needNotification?: boolean } & IdType,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute(
					'calendar/v4/calendars/{calendar_id}/events/{event_id}/attendees/batch_delete',
					this.#event(params),
				),
				query: { user_id_type: params.userIdType },
				json: {
					...(params.attendeeIds?.length ? { attendee_ids: params.attendeeIds } : {}),
					...(params.deleteIds?.length ? { delete_ids: params.deleteIds } : {}),
					...(params.needNotification === undefined ? {} : { need_notification: params.needNotification }),
				},
			},
			options,
		);
	}

	/**
	 * `POST …/events/search_event`: one page of events matching `query` and `filter` (attendees, rooms, an RFC 3339
	 * `time_range`). Results keep Feishu's fields.
	 */
	async searchEvents(
		params: {
			calendarId: string;
			query: string;
			filter?: FeishuRecord;
			pageSize?: number;
			pageToken?: string;
		} & IdType,
		options: FeishuCallOptions = {},
	): Promise<AttendeePage> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/calendars/{calendar_id}/events/search_event', {
					calendar_id: params.calendarId,
				}),
				query: { page_size: params.pageSize, page_token: params.pageToken, user_id_type: params.userIdType },
				json: { query: params.query, ...(params.filter ? { filter: params.filter } : {}) },
			},
			options,
		);
		return recordPage(data, 'items');
	}

	/**
	 * `POST calendar/v4/freebusy/batch`: the busy times of 1..10 users' primary calendars (`freebusy_lists`) between two
	 * RFC 3339 times at most 2 weeks apart.
	 */
	batchFreebusy(params: { body: FeishuRecord } & IdType, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/freebusy/batch'),
				query: { user_id_type: params.userIdType },
				json: params.body,
			},
			options,
		);
	}

	/**
	 * `POST calendar/v4/freebusy/list`: the busy times of one user's primary calendar or one meeting room
	 * (`freebusy_list`) between two RFC 3339 times at most 90 days apart.
	 */
	listFreebusy(params: { body: FeishuRecord } & IdType, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('calendar/v4/freebusy/list'),
				query: { user_id_type: params.userIdType },
				json: params.body,
			},
			options,
		);
	}

	/** `POST calendar/v4/freebusy/room_find`: meeting rooms free for one time slot (`available_rooms`), as lark-cli. */
	findRooms(params: { body: FeishuRecord }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'POST', ...feishuRoute('calendar/v4/freebusy/room_find'), json: params.body },
			options,
		);
	}

	/** `POST calendar/v4/freebusy/suggestion`: suggested times for attendees in a search window (`suggestions`). */
	suggestTimes(params: { body: FeishuRecord }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'POST', ...feishuRoute('calendar/v4/freebusy/suggestion'), json: params.body },
			options,
		);
	}
}
