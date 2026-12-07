import type { FeishuCallRequest } from './types';

const REDACTED = '<redacted>';
/** Stands for every caller-chosen key that is not a declared field; its value is how many there are. */
export const FEISHU_PREVIEW_OTHER_FIELDS = '<field>';

/** A request described without values: method, route template, field names and binary sizes. */
export interface FeishuRequestPreview {
	method: string;
	path: string;
	query: Record<string, string | number>;
	body?: unknown;
}

/** What a preview may show beyond field names; declared next to each operation. */
export interface FeishuPreviewDeclaredFields {
	/** Field names allowed for body parts whose keys the caller chose; others are only counted. */
	json?: readonly string[];
	/** Field names allowed for query parts whose keys the caller chose; others are only counted. */
	query?: readonly string[];
	/**
	 * Fields whose value is shown as is: non-sensitive enums such as `msg_type` or `file_type`. Every other
	 * value stays redacted.
	 */
	values?: readonly string[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Summarize a planned request for a dry run. Identifiers come only from the route template; query and
 * JSON body report declared field names; multipart bodies report field names and the byte size of
 * binary parts. Caller-chosen keys are never echoed, and only declared enum values are shown.
 */
export function describeFeishuPlannedRequest(
	request: FeishuCallRequest,
	declared: FeishuPreviewDeclaredFields = {},
): FeishuRequestPreview {
	const values = declared.values ?? [];
	const shown = (key: string, value: unknown) => (values.includes(key) && typeof value === 'string' ? value : REDACTED);
	/** Keys with their values redacted or shown; caller-chosen keys outside `allowed` are only counted. */
	const fields = (record: Record<string, unknown>, callerKeys: boolean, allowed: readonly string[] = []) => {
		// Fields left undefined are not serialized, so they are not part of the request.
		const keys = Object.keys(record).filter((key) => record[key] !== undefined);
		const listed = callerKeys ? keys.filter((key) => allowed.includes(key)) : keys;
		const others = keys.length - listed.length;
		return {
			...Object.fromEntries(listed.map((key) => [key, shown(key, record[key])])),
			...(others > 0 ? { [FEISHU_PREVIEW_OTHER_FIELDS]: others } : {}),
		};
	};
	const route = request.route ?? request.path;
	const query = fields(request.query ?? {}, request.callerKeys?.query === true, declared.query);
	let body: unknown;
	if (request.formPreview) {
		body = Object.fromEntries(
			request.formPreview.map(([key, value]) => [
				key,
				typeof value === 'string' ? shown(key, value) : `<${value.size} bytes>`,
			]),
		);
	} else if (request.form) {
		body = Object.fromEntries(
			[...request.form.entries()].map(([key, value]: [string, unknown]) => [
				key,
				value instanceof Blob ? `<${value.size} bytes>` : shown(key, value),
			]),
		);
	} else if (request.json !== undefined) {
		body = isObject(request.json) ? fields(request.json, request.callerKeys?.json === true, declared.json) : REDACTED;
	} else if (request.text !== undefined) body = REDACTED;
	return {
		method: request.method,
		path: route === REDACTED ? route : `/open-apis/${route.replace(/^\/?(open-apis\/)?/u, '')}`,
		query,
		...(body === undefined ? {} : { body }),
	};
}
