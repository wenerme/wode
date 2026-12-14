import { serviceCliString } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { FEISHU_BASE_AUTOMATIC_COLUMNS, feishuEncodeBaseExport } from '../base-values';
import { FeishuServiceContract } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import {
	FEISHU_BASE_TABLE_ARGUMENTS,
	feishuBaseRecordQuery,
	feishuBaseRecordQueryOptions,
	feishuBaseTableInput,
} from './base';
import { feishuCommand } from './command';
import { feishuBaseColumns, feishuReadBaseRecords } from '../flows/base';
import { feishuBindCaller } from '../flows/bind';
import { feishuLocalPath, feishuWriteRefused } from './docs-render';
import { feishuInteger, feishuParseInput } from './input';

/**
 * `base export`: every matching record of one Base table, read as one account, written to one new local file as CSV
 * or JSON Lines (by the `--out` extension). It orchestrates its reads (the field pages for the CSV columns, then the
 * record pages) before a single write, so no fixed step list fits. Nothing is written unless every page was read and
 * the whole file fits the limits; it is never cut short. The reads are the flow layer's (`flows/base.ts`); cell text
 * rules are in `base-values.ts`.
 */

/** Records read at most by default, and the most `--max-records` allows. */
export const FEISHU_BASE_EXPORT_RECORDS_DEFAULT = 20_000;
export const FEISHU_BASE_EXPORT_RECORDS_MAX = 100_000;
/** The largest file written. */
export const FEISHU_BASE_EXPORT_MAX_BYTES = 256 * 1024 * 1024;
const FORMAT = /\.(csv|jsonl|ndjson)$/iu;
const OVERWRITE = '; pass --overwrite to replace it';
const NARROW = 'narrow the export with --view, --filter or --field';
/** Said with every CSV export: the cells are text, so a faithful copy needs JSON Lines. */
const CSV_NOTE =
	"CSV is a text projection of the records (attachments by name, several values joined with ', ', only the " +
	"view's fields with --view, fields without a name left out); export to .jsonl to keep every record as returned";

/** The export format named by the `--out` extension. */
function exportFormat(out: string): 'csv' | 'jsonl' {
	const match = FORMAT.exec(out);
	if (!match) throw new ServiceCliInputError('--out must name a .csv or .jsonl (.ndjson) file');
	return match[1]!.toLowerCase() === 'csv' ? 'csv' : 'jsonl';
}

export const feishuBaseExportCommand = feishuCommand(['listBaseFields', 'searchBaseRecords'], {
	group: 'base',
	name: 'export',
	arguments: FEISHU_BASE_TABLE_ARGUMENTS,
	description:
		'Export every matching record of a Base table to a new local file: CSV (a record_id column, then the fields; a ' +
		'text projection that names attachments, joins several values and omits fields outside --view, counted in the ' +
		'result) or JSON Lines (each record as returned, the faithful form), by the --out extension; reads every page ' +
		'first and writes nothing when the records or the file exceed the limits; files are only created, never ' +
		'replaced, unless --overwrite',
	examples: [
		{ command: "woctl feishu base export 'https://acme.feishu.cn/base/bascnXXXX?table=tblXXXX' --out tasks.csv" },
		{ command: 'woctl feishu base export bascnXXXX tblXXXX --view vewXXXX --out tasks.jsonl --overwrite' },
	],
	options: [
		{
			name: 'out',
			description:
				'Write to this new file; .csv writes CSV (a text projection), .jsonl or .ndjson writes JSON Lines (every ' +
				'record as returned)',
		},
		{
			name: 'overwrite',
			type: 'boolean',
			description: 'Replace an existing --out file in one step; a link or anything but a regular file is refused',
		},
		{
			name: 'max-records',
			description:
				`Records to export at most, 1..${FEISHU_BASE_EXPORT_RECORDS_MAX} (default ${FEISHU_BASE_EXPORT_RECORDS_DEFAULT}); ` +
				`more fails with nothing written, as does a file over ${FEISHU_BASE_EXPORT_MAX_BYTES / 1024 / 1024} MiB`,
		},
		...feishuBaseRecordQueryOptions,
	],
	// The host checks these from the options alone, before any runtime, schema or credential access.
	requires: [
		{ ports: ['writeBytes'], writePolicies: ['refuse'] },
		{ when: ['overwrite'], writePolicies: ['replace'] },
	],
	// JSON Lines keeps the records as returned and needs no field list.
	select: (context) => {
		const out = serviceCliString(context.options, 'out');
		return out !== undefined && FORMAT.exec(out)?.[1]?.toLowerCase() !== 'csv'
			? ['searchBaseRecords']
			: ['listBaseFields', 'searchBaseRecords'];
	},
	async orchestrate(context, { label }) {
		const target = feishuBaseTableInput(context);
		const out = feishuLocalPath(serviceCliString(context.options, 'out'), 'out');
		if (out === undefined) throw new ServiceCliInputError('--out is required');
		const format = exportFormat(out);
		const maxRecords =
			feishuInteger(context.options, 'max-records', 1, FEISHU_BASE_EXPORT_RECORDS_MAX) ??
			FEISHU_BASE_EXPORT_RECORDS_DEFAULT;
		const overwrite = context.options.overwrite === true;
		const { writeBytes } = context;
		if (!writeBytes) throw new ServiceCliInputError('Host does not support file output for --out');
		// Files and stdin last: --filter and --sort. The query is checked against the contract before any request.
		const query = await feishuBaseRecordQuery(context);
		feishuParseInput(FeishuServiceContract.searchBaseRecords['~orpc'].inputSchema!, { ...target, ...query });
		const existing = overwrite ? ('replace' as const) : ('refuse' as const);
		return async (client: IFeishuService, { signal }) => {
			// Every page is read as the account that the first call finds.
			const binding = await feishuBindCaller(client, { signal });
			// With --automatic-fields the created and modified time and user follow the fields.
			const listed =
				format === 'csv'
					? await feishuBaseColumns(client, { ...target, ...query, label, fieldName: '--field' }, binding, signal)
					: undefined;
			const columns = listed
				? [...listed.columns, ...(query.automaticFields ? FEISHU_BASE_AUTOMATIC_COLUMNS : [])]
				: [];
			if (listed?.omitted.unnamed)
				context.progress?.(
					`Feishu ${label}: ${listed.omitted.unnamed} field(s) without a field_name are left out of the CSV`,
				);
			const { records, pages } = await feishuReadBaseRecords(
				client,
				{ ...target, ...query },
				{
					signal,
					...binding.context,
					maxRecords,
					label,
					remedy: `raise --max-records (at most ${FEISHU_BASE_EXPORT_RECORDS_MAX}) or ${NARROW}`,
				},
			);
			const content = feishuEncodeBaseExport(format, records, columns, FEISHU_BASE_EXPORT_MAX_BYTES);
			if (!content)
				throw new ServiceCliInputError(
					`The export would exceed ${FEISHU_BASE_EXPORT_MAX_BYTES / 1024 / 1024} MiB; ${NARROW}`,
				);
			context.progress?.(`Feishu ${label}: ${records.length} records from ${pages} page(s)`);
			try {
				await writeBytes(out, content, { signal, existing });
			} catch (error) {
				signal?.throwIfAborted();
				throw feishuWriteRefused(error, '--out', overwrite ? '' : OVERWRITE);
			}
			return {
				path: out,
				format,
				tableId: target.tableId,
				records: records.length,
				// Every CSV column, record_id included, and the fields that are not columns.
				...(listed ? { columns: columns.length + 1, omittedFields: listed.omitted } : {}),
				pages,
				bytes: content.byteLength,
				...(listed ? { note: CSV_NOTE } : {}),
			};
		};
	},
});
