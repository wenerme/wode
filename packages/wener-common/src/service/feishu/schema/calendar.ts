import {
	FEISHU_CALENDAR_VIEW_SPAN,
	FEISHU_FREEBUSY_BATCH_SPAN,
	FEISHU_FREEBUSY_BATCH_USERS,
	FEISHU_FREEBUSY_LIST_SPAN,
} from '@wener/client/feishu/server';
import { z } from 'zod';
import { feishuCalendarSeconds, feishuCalendarTime, feishuIsTimeZone, feishuNextDate } from './calendar-time';
import { dryRun, email, FeishuUserIdTypeSchema, id, pageOf, pageToken, previewable, rawPagination } from './common';

/**
 * Calendars, events, attendees and free/busy. `primary` names the primary calendar of the calling identity, as Feishu
 * defines it: the signed-in user's own for the user, the app's own for the bot. Writes that reach attendees take an
 * explicit `notify` (default: no notification). Output schemas name only a few fields and accept time fields as
 * numbers or strings: Feishu answers them in either form.
 */
export {
	FEISHU_CALENDAR_VIEW_SPAN,
	FEISHU_FREEBUSY_BATCH_SPAN,
	FEISHU_FREEBUSY_BATCH_USERS,
	FEISHU_FREEBUSY_LIST_SPAN,
};
export * from './calendar-time';

/** One path segment: no whitespace, separators or escapes (calendar IDs carry `@` and dots, which are fine). */
const pathId = (label: string) =>
	z
		.string()
		.trim()
		.min(1)
		.max(256)
		.regex(/^[^\s/\\?#%]+$/u, `${label} must not contain whitespace, separators or escapes`);
/** A calendar ID (`feishu.cn_xxx@group.calendar.feishu.cn`), or `primary` for the calling identity's own. */
export const FeishuCalendarIdSchema = pathId('Calendar ID');
export const FeishuCalendarEventIdSchema = pathId('Event ID');
/** A Unix time in whole seconds. */
const unixTime = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

export const FeishuCalendarSchema = z.looseObject({
	calendar_id: z.string().optional(),
	summary: z.string().optional(),
	description: z.string().optional(),
	type: z.string().optional(),
	role: z.string().optional(),
	permissions: z.string().optional(),
});
export const FeishuCalendarEventSchema = z.looseObject({
	event_id: z.string().optional(),
	summary: z.string().optional(),
	status: z.string().optional(),
});

export const FeishuListCalendarsInputSchema = z
	.strictObject({
		/** Feishu takes 50..1000 (default 500). */
		pageSize: z.number().int().min(50).max(1000).optional(),
		pageToken,
	})
	.default({});
export const FeishuListCalendarsOutputSchema = z.looseObject({
	calendar_list: z.array(FeishuCalendarSchema),
	hasMore: z.boolean(),
	pageToken,
	...rawPagination,
	sync_token: z.string().optional(),
});

export const FeishuGetCalendarInputSchema = z.strictObject({ calendarId: FeishuCalendarIdSchema });
export const FeishuGetCalendarOutputSchema = FeishuCalendarSchema.extend({ calendar_id: z.string() });

export const FeishuListCalendarEventInstancesInputSchema = z
	.strictObject({
		calendarId: FeishuCalendarIdSchema,
		/** Unix seconds; the span is at most 40 days. */
		startTime: unixTime,
		endTime: unixTime,
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.refine(({ startTime, endTime }) => endTime > startTime, { path: ['endTime'], message: 'must be after startTime' })
	.refine(({ startTime, endTime }) => endTime - startTime <= FEISHU_CALENDAR_VIEW_SPAN, {
		path: ['endTime'],
		message: 'must be at most 40 days after startTime',
	});
/** Every instance in the range, recurring events expanded; never paged. */
export const FeishuListCalendarEventInstancesOutputSchema = z.looseObject({
	items: z.array(FeishuCalendarEventSchema),
});

export const FeishuGetCalendarEventInputSchema = z.strictObject({
	calendarId: FeishuCalendarIdSchema,
	eventId: FeishuCalendarEventIdSchema,
	needAttendee: z.boolean().optional(),
	/** With `needAttendee`: at most this many attendees, 1..100 (default 10). */
	maxAttendeeNum: z.number().int().min(1).max(100).optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuGetCalendarEventOutputSchema = z.looseObject({ event: FeishuCalendarEventSchema });

/** The primary calendar entries (`calendars`: `{ calendar, user_id }`). */
export const FeishuGetPrimaryCalendarInputSchema = z
	.strictObject({ userIdType: FeishuUserIdTypeSchema.optional() })
	.default({});
export const FeishuGetPrimaryCalendarOutputSchema = z.looseObject({
	calendars: z.array(z.looseObject({ calendar: FeishuCalendarSchema.optional(), user_id: z.string().optional() })),
});

// Times ------------------------------------------------------------------------------------------------------------

const timeMessage =
	'must be epoch seconds (10 digits) or milliseconds (13 digits) up to 2100, an RFC 3339 date-time (2026-12-01T09:00:00+08:00), a date-time without an offset with timeZone, or a date (2026-12-01)';
/**
 * A calendar time: epoch seconds (10 digits) or milliseconds (13 digits) up to 2100 (a number or digits;
 * other runs of digits are refused), an RFC 3339 date-time with an offset, a date-time without an offset (read in
 * `timeZone`), or a date `YYYY-MM-DD`.
 */
export const FeishuCalendarTimeSchema = z
	.union([z.number().int(), z.string().trim().min(1).max(64)])
	.refine((value) => feishuCalendarTime(value) !== undefined, timeMessage)
	.meta({ type: ['number', 'string'] });
/** An IANA time zone (`Asia/Shanghai`, `UTC`). */
export const FeishuTimeZoneSchema = z
	.string()
	.trim()
	.min(1)
	.max(64)
	.refine(feishuIsTimeZone, 'must be an IANA time zone such as Asia/Shanghai');

/**
 * Unix seconds of a range bound: a date is its midnight as `start` and its last second as `end`, in `timeZone` (UTC
 * without one); a date-time without an offset needs `timeZone`. `undefined` when it cannot be placed.
 */
export function feishuCalendarBound(
	value: string | number,
	timeZone: string | undefined,
	bound: 'start' | 'end',
): number | undefined {
	const parsed = feishuCalendarTime(value);
	if (!parsed) return undefined;
	const seconds = feishuCalendarSeconds(parsed, timeZone);
	if (seconds === undefined) return undefined;
	if (bound === 'end' && 'date' in parsed) {
		const next = feishuCalendarSeconds({ date: feishuNextDate(parsed.date) }, timeZone);
		return next === undefined ? undefined : next - 1;
	}
	return seconds;
}

/** Check a `start`/`end` range: both placeable, end after start, at most `maxSpan` seconds apart. */
function checkRange(
	value: { start?: string | number; end?: string | number; timeZone?: string },
	context: z.RefinementCtx,
	maxSpan?: number,
	label?: string,
) {
	if (value.start === undefined || value.end === undefined) return;
	const start = feishuCalendarBound(value.start, value.timeZone, 'start');
	const end = feishuCalendarBound(value.end, value.timeZone, 'end');
	if (start === undefined || end === undefined) {
		context.addIssue({
			code: 'custom',
			path: [start === undefined ? 'start' : 'end'],
			message: 'needs timeZone for a date-time without an offset',
		});
		return;
	}
	if (end <= start) context.addIssue({ code: 'custom', path: ['end'], message: 'must be after start' });
	else if (maxSpan !== undefined && end - start > maxSpan)
		context.addIssue({ code: 'custom', path: ['end'], message: `must be at most ${label} after start` });
}

/**
 * An event's start and end: both instants (or wall-clock times in `timeZone`), or both dates for an all-day event. An
 * all-day end date is exclusive, the day after the last day, as Feishu answers it on reads (so a value read back can be
 * written again without adding a day); a zone does not apply to dates.
 */
function checkEventTimes(
	value: { start?: string | number; end?: string | number; timeZone?: string },
	context: z.RefinementCtx,
) {
	if ((value.start === undefined) !== (value.end === undefined)) {
		context.addIssue({ code: 'custom', path: ['end'], message: 'start and end go together' });
		return;
	}
	if (value.start === undefined || value.end === undefined) return;
	const start = feishuCalendarTime(value.start);
	const end = feishuCalendarTime(value.end);
	if (!start || !end) return;
	if ('date' in start !== 'date' in end) {
		context.addIssue({
			code: 'custom',
			path: ['end'],
			message: 'must be a date when start is a date (all day), and a time otherwise',
		});
		return;
	}
	if ('date' in start && 'date' in end) {
		if (end.date <= start.date)
			context.addIssue({
				code: 'custom',
				path: ['end'],
				message: 'must be after start: an all-day end date is the day after the last day',
			});
		if (value.timeZone !== undefined)
			context.addIssue({ code: 'custom', path: ['timeZone'], message: 'does not apply to all-day dates' });
		return;
	}
	checkRange(value, context);
}

// Events -------------------------------------------------------------------------------------------------------------

export const FEISHU_CALENDAR_VISIBILITY = ['default', 'public', 'private'] as const;
export const FEISHU_CALENDAR_FREE_BUSY = ['busy', 'free'] as const;
export const FEISHU_CALENDAR_ATTENDEE_ABILITY = [
	'none',
	'can_see_others',
	'can_invite_others',
	'can_modify_event',
] as const;
/** `vc` adds a Feishu video meeting, `none` none (`no_meeting`). */
export const FEISHU_CALENDAR_MEETING = ['vc', 'none'] as const;
export const FEISHU_CALENDAR_RSVP = ['accept', 'decline', 'tentative'] as const;

/** The event fields `createCalendarEvent` and `updateCalendarEvent` set. */
const eventFields = {
	summary: z.string().trim().min(1).max(1000),
	/** Plain text, at most 40960 characters; an empty one clears it on update. */
	description: z.string().max(40960),
	start: FeishuCalendarTimeSchema,
	end: FeishuCalendarTimeSchema,
	/**
	 * The zone of wall-clock times, also sent as the event's own time zone (Feishu's default: Asia/Shanghai); not for
	 * all-day dates. An update without new times keeps the event's zone.
	 */
	timeZone: FeishuTimeZoneSchema,
	/** A place name. */
	location: z.string().trim().min(1).max(1000),
	/** An RFC 5545 rule (`FREQ=WEEKLY;BYDAY=MO`), at most 2000 characters. */
	recurrence: z.string().trim().min(1).max(2000),
	/** Minutes before the start (negative: after), each a reminder; Feishu keeps them for the caller only. */
	reminders: z.array(z.number().int().min(-20160).max(20160)).max(10),
	visibility: z.enum(FEISHU_CALENDAR_VISIBILITY),
	freeBusyStatus: z.enum(FEISHU_CALENDAR_FREE_BUSY),
	attendeeAbility: z.enum(FEISHU_CALENDAR_ATTENDEE_ABILITY),
	meeting: z.enum(FEISHU_CALENDAR_MEETING),
};
export const FeishuCalendarEventOutputSchema = z.looseObject({ event: FeishuCalendarEventSchema });

export const FeishuCreateCalendarEventInputSchema = z
	.strictObject({
		dryRun,
		calendarId: FeishuCalendarIdSchema,
		...eventFields,
		summary: eventFields.summary.optional(),
		description: eventFields.description.min(1).optional(),
		timeZone: eventFields.timeZone.optional(),
		location: eventFields.location.optional(),
		recurrence: eventFields.recurrence.optional(),
		reminders: eventFields.reminders.optional(),
		visibility: eventFields.visibility.optional(),
		freeBusyStatus: eventFields.freeBusyStatus.optional(),
		attendeeAbility: eventFields.attendeeAbility.optional(),
		meeting: eventFields.meeting.optional(),
		/** Feishu creates one event per key (per app and calendar): 32..128 characters. */
		idempotencyKey: z
			.string()
			.trim()
			.regex(/^[\w.:-]{32,128}$/u, 'must be 32..128 letters, digits, _, ., : or -')
			.optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.superRefine(checkEventTimes);

/** The fields an update can change, at least one. */
const UPDATABLE = [
	'summary',
	'description',
	'start',
	'location',
	'recurrence',
	'reminders',
	'visibility',
	'freeBusyStatus',
	'attendeeAbility',
	'meeting',
] as const;
export const FeishuUpdateCalendarEventInputSchema = z
	.strictObject({
		dryRun,
		calendarId: FeishuCalendarIdSchema,
		eventId: FeishuCalendarEventIdSchema,
		summary: eventFields.summary.optional(),
		description: eventFields.description.optional(),
		start: eventFields.start.optional(),
		end: eventFields.end.optional(),
		timeZone: eventFields.timeZone.optional(),
		location: eventFields.location.optional(),
		recurrence: eventFields.recurrence.optional(),
		reminders: eventFields.reminders.optional(),
		visibility: eventFields.visibility.optional(),
		freeBusyStatus: eventFields.freeBusyStatus.optional(),
		attendeeAbility: eventFields.attendeeAbility.optional(),
		meeting: eventFields.meeting.optional(),
		/** Send attendees a bot notification of the change (Feishu's default when omitted: notify). */
		notify: z.boolean().optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.superRefine((value, context) => {
		if (!UPDATABLE.some((key) => value[key] !== undefined))
			context.addIssue({ code: 'custom', path: [], message: 'Provide at least one field to update' });
		if (value.timeZone !== undefined && value.start === undefined)
			context.addIssue({ code: 'custom', path: ['timeZone'], message: 'goes with start and end' });
		// New times without a zone reset the event's zone to Feishu's default, Asia/Shanghai (live 2026-11-28).
		const start = value.start === undefined ? undefined : feishuCalendarTime(value.start);
		if (start && !('date' in start) && value.timeZone === undefined)
			context.addIssue({
				code: 'custom',
				path: ['timeZone'],
				message: "is required with new times: without it Feishu resets the event's time zone",
			});
		checkEventTimes(value, context);
	});

export const FeishuDeleteCalendarEventInputSchema = z.strictObject({
	dryRun,
	calendarId: FeishuCalendarIdSchema,
	eventId: FeishuCalendarEventIdSchema,
	/** Send attendees a bot notification (Feishu's default when omitted: notify). */
	notify: z.boolean().optional(),
});
/** A delete or reply answers an empty `data`. */
export const FeishuCalendarEmptyOutputSchema = z.looseObject({});

export const FeishuReplyCalendarEventInputSchema = z.strictObject({
	dryRun,
	calendarId: FeishuCalendarIdSchema,
	eventId: FeishuCalendarEventIdSchema,
	rsvpStatus: z.enum(FEISHU_CALENDAR_RSVP),
});

// Attendees ----------------------------------------------------------------------------------------------------------

/** A chat (`oc_…`) or meeting room (`omm_…`) ID. */
const prefixed = (prefix: string, label: string) =>
	id.regex(new RegExp(`^${prefix}[A-Za-z0-9_-]+$`, 'u'), `${label} must start with ${prefix}`);
/** Attendees by kind: users (in `userIdType`), chats, meeting rooms and third-party emails. */
const attendeeSet = {
	users: z.array(id).min(1).max(1000).optional(),
	chats: z.array(prefixed('oc_', 'Chat ID')).min(1).max(1000).optional(),
	rooms: z.array(prefixed('omm_', 'Room ID')).min(1).max(100).optional(),
	emails: z.array(email).min(1).max(1000).optional(),
};
type AttendeeSet = { users?: string[]; chats?: string[]; rooms?: string[]; emails?: string[]; attendeeIds?: string[] };
const attendeeCount = (value: AttendeeSet) =>
	new Set([
		...(value.users ?? []).map((v) => `u:${v}`),
		...(value.chats ?? []).map((v) => `c:${v}`),
		...(value.rooms ?? []).map((v) => `r:${v}`),
		...(value.emails ?? []).map((v) => `e:${v.toLowerCase()}`),
		...(value.attendeeIds ?? []).map((v) => `a:${v}`),
	]).size;
const someAttendee = (value: AttendeeSet) => attendeeCount(value) > 0;

export const FeishuCalendarAttendeeSchema = z.looseObject({
	type: z.string().optional(),
	attendee_id: z.string().optional(),
	rsvp_status: z.string().optional(),
});

export const FeishuListCalendarEventAttendeesInputSchema = z.strictObject({
	calendarId: FeishuCalendarIdSchema,
	eventId: FeishuCalendarEventIdSchema,
	/** Feishu takes 10..100 (default 20). */
	pageSize: z.number().int().min(10).max(100).optional(),
	pageToken,
	/** Include meeting room form answers. */
	needResourceCustomization: z.boolean().optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
});
export const FeishuListCalendarEventAttendeesOutputSchema = pageOf(FeishuCalendarAttendeeSchema);

export const FeishuAddCalendarEventAttendeesInputSchema = z
	.strictObject({
		dryRun,
		calendarId: FeishuCalendarIdSchema,
		eventId: FeishuCalendarEventIdSchema,
		...attendeeSet,
		/** Mark the added users optional. */
		optional: z.boolean().optional(),
		/** Send the added attendees a bot notification (Feishu's default when omitted: notify). */
		notify: z.boolean().optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.refine(someAttendee, 'Provide at least one attendee')
	.refine((value) => attendeeCount(value) <= 1000, 'At most 1000 attendees per request');
export const FeishuAddCalendarEventAttendeesOutputSchema = z.looseObject({
	attendees: z.array(FeishuCalendarAttendeeSchema).optional(),
});

export const FeishuRemoveCalendarEventAttendeesInputSchema = z
	.strictObject({
		dryRun,
		calendarId: FeishuCalendarIdSchema,
		eventId: FeishuCalendarEventIdSchema,
		...attendeeSet,
		/** Attendee IDs (`user_…`) from the attendee list. */
		attendeeIds: z.array(id).min(1).max(500).optional(),
		/** Send the removed attendees a bot notification (Feishu's default when omitted: notify). */
		notify: z.boolean().optional(),
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.refine(someAttendee, 'Provide at least one attendee')
	.refine((value) => attendeeCount(value) <= 500, 'At most 500 attendees per request');

// Search, free/busy and rooms ----------------------------------------------------------------------------------------

/** A time range: `start` and `end` (see {@link FeishuCalendarTimeSchema}); a date `end` covers its whole day. */
const range = {
	start: FeishuCalendarTimeSchema,
	end: FeishuCalendarTimeSchema,
	/** The zone of dates and of date-times without an offset; UTC without one (a date-time without an offset needs it). */
	timeZone: FeishuTimeZoneSchema.optional(),
};
const users = (max: number) => z.array(id).min(1).max(max);
const chats = z.array(prefixed('oc_', 'Chat ID')).min(1).max(100);

export const FeishuSearchCalendarEventsInputSchema = z
	.strictObject({
		calendarId: FeishuCalendarIdSchema,
		/** Matched against event titles; an underscore needs the exact title. */
		query: z.string().trim().max(200).default(''),
		/** Events with at least one of these users, chats or rooms. */
		users: users(100).optional(),
		chats: chats.optional(),
		rooms: z.array(prefixed('omm_', 'Room ID')).min(1).max(100).optional(),
		/** Without a range Feishu searches a week either side of now. */
		start: range.start.optional(),
		end: range.end.optional(),
		timeZone: range.timeZone,
		/** 1..30 (lark-cli default 20). */
		pageSize: z.number().int().min(1).max(30).optional(),
		pageToken,
		userIdType: FeishuUserIdTypeSchema.optional(),
	})
	.superRefine((value, context) => {
		if ((value.start === undefined) !== (value.end === undefined))
			context.addIssue({ code: 'custom', path: ['end'], message: 'start and end go together' });
		if (value.timeZone !== undefined && value.start === undefined)
			context.addIssue({ code: 'custom', path: ['timeZone'], message: 'goes with start and end' });
		checkRange(value, context);
	});
/** A search hit (live 2026-11-28): `display_info` text and `meta_data` with `event_id`, `summary`, `start`, `end`. */
export const FeishuCalendarSearchHitSchema = z.looseObject({
	display_info: z.string().optional(),
	meta_data: z.looseObject({ event_id: z.string().optional(), summary: z.string().optional() }).optional(),
});
export const FeishuSearchCalendarEventsOutputSchema = pageOf(FeishuCalendarSearchHitSchema);

/** One busy time: RFC 3339 `start_time`/`end_time`, and `rsvp_status` when asked for. */
export const FeishuFreebusyItemSchema = z.looseObject({
	start_time: z.union([z.string(), z.number()]).optional(),
	end_time: z.union([z.string(), z.number()]).optional(),
	rsvp_status: z.string().optional(),
});
const freebusyOptions = {
	/** Include events of bound third-party calendars (Feishu's default: true). */
	includeExternalCalendar: z.boolean().optional(),
	/** Only busy times (Feishu's default: true). */
	onlyBusy: z.boolean().optional(),
	/** Add each event's `rsvp_status`. */
	needRsvpStatus: z.boolean().optional(),
	userIdType: FeishuUserIdTypeSchema.optional(),
};

export const FeishuGetCalendarFreebusyInputSchema = z
	.strictObject({
		...range,
		/** One user's primary calendar, or one meeting room. */
		userId: id.optional(),
		roomId: prefixed('omm_', 'Room ID').optional(),
		...freebusyOptions,
	})
	.refine(
		(value) => (value.userId === undefined) !== (value.roomId === undefined),
		'Provide exactly one of userId or roomId',
	)
	.superRefine((value, context) => checkRange(value, context, FEISHU_FREEBUSY_LIST_SPAN, '90 days'));
export const FeishuGetCalendarFreebusyOutputSchema = z.looseObject({
	freebusy_list: z.array(FeishuFreebusyItemSchema).optional(),
});

export const FeishuBatchGetCalendarFreebusyInputSchema = z
	.strictObject({ ...range, userIds: users(FEISHU_FREEBUSY_BATCH_USERS), ...freebusyOptions })
	.superRefine((value, context) => checkRange(value, context, FEISHU_FREEBUSY_BATCH_SPAN, '2 weeks'));
export const FeishuBatchGetCalendarFreebusyOutputSchema = z.looseObject({
	freebusy_lists: z
		.array(
			z.looseObject({ user_id: z.string().optional(), freebusy_items: z.array(FeishuFreebusyItemSchema).optional() }),
		)
		.optional(),
});

export const FeishuFindCalendarRoomsInputSchema = z
	.strictObject({
		...range,
		city: z.string().trim().min(1).max(200).optional(),
		building: z.string().trim().min(1).max(200).optional(),
		/** A floor such as `F2`. */
		floor: z.string().trim().min(1).max(50).optional(),
		/** Room names, any of them. */
		roomNames: z.array(z.string().trim().min(1).max(200)).min(1).max(50).optional(),
		minCapacity: z.number().int().min(1).max(100000).optional(),
		maxCapacity: z.number().int().min(1).max(100000).optional(),
		/** Attendees the room is for. */
		users: users(100).optional(),
		chats: chats.optional(),
		/** An RFC 5545 rule, for a recurring event. */
		recurrence: z.string().trim().min(1).max(2000).optional(),
	})
	.refine(
		(value) => !value.minCapacity || !value.maxCapacity || value.minCapacity <= value.maxCapacity,
		'minCapacity must not exceed maxCapacity',
	)
	.superRefine((value, context) => checkRange(value, context));
export const FeishuFindCalendarRoomsOutputSchema = z.looseObject({
	available_rooms: z
		.array(z.looseObject({ room_id: z.string().optional(), room_name: z.string().optional() }))
		.optional(),
});

export const FeishuSuggestCalendarTimesInputSchema = z
	.strictObject({
		...range,
		/** The meeting length in minutes. */
		durationMinutes: z.number().int().min(1).max(1440).optional(),
		users: users(100).optional(),
		chats: chats.optional(),
		recurrence: z.string().trim().min(1).max(2000).optional(),
		/** Times to leave out, each a range in the same forms. */
		exclude: z
			.array(z.strictObject({ start: range.start, end: range.end }))
			.min(1)
			.max(50)
			.optional(),
	})
	.superRefine((value, context) => {
		checkRange(value, context);
		for (const [index, slot] of (value.exclude ?? []).entries()) {
			const start = feishuCalendarBound(slot.start, value.timeZone, 'start');
			const end = feishuCalendarBound(slot.end, value.timeZone, 'end');
			if (start === undefined || end === undefined || end <= start)
				context.addIssue({ code: 'custom', path: ['exclude', index], message: 'must be a valid range' });
		}
	});
export const FeishuSuggestCalendarTimesOutputSchema = z.looseObject({
	suggestions: z
		.array(
			z.looseObject({
				event_start_time: z.union([z.string(), z.number()]).optional(),
				event_end_time: z.union([z.string(), z.number()]).optional(),
			}),
		)
		.optional(),
});

/** Outputs of the writes: the upstream result, or a preview for `dryRun: true`. */
export const FeishuCalendarEventWriteOutputSchema = previewable(FeishuCalendarEventOutputSchema);
export const FeishuCalendarEmptyWriteOutputSchema = previewable(FeishuCalendarEmptyOutputSchema);
export const FeishuAddCalendarEventAttendeesWriteOutputSchema = previewable(
	FeishuAddCalendarEventAttendeesOutputSchema,
);
