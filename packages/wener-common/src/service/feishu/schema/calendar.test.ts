import { describe, expect, it } from 'vitest';
import {
	FeishuCreateCalendarEventInputSchema,
	FeishuSearchCalendarEventsInputSchema,
	FeishuUpdateCalendarEventInputSchema,
	feishuCalendarBound,
	feishuCalendarTime,
	feishuFormatCalendarTime,
	feishuIsTimeZone,
	feishuZonedInstant,
} from './calendar';

/** Calendar time forms, zones and range bounds: pure, browser-safe, no host zone. */
describe('Feishu calendar times', () => {
	it('reads epoch seconds or milliseconds, RFC 3339 with an offset, wall-clock times and dates', () => {
		expect(feishuCalendarTime(1797300000)).toEqual({ seconds: 1797300000 });
		expect(feishuCalendarTime('1797300000000')).toEqual({ seconds: 1797300000 });
		expect(feishuCalendarTime('2026-12-15T10:00:00+08:00')).toEqual({ seconds: 1797300000 });
		expect(feishuCalendarTime('2026-12-15 02:00Z')).toEqual({ seconds: 1797300000 });
		expect(feishuCalendarTime('2026-12-15')).toEqual({ date: '2026-12-15' });
		expect(feishuCalendarTime('2026-12-15T10:00')).toEqual({
			local: { year: 2026, month: 12, day: 15, hour: 10, minute: 0, second: 0 },
		});
		for (const bad of ['tomorrow', '0', '2026-02-30', '2026-12-15T24:00', '2026-12-15T10:00+24:00', 1e13, 1.5])
			expect(feishuCalendarTime(bad), String(bad)).toBeUndefined();
	});

	it('takes epoch times only as 10-digit seconds or 13-digit milliseconds up to 2100', () => {
		// A compact date or date-time is not an epoch: it would land in 1970 or 1976.
		for (const bad of ['20261201', '202612011000', '179730000', '17973000000', '179730000000', '1', 20261201])
			expect(feishuCalendarTime(bad), String(bad)).toBeUndefined();
		// Exactly 10 or 13 digits, no leading zero, up to 2100-01-01.
		for (const bad of ['999999999', '0999999999', '0999999999999', '4102444801', '4102444800001', 4102444801])
			expect(feishuCalendarTime(bad), String(bad)).toBeUndefined();
		expect(feishuCalendarTime('1000000000')).toEqual({ seconds: 1000000000 });
		expect(feishuCalendarTime('4102444800')).toEqual({ seconds: 4102444800 });
		expect(feishuCalendarTime(4102444800000)).toEqual({ seconds: 4102444800 });
		expect(feishuCalendarTime('1000000000000')).toEqual({ seconds: 1000000000 });
		expect(feishuCalendarTime(' 1797300000123 ')).toEqual({ seconds: 1797300000 });
	});

	it('places wall-clock times and dates in an IANA zone, across daylight-saving changes', () => {
		expect(feishuIsTimeZone('Asia/Shanghai')).toBe(true);
		expect(feishuIsTimeZone('UTC')).toBe(true);
		for (const bad of ['Mars/Base', '+08:00', '', 'a b']) expect(feishuIsTimeZone(bad), bad).toBe(false);
		expect(feishuCalendarBound('2026-12-15T10:00', 'Asia/Shanghai', 'start')).toBe(1797300000);
		expect(feishuCalendarBound('2026-12-15T10:00', undefined, 'start')).toBeUndefined();
		// A date is its midnight as a start, its last second as an end, in the zone (UTC without one).
		expect(feishuCalendarBound('2026-12-15', 'Asia/Shanghai', 'start')).toBe(1797264000);
		expect(feishuCalendarBound('2026-12-15', 'Asia/Shanghai', 'end')).toBe(1797350399);
		expect(feishuCalendarBound('2026-12-15', undefined, 'start')).toBe(1797292800);
		// An instant ignores the zone and the bound.
		expect(feishuCalendarBound('2026-12-15T10:00:00+08:00', 'America/New_York', 'end')).toBe(1797300000);
		// New York: 2026-03-08 02:30 does not exist (lands after the change), 2026-11-01 01:30 happens twice (first).
		const ny = (hour: number, minute: number, day: number, month: number) =>
			feishuZonedInstant({ year: 2026, month, day, hour, minute }, 'America/New_York') / 1000;
		expect(feishuFormatCalendarTime(ny(2, 30, 8, 3), 'America/New_York')).toBe('2026-03-08T03:30:00-04:00');
		expect(feishuFormatCalendarTime(ny(1, 30, 1, 11), 'America/New_York')).toBe('2026-11-01T01:30:00-04:00');
		expect(feishuFormatCalendarTime(1797300000)).toBe('2026-12-15T02:00:00Z');
		expect(feishuFormatCalendarTime(1797300000, 'Asia/Kolkata')).toBe('2026-12-15T07:30:00+05:30');
	});

	it('checks event and range inputs: zones for wall-clock times, both or neither end, dates only together', () => {
		const create = (extra: object) =>
			FeishuCreateCalendarEventInputSchema.safeParse({ calendarId: 'primary', ...extra }).success;
		expect(create({ start: '2026-12-15T10:00', end: '2026-12-15T10:30', timeZone: 'Asia/Shanghai' })).toBe(true);
		expect(create({ start: 1797300000, end: '1797301200000' })).toBe(true);
		expect(create({ start: '2026-12-15', end: '2026-12-16' })).toBe(true);
		// An all-day end is exclusive: the same day is empty, and a zone does not apply to dates.
		expect(create({ start: '2026-12-15', end: '2026-12-15' })).toBe(false);
		expect(create({ start: '2026-12-15', end: '2026-12-16', timeZone: 'UTC' })).toBe(false);
		expect(create({ start: '2026-12-15T10:00', end: '2026-12-15T10:30' })).toBe(false);
		expect(create({ start: '2026-12-15', end: '2026-12-15T10:30:00Z' })).toBe(false);
		expect(create({ start: '2026-12-16', end: '2026-12-15' })).toBe(false);
		expect(create({ start: 1797300000, end: 1797300000 })).toBe(false);
		expect(create({ start: 1797300000, end: 1797301200, timeZone: 'Mars/Base' })).toBe(false);
		expect(create({ start: 1797300000, end: 1797301200, idempotencyKey: 'short' })).toBe(false);
		const update = (extra: object) =>
			FeishuUpdateCalendarEventInputSchema.safeParse({ calendarId: 'primary', eventId: 'ev_0', ...extra }).success;
		expect(update({ summary: 'S' })).toBe(true);
		expect(update({ description: '' })).toBe(true);
		expect(update({})).toBe(false);
		expect(update({ notify: true })).toBe(false);
		expect(update({ start: 1797300000 })).toBe(false);
		expect(update({ start: 1797300000, end: 1797301200 })).toBe(false);
		expect(update({ start: 1797300000, end: 1797301200, timeZone: 'Asia/Shanghai' })).toBe(true);
		expect(update({ start: '2026-12-15', end: '2026-12-16' })).toBe(true);
		expect(update({ summary: 'S', timeZone: 'Asia/Shanghai' })).toBe(false);
		const search = (extra: object) =>
			FeishuSearchCalendarEventsInputSchema.safeParse({ calendarId: 'primary', ...extra }).success;
		expect(search({})).toBe(true);
		expect(search({ start: '2026-12-15', end: '2026-12-15' })).toBe(true);
		expect(search({ start: '2026-12-15' })).toBe(false);
		expect(search({ rooms: ['room_1'] })).toBe(false);
		expect(search({ timeZone: 'UTC' })).toBe(false);
	});
});
