import { z } from 'zod';
import { FEISHU_SHEETS_MAX_COLUMNS, FEISHU_SHEETS_MAX_ROWS, feishuParseSheetRange } from './sheets-values';
import {
	cloudToken,
	email,
	FEISHU_EPOCH_MAX,
	FEISHU_EPOCH_MIN,
	FeishuUserIdTypeSchema,
	feishuEpochMs,
	feishuIsDigits,
	fileName,
	id,
	unixSeconds,
} from './schema/common';

/**
 * Browser-safe, CLI-independent runtime helpers shared by JSON-generated Feishu schemas and handlers.
 * Specs reference entries here by name; the generator validates every name against the exported registries
 * and emits typed imports, keeping business helpers in TypeScript rather than inventing a JSON DSL.
 */

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/u;
/** `YYYY-MM-DDTHH:MM[:SS[.fraction]]` with `Z` or `±HH:MM`. */
const DATE_TIME =
	/^(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(?:([Zz])|([+-])(\d{2}):(\d{2}))$/u;
/** The last second of a UTC day, added to a date-only upper bound. */
const DAY_END_MS = 24 * 60 * 60 * 1000 - 1000;

function validDate(year: number, month: number, day: number) {
	const date = new Date(Date.UTC(year, month - 1, day));
	return year >= 1970 && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** A GUID path segment: no whitespace, separators or escapes. */
export function feishuGuidSchema(label: string) {
	return z
		.string()
		.trim()
		.min(1)
		.max(128)
		.regex(/^[^\s/\\?#%]+$/u, `${label} must not contain whitespace, separators or escapes`);
}

export const FeishuTaskGuidSchema = feishuGuidSchema('Task GUID');
export const FeishuTasklistGuidSchema = feishuGuidSchema('Tasklist GUID');
export const FeishuSectionGuidSchema = feishuGuidSchema('Section GUID');

/**
 * A task time as accepted: epoch seconds (10 digits) or milliseconds (13 digits) up to 2100 (other runs of
 * digits such as `20261201` are refused, see {@link feishuEpochMs}), an RFC 3339 date-time with a UTC offset, or a date
 * `YYYY-MM-DD` for an all-day time. Returns the Task API form (milliseconds as a string), or `undefined` when invalid.
 */
export function feishuTaskTime(value: string | number): { timestamp: string; is_all_day: boolean } | undefined {
	if (feishuIsDigits(value)) {
		const ms = feishuEpochMs(value);
		return ms === undefined ? undefined : { timestamp: String(ms), is_all_day: false };
	}
	const text = (value as string).trim();
	const date = DATE.exec(text);
	if (date) {
		const [year, month, day] = date.slice(1, 4).map(Number) as [number, number, number];
		// Feishu keeps only the date part of an all-day timestamp; UTC midnight names the date the same everywhere.
		return validDate(year, month, day)
			? { timestamp: String(Date.UTC(year, month - 1, day)), is_all_day: true }
			: undefined;
	}
	const match = DATE_TIME.exec(text);
	if (!match) return undefined;
	const [year, month, day, hour, minute, second = 0] = match.slice(1, 7).map((part) => Number(part ?? 0)) as number[];
	const [, , , , , , , zulu, sign, offsetHours, offsetMinutes] = match;
	if (
		!validDate(year!, month!, day!) ||
		hour! > 23 ||
		minute! > 59 ||
		second > 59 ||
		(!zulu && (Number(offsetHours) > 23 || Number(offsetMinutes) > 59))
	)
		return undefined;
	const offset = zulu ? 0 : (sign === '-' ? -1 : 1) * (Number(offsetHours) * 60 + Number(offsetMinutes)) * 60_000;
	const ms = Date.UTC(year!, month! - 1, day!, hour!, minute!, second) - offset;
	return ms >= 0 ? { timestamp: String(ms), is_all_day: false } : undefined;
}

const taskTimeMessage =
	'must be epoch seconds (10 digits) or milliseconds (13 digits) up to 2100, an RFC 3339 date-time with a UTC offset (2026-12-01T18:00:00+08:00) or a date (2026-12-01)';

/** A due or start time; see {@link feishuTaskTime}. */
export const FeishuTaskTimeSchema = z
	.union([z.number().int(), z.string().trim().min(1).max(64)])
	.refine((value) => feishuTaskTime(value) !== undefined, taskTimeMessage)
	// The shared exporter marks optional fields nullable, which needs an explicit type next to the union.
	.meta({ type: ['number', 'string'] });

/**
 * RFC 3339 in UTC without fractions, as the search filters take their bounds. An `end` bound given as a date
 * (`YYYY-MM-DD`) is the last second of that UTC day, so the day itself is included.
 */
export function feishuTaskRfc3339(value: string | number, bound: 'start' | 'end' = 'start'): string {
	const time = feishuTaskTime(value)!;
	const ms = Number(time.timestamp) + (bound === 'end' && time.is_all_day ? DAY_END_MS : 0);
	return new Date(ms).toISOString().replace(/\.\d{3}Z$/u, 'Z');
}

export const FeishuEpochSecondsSchema = z
	.union([z.number().int(), z.string().trim().min(1).max(32)])
	.refine((value) => {
		const ms = feishuEpochMs(value);
		if (ms === undefined) return false;
		const sec = Math.floor(ms / 1000);
		return sec >= FEISHU_EPOCH_MIN && sec <= FEISHU_EPOCH_MAX;
	}, 'must be epoch seconds (10 digits) or milliseconds (13 digits) up to 2100')
	.meta({ type: ['number', 'string'] });

export const FeishuEpochMsSchema = z
	.union([z.number().int(), z.string().trim().min(1).max(32)])
	.refine(
		(value) => feishuEpochMs(value) !== undefined,
		'must be epoch seconds (10 digits) or milliseconds (13 digits) up to 2100',
	)
	.meta({ type: ['number', 'string'] });

export const FeishuClientTokenSchema = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.regex(/^[\w.:-]+$/u, 'Client token may contain letters, digits, _, ., : and - only');

export const FeishuTaskMemberIdsSchema = z.array(id).min(1).max(50);

/** A positive integer ID as Feishu OKR/approval/VC APIs use in path or query parameters. */
export const FeishuPositiveIntIdSchema = z
	.string()
	.trim()
	.regex(/^[1-9]\d{0,24}$/u, 'ID must be a positive integer');

/** A generic path segment identifier (code, token or ID) with no whitespace, separators, escapes or dot segments. */
export const FeishuPathIdSchema = feishuGuidSchema('ID').refine(
	(value) => value !== '.' && value !== '..',
	'ID must not be a dot path segment',
);

/** A finite decimal number encoded as a string (converted to a JSON number in request bodies). */
export const FeishuDecimalStringSchema = z
	.string()
	.trim()
	.max(32)
	.regex(/^-?\d+(?:\.\d+)?$/u, 'must be a finite decimal number')
	.refine((value) => Number.isFinite(Number(value)), 'must be a finite decimal number');

/** An 8-digit calendar date `yyyyMMdd` (1970-01-01..2100-12-31), converted to an integer in request bodies. */
export const FeishuYyyyMmDdSchema = z
	.string()
	.trim()
	.regex(/^\d{8}$/u, 'must be a date in yyyyMMdd format')
	.refine((value) => {
		const year = Number(value.slice(0, 4));
		const month = Number(value.slice(4, 6));
		const day = Number(value.slice(6, 8));
		return year <= 2100 && validDate(year, month, day);
	}, 'must be a valid calendar date in yyyyMMdd format');

/** A non-empty JSON string whose parsed value is a JSON array. */
export const FeishuJsonArrayStringSchema = z
	.string()
	.trim()
	.min(2)
	.refine((value) => {
		try {
			return Array.isArray(JSON.parse(value));
		} catch {
			return false;
		}
	}, 'must be a valid JSON array');

/** A non-empty JSON string whose parsed value is a JSON object. */
export const FeishuJsonObjectStringSchema = z
	.string()
	.trim()
	.min(2)
	.refine((value) => {
		try {
			const parsed = JSON.parse(value);
			return parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
		} catch {
			return false;
		}
	}, 'must be a valid JSON object');

/** A Base (bitable v1) field definition for table creation (`field_name` and numeric `type`, plus optional properties). */
export const FeishuBaseTableFieldDefSchema = z.looseObject({
	field_name: z.string().min(1).max(1000),
	type: z.number().int().min(1).max(10_000),
});
export const FeishuBaseTableFieldsSchema = z.array(FeishuBaseTableFieldDefSchema).min(1).max(300);

/** Batch create records input for Base (bitable v1): 1..500 records, each with a `fields` object. */
export const FeishuBaseBatchCreateRecordsSchema = z
	.array(z.strictObject({ fields: z.record(z.string(), z.unknown()) }))
	.min(1)
	.max(500);

/** Batch update records input for Base (bitable v1): 1..500 records, each with `record_id` and `fields`. */
export const FeishuBaseBatchUpdateRecordsSchema = z
	.array(z.strictObject({ record_id: cloudToken, fields: z.record(z.string(), z.unknown()) }))
	.min(1)
	.max(500);

/** A Sheets v2 cell range (`SHEET_ID!A1` or `SHEET_ID!A1:C3` with end >= start). */
export const FeishuSheetCellRangeSchema = z
	.string()
	.trim()
	.min(1)
	.max(1024)
	.refine(
		(value) => feishuParseSheetRange(value) !== undefined,
		'Range must be SHEET_ID!A1 or SHEET_ID!A1:C3 with the end after the start',
	);

/** A bounded Sheets v2 clear range (`SHEET_ID!A1` or `SHEET_ID!A1:C3`, at most 5000 rows and 100 columns). */
export const FeishuSheetClearRangeSchema = z
	.string()
	.trim()
	.min(1)
	.max(1024)
	.refine((value) => {
		const parsed = feishuParseSheetRange(value);
		if (!parsed) return false;
		const rows = (parsed.end?.row ?? parsed.row) - parsed.row + 1;
		const cols = (parsed.end?.column ?? parsed.column) - parsed.column + 1;
		return rows <= FEISHU_SHEETS_MAX_ROWS && cols <= FEISHU_SHEETS_MAX_COLUMNS;
	}, `Range must be SHEET_ID!A1 or SHEET_ID!A1:C3 within ${FEISHU_SHEETS_MAX_ROWS} rows and ${FEISHU_SHEETS_MAX_COLUMNS} columns`);
/** Mail mailbox identifier: `"me"` (user identity only) or an email address, defaulting to `"me"`. */
export const FeishuMailMailboxIdSchema = z
	.string()
	.trim()
	.min(1)
	.max(256)
	.refine(
		(value) => value === 'me' || /^[^\s@/\\?#%]+@[^\s@/\\?#%]+$/u.test(value),
		'Mailbox must be "me" or a valid email address',
	)
	.default('me');

export const FeishuMailEntityIdSchema = feishuGuidSchema('Mail ID');
export const FeishuMailFolderIdSchema = feishuGuidSchema('Folder ID');
export const FeishuMailLabelIdSchema = feishuGuidSchema('Label ID');
export const FeishuMailMessageIdsSchema = z.array(FeishuMailEntityIdSchema).min(1).max(20);
export const FeishuMailThreadIdsSchema = z.array(FeishuMailEntityIdSchema).min(1).max(20);
export const FeishuMailAttachmentIdsSchema = z.array(FeishuMailEntityIdSchema).min(1).max(20);
export const FeishuMailLabelIdsSchema = z.array(FeishuMailLabelIdSchema).min(1).max(50);
export const FeishuMailFolderTargetSchema = FeishuMailFolderIdSchema.refine(
	(value) => value.toUpperCase() !== 'TRASH',
	'Use trash instead of moving messages to TRASH',
);
/** Base64url-encoded RFC 2822 EML payload for draft create/update (bounded to prevent OOM). */
export const FeishuMailRawEmlSchema = z
	.string()
	.trim()
	.min(4)
	.max(50_000_000)
	.regex(/^[A-Za-z0-9_-]+={0,2}$/u, 'Raw EML must be base64url encoded');

/** Loose numeric/string output scalar for timestamps and counts returned by Feishu. */
export const FeishuLooseScalarSchema = z.union([z.number(), z.string()]).meta({ type: ['number', 'string'] });

export const FEISHU_TASK_CLEARABLE = ['due', 'start', 'description'] as const;

/** Named Zod input schema fragments available to JSON specs via `{ "ref": "<name>" }`. */
export const feishuSpecSchemas = {
	id,
	pathId: FeishuPathIdSchema,
	positiveIntId: FeishuPositiveIntIdSchema,
	cloudToken,
	email,
	fileName,
	userIdType: FeishuUserIdTypeSchema,
	pageToken: z.string().min(1).max(2048),
	unixSeconds,
	epochSeconds: FeishuEpochSecondsSchema,
	epochMs: FeishuEpochMsSchema,
	decimalString: FeishuDecimalStringSchema,
	yyyymmdd: FeishuYyyyMmDdSchema,
	jsonObject: z.record(z.string(), z.unknown()),
	jsonArrayString: FeishuJsonArrayStringSchema,
	jsonObjectString: FeishuJsonObjectStringSchema,
	taskGuid: FeishuTaskGuidSchema,
	tasklistGuid: FeishuTasklistGuidSchema,
	sectionGuid: FeishuSectionGuidSchema,
	taskTime: FeishuTaskTimeSchema,
	taskMemberIds: FeishuTaskMemberIdsSchema,
	clientToken: FeishuClientTokenSchema,
	baseTableFields: FeishuBaseTableFieldsSchema,
	baseBatchCreateRecords: FeishuBaseBatchCreateRecordsSchema,
	baseBatchUpdateRecords: FeishuBaseBatchUpdateRecordsSchema,
	sheetCellRange: FeishuSheetCellRangeSchema,
	sheetClearRange: FeishuSheetClearRangeSchema,
	mailMailboxId: FeishuMailMailboxIdSchema,
	mailEntityId: FeishuMailEntityIdSchema,
	mailFolderId: FeishuMailFolderIdSchema,
	mailLabelId: FeishuMailLabelIdSchema,
	mailMessageIds: FeishuMailMessageIdsSchema,
	mailThreadIds: FeishuMailThreadIdsSchema,
	mailAttachmentIds: FeishuMailAttachmentIdsSchema,
	mailLabelIds: FeishuMailLabelIdsSchema,
	mailFolderTarget: FeishuMailFolderTargetSchema,
	mailRawEml: FeishuMailRawEmlSchema,
} as const;

export type FeishuSpecSchemaRef = keyof typeof feishuSpecSchemas;
export const FEISHU_SPEC_SCHEMA_REFS = Object.keys(feishuSpecSchemas) as readonly FeishuSpecSchemaRef[];

const MAIL_SYSTEM_LABELS: Record<string, string> = {
	unread: 'UNREAD',
	important: 'IMPORTANT',
	other: 'OTHER',
	flagged: 'FLAGGED',
};

const MAIL_SYSTEM_FOLDERS: Record<string, string> = {
	inbox: 'INBOX',
	sent: 'SENT',
	spam: 'SPAM',
	archive: 'ARCHIVE',
	archived: 'ARCHIVE',
};

function normalizeMailLabel(value: string): string {
	return MAIL_SYSTEM_LABELS[value.toLowerCase()] ?? value;
}

function normalizeMailFolder(value: string): string {
	return MAIL_SYSTEM_FOLDERS[value.toLowerCase()] ?? value;
}

/** Named cross-field schema checks available to JSON specs. */
export const feishuSpecSchemaChecks = {
	/** Feishu takes at most 50 members per request, after removing duplicates. */
	taskMemberLimit(value: { assignees?: readonly string[]; followers?: readonly string[] }): boolean {
		return (
			new Set([...(value.assignees ?? []).map((v) => `a:${v}`), ...(value.followers ?? []).map((v) => `f:${v}`)])
				.size <= 50
		);
	},
	/** 0-based half-open `[startIndex, endIndex)` spanning 1..5000 rows or columns (insert / move dimension). */
	sheetHalfOpenDimensionRange(value: { startIndex: number; endIndex: number }): boolean {
		return value.endIndex > value.startIndex && value.endIndex - value.startIndex <= FEISHU_SHEETS_MAX_ROWS;
	},
	/** 1-based inclusive `[startIndex, endIndex]` spanning 1..5000 rows or columns (update / delete dimension). */
	sheetInclusiveDimensionRange(value: { startIndex: number; endIndex: number }): boolean {
		return value.endIndex >= value.startIndex && value.endIndex - value.startIndex + 1 <= FEISHU_SHEETS_MAX_ROWS;
	},
	/** Ensure a Sheets range prefix (`<sheetId>!…`) matches the path `sheetId`. */
	sheetRangeMatchesSheetId(value: { sheetId: string; range: string }): boolean {
		const parsed = feishuParseSheetRange(value.range);
		return parsed !== undefined && parsed.sheet === value.sheetId;
	},
	/** Ensure a Sheets v3 `move_dimension` destination does not fall inside or at the boundary of `[startIndex, endIndex]`. */
	sheetMoveDestinationOutsideSource(value: {
		startIndex: number;
		endIndex: number;
		destinationIndex: number;
	}): boolean {
		return value.destinationIndex < value.startIndex || value.destinationIndex > value.endIndex;
	},
	mailModifyHasChange(value: {
		addLabelIds?: readonly string[];
		removeLabelIds?: readonly string[];
		addFolder?: string;
		markRead?: boolean;
		markUnread?: boolean;
	}): boolean {
		if (value.markRead && value.markUnread) return false;
		const add = new Set([
			...(value.addLabelIds ?? []).map(normalizeMailLabel),
			...(value.markUnread ? ['UNREAD'] : []),
		]);
		const remove = new Set([
			...(value.removeLabelIds ?? []).map(normalizeMailLabel),
			...(value.markRead ? ['UNREAD'] : []),
		]);
		if (add.size === 0 && remove.size === 0 && value.addFolder === undefined) return false;
		for (const label of add) {
			if (remove.has(label)) return false;
		}
		return true;
	},
	mailSearchHasCriteria(value: {
		query?: string;
		from?: readonly string[];
		to?: readonly string[];
		cc?: readonly string[];
		bcc?: readonly string[];
		subject?: string;
		folder?: readonly string[];
		label?: readonly string[];
		hasAttachment?: boolean;
		isUnread?: boolean;
		startTime?: string | number;
		endTime?: string | number;
	}): boolean {
		const hasAny =
			Boolean(value.query?.trim()) ||
			Boolean(value.from?.length) ||
			Boolean(value.to?.length) ||
			Boolean(value.cc?.length) ||
			Boolean(value.bcc?.length) ||
			Boolean(value.subject?.trim()) ||
			Boolean(value.folder?.length) ||
			Boolean(value.label?.length) ||
			value.hasAttachment !== undefined ||
			value.isUnread !== undefined ||
			value.startTime !== undefined ||
			value.endTime !== undefined;
		if (!hasAny) return false;
		if (value.startTime !== undefined && value.endTime !== undefined) {
			const start = feishuTaskTime(value.startTime);
			const end = feishuTaskTime(value.endTime);
			if (!start || !end || Number(start.timestamp) > Number(end.timestamp)) return false;
		}
		return true;
	},
} as const;

export const FEISHU_SPEC_SCHEMA_CHECK_MESSAGES: Record<keyof typeof feishuSpecSchemaChecks, string> = {
	taskMemberLimit: 'At most 50 members per request',
	sheetHalfOpenDimensionRange: `endIndex must be greater than startIndex and span at most ${FEISHU_SHEETS_MAX_ROWS} rows or columns`,
	sheetInclusiveDimensionRange: `endIndex must be at least startIndex and span at most ${FEISHU_SHEETS_MAX_ROWS} rows or columns`,
	sheetRangeMatchesSheetId: 'range sheet prefix must match sheetId',
	sheetMoveDestinationOutsideSource: 'destinationIndex must fall outside the source range [startIndex, endIndex]',
	mailModifyHasChange:
		'Provide at least one label or folder change, without conflicting --read/--unread or overlapping add/remove labels',
	mailSearchHasCriteria: 'Provide a search query or at least one valid filter (with startTime <= endTime)',
};

/** Named value and multi-field body transforms available to JSON specs. */
const memberType = (memberId: string) => (memberId.startsWith('cli_') ? 'app' : 'user');
const buildMembers = (role: string, ids: readonly string[] = []) =>
	ids.map((memberId) => ({ id: memberId, role, type: memberType(memberId) }));

export const feishuSpecTransforms = {
	epochSeconds(value: string | number): string {
		const ms = feishuEpochMs(value);
		if (ms === undefined) throw new RangeError('Invalid epoch timestamp');
		return String(Math.floor(ms / 1000));
	},
	epochMs(value: string | number): string {
		const ms = feishuEpochMs(value);
		if (ms === undefined) throw new RangeError('Invalid epoch timestamp');
		return String(ms);
	},
	taskTime(value: string | number): { timestamp: string; is_all_day: boolean } {
		return feishuTaskTime(value)!;
	},
	dateLowerBound(value: string | number): string {
		return feishuTaskRfc3339(value, 'start');
	},
	dateUpperBound(value: string | number): string {
		return feishuTaskRfc3339(value, 'end');
	},
	taskMembers(input: { assignees?: readonly string[]; followers?: readonly string[] }) {
		return [...buildMembers('assignee', input.assignees), ...buildMembers('follower', input.followers)];
	},
	tasklistMembers(input: { editors?: readonly string[]; viewers?: readonly string[] }) {
		return [...buildMembers('editor', input.editors), ...buildMembers('viewer', input.viewers)];
	},
	singleTasklist(input: { tasklistGuid?: string; sectionGuid?: string }) {
		if (!input.tasklistGuid) return undefined;
		return [
			{
				tasklist_guid: input.tasklistGuid,
				...(input.sectionGuid ? { section_guid: input.sectionGuid } : {}),
			},
		];
	},
	reminderMinutes(minutes: number) {
		return [{ relative_fire_minute: minutes }];
	},
	taskTimeRange(input: { from?: string | number; to?: string | number }) {
		if (input.from === undefined && input.to === undefined) return undefined;
		return {
			...(input.from === undefined ? {} : { start_time: feishuTaskRfc3339(input.from, 'start') }),
			...(input.to === undefined ? {} : { end_time: feishuTaskRfc3339(input.to, 'end') }),
		};
	},
	parseNumber(value: string): number {
		return Number(value);
	},
	parseInteger(value: string): number {
		return Number.parseInt(value, 10);
	},
	parseJson(value: string): unknown {
		return JSON.parse(value);
	},
	/** Accept either plain text or a JSON ContentBlock object for OKR v2 content/notes. */
	okrContentBlock(value: string): Record<string, unknown> {
		const trimmed = value.trim();
		if (trimmed.startsWith('{')) {
			try {
				const parsed = JSON.parse(trimmed);
				if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
					return parsed as Record<string, unknown>;
				}
			} catch {
				// Fall back to plain text when the string is not valid JSON.
			}
		}
		return {
			blocks: [{ type: 'paragraph', paragraph: { elements: [{ type: 'text_run', text_run: { content: value } }] } }],
		};
	},
	/** Accept either plain text or a JSON ContentBlockV1 object for OKR v1 progress records. */
	okrProgressV1Content(value: string): Record<string, unknown> {
		const trimmed = value.trim();
		if (trimmed.startsWith('{')) {
			try {
				const parsed = JSON.parse(trimmed);
				if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
					return parsed as Record<string, unknown>;
				}
			} catch {
				// Fall back to plain text when the string is not valid JSON.
			}
		}
		return {
			blocks: [{ type: 'paragraph', paragraph: { elements: [{ type: 'textRun', textRun: { content: value } }] } }],
		};
	},
	okrTargetTypeCode(value: string): number {
		return value === 'objective' ? 2 : 3;
	},
	okrProgressRate(input: { progressPercent?: string; progressStatus?: string }) {
		if (input.progressPercent === undefined) return undefined;
		const statusMap: Record<string, number> = { normal: 0, overdue: 1, done: 2 };
		return {
			percent: Number(input.progressPercent),
			...(input.progressStatus === undefined ? {} : { status: statusMap[input.progressStatus] }),
		};
	},
	whiteboardSyntaxType(value: string): number {
		return ({ plantuml: 1, mermaid: 2, svg: 3 } as const)[value as 'plantuml' | 'mermaid' | 'svg'] ?? 1;
	},
	sheetCopyRequest(input: { sheetId: string; title?: string }) {
		return [
			{
				copySheet: {
					source: { sheetId: input.sheetId },
					destination: input.title === undefined ? {} : { title: input.title },
				},
			},
		];
	},
	sheetUpdateRequest(input: {
		sheetId: string;
		title?: string;
		index?: number;
		hidden?: boolean;
		frozenRowCount?: number;
		frozenColCount?: number;
	}) {
		return [
			{
				updateSheet: {
					properties: {
						sheetId: input.sheetId,
						...(input.title === undefined ? {} : { title: input.title }),
						...(input.index === undefined ? {} : { index: input.index }),
						...(input.hidden === undefined ? {} : { hidden: input.hidden }),
						...(input.frozenRowCount === undefined ? {} : { frozenRowCount: input.frozenRowCount }),
						...(input.frozenColCount === undefined ? {} : { frozenColCount: input.frozenColCount }),
					},
				},
			},
		];
	},
	sheetDeleteRequest(sheetId: string) {
		return [{ deleteSheet: { sheetId } }];
	},
	sheetDimensionProperties(input: { hidden?: boolean; fixedSize?: number }) {
		return {
			...(input.hidden === undefined ? {} : { visible: !input.hidden }),
			...(input.fixedSize === undefined ? {} : { fixedSize: input.fixedSize }),
		};
	},
	sheetClearValueRange(range: string) {
		const parsed = feishuParseSheetRange(range);
		if (!parsed) throw new RangeError('Invalid Sheets range');
		const rows = (parsed.end?.row ?? parsed.row) - parsed.row + 1;
		const cols = (parsed.end?.column ?? parsed.column) - parsed.column + 1;
		return {
			range,
			values: Array.from({ length: rows }, () => Array<null>(cols).fill(null)),
		};
	},
	mailAddLabels(input: { addLabelIds?: readonly string[]; markUnread?: boolean }) {
		const list = [
			...new Set([...(input.addLabelIds ?? []).map(normalizeMailLabel), ...(input.markUnread ? ['UNREAD'] : [])]),
		];
		return list.length ? list : undefined;
	},
	mailRemoveLabels(input: { removeLabelIds?: readonly string[]; markRead?: boolean }) {
		const list = [
			...new Set([...(input.removeLabelIds ?? []).map(normalizeMailLabel), ...(input.markRead ? ['UNREAD'] : [])]),
		];
		return list.length ? list : undefined;
	},
	mailFolderNormalize(value: string) {
		return normalizeMailFolder(value);
	},
	mailSearchFilter(input: {
		from?: readonly string[];
		to?: readonly string[];
		cc?: readonly string[];
		bcc?: readonly string[];
		subject?: string;
		folder?: readonly string[];
		label?: readonly string[];
		hasAttachment?: boolean;
		isUnread?: boolean;
		startTime?: string | number;
		endTime?: string | number;
	}) {
		const filter: Record<string, unknown> = {};
		if (input.from?.length) filter.from = [...input.from];
		if (input.to?.length) filter.to = [...input.to];
		if (input.cc?.length) filter.cc = [...input.cc];
		if (input.bcc?.length) filter.bcc = [...input.bcc];
		if (input.subject !== undefined) filter.subject = input.subject;
		if (input.folder?.length) filter.folder = [...input.folder];
		if (input.label?.length) filter.label = [...input.label];
		if (input.hasAttachment !== undefined) filter.has_attachment = input.hasAttachment;
		if (input.isUnread !== undefined) filter.is_unread = input.isUnread;
		if (input.startTime !== undefined || input.endTime !== undefined) {
			filter.create_time = {
				...(input.startTime === undefined ? {} : { start_time: feishuTaskRfc3339(input.startTime, 'start') }),
				...(input.endTime === undefined ? {} : { end_time: feishuTaskRfc3339(input.endTime, 'end') }),
			};
		}
		return Object.keys(filter).length ? filter : undefined;
	},
} as const;

export type FeishuSpecTransformName = keyof typeof feishuSpecTransforms;
export const FEISHU_SPEC_TRANSFORM_NAMES = Object.keys(feishuSpecTransforms) as readonly FeishuSpecTransformName[];

/** Known CLI parser names referenced by JSON specs (implemented in `cli/spec-runtime.ts` and `cli/input.ts`). */
export const FEISHU_SPEC_CLI_PARSERS = [
	'string',
	'rawString',
	'strings',
	'boolChoice',
	'flag',
	'integer',
	'enum',
	'enumArray',
	'taskGuid',
	'taskTime',
	'reminderMinutes',
	'folderRef',
	'textOrFile',
	'jsonObject',
	'jsonArray',
] as const;

export type FeishuSpecCliParser = (typeof FEISHU_SPEC_CLI_PARSERS)[number];
