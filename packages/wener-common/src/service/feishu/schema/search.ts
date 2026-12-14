import { FEISHU_SEARCH_PAGE_TOKEN_MAX } from '@wener/client/feishu/server';
import { z } from 'zod';
import { cloudToken, id, pageSize } from './common';
import { FeishuWikiSpaceIdSchema } from './wiki';

/**
 * Document search (Search v2 `doc_wiki/search`), after lark-cli `drive +search` / `docs +search`: documents and wiki
 * nodes by keyword and filters. Results keep Feishu's fields as returned (`res_units[]` with `title_highlighted`,
 * `summary_highlighted`, `entity_type` and `result_meta`; times in Unix seconds); `total` is approximate.
 */

/** The document types a search can be limited to (sent upper-case). */
export const FeishuDocSearchTypeSchema = z.enum([
	'doc',
	'docx',
	'sheet',
	'bitable',
	'mindnote',
	'file',
	'wiki',
	'folder',
	'catalog',
	'slides',
	'shortcut',
]);
/** The sorts Feishu supports, as lark-cli exposes them. */
export const FeishuDocSearchSortSchema = z.enum(['default', 'edit_time', 'edit_time_asc', 'open_time', 'create_time']);

const EPOCH = /^\d{1,13}$/u;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
const DATE_TIME =
	/^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/u;

/**
 * A search time bound as Unix seconds: epoch seconds or milliseconds (below 1e11 is seconds), an RFC 3339 date-time
 * with a UTC offset, or a date `YYYY-MM-DD` covering its whole UTC day (its first second as `from`, its last as `to`).
 * `undefined` when invalid.
 */
export function feishuSearchTime(value: string | number, side: 'from' | 'to' = 'from'): number | undefined {
	const epoch = (n: number) =>
		Number.isSafeInteger(n) && n > 0 && n < 1e13 ? (n < 1e11 ? n : Math.floor(n / 1000)) : undefined;
	if (typeof value === 'number') return epoch(value);
	const text = value.trim();
	if (EPOCH.test(text)) return epoch(Number(text));
	const date = DATE.exec(text);
	const match = date ?? DATE_TIME.exec(text);
	if (!match) return undefined;
	const [year, month, day, hour = 0, minute = 0, second = 0] = match.slice(1, 7).map((part) => Number(part ?? 0));
	const at = new Date(Date.UTC(year!, month! - 1, day!));
	if (
		year! < 1970 ||
		at.getUTCMonth() !== month! - 1 ||
		at.getUTCDate() !== day! ||
		hour > 23 ||
		minute > 59 ||
		second > 59
	)
		return undefined;
	if (date) return Date.UTC(year!, month! - 1, day!) / 1000 + (side === 'to' ? 86_399 : 0);
	const [, , , , , , , zulu, sign, offsetHours, offsetMinutes] = match;
	if (!zulu && (Number(offsetHours) > 23 || Number(offsetMinutes) > 59)) return undefined;
	const offset = zulu ? 0 : (sign === '-' ? -1 : 1) * (Number(offsetHours) * 3600 + Number(offsetMinutes) * 60);
	const seconds = Date.UTC(year!, month! - 1, day!, hour, minute, second) / 1000 - offset;
	return seconds >= 0 ? seconds : undefined;
}

const timeMessage =
	'must be epoch seconds or milliseconds, an RFC 3339 date-time with a UTC offset (2026-12-01T18:00:00+08:00) or a date (2026-12-01)';
const bound = z
	.union([z.number().int(), z.string().trim().min(1).max(64)])
	.refine((value) => feishuSearchTime(value) !== undefined, timeMessage)
	.meta({ type: ['number', 'string'] });
/** A time window; either end may be open, a date covers its whole UTC day. */
export const FeishuDocSearchRangeSchema = z
	.strictObject({ from: bound.optional(), to: bound.optional() })
	.refine((value) => value.from !== undefined || value.to !== undefined, 'Give from, to or both');

/** People (by open_id) and chats a filter names: at most 20 each, as Feishu caps them. */
const openIds = z
	.array(id.regex(/^ou_[A-Za-z0-9_-]+$/u, 'Must be an open_id (ou_…)'))
	.min(1)
	.max(20);
const chatIds = z
	.array(id.regex(/^oc_[A-Za-z0-9_-]+$/u, 'Must be a chat ID (oc_…)'))
	.min(1)
	.max(20);

export const FeishuSearchDocsInputSchema = z
	.strictObject({
		/** Keywords (Feishu's query syntax: `intitle:`, quotes, `OR`, `-`), at most 30 characters; empty browses by filter. */
		query: z
			.string()
			.trim()
			.refine((value) => [...value].length <= 30, 'Query takes at most 30 characters')
			.default(''),
		/** Owners (`creator_ids`, matched as the documents' owners), by open_id. */
		ownerIds: openIds.optional(),
		/** The people who created the documents (`original_creator_ids`), by open_id. */
		creatorIds: openIds.optional(),
		/** People who shared the documents, by open_id. */
		sharerIds: openIds.optional(),
		/** Chats the documents were shared in. */
		chatIds: chatIds.optional(),
		types: z.array(FeishuDocSearchTypeSchema).min(1).max(11).optional(),
		/** Documents in these folders only; wiki nodes are then not searched. */
		folderTokens: z.array(cloudToken).min(1).max(50).optional(),
		/** Wiki nodes in these spaces only; documents are then not searched. */
		spaceIds: z.array(FeishuWikiSpaceIdSchema).min(1).max(50).optional(),
		/** When the documents were created. */
		created: FeishuDocSearchRangeSchema.optional(),
		/** When the caller opened them (Feishu caps the window at about three months). */
		opened: FeishuDocSearchRangeSchema.optional(),
		/** When the caller edited them; Feishu keeps whole hours, so the bounds are rounded out to hours. */
		edited: FeishuDocSearchRangeSchema.optional(),
		/** When the caller commented on them; rounded out to whole hours like `edited`. */
		commented: FeishuDocSearchRangeSchema.optional(),
		onlyTitle: z.boolean().optional(),
		/** Search comments only. */
		onlyComment: z.boolean().optional(),
		sort: FeishuDocSearchSortSchema.optional(),
		pageSize: pageSize(20),
		pageToken: z.string().min(1).max(FEISHU_SEARCH_PAGE_TOKEN_MAX).optional(),
	})
	.refine((value) => !(value.folderTokens && value.spaceIds), {
		message: 'folderTokens (documents) and spaceIds (wiki) cannot be combined',
		path: ['spaceIds'],
	});

const token = z.string().max(FEISHU_SEARCH_PAGE_TOKEN_MAX).optional();
export const FeishuSearchDocsOutputSchema = z.looseObject({
	res_units: z.array(z.looseObject({})),
	total: z.union([z.number(), z.string()]).optional(),
	has_more: z.boolean().optional(),
	page_token: token,
	hasMore: z.boolean(),
	pageToken: token,
});
