import { FeishuOpenApiError, invalidResponse } from './errors';
import { type FeishuPage, type FeishuRecord, isRecord } from './types';

/** Shaping and checking of successful response data. */

/** Require an array of records at `key`; returns the data with that field narrowed. */
export function withRecords<K extends string>(data: FeishuRecord, key: K): FeishuRecord & { [P in K]: FeishuRecord[] } {
	const value = data[key];
	if (!Array.isArray(value) || !value.every(isRecord)) throw invalidResponse();
	return data as FeishuRecord & { [P in K]: FeishuRecord[] };
}

/** Require a record at `key`. */
export function withRecord<K extends string>(data: FeishuRecord, key: K): FeishuRecord & { [P in K]: FeishuRecord } {
	if (!isRecord(data[key])) throw invalidResponse();
	return data as FeishuRecord & { [P in K]: FeishuRecord };
}

/** Require a string at `key`. */
export function withString<K extends string>(data: FeishuRecord, key: K): FeishuRecord & { [P in K]: string } {
	if (typeof data[key] !== 'string') throw invalidResponse();
	return data as FeishuRecord & { [P in K]: string };
}

/** Keep the raw page and add the convenience fields; malformed pagination fields are rejected. */
export function page<T = FeishuRecord>(data: FeishuRecord): FeishuPage<T> {
	const { items } = data;
	if (items != null && !Array.isArray(items)) throw new FeishuOpenApiError('Feishu pagination response is invalid');
	return { ...data, items: (items ?? []) as T[], ...cursor(data) };
}

/**
 * A page whose list is at `key` (`items`, `calendar_list` …), kept under that name: every entry must be a record, and
 * an absent list is an empty one. Raw fields stay as returned; `hasMore` / `pageToken` are added as in {@link page}.
 */
export function recordPage<K extends string>(
	data: FeishuRecord,
	key: K,
): FeishuRecord & { [P in K]: FeishuRecord[] } & { hasMore: boolean; pageToken?: string } {
	const list = data[key] ?? [];
	if (!Array.isArray(list) || !list.every(isRecord)) throw invalidResponse();
	return { ...data, [key]: list, ...cursor(data) } as FeishuRecord & { [P in K]: FeishuRecord[] } & {
		hasMore: boolean;
		pageToken?: string;
	};
}

/**
 * The convenience cursor fields of a page; malformed `has_more` / `page_token` / `next_page_token` are rejected. A page
 * without `has_more` that still hands a cursor has more (some APIs omit the flag); an explicit `has_more: false` is
 * trusted, cursor or not.
 */
function cursor(data: FeishuRecord): { hasMore: boolean; pageToken?: string } {
	const { has_more, page_token, next_page_token } = data;
	const token = (value: unknown) => value !== undefined && (typeof value !== 'string' || value.length > 2048);
	if ((has_more !== undefined && typeof has_more !== 'boolean') || token(page_token) || token(next_page_token)) {
		throw new FeishuOpenApiError('Feishu pagination response is invalid');
	}
	const pageToken = (page_token as string | undefined) || (next_page_token as string | undefined) || undefined;
	const hasMore = has_more === undefined ? pageToken !== undefined : has_more;
	return { hasMore, ...(pageToken ? { pageToken } : {}) };
}
