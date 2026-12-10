import type { z } from 'zod';
import { CliUsageError, resolveCliOutputSelection } from '../../../cli/CliCommand';
import {
	type ServiceCliByteSource,
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FEISHU_MAX_RESOURCE_BYTES, feishuBase64Length } from '../schema';
import { decodeFeishuBase64 } from '../transport';

/** Pure option and argument parsing shared by every Feishu command; nothing here reads input. */

export const MIB = 1024 * 1024;

export const FEISHU_USER_ID_TYPES = { open_id: 'open_id', union_id: 'union_id', user_id: 'user_id' } as const;
export const FEISHU_MEMBER_ID_TYPES = { ...FEISHU_USER_ID_TYPES, app_id: 'app_id' } as const;
export const FEISHU_DEPARTMENT_ID_TYPES = {
	department_id: 'department_id',
	open_department_id: 'open_department_id',
} as const;

/** One spelling per concept across every command. */
export const feishuOptions = {
	userIdType: { name: 'user-id-type', description: 'User ID type: open_id (default), union_id or user_id' },
	/** Listing members returns users only; adding or removing members also accepts bots by app_id. */
	memberIdType: {
		name: 'member-id-type',
		description: 'Member ID type in the result: open_id (default), union_id or user_id',
	},
	memberChangeIdType: {
		name: 'member-id-type',
		description: 'Member ID type: open_id (default), union_id, user_id, or app_id for bots',
	},
	departmentIdType: {
		name: 'department-id-type',
		description: 'Department ID type: department_id (default) or open_department_id',
	},
	page: (max: number) => [
		{ name: 'page-size', description: `Page size, 1..${max}` },
		{ name: 'page-token', description: 'Page token from a previous result' },
	],
} as const;

/** Error messages carry only the field path and the schema message, never the input value. */
export function feishuParseInput<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
	const result = schema.safeParse(value);
	if (result.success) return result.data;
	const issue = result.error.issues[0];
	throw new ServiceCliInputError(`Invalid ${issue?.path.join('.') || 'input'}: ${issue?.message ?? 'invalid value'}`);
}

/** A required, trimmed positional argument. */
export function feishuArg(args: readonly string[], index: number, label: string): string {
	const value = args[index]?.trim();
	if (!value) throw new ServiceCliInputError(`${label} is required`);
	return value;
}

/** A required, non-empty option value. */
export function feishuRequired(options: ServiceCliOptions, name: string): string {
	const value = serviceCliString(options, name);
	if (!value?.trim()) throw new ServiceCliInputError(`--${name} is required`);
	return value;
}

/** A repeatable option that must list at least one non-empty value. */
export function feishuList(options: ServiceCliOptions, name: string): string[] {
	const values = serviceCliStrings(options, name)?.map((value) => value.trim());
	if (!values?.length || values.some((value) => !value))
		throw new ServiceCliInputError(`Provide at least one non-empty --${name}`);
	return values;
}

export function feishuBoolean(options: ServiceCliOptions, name: string): boolean | undefined {
	const value = options[name];
	return typeof value === 'boolean' ? value : undefined;
}

/** A flag that is only sent when set, so the upstream default applies otherwise. */
export function feishuFlag(options: ServiceCliOptions, name: string): true | undefined {
	return options[name] === true || undefined;
}

export function feishuInteger(options: ServiceCliOptions, name: string, min: number, max: number): number | undefined {
	const value = serviceCliString(options, name);
	if (value === undefined) return undefined;
	const parsed = Number(value);
	if (!value.trim() || !Number.isSafeInteger(parsed) || parsed < min || parsed > max)
		throw new ServiceCliInputError(`--${name} must be an integer between ${min} and ${max}`);
	return parsed;
}

export function feishuChoice<T extends string>(
	options: ServiceCliOptions,
	name: string,
	mapping: Readonly<Record<string, T>>,
): T | undefined {
	const value = serviceCliString(options, name);
	if (value === undefined) return undefined;
	if (!Object.hasOwn(mapping, value))
		throw new ServiceCliInputError(`--${name} must be one of ${Object.keys(mapping).join(', ')}`);
	return mapping[value];
}

/** A choice whose accepted spellings are the values themselves, such as a schema enum. */
export function feishuEnum<T extends string>(
	options: ServiceCliOptions,
	name: string,
	values: readonly T[],
): T | undefined {
	return feishuChoice(options, name, Object.fromEntries(values.map((value) => [value, value])) as Record<string, T>);
}

export const feishuUserIdType = (options: ServiceCliOptions) =>
	feishuChoice(options, 'user-id-type', FEISHU_USER_ID_TYPES);
export const feishuMemberIdType = (options: ServiceCliOptions) =>
	feishuChoice(options, 'member-id-type', FEISHU_USER_ID_TYPES);
export const feishuMemberChangeIdType = (options: ServiceCliOptions) =>
	feishuChoice(options, 'member-id-type', FEISHU_MEMBER_ID_TYPES);
export const feishuDepartmentIdType = (options: ServiceCliOptions) =>
	feishuChoice(options, 'department-id-type', FEISHU_DEPARTMENT_ID_TYPES);

export function feishuPageInput(options: ServiceCliOptions, maxPageSize: number) {
	return {
		pageSize: feishuInteger(options, 'page-size', 1, maxPageSize),
		pageToken: serviceCliString(options, 'page-token'),
	};
}

/** `YYYY-MM-DDTHH:MM[:SS[.fraction]]` with `Z` or `±HH:MM`; a space may replace the `T`, as RFC 3339 allows. */
const DATE_TIME =
	/^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/u;

/**
 * A required RFC 3339 / ISO 8601 date-time with an explicit UTC offset, as Unix seconds (fractions dropped). A time
 * without an offset, or a bare date, is refused: it would depend on the time zone of whichever host runs the command.
 * The message names the option and the accepted form, never the value.
 */
export function feishuDateTime(options: ServiceCliOptions, name: string): number {
	const value = feishuRequired(options, name).trim();
	const invalid = () =>
		new ServiceCliInputError(
			`--${name} must be an RFC 3339 date-time with a UTC offset, such as 2026-11-20T09:00:00+08:00 or 2026-11-20T01:00:00Z`,
		);
	const match = DATE_TIME.exec(value);
	if (!match) throw invalid();
	const [year, month, day, hour, minute, second = 0] = match.slice(1, 7).map((part) => Number(part ?? 0));
	const [, , , , , , , zulu, sign, offsetHours, offsetMinutes] = match;
	const date = new Date(Date.UTC(year!, month! - 1, day!));
	if (
		year! < 1970 ||
		date.getUTCMonth() !== month! - 1 ||
		date.getUTCDate() !== day! ||
		hour! > 23 ||
		minute! > 59 ||
		second > 59 ||
		(!zulu && (Number(offsetHours) > 23 || Number(offsetMinutes) > 59))
	)
		throw invalid();
	const offset = zulu ? 0 : (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes)) * 60;
	const seconds = Date.UTC(year!, month! - 1, day!, hour!, minute!, second) / 1000 - offset;
	if (seconds < 0) throw invalid();
	return seconds;
}

/** Exactly one of the named options; returns which one and its value. */
export function feishuOneOf<const K extends string>(
	options: ServiceCliOptions,
	names: readonly [K, K, ...K[]],
): { name: K; value: string } {
	const present = names.flatMap((name) => {
		const value = serviceCliString(options, name);
		return value === undefined ? [] : [{ name, value }];
	});
	if (present.length !== 1) {
		const flags = names.map((name) => `--${name}`);
		throw new ServiceCliInputError(`Provide exactly one of ${flags.slice(0, -1).join(', ')} or ${flags.at(-1)}`);
	}
	return present[0]!;
}

export async function feishuReadText(
	context: ServiceCliInputContext,
	value: string,
	label: string,
	maxBytes = 64 * 1024,
): Promise<string> {
	const text = (await context.readText(value, { label, maxBytes })).trim();
	if (!text) throw new ServiceCliInputError(`${label} must not be empty`);
	return text;
}

export async function feishuReadJson(
	context: ServiceCliInputContext,
	value: string,
	name: string,
	maxBytes = MIB,
): Promise<unknown> {
	const text = await context.readText(value, { label: `Feishu ${name}`, maxBytes });
	try {
		return JSON.parse(text);
	} catch {
		throw new ServiceCliInputError(`--${name} must contain valid JSON`);
	}
}

/**
 * Read a local file through the host's binary port, enforcing a non-empty size up to `maxBytes`. A host
 * failure (a missing file, permissions) is reported with the base name only, never the absolute path;
 * the host's own input errors pass through.
 */
export async function feishuReadLocalFile(
	context: ServiceCliInputContext,
	source: string,
	flag: string,
	maxBytes: number,
): Promise<Uint8Array> {
	if (!context.readBytes) throw new ServiceCliInputError('Host does not support binary file input');
	let bytes: Uint8Array;
	try {
		bytes = await context.readBytes(source, { label: `Feishu ${flag}`, maxBytes });
	} catch (error) {
		throw localFileError(error, source, flag);
	}
	if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0)
		throw new ServiceCliInputError(`${flag} must not be empty`);
	if (bytes.byteLength > maxBytes) throw new ServiceCliInputError(`${flag} exceeds ${maxBytes / MIB} MiB`);
	return bytes;
}

/** A host failure names the base name only, never the absolute path; the host's own input errors pass through. */
function localFileError(error: unknown, source: string, flag: string): Error {
	if (error instanceof ServiceCliInputError || error instanceof CliUsageError) return error;
	const name = feishuBaseName(source);
	return new ServiceCliInputError(name ? `Cannot read ${flag} file "${name}"` : `Cannot read ${flag} from stdin`);
}

/**
 * Open a local `@file` through the host's ranged port: its size without reading any content, then slices of it.
 * Hosts without the port (a browser) refuse with a fixed message.
 */
export async function feishuOpenLocalFile(
	context: ServiceCliInputContext,
	source: string,
	flag: string,
): Promise<ServiceCliByteSource> {
	if (!context.openBytes) throw new ServiceCliInputError('Host does not support ranged file input');
	let file: ServiceCliByteSource;
	try {
		file = await context.openBytes(source, { label: `Feishu ${flag}` });
	} catch (error) {
		throw localFileError(error, source, flag);
	}
	if (!Number.isSafeInteger(file.size) || file.size < 0) {
		await file.close();
		throw new ServiceCliInputError(`Cannot read ${flag} file size`);
	}
	const guarded =
		<A extends unknown[], R>(run: (...args: A) => Promise<R>, signalOf: (...args: A) => AbortSignal | undefined) =>
		async (...args: A): Promise<R> => {
			try {
				return await run(...args);
			} catch (error) {
				signalOf(...args)?.throwIfAborted();
				throw localFileError(error, source, flag);
			}
		};
	return {
		size: file.size,
		...(file.version === undefined ? {} : { version: file.version }),
		read: guarded(
			(offset: number, length: number, options?: { signal?: AbortSignal }) => file.read(offset, length, options),
			(_offset, _length, options) => options?.signal,
		),
		stat: guarded(
			(options?: { signal?: AbortSignal }) => file.stat(options),
			(options) => options?.signal,
		),
		close: () => file.close(),
	};
}

/** `-` reads stdin, `@path` and a bare path read a file through the host's binary port. */
export function feishuFileSource(value: string): string {
	if (value === '-' || value.startsWith('@')) return value;
	return `@${value}`;
}

export function feishuBaseName(source: string): string | undefined {
	if (source === '-') return undefined;
	const name = source.replace(/^@/u, '').split(/[\\/]/u).pop()?.trim();
	return name || undefined;
}

/**
 * Raw text budget for a `--base64` argument: encoded length plus room for line wrapping
 * (e.g. 76-column MIME adds ~2.6%) and surrounding whitespace. The decoded byte length still
 * enforces the real upload limit.
 */
export function feishuBase64TextLimit(maxBytes: number): number {
	return Math.ceil(feishuBase64Length(maxBytes) * 1.03) + 64 * 1024;
}

/** Decode Base64 text strictly; whitespace (line wrapping) is ignored. */
export function feishuDecodeBase64Argument(text: string, maxBytes: number): Uint8Array {
	const value = text.replace(/\s+/gu, '');
	const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
	const byteLength = (value.length / 4) * 3 - padding;
	if (!value || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(value) || byteLength < 1)
		throw new ServiceCliInputError('--base64 must contain valid Base64');
	if (byteLength > maxBytes) throw new ServiceCliInputError(`Upload exceeds ${maxBytes / MIB} MiB`);
	try {
		return decodeFeishuBase64(value, byteLength);
	} catch {
		throw new ServiceCliInputError('--base64 must contain valid Base64');
	}
}

/**
 * Downloads either write `--out` or return Base64 in structured output. Checked before any request,
 * so a host without binary output, or an ambiguous request, fails without contacting the service.
 */
export function feishuDownloadTarget(context: ServiceCliInputContext): string | undefined {
	const out = serviceCliString(context.options, 'out');
	const structured = ['json', 'jsonl', 'yaml', 'yml'].includes(resolveCliOutputSelection(context.options).format);
	if (out !== undefined && !out.trim()) throw new ServiceCliInputError('--out requires a path');
	if (out === undefined ? !structured : structured)
		throw new ServiceCliInputError('Choose either --out <path> or --json for Base64 content');
	if (out !== undefined && !context.writeBytes)
		throw new ServiceCliInputError('Host does not support binary file output; use --json');
	return out;
}

export const feishuDownloadOptions = [
	{ name: 'out', description: 'Write the raw bytes to this path; cannot be combined with structured output' },
	{ name: 'max-bytes', description: `Maximum download size, at most ${FEISHU_MAX_RESOURCE_BYTES / MIB} MiB` },
] as const;
