import {
	type ServiceCliInputContext,
	type ServiceCliOptions,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuTaskTime } from '../spec-runtime';
import { feishuReadJson } from './input';
import { feishuRefToken } from './ref';

/**
 * CLI-layer option/argument parsers shared by JSON-generated Feishu CLI commands.
 * Kept under `cli/` so `spec-runtime.ts`, schemas, contracts and flows stay independent of CLI modules.
 */

/** A task or tasklist GUID, or an applink carrying it as `guid=`; a display number such as `t123` is not a GUID. */
export function feishuTaskGuid(value: string, label: string): string {
	const text = value.trim();
	if (/^https?:\/\//iu.test(text)) {
		let guid: string | null = null;
		try {
			guid = new URL(text).searchParams.get('guid');
		} catch {
			throw new ServiceCliInputError(`${label} link is invalid`);
		}
		if (!guid?.trim()) throw new ServiceCliInputError(`${label} link has no guid parameter`);
		return guid.trim();
	}
	if (/^t\d+$/u.test(text)) throw new ServiceCliInputError(`${label} must be a GUID, not a display number`);
	return text;
}

const cliTimeNote =
	'epoch seconds (10 digits) or milliseconds (13 digits), an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD for all day';

/** Check a CLI task time option before any file/stdin input is read; the contract converts it. */
export function feishuCliTaskTime(options: ServiceCliOptions, name: string): string | undefined {
	const value = serviceCliString(options, name);
	if (value !== undefined && feishuTaskTime(value) === undefined)
		throw new ServiceCliInputError(`--${name} must be ${cliTimeNote}`);
	return value;
}

/** Check a CLI `--<name> true|false` option. */
export function feishuCliBoolChoice(options: ServiceCliOptions, name: string): boolean | undefined {
	const value = serviceCliString(options, name);
	if (value === undefined) return undefined;
	if (value !== 'true' && value !== 'false') throw new ServiceCliInputError(`--${name} must be one of true, false`);
	return value === 'true';
}

/** Parse a repeatable enum option with deduplication and optional custom invalid error message. */
export function feishuCliEnumArray<T extends string>(
	options: ServiceCliOptions,
	name: string,
	values: readonly T[],
	invalidMessage?: string,
): T[] | undefined {
	const raw = serviceCliStrings(options, name);
	if (!raw?.length) return undefined;
	const unique = [...new Set(raw)];
	const allowed = new Set<string>(values);
	for (const entry of unique) {
		if (!allowed.has(entry)) {
			throw new ServiceCliInputError(invalidMessage ?? `--${name} must be one of ${values.join(', ')}`);
		}
	}
	return unique as T[];
}

/** `--before 30m|2h|1d` or plain minutes: the reminder offset before the due time, in minutes. */
export function feishuReminderMinutes(options: ServiceCliOptions, name = 'before'): number {
	const value = serviceCliString(options, name)?.trim();
	const match = value ? /^(\d{1,6})([mhd]?)$/u.exec(value) : null;
	if (!match) throw new ServiceCliInputError(`--${name} must be minutes, or a number with m, h or d (30m, 2h, 1d)`);
	return Number(match[1]) * ({ '': 1, m: 1, h: 60, d: 1440 } as const)[match[2] as '' | 'm' | 'h' | 'd'];
}

/** A Base (bitable) app token or `/base/<token>` link. */
export function feishuCliBaseRef(
	context: Pick<ServiceCliInputContext, 'serviceConfig'>,
	value: string,
	label: string,
): string {
	return feishuRefToken(context, value, label, ['bitable']).token;
}

/** A Sheets spreadsheet token or `/sheets/<token>` link. */
export function feishuCliSheetRef(
	context: Pick<ServiceCliInputContext, 'serviceConfig'>,
	value: string,
	label: string,
): string {
	return feishuRefToken(context, value, label, ['sheet']).token;
}

/** An optional Drive folder token or `/drive/folder/<token>` link option. */
export function feishuCliFolderRef(
	context: Pick<ServiceCliInputContext, 'options' | 'serviceConfig'>,
	name: string,
): string | undefined {
	const value = serviceCliString(context.options, name);
	if (value === undefined) return undefined;
	if (!value.trim()) throw new ServiceCliInputError(`--${name} requires a folder token or link`);
	return feishuRefToken(context, value, `--${name}`, ['folder']).token;
}

/** Read a JSON object from inline JSON, `@file`, or `-` for stdin; rejects arrays and primitives. */
export async function feishuCliJsonObject(
	context: ServiceCliInputContext,
	raw: string,
	name: string,
	maxBytes = 1024 * 1024,
): Promise<Record<string, unknown>> {
	const parsed = await feishuReadJson(context, raw, name, maxBytes);
	if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
		throw new ServiceCliInputError(`--${name} must be a JSON object`);
	}
	return parsed as Record<string, unknown>;
}

/** Read a JSON array from inline JSON, `@file`, or `-` for stdin. */
export async function feishuCliJsonArray(
	context: ServiceCliInputContext,
	raw: string,
	name: string,
	maxBytes = 1024 * 1024,
): Promise<unknown[]> {
	const parsed = await feishuReadJson(context, raw, name, maxBytes);
	if (!Array.isArray(parsed)) {
		throw new ServiceCliInputError(`--${name} must be a JSON array`);
	}
	return parsed;
}
