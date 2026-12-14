import type { FeishuServiceInputs, FeishuServiceOutputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import {
	FEISHU_CALENDAR_VIEW_SPAN,
	FeishuCalendarEventIdSchema,
	feishuCalendarBound,
	feishuCalendarDate,
	feishuCalendarTime,
	feishuFormatCalendarTime,
	feishuNextDate,
} from '../schema/calendar';
import { type FeishuFlowOptions, feishuAsRecord, feishuCallTool } from './bind';
import {
	type FeishuFlowPreview,
	type FeishuPlan,
	type FeishuProduced,
	type FeishuStep,
	feishuParseToolInput,
	feishuRunPlan,
	feishuStep,
} from './plan';
import { FeishuFlowInputError } from './report';

/**
 * Calendar flows, after lark-cli `shortcuts/calendar`: an event created or updated with its attendees (the event first,
 * then the attendee requests, as one caller), the agenda of a day range, and free/busy views computed from the busy
 * times Feishu answers. A failure after the event was created keeps it: nothing is rolled back or deleted, and the
 * report names the event so the caller can invite again or delete it.
 */

type Without<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** The event fields of `createCalendarEvent`, without `dryRun`. */
export type FeishuCalendarEventCreate = Without<FeishuServiceInputs['createCalendarEvent'], 'dryRun'>;
/** The event fields of `updateCalendarEvent`, without the event, `dryRun` or `notify` (the flow passes it). */
export type FeishuCalendarEventChanges = Without<
	FeishuServiceInputs['updateCalendarEvent'],
	'dryRun' | 'calendarId' | 'eventId' | 'notify' | 'userIdType'
>;
/** Attendees by kind, as `addCalendarEventAttendees` and `removeCalendarEventAttendees` take them. */
export interface FeishuCalendarAttendees {
	users?: string[];
	chats?: string[];
	rooms?: string[];
	emails?: string[];
}

const hasAttendees = (value: FeishuCalendarAttendees | undefined): boolean =>
	Boolean(value && (value.users?.length || value.chats?.length || value.rooms?.length || value.emails?.length));

/** The event ID handed from the create step to the attendee step; the placeholder fits the ID format. */
const EVENT_ID: FeishuProduced = {
	name: 'event_id',
	format: FeishuCalendarEventIdSchema,
	read: (output) => feishuAsRecord(feishuAsRecord(output).event).event_id,
	placeholder: '<event_id>',
};

export const FEISHU_CALENDAR_CREATE_TOOLS = ['createCalendarEvent', 'addCalendarEventAttendees'] as const;
export const FEISHU_CALENDAR_UPDATE_TOOLS = [
	'updateCalendarEvent',
	'removeCalendarEventAttendees',
	'addCalendarEventAttendees',
] as const;

export interface FeishuCreateCalendarEventInput {
	event: FeishuCalendarEventCreate;
	/** Invited after the event is created; without, the flow is the single create request. */
	attendees?: FeishuCalendarAttendees & { optional?: boolean };
	/** Send the invited attendees a bot notification (default false: none, unlike Feishu's own default). */
	notify?: boolean;
}

/** What a created event flow answers: the created event, and the attendee answer when there were attendees. */
export interface FeishuCreateCalendarEventResult {
	calendarId: string;
	eventId: string;
	event: Record<string, unknown>;
	attendees?: unknown[];
}

/**
 * The plan of `calendar event create`: the event, then its attendees when there are any, as one caller; it answers
 * {@link FeishuCreateCalendarEventResult} either way. When the attendees fail after the event was created, the report
 * keeps the event (`detail.eventId`); nothing is deleted.
 */
export function feishuCreateCalendarEventPlan(input: FeishuCreateCalendarEventInput): FeishuPlan {
	const { event, attendees, notify } = input;
	const { calendarId } = event;
	let created: Record<string, unknown> = {};
	const create = feishuStep({
		tool: 'createCalendarEvent',
		label: 'create the event',
		input: () => event,
		produces: EVENT_ID,
		confirmed: (output) => {
			created = feishuAsRecord(feishuAsRecord(output).event);
		},
	});
	const result = (eventId: string, extra: Record<string, unknown> = {}): FeishuCreateCalendarEventResult => ({
		calendarId,
		eventId,
		event: created,
		...extra,
	});
	// The event input is checked now, before the caller is bound or anything is sent.
	feishuParseToolInput('createCalendarEvent', event);
	const steps: FeishuStep[] = [create];
	if (attendees && hasAttendees(attendees)) {
		const { optional, ...people } = attendees;
		steps.push(
			feishuStep({
				tool: 'addCalendarEventAttendees',
				label: 'add the attendees',
				uses: ['event_id'],
				input: (values) => ({
					calendarId,
					eventId: values.event_id!,
					...people,
					...(optional === undefined ? {} : { optional }),
					notify: notify ?? false,
					...(event.userIdType ? { userIdType: event.userIdType } : {}),
				}),
			}),
		);
	}
	return {
		build: async () => steps,
		preview: () => ({ steps }),
		progress(completed, values, outcome) {
			if (completed && values.event_id)
				return outcome === 'unknown'
					? `the event ${values.event_id} was created and is kept (not deleted); the attendees may have been added: check them with calendar attendee list before inviting again`
					: `the event ${values.event_id} was created and is kept (not deleted); invite the attendees again with calendar attendee add, or delete the event`;
			return outcome === 'unknown'
				? 'the event may have been created; check the calendar before creating it again'
				: 'nothing was created';
		},
		detail: (completed, values) => ({
			calendarId,
			...(completed && values.event_id ? { eventId: values.event_id, eventKept: true } : {}),
		}),
		result: ({ values, output }) => {
			const answer = feishuAsRecord(output);
			return result(values.event_id!, Array.isArray(answer.attendees) ? { attendees: answer.attendees } : {});
		},
	};
}

/**
 * Create an event and invite its attendees as one caller. With attendees, a failure after the event was created throws
 * a `FeishuFlowError` whose report is `partial` (or `unknown`) with `detail.eventId`; the event is kept. A dry run
 * previews both requests.
 */
export async function feishuCreateCalendarEvent(
	service: IFeishuService,
	input: FeishuCreateCalendarEventInput,
	options: FeishuFlowOptions = {},
): Promise<FeishuCreateCalendarEventResult | FeishuFlowPreview> {
	const plan = feishuCreateCalendarEventPlan(input);
	return (await feishuRunPlan(service, 'calendar event create', plan, FEISHU_CALENDAR_CREATE_TOOLS, options)) as
		| FeishuCreateCalendarEventResult
		| FeishuFlowPreview;
}

export interface FeishuUpdateCalendarEventInput {
	calendarId: string;
	eventId: string;
	/** Event fields to change; omitted when only attendees change. */
	changes?: FeishuCalendarEventChanges;
	/** Removed before any are added, as lark-cli `+update`. */
	removeAttendees?: FeishuCalendarAttendees & { attendeeIds?: string[] };
	addAttendees?: FeishuCalendarAttendees & { optional?: boolean };
	/** Send attendees a bot notification of each change (default false: none, unlike Feishu's own default). */
	notify?: boolean;
	userIdType?: FeishuServiceInputs['updateCalendarEvent']['userIdType'];
}

const STEP_TEXT: Record<string, string> = {
	updateCalendarEvent: 'the event fields were changed',
	removeCalendarEventAttendees: 'the attendees were removed',
	addCalendarEventAttendees: 'the attendees were added',
};

/** The tools an update uses, in order, from what it changes. */
export function feishuUpdateCalendarEventTools(
	input: { changes?: object } & Pick<FeishuUpdateCalendarEventInput, 'removeAttendees' | 'addAttendees'>,
) {
	const tools: (typeof FEISHU_CALENDAR_UPDATE_TOOLS)[number][] = [];
	if (input.changes && Object.keys(input.changes).length) tools.push('updateCalendarEvent');
	if (hasAttendees(input.removeAttendees) || input.removeAttendees?.attendeeIds?.length)
		tools.push('removeCalendarEventAttendees');
	if (hasAttendees(input.addAttendees)) tools.push('addCalendarEventAttendees');
	return tools;
}

/**
 * The plan of `calendar event update`: change the fields, remove attendees, then add attendees (each only when asked),
 * as one caller. A failure partway reports what was already applied; nothing is undone.
 */
export function feishuUpdateCalendarEventPlan(
	input: FeishuUpdateCalendarEventInput,
): readonly FeishuStep[] | FeishuPlan {
	const { calendarId, eventId, notify, userIdType } = input;
	const common = { calendarId, eventId, notify: notify ?? false, ...(userIdType ? { userIdType } : {}) };
	const steps: FeishuStep[] = [];
	for (const tool of feishuUpdateCalendarEventTools(input)) {
		if (tool === 'updateCalendarEvent')
			steps.push(feishuStep({ tool, label: 'change the event', input: () => ({ ...common, ...input.changes! }) }));
		else if (tool === 'removeCalendarEventAttendees')
			steps.push(
				feishuStep({ tool, label: 'remove the attendees', input: () => ({ ...common, ...input.removeAttendees! }) }),
			);
		else
			steps.push(
				feishuStep({ tool, label: 'add the attendees', input: () => ({ ...common, ...input.addAttendees! }) }),
			);
	}
	if (!steps.length) throw new FeishuFlowInputError('Provide event changes or attendees to add or remove');
	// Every step's input is fixed: checked now, before the caller is bound or anything is sent.
	for (const step of steps) feishuParseToolInput(step.tool, step.input({}));
	if (steps.length === 1) return steps;
	return {
		build: async () => steps,
		preview: () => ({ steps }),
		progress(completed) {
			const done = steps.slice(0, completed).map((step) => STEP_TEXT[step.tool]);
			return done.length
				? `${done.join(', ')} for event ${eventId}; nothing was undone`
				: `nothing was changed on event ${eventId}`;
		},
		detail: (completed) => ({ calendarId, eventId, applied: steps.slice(0, completed).map((step) => step.tool) }),
	};
}

/**
 * Update an event and its attendees as one caller: fields, then removals, then additions. A failure partway throws a
 * `FeishuFlowError` reporting the applied steps (`detail.applied`). A dry run previews every request.
 */
export async function feishuUpdateCalendarEvent(
	service: IFeishuService,
	input: FeishuUpdateCalendarEventInput,
	options: FeishuFlowOptions = {},
): Promise<unknown> {
	return feishuRunPlan(
		service,
		'calendar event update',
		feishuUpdateCalendarEventPlan(input),
		FEISHU_CALENDAR_UPDATE_TOOLS,
		options,
	);
}

// Agenda -------------------------------------------------------------------------------------------------------------

/**
 * The Unix-second range of an agenda: from midnight of `date` (default: today in `timeZone`) through the last second
 * of the `days`-th day (default 1), in `timeZone`; or the explicit `start`/`end` (a date `end` covers its whole day).
 * At most 40 days, as `instance_view` answers.
 */
export function feishuCalendarAgendaRange(input: {
	timeZone: string;
	date?: string;
	days?: number;
	start?: string | number;
	end?: string | number;
	/** Now, in milliseconds (for tests). */
	now?: number;
}): { startTime: number; endTime: number } {
	const { timeZone } = input;
	let startTime: number | undefined;
	let endTime: number | undefined;
	if (input.start !== undefined || input.end !== undefined) {
		if (input.date !== undefined || input.days !== undefined)
			throw new FeishuFlowInputError('An agenda takes a date and days, or a start and end, not both');
		if (input.start === undefined || input.end === undefined)
			throw new FeishuFlowInputError('An agenda range needs both start and end');
		startTime = feishuCalendarBound(input.start, timeZone, 'start');
		endTime = feishuCalendarBound(input.end, timeZone, 'end');
		if (startTime === undefined || endTime === undefined)
			throw new FeishuFlowInputError('The agenda start and end must be calendar times');
	} else {
		const days = input.days ?? 1;
		if (!Number.isInteger(days) || days < 1 || days > 40) throw new FeishuFlowInputError('An agenda covers 1..40 days');
		const date = input.date ?? feishuCalendarDate(Math.floor((input.now ?? Date.now()) / 1000), timeZone);
		const parsed = feishuCalendarTime(date);
		if (!parsed || !('date' in parsed)) throw new FeishuFlowInputError('The agenda date must be YYYY-MM-DD');
		startTime = feishuCalendarBound(date, timeZone, 'start')!;
		endTime = feishuCalendarBound(feishuNextDate(date, days - 1), timeZone, 'end')!;
	}
	if (endTime <= startTime) throw new FeishuFlowInputError('The agenda end must be after its start');
	if (endTime - startTime > FEISHU_CALENDAR_VIEW_SPAN)
		throw new FeishuFlowInputError('An agenda covers at most 40 days');
	return { startTime, endTime };
}

const startOf = (event: Record<string, unknown>) => {
	const time = feishuAsRecord(event.start_time);
	const stamp = Number(time.timestamp);
	if (Number.isFinite(stamp) && time.timestamp !== undefined && time.timestamp !== '') return stamp;
	return typeof time.date === 'string' ? (feishuCalendarBound(time.date, undefined, 'start') ?? 0) : 0;
};

/**
 * The agenda of a calendar view (`listCalendarEventInstances` output): instances in start order, each once (by event ID
 * and start), cancelled ones left out unless `includeCancelled`, as lark-cli `+agenda`.
 */
export function feishuCalendarAgendaItems(
	items: readonly unknown[],
	options: { includeCancelled?: boolean } = {},
): Record<string, unknown>[] {
	const seen = new Set<string>();
	const kept: Record<string, unknown>[] = [];
	for (const item of items) {
		const event = feishuAsRecord(item);
		if (!options.includeCancelled && event.status === 'cancelled') continue;
		const key = `${String(event.event_id ?? '')}|${startOf(event)}|${JSON.stringify(event.end_time ?? null)}`;
		if (seen.has(key)) continue;
		seen.add(key);
		kept.push(event);
	}
	return kept.sort((a, b) => startOf(a) - startOf(b));
}

/** The agenda of one calendar between two Unix times, in one view request: see {@link feishuCalendarAgendaItems}. */
export async function feishuCalendarAgenda(
	service: IFeishuService,
	input: FeishuServiceInputs['listCalendarEventInstances'] & { includeCancelled?: boolean; timeZone?: string },
	options: Pick<FeishuFlowOptions, 'signal' | 'identity'> = {},
) {
	const { includeCancelled, timeZone, ...view } = input;
	const output = (await feishuCallTool(
		service,
		'listCalendarEventInstances',
		view,
		options,
	)) as FeishuServiceOutputs['listCalendarEventInstances'];
	const items = feishuCalendarAgendaItems(output.items, { includeCancelled });
	return {
		calendarId: view.calendarId,
		start: feishuFormatCalendarTime(view.startTime, timeZone),
		end: feishuFormatCalendarTime(view.endTime, timeZone),
		...(timeZone ? { timeZone } : {}),
		items,
	};
}

// Free/busy ----------------------------------------------------------------------------------------------------------

/** A time span in Unix seconds, end exclusive. */
export interface FeishuTimeSpan {
	start: number;
	end: number;
}

/** Busy items (`start_time`/`end_time` in RFC 3339 or epoch) as spans; unreadable or empty ones are skipped. */
export function feishuBusySpans(items: readonly unknown[] = []): FeishuTimeSpan[] {
	const spans: FeishuTimeSpan[] = [];
	for (const item of items) {
		const record = feishuAsRecord(item);
		const read = (value: unknown) => {
			if (typeof value !== 'string' && typeof value !== 'number') return undefined;
			const time = feishuCalendarTime(value);
			return time && 'seconds' in time ? time.seconds : undefined;
		};
		const start = read(record.start_time);
		const end = read(record.end_time);
		if (start !== undefined && end !== undefined && end > start) spans.push({ start, end });
	}
	return spans;
}

/** Spans sorted and merged where they overlap or touch, as lark-cli `--type busy`. */
export function feishuMergeSpans(spans: readonly FeishuTimeSpan[]): FeishuTimeSpan[] {
	const sorted = [...spans].sort((a, b) => a.start - b.start || a.end - b.end);
	const merged: FeishuTimeSpan[] = [];
	for (const span of sorted) {
		const last = merged.at(-1);
		if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
		else merged.push({ ...span });
	}
	return merged;
}

/**
 * The free spans of a window around busy spans (of one or many people): the window minus the union of the busy
 * spans, each at least `minSeconds` long. Common free time is the free time of all the people's busy spans together.
 */
export function feishuFreeSpans(
	busy: readonly FeishuTimeSpan[],
	window: FeishuTimeSpan,
	minSeconds = 0,
): FeishuTimeSpan[] {
	const free: FeishuTimeSpan[] = [];
	let cursor = window.start;
	const emit = (start: number, end: number) => {
		if (end > start && end - start >= minSeconds) free.push({ start, end });
	};
	for (const span of feishuMergeSpans(busy)) {
		const start = Math.max(span.start, window.start);
		const end = Math.min(span.end, window.end);
		if (end <= start) continue;
		emit(cursor, start);
		cursor = Math.max(cursor, end);
	}
	emit(cursor, window.end);
	return free;
}

/** `busy` merged spans, `raw` Feishu's items as returned, `free` per subject, or `common-free` for everyone. */
export const FEISHU_FREEBUSY_VIEWS = ['busy', 'raw', 'free', 'common-free'] as const;
export type FeishuFreebusyView = (typeof FEISHU_FREEBUSY_VIEWS)[number];

export interface FeishuCalendarFreebusyInput {
	/** Users (1..10, by `userIdType`), or one meeting room; not both. */
	users?: string[];
	room?: string;
	start: string | number;
	end: string | number;
	/** The zone of dates and wall-clock inputs, and of the RFC 3339 times answered (UTC without one). */
	timeZone?: string;
	view?: FeishuFreebusyView;
	/** For `free` and `common-free`: leave out free spans shorter than this. */
	minMinutes?: number;
	userIdType?: FeishuServiceInputs['batchGetCalendarFreebusy']['userIdType'];
}

/** The read a free/busy view needs: `batchGetCalendarFreebusy` for users, `getCalendarFreebusy` for a room. */
export function feishuCalendarFreebusyRead(input: FeishuCalendarFreebusyInput) {
	const range = { start: input.start, end: input.end, ...(input.timeZone ? { timeZone: input.timeZone } : {}) };
	const userIdType = input.userIdType ? { userIdType: input.userIdType } : {};
	if (input.room !== undefined && input.users?.length)
		throw new FeishuFlowInputError('Free/busy takes users or one room, not both');
	if (input.room !== undefined)
		return {
			tool: 'getCalendarFreebusy' as const,
			input: { ...range, roomId: input.room, needRsvpStatus: true, ...userIdType },
		};
	if (!input.users?.length) throw new FeishuFlowInputError('Free/busy needs at least one user or a room');
	return {
		tool: 'batchGetCalendarFreebusy' as const,
		input: { ...range, userIds: input.users, needRsvpStatus: true, ...userIdType },
	};
}

const spanOut = (span: FeishuTimeSpan, timeZone?: string, minutes = false) => ({
	start_time: feishuFormatCalendarTime(span.start, timeZone),
	end_time: feishuFormatCalendarTime(span.end, timeZone),
	...(minutes ? { minutes: Math.round((span.end - span.start) / 60) } : {}),
});

/**
 * A free/busy view from the answer of {@link feishuCalendarFreebusyRead}'s read: per subject (`subjects`: `user_id` or
 * `room_id`) its merged `busy`, its `raw` items, or its `free` spans; or the `common_free` spans of everyone.
 */
export function feishuCalendarFreebusyView(
	input: FeishuCalendarFreebusyInput,
	answer: unknown,
): Record<string, unknown> {
	const view = input.view ?? 'busy';
	const window = {
		start: feishuCalendarBound(input.start, input.timeZone, 'start')!,
		end: feishuCalendarBound(input.end, input.timeZone, 'end')!,
	};
	const record = feishuAsRecord(answer);
	const subjects: { key: Record<string, string>; items: unknown[] }[] =
		input.room !== undefined
			? [{ key: { room_id: input.room }, items: Array.isArray(record.freebusy_list) ? record.freebusy_list : [] }]
			: (input.users ?? []).map((user) => {
					const lists = Array.isArray(record.freebusy_lists) ? record.freebusy_lists : [];
					const entry = lists.map(feishuAsRecord).find((list) => list.user_id === user);
					return { key: { user_id: user }, items: Array.isArray(entry?.freebusy_items) ? entry.freebusy_items : [] };
				});
	const min = (input.minMinutes ?? 0) * 60;
	const range = { start: spanOut(window, input.timeZone).start_time, end: spanOut(window, input.timeZone).end_time };
	if (view === 'common-free')
		return {
			view,
			...range,
			common_free: feishuFreeSpans(
				subjects.flatMap((subject) => feishuBusySpans(subject.items)),
				window,
				min,
			).map((span) => spanOut(span, input.timeZone, true)),
		};
	return {
		view,
		...range,
		subjects: subjects.map(({ key, items }) => {
			if (view === 'raw') return { ...key, raw: items };
			const busy = feishuBusySpans(items);
			if (view === 'free')
				return { ...key, free: feishuFreeSpans(busy, window, min).map((span) => spanOut(span, input.timeZone, true)) };
			return { ...key, busy: feishuMergeSpans(busy).map((span) => spanOut(span, input.timeZone)) };
		}),
	};
}

/** Read free/busy and compute a view (see {@link feishuCalendarFreebusyView}) in one request. */
export async function feishuCalendarFreebusy(
	service: IFeishuService,
	input: FeishuCalendarFreebusyInput,
	options: Pick<FeishuFlowOptions, 'signal' | 'identity'> = {},
): Promise<Record<string, unknown>> {
	const read = feishuCalendarFreebusyRead(input);
	return feishuCalendarFreebusyView(input, await feishuCallTool(service, read.tool, read.input, options));
}
