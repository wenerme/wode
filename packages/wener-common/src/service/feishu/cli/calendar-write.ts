import {
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import {
	FEISHU_CALENDAR_ATTENDEE_ABILITY,
	FEISHU_CALENDAR_FREE_BUSY,
	FEISHU_CALENDAR_MEETING,
	FEISHU_CALENDAR_RSVP,
	FEISHU_CALENDAR_VISIBILITY,
	feishuCalendarTime,
	feishuIsTimeZone,
} from '../schema';
import {
	type FeishuCalendarAttendees,
	type FeishuCalendarEventChanges,
	type FeishuCalendarEventCreate,
	feishuCreateCalendarEventPlan,
	feishuUpdateCalendarEventPlan,
	feishuUpdateCalendarEventTools,
} from '../flows/calendar';
import { feishuCommand } from './command';
import { feishuArg, feishuEnum, feishuFlag, feishuOptions, feishuReadText, feishuUserIdType } from './input';
import { feishuCliTable } from './output';

/**
 * Calendar writes, after lark-cli `calendar +create|+update|+delete|+rsvp`: `calendar event create|update|delete|rsvp`
 * and `calendar attendee add|remove`. Creating or updating with attendees is a flow (`flows/calendar.ts`): the event
 * first, then the attendees, as one caller; when the attendees fail after the event was created, the event is kept and
 * reported, never deleted. Attendees are only notified with `--notify` (Feishu's own default is to notify).
 *
 * Times: epoch seconds (10 digits) or milliseconds (13 digits), RFC 3339 with an offset, a date-time without an offset
 * (only with an explicit `--timezone`: a write never takes the host's zone, as `calendar events` never does), or dates
 * for an all-day event (the end date is the day after the last day, as reads answer it). `--timezone` is also sent as
 * the event's own time zone; it goes only with timed `--start`/`--end`, so an update without new times keeps the
 * event's zone, and an update with new times needs it (Feishu otherwise resets the zone to Asia/Shanghai).
 */

/** The host's IANA zone, from `Intl` (browser-safe); UTC when it names none. */
export function feishuHostTimeZone(): string {
	const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return zone && feishuIsTimeZone(zone) ? zone : 'UTC';
}

/** `--timezone`, checked, or the host's zone. */
export function feishuTimeZoneOption(options: ServiceCliOptions): string {
	const value = serviceCliString(options, 'timezone')?.trim();
	if (value === undefined) return feishuHostTimeZone();
	if (!feishuIsTimeZone(value))
		throw new ServiceCliInputError('--timezone must be an IANA time zone such as Asia/Shanghai');
	return value;
}

const timeForms =
	'epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time, a date-time without an offset (in --timezone), or YYYY-MM-DD';
/** A calendar time option, checked before any input is read. */
export function feishuCalendarTimeOption(options: ServiceCliOptions, name: string): string | undefined {
	const value = serviceCliString(options, name)?.trim();
	if (value !== undefined && feishuCalendarTime(value) === undefined)
		throw new ServiceCliInputError(`--${name} must be ${timeForms}`);
	return value;
}

export const feishuTimeZoneCliOption = {
	name: 'timezone',
	description: 'IANA time zone for dates and times without an offset (default: the host zone)',
};

/** `--timezone` of a write: explicit only, never the host's zone. */
function explicitTimeZone(options: ServiceCliOptions): string | undefined {
	return serviceCliString(options, 'timezone') === undefined ? undefined : feishuTimeZoneOption(options);
}

/**
 * The zone of an event's new times: `--timezone` goes only with timed `--start`/`--end` (not with all-day dates, and
 * not without new times), and a time without an offset needs it.
 */
function eventTimeZone(
	options: ServiceCliOptions,
	start: string | undefined,
	end: string | undefined,
	update: boolean,
) {
	const timeZone = explicitTimeZone(options);
	if (start === undefined || end === undefined) {
		if (timeZone !== undefined) throw new ServiceCliInputError('--timezone goes with --start and --end');
		return undefined;
	}
	const times = [feishuCalendarTime(start)!, feishuCalendarTime(end)!];
	if (times.every((time) => 'date' in time)) {
		if (timeZone !== undefined) throw new ServiceCliInputError('--timezone does not apply to an all-day event');
		if (end <= start)
			throw new ServiceCliInputError('--end must be after --start: an all-day end date is the day after the last day');
		return undefined;
	}
	if (timeZone === undefined && times.some((time) => 'local' in time))
		throw new ServiceCliInputError(
			'A --start or --end without an offset needs --timezone (or give an offset, an epoch time or dates)',
		);
	// Feishu resets an event's zone to Asia/Shanghai when new times come without one (live 2026-11-28).
	if (timeZone === undefined && update)
		throw new ServiceCliInputError("Moving an event's times needs --timezone, or Feishu resets its time zone");
	return timeZone;
}

const writeTimeZoneOption = {
	name: 'timezone',
	description:
		"IANA time zone of times without an offset, also set as the event's time zone; required for such times and for an update's new times, never the host zone",
};

/**
 * Attendees from repeatable IDs, by prefix as lark-cli `--attendee-ids`: `oc_` a chat, `omm_` a meeting room, an
 * address with `@` an email (third party), anything else a user in --user-id-type.
 */
export function feishuCalendarAttendees(values: readonly string[] | undefined): FeishuCalendarAttendees | undefined {
	if (!values?.length) return undefined;
	const out: Required<FeishuCalendarAttendees> = { users: [], chats: [], rooms: [], emails: [] };
	for (const raw of values) {
		const value = raw.trim();
		if (!value) throw new ServiceCliInputError('Attendee IDs must not be empty');
		if (value.startsWith('oc_')) out.chats.push(value);
		else if (value.startsWith('omm_')) out.rooms.push(value);
		else if (value.includes('@')) out.emails.push(value);
		else out.users.push(value);
	}
	return Object.fromEntries(Object.entries(out).filter(([, list]) => list.length)) as FeishuCalendarAttendees;
}

const attendeeNote = 'oc_ a chat, omm_ a meeting room, an email address, otherwise a user in --user-id-type';
const notifyOption = {
	name: 'notify',
	type: 'boolean' as const,
	description: 'Send attendees a Feishu bot notification (default: none)',
};
const eventArgs = (context: ServiceCliInputContext) => ({
	calendarId: feishuArg(context.args, 0, 'Calendar ID'),
	eventId: feishuArg(context.args, 1, 'Event ID'),
});
const primaryNote =
	"primary is the calling identity's own primary calendar: yours with --as user, the app's as the bot";

/** Event field options shared by create and update. */
const eventOptions = [
	{ name: 'summary', description: 'Event title' },
	{ name: 'description', description: 'Plain-text description: text, @file or - for stdin' },
	{ name: 'start', description: `Start: ${timeForms}` },
	{
		name: 'end',
		description: 'End, in the same form as --start; for an all-day event the day after the last day, as reads show it',
	},
	writeTimeZoneOption,
	{ name: 'location', description: 'Place name' },
	{ name: 'rrule', description: 'RFC 5545 recurrence rule, such as FREQ=WEEKLY;BYDAY=MO' },
	{ name: 'reminder', description: 'Reminder minutes before the start; repeat for each', repeatable: true },
	{ name: 'visibility', description: `Visibility: ${FEISHU_CALENDAR_VISIBILITY.join(', ')}` },
	{ name: 'free-busy', description: `Shown as: ${FEISHU_CALENDAR_FREE_BUSY.join(', ')}` },
	{ name: 'attendee-ability', description: `What attendees may do: ${FEISHU_CALENDAR_ATTENDEE_ABILITY.join(', ')}` },
	{ name: 'meeting', description: `Video meeting: ${FEISHU_CALENDAR_MEETING.join(' (Feishu VC), ')} (none)` },
];

/**
 * The event fields given as options; times are checked here (and required for a new event), the zone added when a
 * time is given. The description file is read last, after every pure check.
 */
async function eventFields(context: ServiceCliInputContext, required = false) {
	const { options } = context;
	const start = feishuCalendarTimeOption(options, 'start');
	const end = feishuCalendarTimeOption(options, 'end');
	if ((start === undefined) !== (end === undefined)) throw new ServiceCliInputError('--start and --end go together');
	if (required && start === undefined) throw new ServiceCliInputError('--start and --end are required');
	const timeZone = eventTimeZone(options, start, end, !required);
	const reminders = serviceCliStrings(options, 'reminder')?.map((value) => {
		const minutes = Number(value);
		if (!/^-?\d{1,5}$/u.test(value.trim()) || Math.abs(minutes) > 20160)
			throw new ServiceCliInputError('--reminder must be minutes before the start, -20160..20160');
		return minutes;
	});
	const fields = {
		summary: serviceCliString(options, 'summary'),
		location: serviceCliString(options, 'location'),
		recurrence: serviceCliString(options, 'rrule'),
		...(reminders ? { reminders } : {}),
		visibility: feishuEnum(options, 'visibility', FEISHU_CALENDAR_VISIBILITY),
		freeBusyStatus: feishuEnum(options, 'free-busy', FEISHU_CALENDAR_FREE_BUSY),
		attendeeAbility: feishuEnum(options, 'attendee-ability', FEISHU_CALENDAR_ATTENDEE_ABILITY),
		meeting: feishuEnum(options, 'meeting', FEISHU_CALENDAR_MEETING),
		...(start !== undefined ? { start, end, ...(timeZone ? { timeZone } : {}) } : {}),
	};
	const description = serviceCliString(options, 'description');
	const text =
		description === undefined ? undefined : await feishuReadText(context, description, 'Description', 64 * 1024);
	return Object.fromEntries(
		Object.entries({ ...fields, ...(text === undefined ? {} : { description: text }) }).filter(
			([, value]) => value !== undefined,
		),
	);
}

const createCommand = feishuCommand(['createCalendarEvent', 'addCalendarEventAttendees'], {
	group: 'calendar event',
	name: 'create',
	argument: 'calendar-id',
	description:
		'Create an event, then invite --attendee IDs as the same caller; if the invitation fails the event is kept and ' +
		`its ID reported, never deleted; ${primaryNote}`,
	examples: [
		{
			command:
				'woctl feishu --as user calendar event create primary --summary "Sync" --start 2026-12-01T10:00 --end 2026-12-01T10:30 --timezone Asia/Shanghai --attendee ou_xxx --yes',
		},
		{
			command:
				'woctl feishu calendar event create primary --summary "Offsite" --start 2026-12-03 --end 2026-12-05 --dry-run',
			description: 'An all-day event on 3 and 4 December (the end date is exclusive)',
		},
	],
	options: [
		...eventOptions,
		{ name: 'attendee', description: `Attendee: ${attendeeNote}; repeat for each`, repeatable: true },
		{ name: 'optional', type: 'boolean', description: 'Invite the users as optional attendees' },
		notifyOption,
		{ name: 'idempotency-key', description: 'Create at most one event per key (32..128 characters)' },
		feishuOptions.userIdType,
	],
	table: feishuCliTable('calendarEvent'),
	select: ({ options }) =>
		serviceCliStrings(options, 'attendee')?.length
			? ['createCalendarEvent', 'addCalendarEventAttendees']
			: 'createCalendarEvent',
	async steps(context) {
		const calendarId = feishuArg(context.args, 0, 'Calendar ID');
		const attendees = feishuCalendarAttendees(serviceCliStrings(context.options, 'attendee'));
		if (!attendees && (feishuFlag(context.options, 'optional') || feishuFlag(context.options, 'notify')))
			throw new ServiceCliInputError('--optional and --notify go with --attendee');
		const userIdType = feishuUserIdType(context.options);
		const idempotencyKey = serviceCliString(context.options, 'idempotency-key');
		const fields = await eventFields(context, true);
		return feishuCreateCalendarEventPlan({
			event: {
				calendarId,
				...fields,
				...(idempotencyKey ? { idempotencyKey } : {}),
				...(userIdType ? { userIdType } : {}),
			} as FeishuCalendarEventCreate,
			...(attendees
				? { attendees: { ...attendees, ...(feishuFlag(context.options, 'optional') ? { optional: true } : {}) } }
				: {}),
			notify: feishuFlag(context.options, 'notify') ?? false,
		});
	},
});

/** The attendee changes of `calendar event update`, from --add-attendee and --remove-attendee/--remove-attendee-id. */
function updateAttendees(options: ServiceCliOptions) {
	const add = feishuCalendarAttendees(serviceCliStrings(options, 'add-attendee'));
	const remove = feishuCalendarAttendees(serviceCliStrings(options, 'remove-attendee'));
	const attendeeIds = serviceCliStrings(options, 'remove-attendee-id')?.map((value) => value.trim());
	if (attendeeIds?.some((value) => !value)) throw new ServiceCliInputError('Attendee IDs must not be empty');
	const removeAttendees = remove || attendeeIds ? { ...remove, ...(attendeeIds ? { attendeeIds } : {}) } : undefined;
	return { ...(add ? { addAttendees: add } : {}), ...(removeAttendees ? { removeAttendees } : {}) };
}

const updateCommand = feishuCommand(
	['updateCalendarEvent', 'removeCalendarEventAttendees', 'addCalendarEventAttendees'],
	{
		group: 'calendar event',
		name: 'update',
		arguments: '<calendar-id> <event-id>',
		description:
			'Change event fields, then remove and add attendees, each only when given, as one caller; a failure partway ' +
			'reports what was already applied (nothing is undone). A recurring master changes the whole series',
		gateText: 'needs --yes; removing attendees also needs --confirm-high-risk',
		examples: [
			{
				command:
					'woctl feishu --as user calendar event update primary xxxxxxxx_0 --start 2026-12-01T11:00 --end 2026-12-01T11:30 --timezone Asia/Shanghai --notify --yes',
			},
			{
				command:
					'woctl feishu calendar event update primary xxxxxxxx_0 --add-attendee ou_a --remove-attendee ou_b --yes --confirm-high-risk',
			},
		],
		options: [
			...eventOptions,
			{ name: 'add-attendee', description: `Attendee to add: ${attendeeNote}; repeat for each`, repeatable: true },
			{
				name: 'remove-attendee',
				description: `Attendee to remove, as --add-attendee; repeat for each`,
				repeatable: true,
			},
			{
				name: 'remove-attendee-id',
				description: 'Attendee ID (user_…) from calendar attendee list to remove; repeat for each',
				repeatable: true,
			},
			notifyOption,
			feishuOptions.userIdType,
		],
		table: feishuCliTable('calendarEvent'),
		select({ options }) {
			const tools = feishuUpdateCalendarEventTools({ changes: probeChanges(options), ...updateAttendees(options) });
			const [first, ...rest] = tools;
			if (!first) throw new ServiceCliInputError('Provide an event field, or attendees to add or remove');
			return [first, ...rest];
		},
		async steps(context) {
			const { calendarId, eventId } = eventArgs(context);
			const attendees = updateAttendees(context.options);
			const userIdType = feishuUserIdType(context.options);
			const changes = await eventFields(context);
			return feishuUpdateCalendarEventPlan({
				calendarId,
				eventId,
				...(Object.keys(changes).length ? { changes: changes as FeishuCalendarEventChanges } : {}),
				...attendees,
				notify: feishuFlag(context.options, 'notify') ?? false,
				...(userIdType ? { userIdType } : {}),
			});
		},
	},
);

/** The event field options given, by name (the gate selects the tools before the description is read). */
function probeChanges(options: ServiceCliOptions) {
	const given = eventOptions.filter(({ name }) => name !== 'timezone' && options[name] !== undefined);
	return given.length ? Object.fromEntries(given.map(({ name }) => [name, true])) : undefined;
}

export const feishuCalendarWriteCommands = [
	createCommand,
	updateCommand,
	feishuCommand('deleteCalendarEvent', {
		group: 'calendar event',
		name: 'delete',
		arguments: '<calendar-id> <event-id>',
		description:
			'Delete an event: a recurring master deletes the whole series (a single occurrence cannot be deleted by its ' +
			'instance ID; Feishu answers 193001); attendees are told only with --notify',
		examples: [
			{ command: 'woctl feishu --as user calendar event delete primary xxxxxxxx_0 --yes --confirm-high-risk' },
		],
		options: [notifyOption],
		input: (context) => ({ ...eventArgs(context), notify: feishuFlag(context.options, 'notify') ?? false }),
	}),
	feishuCommand('replyCalendarEvent', {
		group: 'calendar event',
		name: 'rsvp',
		arguments: '<calendar-id> <event-id>',
		description: 'Reply to an event invitation as the caller: accept, decline or tentative',
		examples: [{ command: 'woctl feishu --as user calendar event rsvp primary xxxxxxxx_0 --status accept --yes' }],
		options: [{ name: 'status', description: `Reply: ${FEISHU_CALENDAR_RSVP.join(', ')}` }],
		input(context) {
			const status = feishuEnum(context.options, 'status', FEISHU_CALENDAR_RSVP);
			if (!status) throw new ServiceCliInputError(`--status is required: ${FEISHU_CALENDAR_RSVP.join(', ')}`);
			return { ...eventArgs(context), rsvpStatus: status };
		},
	}),
	feishuCommand('addCalendarEventAttendees', {
		group: 'calendar attendee',
		name: 'add',
		arguments: '<calendar-id> <event-id>',
		description: 'Invite users, chats, meeting rooms or email addresses to an event; they are told only with --notify',
		examples: [{ command: 'woctl feishu calendar attendee add primary xxxxxxxx_0 --attendee ou_xxx --notify --yes' }],
		options: [
			{ name: 'attendee', description: `Attendee: ${attendeeNote}; repeat for each`, repeatable: true },
			{ name: 'optional', type: 'boolean', description: 'Invite the users as optional attendees' },
			notifyOption,
			feishuOptions.userIdType,
		],
		input(context) {
			const attendees = feishuCalendarAttendees(serviceCliStrings(context.options, 'attendee'));
			if (!attendees) throw new ServiceCliInputError('Provide at least one --attendee');
			const userIdType = feishuUserIdType(context.options);
			return {
				...eventArgs(context),
				...attendees,
				...(feishuFlag(context.options, 'optional') ? { optional: true } : {}),
				notify: feishuFlag(context.options, 'notify') ?? false,
				...(userIdType ? { userIdType } : {}),
			};
		},
	}),
	feishuCommand('removeCalendarEventAttendees', {
		group: 'calendar attendee',
		name: 'remove',
		arguments: '<calendar-id> <event-id>',
		description:
			'Remove attendees from an event, by ID or by attendee ID; they are told only with --notify. High-risk: it ' +
			'takes the event off their calendars',
		examples: [
			{
				command: 'woctl feishu calendar attendee remove primary xxxxxxxx_0 --attendee ou_xxx --yes --confirm-high-risk',
			},
		],
		options: [
			{ name: 'attendee', description: `Attendee: ${attendeeNote}; repeat for each`, repeatable: true },
			{
				name: 'attendee-id',
				description: 'Attendee ID (user_…) from calendar attendee list; repeat',
				repeatable: true,
			},
			notifyOption,
			feishuOptions.userIdType,
		],
		input(context) {
			const attendees = feishuCalendarAttendees(serviceCliStrings(context.options, 'attendee'));
			const attendeeIds = serviceCliStrings(context.options, 'attendee-id')?.map((value) => value.trim());
			if (!attendees && !attendeeIds?.length)
				throw new ServiceCliInputError('Provide at least one --attendee or --attendee-id');
			const userIdType = feishuUserIdType(context.options);
			return {
				...eventArgs(context),
				...attendees,
				...(attendeeIds ? { attendeeIds } : {}),
				notify: feishuFlag(context.options, 'notify') ?? false,
				...(userIdType ? { userIdType } : {}),
			};
		},
	}),
];
