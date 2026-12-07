/**
 * Pure Base export formatting: record values to CSV text and the encoded file. No I/O.
 *
 * A CSV cell is the text of one field value, by its shape (`type` is the field's, from the field list):
 *
 * - missing or `null`: empty;
 * - a string (single select, phone, auto number …): as is;
 * - a boolean (checkbox): `true` or `false`;
 * - a number: as JavaScript prints it, except in a date field (type 5, created time 1001, modified time 1002), where
 *   the millisecond timestamp becomes ISO 8601 in UTC (`2023-02-04T16:00:00.000Z`), never the host's time zone;
 * - rich text, an array of `{ type: text | mention | url, text }` segments (text, email and barcode fields): the
 *   segment texts joined without a separator;
 * - any other array (multi select, people, groups, attachments, links): each entry's text, joined with `, `;
 * - a hyperlink (type 15, `{ link, text }`): the link;
 * - a link (`{ link_record_ids }`): the record IDs, joined with `, `;
 * - a formula or lookup (`{ type, value: [...] }`): its `value` by the same rules, under its own `type`;
 * - any other object: its first non-empty `text`, `full_address` (a location), `name` (a person, group or
 *   attachment), `link`, `id`, `file_token` or `email`, otherwise compact JSON.
 *
 * Cells are written verbatim (a spreadsheet may evaluate one that starts with `=`, `+`, `-` or `@`); a cell holding a
 * comma, a double quote, CR or LF is quoted with quotes doubled (RFC 4180), rows end in CRLF, and there is no byte
 * order mark. JSON Lines keeps each record exactly as returned, one per line.
 */

/** Field types whose numbers are millisecond timestamps: date, created time, modified time. */
export const FEISHU_BASE_DATE_TYPES: ReadonlySet<number> = new Set([5, 1001, 1002]);
const HYPERLINK = 15;
const SEGMENT_TYPES = new Set(['text', 'mention', 'url']);
const OBJECT_TEXT_KEYS = ['text', 'full_address', 'name', 'link', 'id', 'file_token', 'email'] as const;
/** The largest time a `Date` holds, in milliseconds either side of the epoch. */
const MAX_TIME = 8.64e15;

export interface FeishuBaseColumn {
	name: string;
	/** The field type from the field list, when known. */
	type?: number;
	/** Read from the record itself (`created_time` …) rather than from its `fields`. */
	record?: boolean;
}

/**
 * The columns a search with `automatic_fields` adds to each record, beside its `fields`: created and modified time
 * (milliseconds, as date types) and user.
 */
export const FEISHU_BASE_AUTOMATIC_COLUMNS: readonly FeishuBaseColumn[] = [
	{ name: 'created_time', type: 1001, record: true },
	{ name: 'created_by', type: 1003, record: true },
	{ name: 'last_modified_time', type: 1002, record: true },
	{ name: 'last_modified_by', type: 1004, record: true },
];

export interface FeishuBaseExportRecord {
	record_id: string;
	fields?: Record<string, unknown>;
	[key: string]: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

function isSegment(value: unknown): boolean {
	return isObject(value) && typeof value.text === 'string' && SEGMENT_TYPES.has(value.type as string);
}

function numberText(value: number, type: number | undefined): string {
	if (type !== undefined && FEISHU_BASE_DATE_TYPES.has(type) && Number.isFinite(value) && Math.abs(value) <= MAX_TIME)
		return new Date(value).toISOString();
	return String(value);
}

function objectText(value: Record<string, unknown>, type: number | undefined): string {
	if (Array.isArray(value.link_record_ids)) return feishuBaseCellText(value.link_record_ids);
	if (typeof value.type === 'number' && Array.isArray(value.value)) return feishuBaseCellText(value.value, value.type);
	if (type === HYPERLINK && typeof value.link === 'string' && value.link) return value.link;
	for (const key of OBJECT_TEXT_KEYS) {
		const text = value[key];
		if (typeof text === 'string' && text) return text;
	}
	return JSON.stringify(value);
}

/** The CSV text of one field value, by the rules above. */
export function feishuBaseCellText(value: unknown, type?: number): string {
	if (value === undefined || value === null) return '';
	if (typeof value === 'string') return value;
	if (typeof value === 'boolean') return value ? 'true' : 'false';
	if (typeof value === 'number') return numberText(value, type);
	if (Array.isArray(value)) {
		if (value.length && value.every(isSegment))
			return value.map((segment) => (segment as { text: string }).text).join('');
		return value.map((entry) => feishuBaseCellText(entry, type)).join(', ');
	}
	if (isObject(value)) return objectText(value, type);
	return String(value);
}

/** One CSV field: quoted, with quotes doubled, when it holds a comma, a quote, CR or LF. */
export function feishuCsvField(text: string): string {
	return /[",\r\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function feishuCsvRow(cells: readonly string[]): string {
	return `${cells.map(feishuCsvField).join(',')}\r\n`;
}

/**
 * The export file: CSV (a `record_id` column, then `columns` in order, each from the record's `fields` unless marked
 * `record`) or JSON Lines (each record as returned).
 * `undefined` when it would exceed `maxBytes`; nothing is cut short.
 */
export function feishuEncodeBaseExport(
	format: 'csv' | 'jsonl',
	records: readonly FeishuBaseExportRecord[],
	columns: readonly FeishuBaseColumn[],
	maxBytes: number,
): Uint8Array | undefined {
	const encoder = new TextEncoder();
	const chunks: Uint8Array[] = [];
	let size = 0;
	const push = (line: string) => {
		const bytes = encoder.encode(line);
		size += bytes.byteLength;
		chunks.push(bytes);
		return size <= maxBytes;
	};
	if (format === 'csv' && !push(feishuCsvRow(['record_id', ...columns.map((column) => column.name)]))) return undefined;
	for (const record of records) {
		const line =
			format === 'jsonl'
				? `${JSON.stringify(record)}\n`
				: feishuCsvRow([
						record.record_id,
						...columns.map((column) =>
							feishuBaseCellText(column.record ? record[column.name] : record.fields?.[column.name], column.type),
						),
					]);
		if (!push(line)) return undefined;
	}
	const content = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		content.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return content;
}
