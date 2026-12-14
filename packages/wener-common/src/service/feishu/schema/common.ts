import {
	FEISHU_DRIVE_MULTIPART_LIMIT,
	FEISHU_DRIVE_UPLOAD_BLOCK,
	FEISHU_DRIVE_UPLOAD_LIMIT,
	FEISHU_MAX_FILE_BYTES,
	FEISHU_MAX_IMAGE_BYTES,
	FEISHU_MAX_RESOURCE_BYTES,
} from '@wener/client/feishu/server';
import { z } from 'zod';

/** Primitives shared by the domain schemas. */
export {
	FEISHU_DRIVE_MULTIPART_LIMIT,
	FEISHU_DRIVE_UPLOAD_BLOCK,
	FEISHU_DRIVE_UPLOAD_LIMIT,
	FEISHU_MAX_FILE_BYTES,
	FEISHU_MAX_IMAGE_BYTES,
	FEISHU_MAX_RESOURCE_BYTES,
};
export const feishuBase64Length = (bytes: number) => Math.ceil(bytes / 3) * 4;

// The shared exporter annotates optional schemas with nullable. Give optional unknown
// an explicit JSON value domain so AJV can compile it without a typeless nullable.
export const optionalDynamicValue = z
	.unknown()
	.optional()
	.meta({ type: ['object', 'array', 'string', 'number', 'boolean', 'null'] });

export const id = z.string().trim().min(1).max(256);
/** Accepted by every write: preview the request without credentials or HTTP. */
export const dryRun = z.boolean().optional();
/** A real upload carries its bytes and is never a preview. */
export const realUpload = { dryRun: z.literal(false).optional() };
/**
 * An upload preview carries only the size of its content: dry runs never move file bytes, neither across a
 * service transport nor into the provider.
 */
export const uploadPreview = (maxBytes: number) => ({
	dryRun: z.literal(true),
	byteLength: z.number().int().min(1).max(maxBytes),
});
/** Upload keys handed to later steps; the shape bounds what a result can carry into messages and errors. */
export const FeishuImageKeySchema = z.string().regex(/^img_[A-Za-z0-9_-]{1,252}$/u);
export const FeishuFileKeySchema = z.string().regex(/^file_[A-Za-z0-9_-]{1,252}$/u);
export const pageToken = z.string().min(1).max(2048).optional();
export const pageSize = (max: number) => z.number().int().min(1).max(max).optional();
export const email = z
	.string()
	.trim()
	.min(3)
	.max(320)
	.regex(/^[^\s@]+@[^\s@]+$/u);
export const FeishuUserIdTypeSchema = z.enum(['open_id', 'union_id', 'user_id']);
export const unixSeconds = z.string().regex(/^\d{1,13}$/u);

/**
 * The epoch inputs a write accepts, in seconds: the first 10-digit second (2001-09-09T01:46:40Z) through
 * 2100-01-01T00:00:00Z.
 */
export const FEISHU_EPOCH_MIN = 1_000_000_000;
export const FEISHU_EPOCH_MAX = 4_102_444_800;
/**
 * Milliseconds of an epoch input: exactly 10 digits are seconds, exactly 13 milliseconds (a number or a string of
 * digits, no leading zero), within {@link FEISHU_EPOCH_MIN}..{@link FEISHU_EPOCH_MAX}. Any other run of digits
 * (`20261201`, `202612011000`) is refused rather than read as a 1970s time; dates go as `YYYY-MM-DD` or RFC 3339.
 */
export function feishuEpochMs(value: string | number): number | undefined {
	const text = typeof value === 'number' ? (Number.isSafeInteger(value) ? String(value) : '') : value.trim();
	if (!/^[1-9](?:\d{9}|\d{12})$/u.test(text)) return undefined;
	const ms = text.length === 13 ? Number(text) : Number(text) * 1000;
	return ms <= FEISHU_EPOCH_MAX * 1000 ? ms : undefined;
}
/** Whether a value is a number or a string of digits only: an epoch input, valid or not. */
export const feishuIsDigits = (value: string | number) => typeof value === 'number' || /^\d+$/u.test(value.trim());
export const cloudToken = id.regex(/^[A-Za-z0-9_-]+$/u);

/** Raw upstream pagination fields kept as returned. */
export const rawPagination = { has_more: z.boolean().optional(), page_token: z.string().max(2048).optional() };

/**
 * A list page: upstream fields keep their names and values (`has_more`, `page_token`,
 * `next_page_token`, …); `hasMore` and `pageToken` are added convenience fields.
 */
export function pageOf<T extends z.ZodType>(item: T) {
	return z.looseObject({
		items: z.array(item),
		hasMore: z.boolean(),
		pageToken,
		...rawPagination,
		next_page_token: z.string().max(2048).optional(),
	});
}

export const fileName = z
	.string()
	.trim()
	.min(1)
	.max(255)
	.refine((value) => !/[\\/]/u.test(value), 'File name must not contain path separators');
export const bytes = (max: number) =>
	z.custom<Uint8Array>((value) => value instanceof Uint8Array && value.byteLength > 0 && value.byteLength <= max, {
		message: `Expected 1..${max} bytes`,
	});
export const base64 = (max: number) =>
	z
		.string()
		.min(4)
		.max(feishuBase64Length(max))
		.regex(/^[A-Za-z0-9+/]*={0,2}$/u);
export function base64Length(field: string, byteLength: number, value: string, context: z.RefinementCtx) {
	const padding = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
	if (value.length % 4 !== 0 || (value.length / 4) * 3 - padding !== byteLength)
		context.addIssue({ code: 'custom', path: [field], message: 'Base64 length does not match byteLength' });
}

export const contentType = z.string().max(256).optional();
export const downloadName = z.string().max(255).optional();

/** A request described without values, as returned by every dry run. */
export const FeishuRequestPreviewSchema = z.strictObject({
	method: z.string(),
	path: z.string(),
	/** Field names with redacted values; `<field>` counts caller-chosen keys that are not declared. */
	query: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])),
	body: optionalDynamicValue,
});
/** The result of a typed write called with `dryRun: true`. */
export const FeishuDryRunOutputSchema = z.strictObject({
	dryRun: z.literal(true),
	/** One entry per upstream request, in order; a multi-step command lists every step. */
	requests: z.array(FeishuRequestPreviewSchema).min(1),
});
/** A write's output: the upstream result, or a preview when called with `dryRun: true`. */
export function previewable<T extends z.ZodType>(output: T) {
	return z.union([FeishuDryRunOutputSchema, output]);
}
