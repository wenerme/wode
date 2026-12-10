import { feishuEpochMs, feishuIsDigits } from './common';

/**
 * Calendar times, pure and browser-safe: the forms a calendar input accepts, IANA time zones through `Intl`, and
 * RFC 3339 formatting. A wall-clock time without an offset only means something in a named zone, so every input that
 * takes one also takes the zone explicitly; nothing here reads the host's own zone (the CLI passes it in).
 */

/** A parsed calendar time: an instant in Unix seconds, a date (all day), or a wall-clock time that needs a zone. */
export type FeishuCalendarTimeValue =
	| { seconds: number }
	| { date: string }
	| { local: { year: number; month: number; day: number; hour: number; minute: number; second: number } };

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
/** `YYYY-MM-DD[T ]HH:MM[:SS[.fraction]]`, then `Z`, `±HH:MM` or nothing (a wall-clock time). */
const DATE_TIME =
	/^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:([Zz])|([+-])(\d{2}):(\d{2}))?$/u;
const ZONE = /^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/u;

function validDate(year: number, month: number, day: number) {
	const date = new Date(Date.UTC(year, month - 1, day));
	return year >= 1970 && year <= 9999 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * Parse a calendar time: epoch seconds (10 digits) or milliseconds (13 digits) up to 2100 (see
 * {@link feishuEpochMs}; other runs of digits such as `20261201` are refused), an RFC 3339 date-time with an offset, a
 * date `YYYY-MM-DD` (all day), or a date-time without an offset (a wall-clock time, which {@link feishuCalendarSeconds}
 * places in a zone). `undefined` when invalid.
 */
export function feishuCalendarTime(value: string | number): FeishuCalendarTimeValue | undefined {
	if (feishuIsDigits(value)) {
		const ms = feishuEpochMs(value);
		return ms === undefined ? undefined : { seconds: Math.floor(ms / 1000) };
	}
	const text = (value as string).trim();
	const date = DATE.exec(text);
	if (date) {
		const [year, month, day] = date.slice(1, 4).map(Number) as [number, number, number];
		return validDate(year, month, day) ? { date: text } : undefined;
	}
	const match = DATE_TIME.exec(text);
	if (!match) return undefined;
	const [year, month, day, hour, minute, second] = match.slice(1, 7).map((part) => Number(part ?? 0)) as number[];
	const [, , , , , , , zulu, sign, offsetHours, offsetMinutes] = match;
	if (!validDate(year!, month!, day!) || hour! > 23 || minute! > 59 || second! > 59) return undefined;
	const fields = { year: year!, month: month!, day: day!, hour: hour!, minute: minute!, second: second! };
	if (!zulu && !sign) return { local: fields };
	if (!zulu && (Number(offsetHours) > 23 || Number(offsetMinutes) > 59)) return undefined;
	const offset = zulu ? 0 : (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes)) * 60_000;
	const ms = Date.UTC(year!, month! - 1, day!, hour!, minute!, second!) - offset;
	return ms > 0 ? { seconds: Math.floor(ms / 1000) } : undefined;
}

/** Whether `timeZone` is an IANA zone name (`Asia/Shanghai`, `UTC`) this runtime knows. */
export function feishuIsTimeZone(timeZone: string): boolean {
	if (!ZONE.test(timeZone)) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone });
		return true;
	} catch {
		return false;
	}
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function formatter(timeZone: string) {
	let format = formatters.get(timeZone);
	if (!format) {
		format = new Intl.DateTimeFormat('en-US', {
			timeZone,
			hourCycle: 'h23',
			year: 'numeric',
			month: '2-digit',
			day: '2-digit',
			hour: '2-digit',
			minute: '2-digit',
			second: '2-digit',
		});
		formatters.set(timeZone, format);
	}
	return format;
}

/** The wall-clock fields of an instant (milliseconds) in `timeZone`. */
export function feishuZonedParts(ms: number, timeZone: string) {
	const parts = Object.fromEntries(
		formatter(timeZone)
			.formatToParts(new Date(ms))
			.map((part) => [part.type, part.value]),
	);
	return {
		year: Number(parts.year),
		month: Number(parts.month),
		day: Number(parts.day),
		hour: Number(parts.hour) % 24,
		minute: Number(parts.minute),
		second: Number(parts.second),
	};
}

/** The offset of `timeZone` from UTC at an instant, in milliseconds (east is positive). */
export function feishuZoneOffset(ms: number, timeZone: string): number {
	const p = feishuZonedParts(ms, timeZone);
	return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant (milliseconds) of a wall-clock time in `timeZone`. A repeated time (clocks set back) is its first
 * occurrence; a time a change skips (clocks set forward) lands after the change, as the old offset reads it.
 */
export function feishuZonedInstant(
	fields: { year: number; month: number; day: number; hour?: number; minute?: number; second?: number },
	timeZone: string,
): number {
	const wall = Date.UTC(
		fields.year,
		fields.month - 1,
		fields.day,
		fields.hour ?? 0,
		fields.minute ?? 0,
		fields.second ?? 0,
	);
	const day = 86_400_000;
	// Zones change their offset at most once in two days: the offsets a day either side cover both readings.
	const candidates = [...new Set([feishuZoneOffset(wall - day, timeZone), feishuZoneOffset(wall + day, timeZone)])].map(
		(offset) => wall - offset,
	);
	const valid = candidates.filter((ms) => ms + feishuZoneOffset(ms, timeZone) === wall);
	return valid.length ? Math.min(...valid) : Math.max(...candidates);
}

/** Unix seconds of a parsed time; a wall-clock time is placed in `timeZone` (required for it), a date at its midnight. */
export function feishuCalendarSeconds(value: FeishuCalendarTimeValue, timeZone?: string): number | undefined {
	if ('seconds' in value) return value.seconds;
	const fields =
		'date' in value
			? (() => {
					const [year, month, day] = value.date.split('-').map(Number) as [number, number, number];
					return { year, month, day };
				})()
			: value.local;
	if (!timeZone) return 'date' in value ? Date.UTC(fields.year, fields.month - 1, fields.day) / 1000 : undefined;
	return Math.floor(feishuZonedInstant(fields, timeZone) / 1000);
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/**
 * RFC 3339 without fractions: in `timeZone` with its offset at that instant (`2026-12-01T09:00:00+08:00`), or in UTC
 * (`…Z`) without one.
 */
export function feishuFormatCalendarTime(seconds: number, timeZone?: string): string {
	const ms = seconds * 1000;
	if (!timeZone) return new Date(ms).toISOString().replace(/\.\d{3}Z$/u, 'Z');
	const p = feishuZonedParts(ms, timeZone);
	const offset = Math.round(feishuZoneOffset(ms, timeZone) / 60_000);
	const sign = offset < 0 ? '-' : '+';
	const abs = Math.abs(offset);
	return `${pad(p.year, 4)}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** The date `YYYY-MM-DD` an instant falls on in `timeZone` (UTC without one). */
export function feishuCalendarDate(seconds: number, timeZone?: string): string {
	return feishuFormatCalendarTime(seconds, timeZone).slice(0, 10);
}

/** The next calendar date after `date` (`YYYY-MM-DD`). */
export function feishuNextDate(date: string, days = 1): string {
	const [year, month, day] = date.split('-').map(Number) as [number, number, number];
	return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
