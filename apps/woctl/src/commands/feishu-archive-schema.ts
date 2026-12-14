import { FeishuMessageSchema } from '@wener/common/service/feishu';

/**
 * The woctl local chat archive format. It belongs to this host, not to the Feishu service contract,
 * so it is validated here with plain checks; message bodies reuse the service message schema.
 */

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);
const hasOnly = (value: Record<string, unknown>, keys: readonly string[]) =>
	Object.keys(value).every((key) => keys.includes(key));
const matches =
	(pattern: RegExp) =>
	(value: unknown): value is string =>
		typeof value === 'string' && pattern.test(value);
const integer = (value: unknown, min: number, max: number): value is number =>
	typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const optional =
	<T>(check: (value: unknown) => value is T) =>
	(value: unknown) =>
		value === undefined || check(value);

export const FEISHU_ARCHIVE_CURSOR_LIMIT = 2_000;
/** The `whoami` principal every page request is bound to. */
const isPrincipal = matches(/^[A-Za-z0-9_-]{1,256}:[A-Za-z0-9_-]{1,256}$/u);
const isCursor = (value: unknown): value is string =>
	typeof value === 'string' && value.length >= 1 && value.length <= 2048;
const isChat = matches(/^oc_[A-Za-z0-9_-]{1,252}$/u);
const isTimestamp = matches(/^\d{1,13}$/u);
const isName = (value: unknown): value is string =>
	typeof value === 'string' && value.length >= 1 && value.length <= 256;

/** A page cursor kept in a checkpoint. */
export const isFeishuArchiveCursor = isCursor;
/** The chat an archive belongs to. */
export const isFeishuArchiveChat = isChat;

export interface FeishuArchiveCheckpoint {
	context: string;
	service: string;
	domain: 'feishu' | 'lark';
	identity: 'tenant' | 'user';
	principal?: string;
	startTime?: string;
	endTime: string;
	sort: 'asc' | 'desc';
	pageSize: number;
	fromCursor: boolean;
	pages: number;
	seen: string[];
	next?: string;
	exhausted: boolean;
}

const CHECKPOINT_KEYS = [
	'context',
	'service',
	'domain',
	'identity',
	'principal',
	'startTime',
	'endTime',
	'sort',
	'pageSize',
	'fromCursor',
	'pages',
	'seen',
	'next',
	'exhausted',
] as const;

function isCheckpoint(value: unknown): value is FeishuArchiveCheckpoint {
	if (!isObject(value) || !hasOnly(value, CHECKPOINT_KEYS)) return false;
	const { seen, next, exhausted, startTime, endTime } = value;
	const shape =
		isName(value.context) &&
		isName(value.service) &&
		(value.domain === 'feishu' || value.domain === 'lark') &&
		(value.identity === 'tenant' || value.identity === 'user') &&
		optional(isPrincipal)(value.principal) &&
		optional(isTimestamp)(startTime) &&
		isTimestamp(endTime) &&
		(value.sort === 'asc' || value.sort === 'desc') &&
		integer(value.pageSize, 1, 50) &&
		typeof value.fromCursor === 'boolean' &&
		integer(value.pages, 0, FEISHU_ARCHIVE_CURSOR_LIMIT) &&
		typeof exhausted === 'boolean' &&
		Array.isArray(seen) &&
		seen.length <= FEISHU_ARCHIVE_CURSOR_LIMIT &&
		seen.every(isCursor) &&
		optional(isCursor)(next);
	if (!shape) return false;
	return (
		new Set(seen).size === seen.length &&
		(!next || seen.at(-1) === next) &&
		(!exhausted || !next) &&
		(startTime === undefined || Number(startTime) <= Number(endTime))
	);
}

export interface FeishuArchiveManifest {
	archive: 'woctl.feishu.chat';
	version: 1;
	chatId: string;
	checkpoint?: FeishuArchiveCheckpoint;
}

/** The archive header line, or undefined when it is not a valid header. */
export function parseFeishuArchiveManifest(value: unknown): FeishuArchiveManifest | undefined {
	if (!isObject(value) || !hasOnly(value, ['archive', 'version', 'chatId', 'checkpoint'])) return undefined;
	if (value.archive !== 'woctl.feishu.chat' || value.version !== 1 || !isChat(value.chatId)) return undefined;
	const { chatId, checkpoint } = value;
	if (checkpoint !== undefined && !isCheckpoint(checkpoint)) return undefined;
	return { archive: 'woctl.feishu.chat', version: 1, chatId, ...(checkpoint === undefined ? {} : { checkpoint }) };
}

export type FeishuArchiveMessage = ReturnType<typeof FeishuMessageSchema.parse> & { message_id: string };

/** One archived message (the service message shape with a valid `om_` ID), or undefined. */
export function parseFeishuArchiveMessage(value: unknown): FeishuArchiveMessage | undefined {
	const parsed = FeishuMessageSchema.safeParse(value);
	if (!parsed.success || !matches(/^om_[A-Za-z0-9_-]{1,252}$/u)(parsed.data.message_id)) return undefined;
	return { ...parsed.data, message_id: parsed.data.message_id };
}
