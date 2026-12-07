import type { FeishuBaseColumn, FeishuBaseExportRecord } from '../base-values';
import type { FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import { type FeishuBinding, type FeishuFlowOptions, feishuAsRecord, feishuBindFlow, feishuCallTool } from './bind';
import { FEISHU_PAGE_LIMIT_MAX, feishuCollect, feishuFollowPages, feishuPages } from './pages';
import { FeishuFlowInputError } from './report';

/**
 * Base table records across pages, as one caller: the field columns a CSV projection needs, and every matching record
 * streamed page by page within a record bound (never cut short: more than the bound fails). The CSV and JSON Lines
 * encodings are pure (`base-values.ts`); writing a file is the caller's.
 */

/** Pages of fields read for the columns (100 a page). */
const FIELD_PAGES = 10;

/** Fields of a CSV projection that are not columns: outside the view, or without a `field_name` to head a column. */
export interface FeishuBaseOmittedFields {
	outsideView: number;
	unnamed: number;
}

/**
 * The field columns: the `fieldNames` in their order, or every field Feishu lists (for a view, as it lists them for
 * that view), each with its type for the date rule, with how many fields are left out. A field name that is not a
 * field of the table is refused by its position (`name` is how the refusal names the option, `--field` in the CLI),
 * before any record is read. With a view (and no names) the table's fields are listed too, to count the ones outside
 * it; a field without a `field_name` cannot head a column and is counted, never silently dropped.
 */
export async function feishuBaseColumns(
	client: IFeishuService,
	request: {
		appToken: string;
		tableId: string;
		viewId?: string;
		fieldNames?: readonly string[];
		label: string;
		fieldName?: string;
	},
	binding: FeishuBinding,
	signal: AbortSignal | undefined,
): Promise<{ columns: FeishuBaseColumn[]; omitted: FeishuBaseOmittedFields }> {
	const { appToken, tableId, viewId, fieldNames, label } = request;
	const fields = async (view?: string) => {
		const pages = await feishuCollect(
			client,
			{
				tool: 'listBaseFields',
				input: { appToken, tableId, ...(view ? { viewId: view } : {}), pageSize: s.FEISHU_BITABLE_FIELDS_PAGE_MAX },
				maxPages: FIELD_PAGES,
				label,
			},
			{ signal, ...binding.context },
		);
		if (pages.hasMore)
			throw new FeishuFlowInputError(
				`The table has more than ${FIELD_PAGES * s.FEISHU_BITABLE_FIELDS_PAGE_MAX} fields; export it as .jsonl`,
			);
		return (pages.items as unknown[]).map(feishuAsRecord);
	};
	const shown = await fields(viewId && !fieldNames ? viewId : undefined);
	const named = shown.filter((field) => typeof field.field_name === 'string');
	const listed: FeishuBaseColumn[] = named.map((field) => ({
		name: field.field_name as string,
		...(typeof field.type === 'number' ? { type: field.type } : {}),
	}));
	if (fieldNames) {
		const byName = new Map(listed.map((column) => [column.name, column]));
		const columns = fieldNames.map((name, index) => {
			const column = byName.get(name);
			if (!column)
				throw new FeishuFlowInputError(`${request.fieldName ?? 'field'} ${index + 1} is not a field of the table`);
			return column;
		});
		return { columns, omitted: { outsideView: 0, unnamed: 0 } };
	}
	let outsideView = 0;
	if (viewId) {
		// A field is the same one by its ID where both listings give it, by its name otherwise.
		const key = (field: Record<string, unknown>) =>
			typeof field.field_id === 'string' ? `id:${field.field_id}` : `name:${String(field.field_name)}`;
		const inView = new Set(shown.map(key));
		outsideView = (await fields()).filter((field) => !inView.has(key(field))).length;
	}
	return { columns: listed, omitted: { outsideView, unnamed: shown.length - named.length } };
}

export type FeishuBaseRecordsInput = Omit<FeishuServiceInputs['searchBaseRecords'], 'pageToken' | 'pageSize'>;

export interface FeishuEachBaseRecordOptions extends Omit<FeishuFlowOptions, 'dryRun' | 'ports'> {
	/** Records read at most; more matching records fail the read (default 20,000). */
	maxRecords?: number;
	/** What the refusal of more records suggests. */
	remedy?: string;
	/** How failures name the read. */
	label?: string;
	/** Called after each page with the records so far. */
	onPage?(page: number, records: number): void;
}

/**
 * Every record of a Base table that matches `input` (its view, filter, sort and fields), page by page as one caller.
 * More than `maxRecords` matching records, or more than 1000 pages, fail the read once the page that shows it
 * arrives (the records already yielded stay yours); it is never cut short silently.
 */
export async function* feishuEachBaseRecord(
	service: IFeishuService,
	input: FeishuBaseRecordsInput,
	options: FeishuEachBaseRecordOptions = {},
): AsyncGenerator<FeishuBaseExportRecord, void, undefined> {
	const maxRecords = options.maxRecords ?? 20_000;
	const tooMany = () =>
		new FeishuFlowInputError(
			`The table has more than ${maxRecords} matching records${options.remedy ? `; ${options.remedy}` : ''}`,
		);
	let read = 0;
	for await (const page of feishuPages(
		service,
		{
			tool: 'searchBaseRecords',
			input: { ...input, pageSize: s.FEISHU_BITABLE_RECORDS_PAGE_MAX } as FeishuServiceInputs['searchBaseRecords'],
			maxPages: FEISHU_PAGE_LIMIT_MAX,
			label: options.label ?? 'base records',
		},
		options,
	)) {
		read += page.items.length;
		if (read > maxRecords) throw tooMany();
		options.onPage?.(page.page, read);
		for (const item of page.items) yield item as FeishuBaseExportRecord;
		if (page.hasMore && page.page >= FEISHU_PAGE_LIMIT_MAX) throw tooMany();
	}
}

/**
 * Every matching record (see {@link feishuEachBaseRecord}), collected, with the pages read, as the bound caller (the
 * given `principal`, else the one `whoami` names). Pages stop being followed once the records pass `maxRecords`, which
 * then fails the read.
 */
export async function feishuReadBaseRecords(
	service: IFeishuService,
	input: FeishuBaseRecordsInput,
	options: Omit<FeishuEachBaseRecordOptions, 'onPage'> = {},
): Promise<{ records: FeishuBaseExportRecord[]; pages: number }> {
	const { signal } = options;
	const maxRecords = options.maxRecords ?? 20_000;
	const call = await feishuBindFlow(service, options);
	const request = { ...input, pageSize: s.FEISHU_BITABLE_RECORDS_PAGE_MAX };
	let read = 0;
	let over = false;
	const pages = await feishuFollowPages(
		async (pageToken) => {
			const page = feishuAsRecord(await feishuCallTool(service, 'searchBaseRecords', { ...request, pageToken }, call));
			read += Array.isArray(page.items) ? page.items.length : 0;
			if (read <= maxRecords) return page;
			// Past the limit: stop following pages here; the read fails below.
			over = true;
			return { ...page, hasMore: false, has_more: false };
		},
		{ limit: FEISHU_PAGE_LIMIT_MAX, itemsKey: 'items', label: options.label ?? 'base records' },
		signal,
	);
	if (over || pages.hasMore)
		throw new FeishuFlowInputError(
			`The table has more than ${maxRecords} matching records${options.remedy ? `; ${options.remedy}` : ''}`,
		);
	return { records: pages.items as FeishuBaseExportRecord[], pages: pages.pages };
}
