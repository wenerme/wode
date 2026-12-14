import * as s from '../schema';
import { both, feishu, highRisk, read, write } from './meta';

/**
 * Calendars, events, attendees, RSVP, search and free/busy, after lark-cli `shortcuts/calendar`. Identities follow the
 * catalog (or the shortcut where the catalog has no entry: `+rsvp`, `+freebusy`, `+room-find`, `+suggestion`); `primary`
 * is the calling identity's own primary calendar (the user's, or the app's for the bot). Deleting an event is
 * high-risk as lark-cli `+delete` (the catalog says write); removing attendees is high-risk too, although lark-cli and
 * the catalog say write: it takes the event off their calendars and tells them, like removing chat or task members
 * (see `StricterThanCatalog`). Writes that reach attendees take an explicit `notify`.
 */
export const FeishuCalendarContract = {
	listCalendars: feishu
		.input(s.FeishuListCalendarsInputSchema)
		.output(s.FeishuListCalendarsOutputSchema)
		.meta(
			read(both, 'List the calendars the caller can see (calendar_list), paginated with pageToken.', {
				catalog: 'calendar.calendars.list',
			}),
		),
	getCalendar: feishu
		.input(s.FeishuGetCalendarInputSchema)
		.output(s.FeishuGetCalendarOutputSchema)
		.meta(
			read(both, "Get one calendar by ID; primary names the calling identity's own (the app's for the bot).", {
				catalog: 'calendar.calendars.get',
			}),
		),
	listCalendarEventInstances: feishu
		.input(s.FeishuListCalendarEventInstancesInputSchema)
		.output(s.FeishuListCalendarEventInstancesOutputSchema)
		.meta(
			read(
				both,
				'List the event instances of a calendar between two Unix times (seconds, at most 40 days), recurring events expanded; not paged, and more than 1000 instances is an error.',
				{ catalog: 'calendar.events.instance_view' },
			),
		),
	getCalendarEvent: feishu
		.input(s.FeishuGetCalendarEventInputSchema)
		.output(s.FeishuGetCalendarEventOutputSchema)
		.meta(read(both, 'Get one calendar event by calendar and event ID.', { catalog: 'calendar.events.get' })),
	getPrimaryCalendar: feishu
		.input(s.FeishuGetPrimaryCalendarInputSchema)
		.output(s.FeishuGetPrimaryCalendarOutputSchema)
		.meta(
			read(both, "Get the calling identity's primary calendar (the app's own as the bot).", {
				catalog: 'calendar.calendars.primary',
			}),
		),
	createCalendarEvent: feishu
		.input(s.FeishuCreateCalendarEventInputSchema)
		.output(s.FeishuCalendarEventWriteOutputSchema)
		.meta(
			write(
				both,
				'Create an event on a calendar (no attendees: add them with addCalendarEventAttendees); times are instants, wall-clock times in timeZone, or dates for all day.',
				{
					catalog: 'calendar.events.create',
					previewFields: { values: ['visibility', 'free_busy_status', 'attendee_ability'] },
				},
			),
		),
	updateCalendarEvent: feishu
		.input(s.FeishuUpdateCalendarEventInputSchema)
		.output(s.FeishuCalendarEventWriteOutputSchema)
		.meta(
			write(
				both,
				'Change the given fields of an event (a recurring master changes the series); notify tells attendees.',
				{ catalog: 'calendar.events.patch' },
			),
		),
	deleteCalendarEvent: feishu
		.input(s.FeishuDeleteCalendarEventInputSchema)
		.output(s.FeishuCalendarEmptyWriteOutputSchema)
		.meta(
			highRisk(
				both,
				'Delete an event; a recurring master deletes the whole series (one occurrence is not addressable here); a high-risk write.',
				{ catalog: 'calendar.events.delete' },
			),
		),
	replyCalendarEvent: feishu
		.input(s.FeishuReplyCalendarEventInputSchema)
		.output(s.FeishuCalendarEmptyWriteOutputSchema)
		.meta(
			write(both, 'Reply to an event invitation as the caller: accept, decline or tentative.', {
				previewFields: { values: ['rsvp_status'] },
			}),
		),
	listCalendarEventAttendees: feishu
		.input(s.FeishuListCalendarEventAttendeesInputSchema)
		.output(s.FeishuListCalendarEventAttendeesOutputSchema)
		.meta(
			read(both, 'List the attendees of an event, paginated with pageToken.', {
				catalog: 'calendar.event.attendees.list',
			}),
		),
	addCalendarEventAttendees: feishu
		.input(s.FeishuAddCalendarEventAttendeesInputSchema)
		.output(s.FeishuAddCalendarEventAttendeesWriteOutputSchema)
		.meta(
			write(both, 'Invite users, chats, meeting rooms or email addresses to an event; notify tells them.', {
				catalog: 'calendar.event.attendees.create',
			}),
		),
	removeCalendarEventAttendees: feishu
		.input(s.FeishuRemoveCalendarEventAttendeesInputSchema)
		.output(s.FeishuCalendarEmptyWriteOutputSchema)
		.meta(
			highRisk(both, 'Remove attendees from an event; notify tells them; a high-risk write.', {
				catalog: 'calendar.event.attendees.batch_delete',
			}),
		),
	searchCalendarEvents: feishu
		.input(s.FeishuSearchCalendarEventsInputSchema)
		.output(s.FeishuSearchCalendarEventsOutputSchema)
		.meta(
			read(
				both,
				'Search the events of a calendar by title, attendees, rooms and a time range, paginated with pageToken.',
				{ catalog: 'calendar.events.search_event' },
			),
		),
	getCalendarFreebusy: feishu
		.input(s.FeishuGetCalendarFreebusyInputSchema)
		.output(s.FeishuGetCalendarFreebusyOutputSchema)
		.meta(
			read(both, "Get the busy times of one user's primary calendar or one meeting room, at most 90 days.", {
				catalog: 'calendar.freebusys.list',
			}),
		),
	batchGetCalendarFreebusy: feishu
		.input(s.FeishuBatchGetCalendarFreebusyInputSchema)
		.output(s.FeishuBatchGetCalendarFreebusyOutputSchema)
		.meta(read(both, "Get the busy times of 1..10 users' primary calendars, at most 2 weeks.")),
	findCalendarRooms: feishu
		.input(s.FeishuFindCalendarRoomsInputSchema)
		.output(s.FeishuFindCalendarRoomsOutputSchema)
		.meta(read(both, 'Find meeting rooms free for one time slot, by city, building, floor, name and capacity.')),
	suggestCalendarTimes: feishu
		.input(s.FeishuSuggestCalendarTimesInputSchema)
		.output(s.FeishuSuggestCalendarTimesOutputSchema)
		.meta(read(both, 'Suggest meeting times for attendees within a search window.')),
};
