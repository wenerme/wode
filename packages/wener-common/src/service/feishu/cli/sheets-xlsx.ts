import { CliUsageError } from '../../../cli/CliCommand';
import {
	type ServiceCliInputContext,
	type ServiceCliXlsxSheet,
	serviceCliString,
	serviceCliStrings,
} from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import type { IFeishuService } from '../IFeishuService';
import * as s from '../schema';
import {
	FEISHU_SHEETS_DIFF_SAMPLES,
	FEISHU_SHEETS_DIFF_SAMPLES_MAX,
	FEISHU_SHEETS_EXPORT_MAX_BYTES,
	FEISHU_SHEETS_READ_MAX_CELLS,
	FEISHU_SHEETS_XLSX_MAX_BYTES,
	FEISHU_SHEETS_XLSX_MAX_CELLS,
	FEISHU_XLSX_MAX_COLUMNS,
	FEISHU_XLSX_MAX_ROWS,
	FEISHU_XLSX_MAX_TEXT,
	feishuCompareSheetCells,
	feishuEncodeSheetCsv,
	feishuRowsSize,
	feishuSameFormulaCells,
	feishuXlsxFits,
	feishuXlsxSheetNames,
} from '../sheets-xlsx';
import { feishuBindCaller } from '../flows/bind';
import {
	type FeishuSheetEntry,
	feishuBoundValuesReader,
	feishuCheckGrids,
	feishuListSheets,
	feishuMatchSheetTitle,
	feishuReadFormulaCells,
	feishuReadGrid,
	feishuReadSheetGrid,
	feishuWriteGridPlan,
} from '../flows/sheets';
import { feishuCommand } from './command';
import { feishuLocalPath, feishuWriteRefused } from './docs-render';
import { feishuEnum, feishuFileSource, feishuInteger, feishuReadLocalFile } from './input';
import { feishuRefArg } from './ref';

/**
 * Sheets and local XLSX round trips, values only. `sheets export` reads sheets into a new local XLSX or CSV file,
 * `sheets diff` compares a local XLSX with the sheets of the same title, and `sheets import` writes the values of local
 * XLSX sheets into them through the Sheets v2 batches of `sheets write|append`. The workbook codec is a host port
 * (`xlsx`): this layer only sees cell values. Both sides compare and import as values; Feishu formulas are found
 * through a second read in the formula view (`diff` counts them, an overwrite `import` stops at them unless
 * `--replace-formulas`). The reads and the import plan are the flow layer's (`flows/sheets.ts`); cell and limit rules
 * are in `sheets-xlsx.ts`.
 */

const MIB = 1024 * 1024;
const MAX_CELLS_TEXT = FEISHU_SHEETS_READ_MAX_CELLS.toLocaleString('en-US');

const spreadsheet = (context: Pick<ServiceCliInputContext, 'args' | 'serviceConfig'>) =>
	feishuRefArg(context, 0, 'Spreadsheet token', ['sheet']);

const xlsxOption = { name: 'xlsx', description: 'The local XLSX workbook (a path, @path, or - for stdin)' };
const workbookSheetOption = {
	name: 'sheet',
	description: 'A workbook sheet by its exact name; repeatable, in this order; every sheet when omitted',
	repeatable: true,
};

/** `--sheet` values in the order given: none empty, none repeated. */
function sheetSelection(context: ServiceCliInputContext): string[] | undefined {
	const values = serviceCliStrings(context.options, 'sheet');
	if (values === undefined) return undefined;
	values.forEach((value, index) => {
		if (!value.trim()) throw new ServiceCliInputError(`--sheet ${index + 1} must not be empty`);
		if (values.indexOf(value) !== index) throw new ServiceCliInputError(`--sheet ${index + 1} repeats an earlier one`);
	});
	return values;
}

/**
 * The sheets of the `--xlsx` workbook, read through the host's binary input and XLSX codec: the selected ones in the
 * order given, or every sheet in workbook order. The codec's own failures carry fixed messages; anything else is
 * reported without detail.
 */
async function readWorkbook(
	context: ServiceCliInputContext,
	names: readonly string[] | undefined,
): Promise<ServiceCliXlsxSheet[]> {
	const path = feishuLocalPath(serviceCliString(context.options, 'xlsx'), 'xlsx');
	if (path === undefined) throw new ServiceCliInputError('--xlsx is required');
	const { xlsx } = context;
	if (!xlsx) throw new ServiceCliInputError('Host does not support XLSX workbooks');
	const content = await feishuReadLocalFile(context, feishuFileSource(path), '--xlsx', FEISHU_SHEETS_XLSX_MAX_BYTES);
	let workbook: Awaited<ReturnType<typeof xlsx.read>>;
	try {
		workbook = await xlsx.read(content, {
			...(names ? { sheets: names } : {}),
			maxCells: FEISHU_SHEETS_XLSX_MAX_CELLS,
		});
	} catch (error) {
		if (error instanceof CliUsageError) throw new ServiceCliInputError(error.message);
		throw new ServiceCliInputError('Cannot read --xlsx as an XLSX workbook');
	}
	if (!names) return workbook.sheets;
	return names.map((name, index) => {
		const sheet = workbook.sheets.find((entry) => entry.name === name);
		if (!sheet) throw new ServiceCliInputError(`--sheet ${index + 1} is not a sheet of the workbook`);
		return sheet;
	});
}

const EXPORT_FORMAT = /\.(xlsx|csv)$/iu;
const OVERWRITE = '; pass --overwrite to replace it';
const EXPORT_NOTE =
	'Values only: formulas as their results, dates and times as the text Feishu formats, links and mentions as their ' +
	'text (projectedCells); styles, merges, images and sheets that are not grids are not exported';

export const feishuSheetsExportCommand = feishuCommand(['listSheets', 'readSpreadsheetValues'], {
	group: 'sheets',
	name: 'export',
	argument: 'spreadsheet-token',
	description:
		'Export the values of sheets to a new local file by the --out extension: .xlsx (every grid sheet, or the --sheet ' +
		'ones, each named after its title) or .csv (one sheet); reads every row block first and writes nothing when the ' +
		`sheets exceed ${MAX_CELLS_TEXT} grid cells or the file ${FEISHU_SHEETS_EXPORT_MAX_BYTES / MIB} MiB; files are ` +
		'only created, never replaced, unless --overwrite',
	examples: [
		{ command: 'woctl feishu sheets export sht_xxx --out book.xlsx' },
		{
			command: "woctl feishu sheets export 'https://acme.feishu.cn/sheets/sht_xxx' --sheet Q3 --out q3.csv --overwrite",
		},
	],
	options: [
		{ name: 'out', description: 'Write to this new file; .xlsx writes a workbook, .csv one sheet' },
		{
			name: 'sheet',
			description:
				'A sheet by its sheet ID or exact title; repeatable for .xlsx; required for .csv when there are several',
			repeatable: true,
		},
		{
			name: 'overwrite',
			type: 'boolean',
			description: 'Replace an existing --out file in one step; a link or anything but a regular file is refused',
		},
	],
	// The host checks these from the options alone, before any runtime, schema or credential access.
	requires: [
		{ ports: ['writeBytes'], writePolicies: ['refuse'] },
		{ when: ['overwrite'], writePolicies: ['replace'] },
	],
	async orchestrate(context, { label }) {
		const token = spreadsheet(context);
		const out = feishuLocalPath(serviceCliString(context.options, 'out'), 'out');
		if (out === undefined) throw new ServiceCliInputError('--out is required');
		const match = EXPORT_FORMAT.exec(out);
		if (!match) throw new ServiceCliInputError('--out must name a .xlsx or .csv file');
		const format = match[1]!.toLowerCase() as 'xlsx' | 'csv';
		const selection = sheetSelection(context);
		if (format === 'csv' && selection && selection.length > 1)
			throw new ServiceCliInputError('A CSV file holds one sheet; give one --sheet');
		const { writeBytes, xlsx } = context;
		if (!writeBytes) throw new ServiceCliInputError('Host does not support file output for --out');
		if (format === 'xlsx' && !xlsx) throw new ServiceCliInputError('Host does not support XLSX workbooks');
		const overwrite = context.options.overwrite === true;
		return async (client: IFeishuService, { signal }) => {
			// Every read is made as the account that the first call finds.
			const {
				sheets,
				skipped,
				reads: totalReads,
			} = await feishuReadGrid(
				client,
				{
					spreadsheetToken: token,
					...(selection ? { sheets: selection } : {}),
					selectionName: '--sheet',
					remedy: 'export fewer sheets with --sheet',
					label,
					check(sheets) {
						if (format === 'csv' && sheets.length !== 1)
							throw new ServiceCliInputError('A CSV file holds one sheet; choose it with --sheet');
					},
				},
				{ signal, ports: { progress: (event) => context.progress?.(event.message) } },
			);
			const names = format === 'xlsx' ? feishuXlsxSheetNames(sheets.map((sheet) => sheet.title)) : [];
			const read = sheets.map((grid) => ({ rows: grid.cells, projected: grid.projected }));
			let content: Uint8Array | undefined;
			if (format === 'csv') content = feishuEncodeSheetCsv(read[0]!.rows, FEISHU_SHEETS_EXPORT_MAX_BYTES);
			else {
				const problem = read.map((entry) => feishuXlsxFits(entry.rows)).find(Boolean);
				if (problem)
					throw new ServiceCliInputError(
						problem === 'text'
							? `A cell has more than ${FEISHU_XLSX_MAX_TEXT} characters, which XLSX cannot hold; export it to .csv`
							: problem === 'character'
								? 'A cell holds a control character, which XLSX cannot hold; export it to .csv'
								: `A sheet has more than ${problem === 'rows' ? FEISHU_XLSX_MAX_ROWS : FEISHU_XLSX_MAX_COLUMNS} ${problem}, which XLSX cannot hold`,
					);
				try {
					content = await xlsx!.write(
						sheets.map((_, index) => ({ name: names[index]!, rows: read[index]!.rows })),
						{ signal },
					);
				} catch (error) {
					signal?.throwIfAborted();
					if (error instanceof CliUsageError) throw new ServiceCliInputError(error.message);
					throw new ServiceCliInputError('Cannot build the XLSX workbook');
				}
				if (content.byteLength > FEISHU_SHEETS_EXPORT_MAX_BYTES) content = undefined;
			}
			if (!content)
				throw new ServiceCliInputError(
					`The export would exceed ${FEISHU_SHEETS_EXPORT_MAX_BYTES / MIB} MiB; export fewer sheets with --sheet`,
				);
			try {
				await writeBytes(out, content, { signal, existing: overwrite ? 'replace' : 'refuse' });
			} catch (error) {
				signal?.throwIfAborted();
				throw feishuWriteRefused(error, '--out', overwrite ? '' : OVERWRITE);
			}
			return {
				path: out,
				format,
				sheets: sheets.map((sheet, index) => ({
					sheetId: sheet.sheetId,
					title: sheet.title,
					...(format === 'xlsx' ? { name: names[index] } : {}),
					...feishuRowsSize(read[index]!.rows),
				})),
				...(skipped ? { skipped } : {}),
				projectedCells: read.reduce((total, entry) => total + entry.projected, 0),
				reads: totalReads,
				bytes: content.byteLength,
				note: EXPORT_NOTE,
			};
		};
	},
});

const DIFF_NOTE =
	'Cells compare as text: numbers in their shortest form, booleans as TRUE or FALSE, the file dates as ISO 8601 and ' +
	"Feishu's as it formats them, formulas by result, links and mentions by their text; styles, merges and images are " +
	'not compared. A type difference alone (the number 1 and the text "1") is not a change: typeChangedCells counts ' +
	'it. targetFormulas counts the Feishu cells holding a formula (or text starting with =), sameFormulaCells those ' +
	"inside the file's range that compare the same, which import --mode overwrite would replace with static values";

type FeishuSheetDiff = {
	name: string;
	status: 'same' | 'changed' | 'missing' | 'extra' | 'unsupported';
	sheetId?: string;
	source?: { rows: number; columns: number };
	target?: { rows: number; columns: number };
	changedCells?: number;
	typeChangedCells?: number;
	targetFormulas?: number;
	sameFormulaCells?: number;
	samples?: { cell: string; source: string; target: string }[];
	formulas?: number;
	merges?: number;
};

function feishuSheetsDiffTable(value: unknown) {
	const sheets = ((value as { sheets?: FeishuSheetDiff[] })?.sheets ?? []) as FeishuSheetDiff[];
	return {
		kind: 'list' as const,
		headers: ['sheet', 'status', 'sheetId', 'source', 'target', 'changedCells', 'targetFormulas'],
		rows: sheets.map((sheet) => [
			sheet.name,
			sheet.status,
			sheet.sheetId,
			sheet.source ? `${sheet.source.rows}x${sheet.source.columns}` : undefined,
			sheet.target ? `${sheet.target.rows}x${sheet.target.columns}` : undefined,
			sheet.changedCells,
			sheet.targetFormulas,
		]),
		emptyMessage: 'No sheets compared',
	};
}

export const feishuSheetsDiffCommand = feishuCommand(['listSheets', 'readSpreadsheetValues'], {
	group: 'sheets',
	name: 'diff',
	argument: 'spreadsheet-token',
	description:
		'Compare the values of a local XLSX workbook with the spreadsheet sheets of the same title, cell by cell as text ' +
		'over the extent of both, and count the Feishu formula cells (read again in the formula view); lists sheets ' +
		'missing from the spreadsheet and, without --sheet, sheets the file lacks. ' +
		`Reads at most ${MAX_CELLS_TEXT} grid cells and ${FEISHU_SHEETS_XLSX_MAX_CELLS.toLocaleString('en-US')} file cells`,
	examples: [
		{ command: 'woctl feishu sheets diff sht_xxx --xlsx book.xlsx' },
		{ command: 'woctl feishu sheets diff sht_xxx --xlsx book.xlsx --sheet Q3 --max-samples 100 --json' },
	],
	options: [
		xlsxOption,
		workbookSheetOption,
		{
			name: 'max-samples',
			description: `Changed cells listed per sheet, 0..${FEISHU_SHEETS_DIFF_SAMPLES_MAX} (default ${FEISHU_SHEETS_DIFF_SAMPLES}); the count is always complete`,
		},
	],
	requires: [{ ports: ['readBytes', 'xlsx'] }],
	table: feishuSheetsDiffTable,
	async orchestrate(context, { label }) {
		const token = spreadsheet(context);
		const names = sheetSelection(context);
		const maxSamples =
			feishuInteger(context.options, 'max-samples', 0, FEISHU_SHEETS_DIFF_SAMPLES_MAX) ?? FEISHU_SHEETS_DIFF_SAMPLES;
		// The file is read before any request.
		const sheets = await readWorkbook(context, names);
		return async (client: IFeishuService, { signal }) => {
			const binding = await feishuBindCaller(client, { signal });
			const listed = await feishuListSheets(client, token, binding, signal);
			const matches = sheets.map((sheet, index) => feishuMatchSheetTitle(listed, sheet.name, index + 1));
			feishuCheckGrids(
				matches.filter((entry): entry is FeishuSheetEntry => Boolean(entry?.grid)),
				'compare fewer sheets with --sheet',
			);
			const results: FeishuSheetDiff[] = [];
			const readValues = feishuBoundValuesReader(client, binding, signal);
			let reads = 0;
			for (const [index, sheet] of sheets.entries()) {
				const target = matches[index];
				const local = {
					source: feishuRowsSize(sheet.rows),
					...(sheet.formulas ? { formulas: sheet.formulas } : {}),
					...(sheet.merges ? { merges: sheet.merges } : {}),
				};
				if (!target) {
					results.push({ name: sheet.name, status: 'missing', ...local });
					continue;
				}
				if (!target.grid) {
					results.push({ name: sheet.name, status: 'unsupported', sheetId: target.sheetId, ...local });
					continue;
				}
				const remote = await feishuReadSheetGrid(readValues, token, target);
				const formulas = await feishuReadFormulaCells(readValues, token, target.sheetId, {
					height: target.rows ?? 0,
					width: target.columns ?? 0,
				});
				reads += remote.reads + formulas.reads;
				const comparison = feishuCompareSheetCells(sheet.rows, remote.rows, maxSamples);
				results.push({
					name: sheet.name,
					status: comparison.changedCells ? 'changed' : 'same',
					sheetId: target.sheetId,
					...local,
					target: feishuRowsSize(remote.rows),
					changedCells: comparison.changedCells,
					typeChangedCells: comparison.typeChangedCells,
					targetFormulas: formulas.cells.length,
					sameFormulaCells: feishuSameFormulaCells(sheet.rows, remote.rows, formulas.cells),
					samples: comparison.samples,
				});
				context.progress?.(`Feishu ${label}: compared sheet ${index + 1} of ${sheets.length}`);
			}
			if (!names)
				for (const entry of listed)
					if (!sheets.some((sheet) => sheet.name === entry.title))
						results.push({ name: entry.title, status: 'extra', sheetId: entry.sheetId });
			const count = (status: FeishuSheetDiff['status']) => results.filter((entry) => entry.status === status).length;
			const total = (key: 'changedCells' | 'typeChangedCells' | 'targetFormulas' | 'sameFormulaCells') =>
				results.reduce((sum, entry) => sum + (entry[key] ?? 0), 0);
			return {
				sheets: results,
				same: count('same'),
				changed: count('changed'),
				missing: count('missing'),
				extra: count('extra'),
				...(count('unsupported') ? { unsupported: count('unsupported') } : {}),
				changedCells: total('changedCells'),
				typeChangedCells: total('typeChangedCells'),
				targetFormulas: total('targetFormulas'),
				sameFormulaCells: total('sameFormulaCells'),
				reads,
				note: DIFF_NOTE,
			};
		};
	},
});

const IMPORT_MODES = ['append', 'overwrite'] as const;
type ImportMode = (typeof IMPORT_MODES)[number];
const importMode = (context: Pick<ServiceCliInputContext, 'options'>): ImportMode =>
	feishuEnum(context.options, 'mode', IMPORT_MODES) ?? 'append';

const IMPORT_NOTE =
	'Values only: formulas in the file as their saved results, dates and times as ISO 8601 text (not date values); ' +
	'styles, merges and images are not imported';
const APPEND_NOTE =
	`${IMPORT_NOTE}. Appending is not idempotent: a rerun appends again. Feishu writes from the first row whose first ` +
	'cell is empty; rows are inserted there (INSERT_ROWS, the default) unless --insert-data-option OVERWRITE, which may ' +
	'overwrite rows below, formulas included and unchecked';
const OVERWRITE_NOTE =
	`${IMPORT_NOTE}. Each sheet was written from A1 over the file's range, its empty cells as empty, Feishu formula ` +
	'cells in it replaced only with --replace-formulas (replacedFormulas); cells outside it and sheets not in the file ' +
	'were left as they were (compare with sheets diff)';
const PREVIEW_NOTE =
	'Sheets are matched by exact title; a sheet the spreadsheet lacks is added (add-sheet) before its values, which is ' +
	'known only when run';
const PREVIEW_OVERWRITE_NOTE =
	`${PREVIEW_NOTE}. When run, the range each existing sheet is written over is first read in the formula view; a ` +
	'formula cell there stops the import before any write unless --replace-formulas';

export const feishuSheetsImportCommand = feishuCommand(
	['listSheets', 'readSpreadsheetValues', 'addSheet', 'writeSpreadsheetValues', 'appendSpreadsheetValues'],
	{
		group: 'sheets',
		name: 'import',
		argument: 'spreadsheet-token',
		description:
			'Import the values of local XLSX sheets into the spreadsheet sheets of the same exact title, adding a sheet a ' +
			'title does not match (Sheets v2): append (default) fills the first empty rows, --mode overwrite writes from ' +
			"A1 over the file's range and leaves cells outside it, after reading that range in the formula view: a Feishu " +
			'formula there stops it before any write unless --replace-formulas; more than 5000 rows go in row batches, at ' +
			`most 100 columns and ${FEISHU_SHEETS_XLSX_MAX_CELLS.toLocaleString('en-US')} file cells`,
		examples: [
			{ command: 'woctl feishu sheets import sht_xxx --xlsx book.xlsx --dry-run --json' },
			{ command: 'woctl feishu sheets import sht_xxx --xlsx book.xlsx --sheet Q3 --yes' },
			{ command: 'woctl feishu sheets import sht_xxx --xlsx book.xlsx --mode overwrite --yes --confirm-high-risk' },
			{
				command:
					'woctl feishu sheets import sht_xxx --xlsx book.xlsx --mode overwrite --replace-formulas --yes --confirm-high-risk',
			},
		],
		options: [
			xlsxOption,
			workbookSheetOption,
			{ name: 'mode', description: 'append (default) or overwrite' },
			{
				name: 'insert-data-option',
				description:
					`For --mode append: ${s.FeishuSheetInsertDataOptionSchema.options.join(' or ')}; defaults to INSERT_ROWS ` +
					'(rows are inserted, nothing is overwritten); OVERWRITE may overwrite rows below the first row whose first ' +
					'cell is empty (formulas included, unchecked)',
			},
			{
				name: 'replace-formulas',
				type: 'boolean',
				description:
					"For --mode overwrite: replace the Feishu formula cells in the file's range with the file's values " +
					'(counted as replacedFormulas); without it such a cell stops the import before any write',
			},
		],
		requires: [{ ports: ['readBytes', 'xlsx'] }],
		select: (context) =>
			importMode(context) === 'overwrite'
				? ['listSheets', 'readSpreadsheetValues', 'addSheet', 'writeSpreadsheetValues']
				: ['listSheets', 'addSheet', 'appendSpreadsheetValues'],
		adjustRisk: {
			risk: (context) => (importMode(context) === 'overwrite' ? 'high-risk-write' : 'write'),
			confirmText:
				'requires --yes and a writable service; --mode overwrite is a high-risk write that also requires ' +
				'--confirm-high-risk, and --replace-formulas when the range written holds Feishu formulas',
		},
		async steps(context) {
			const token = spreadsheet(context);
			const mode = importMode(context);
			const chosen = feishuEnum(context.options, 'insert-data-option', s.FeishuSheetInsertDataOptionSchema.options);
			if (chosen && mode === 'overwrite')
				throw new ServiceCliInputError('--insert-data-option applies to --mode append only');
			// Feishu's own default (OVERWRITE) can overwrite rows below the first empty one: insert unless asked not to.
			const insertDataOption = mode === 'append' ? (chosen ?? 'INSERT_ROWS') : undefined;
			const replaceFormulas = context.options['replace-formulas'] === true;
			if (replaceFormulas && mode !== 'overwrite')
				throw new ServiceCliInputError('--replace-formulas applies to --mode overwrite only');
			const names = sheetSelection(context);
			return feishuWriteGridPlan(
				{
					spreadsheetToken: token,
					sheets: await readWorkbook(context, names),
					mode,
					...(insertDataOption ? { insertDataOption } : {}),
					replaceFormulas,
					replaceFormulasName: '--replace-formulas',
				},
				{ progress: (event) => context.progress?.(event.message) },
				{
					append: APPEND_NOTE,
					overwrite: OVERWRITE_NOTE,
					preview: PREVIEW_NOTE,
					previewOverwrite: PREVIEW_OVERWRITE_NOTE,
				},
			);
		},
	},
);

export const feishuSheetsXlsxCommands = [feishuSheetsExportCommand, feishuSheetsDiffCommand, feishuSheetsImportCommand];
