import { z } from 'zod';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { FEISHU_SHEETS_MAX_CELL, feishuColumnLetters, feishuColumnNumber, feishuSheetBatches } from '../sheets-values';
import {
	FEISHU_SHEETS_READ_BLOCK_CELLS,
	FEISHU_SHEETS_READ_MAX_CELLS,
	feishuRowsSize,
	feishuSheetFormulaCell,
	feishuSheetPlainCell,
	feishuTrimRows,
} from '../sheets-xlsx';
import { type FeishuBinding, type FeishuFlowOptions, feishuAsRecord, feishuBindFlow, feishuCallTool } from './bind';
import {
	type FeishuFlowPreview,
	type FeishuPlan,
	type FeishuPlanDone,
	type FeishuPlanRead,
	type FeishuStep,
	feishuRunPlan,
	feishuStep,
} from './plan';
import { FeishuFlowInputError } from './report';

/**
 * Sheet values as grids: the sheets of a spreadsheet read whole in row blocks (values, and the formula cells in a second
 * read), and grids written back into the sheets of the same title through the Sheets v2 batches. An XLSX or CSV codec is
 * the caller's (the CLI's host port): this layer only sees cell values. Cell and limit rules are in `sheets-xlsx.ts`.
 */

/** One cell: text, a number, a boolean, or `null` for an empty cell (an XLSX workbook cell). */
export type FeishuGridCell = string | number | boolean | null;

/** A grid to write: its sheet title, the cells from A1 row by row, and (for the report) what its source left out. */
export interface FeishuGridSheet {
	name: string;
	rows: FeishuGridCell[][];
	/** Cells with a formula in the source; `rows` holds their saved results. */
	formulas?: number;
	/** Merged ranges in the source. */
	merges?: number;
}

const MAX_CELLS_TEXT = FEISHU_SHEETS_READ_MAX_CELLS.toLocaleString('en-US');
const SHEET_ID = /^[A-Za-z0-9_-]{1,64}$/u;
const SheetIdFormat = z.string().regex(SHEET_ID);
/** The sheet ID a preview or a check stands in with before the real one exists. */
const PLACEHOLDER = 'SHEET0';

/** A sheet of the spreadsheet as `listSheets` gives it; `grid` is false for an embedded Base or another kind. */
export interface FeishuSheetEntry {
	sheetId: string;
	title: string;
	grid: boolean;
	rows?: number;
	columns?: number;
}

/** One `readSpreadsheetValues` call, bound to the caller of the run. */
export type FeishuValuesReader = (input: FeishuServiceInputs['readSpreadsheetValues']) => Promise<unknown>;

const invalidSheets = () =>
	new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Invalid Feishu sheet list');
const invalidValues = () =>
	new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu returned values outside the range read');

/** The listed sheets, with their IDs checked and their grid sizes when Feishu gives them. */
export function feishuSheetEntries(output: unknown): FeishuSheetEntry[] {
	const sheets = feishuAsRecord(output).sheets;
	if (!Array.isArray(sheets)) throw invalidSheets();
	const count = (value: unknown) =>
		typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
	return sheets.map((raw) => {
		const sheet = feishuAsRecord(raw);
		if (typeof sheet.sheet_id !== 'string' || !SHEET_ID.test(sheet.sheet_id)) throw invalidSheets();
		const grid = feishuAsRecord(sheet.grid_properties);
		const rows = count(grid.row_count);
		const columns = count(grid.column_count);
		return {
			sheetId: sheet.sheet_id,
			title: typeof sheet.title === 'string' ? sheet.title : '',
			grid: sheet.resource_type === undefined || sheet.resource_type === 'sheet',
			...(rows === undefined ? {} : { rows }),
			...(columns === undefined ? {} : { columns }),
		};
	});
}

/** The sheets of a spreadsheet, as the bound caller. */
export async function feishuListSheets(
	client: IFeishuService,
	token: string,
	binding: FeishuBinding,
	signal?: AbortSignal,
) {
	return feishuSheetEntries(
		await feishuCallTool(client, 'listSheets', { spreadsheetToken: token }, { signal, ...binding }),
	);
}

/** Refuse, before any value is read, sheets without a grid size or more grid cells than one run reads. */
export function feishuCheckGrids(sheets: readonly FeishuSheetEntry[], remedy: string): void {
	let cells = 0;
	for (const sheet of sheets) {
		if (sheet.rows === undefined || sheet.columns === undefined)
			throw new FeishuServiceError(FeishuServiceErrorCodes.OperationFailed, 'Feishu did not give the size of a sheet');
		cells += sheet.rows * sheet.columns;
	}
	if (cells > FEISHU_SHEETS_READ_MAX_CELLS)
		throw new FeishuFlowInputError(`The sheets hold more than ${MAX_CELLS_TEXT} grid cells; ${remedy}`);
}

/**
 * Rows 1..`height` of columns A..`width` of a sheet, read in blocks of whole rows of about
 * {@link FEISHU_SHEETS_READ_BLOCK_CELLS} cells with one rendering, as the caller's reads are bound. Each row Feishu
 * answers with goes to `visit` with its 0-based row and the 0-based column of its first value. A block placed outside
 * the range asked for is an error, never shifted silently. Returns the number of reads.
 */
async function readBlocks(
	readValues: FeishuValuesReader,
	token: string,
	sheetId: string,
	size: { height: number; width: number },
	render: Pick<FeishuServiceInputs['readSpreadsheetValues'], 'valueRenderOption' | 'dateTimeRenderOption'>,
	visit: (row: number, column: number, values: readonly unknown[]) => void,
): Promise<number> {
	const { height, width } = size;
	let reads = 0;
	if (!height || !width) return reads;
	const block = Math.max(1, Math.floor(FEISHU_SHEETS_READ_BLOCK_CELLS / width));
	const last = feishuColumnLetters(width);
	for (let top = 1; top <= height; top += block) {
		const bottom = Math.min(height, top + block - 1);
		const output = feishuAsRecord(
			await readValues({ spreadsheetToken: token, range: `${sheetId}!A${top}:${last}${bottom}`, ...render }),
		);
		reads++;
		const valueRange = feishuAsRecord(output.valueRange);
		const values = valueRange.values ?? [];
		// The values start at the range Feishu answers with, which may begin after the one asked for.
		const start =
			typeof valueRange.range === 'string' ? /!([A-Z]{1,3})([1-9][0-9]{0,6})/u.exec(valueRange.range) : null;
		const row = start ? Number(start[2]) : top;
		const column = start ? feishuColumnNumber(start[1]!) : 1;
		if (!Array.isArray(values) || row < top || row + values.length - 1 > bottom) throw invalidValues();
		values.forEach((entry, offset) => {
			if (!Array.isArray(entry) || column - 1 + entry.length > width) throw invalidValues();
			visit(row - 1 + offset, column - 1, entry);
		});
	}
	return reads;
}

/** Numbers unformatted and dates as Feishu formats them: the values every command compares or exports. */
const VALUES_VIEW = { valueRenderOption: 'UnformattedValue', dateTimeRenderOption: 'FormattedString' } as const;
/** Formulas as their text instead of their results, to find which cells hold one. */
const FORMULA_VIEW = { valueRenderOption: 'Formula' } as const;

/**
 * Every cell of a sheet's grid in plain form ({@link feishuSheetPlainCell}), trailing empty cells and rows dropped.
 */
export async function feishuReadSheetGrid(
	readValues: FeishuValuesReader,
	token: string,
	sheet: FeishuSheetEntry,
): Promise<{ rows: FeishuGridCell[][]; projected: number; reads: number }> {
	const rows: (FeishuGridCell[] | undefined)[] = [];
	let projected = 0;
	const size = { height: sheet.rows ?? 0, width: sheet.columns ?? 0 };
	const reads = await readBlocks(readValues, token, sheet.sheetId, size, VALUES_VIEW, (row, column, values) => {
		const cells: FeishuGridCell[] = Array.from({ length: column }, () => null);
		for (const value of values) {
			const plain = feishuSheetPlainCell(value);
			if (plain.projected) projected++;
			cells.push(plain.cell);
		}
		rows[row] = cells;
	});
	return { rows: feishuTrimRows(rows), projected, reads };
}

/** The cells of rows 1..`height` and columns A..`width` that hold a formula ({@link feishuSheetFormulaCell}), 0-based. */
export async function feishuReadFormulaCells(
	readValues: FeishuValuesReader,
	token: string,
	sheetId: string,
	size: { height: number; width: number },
): Promise<{ cells: [number, number][]; reads: number }> {
	const cells: [number, number][] = [];
	const reads = await readBlocks(readValues, token, sheetId, size, FORMULA_VIEW, (row, column, values) => {
		values.forEach((value, offset) => {
			if (feishuSheetFormulaCell(value)) cells.push([row, column + offset]);
		});
	});
	return { cells, reads };
}

/** `readSpreadsheetValues` bound to the caller of the first call. */
export const feishuBoundValuesReader =
	(client: IFeishuService, binding: FeishuBinding, signal?: AbortSignal): FeishuValuesReader =>
	(input) =>
		feishuCallTool(client, 'readSpreadsheetValues', input, { signal, ...binding });

/**
 * The sheets a read takes: `selection` names each by its sheet ID, or else by its exact title (`name` is how a
 * refusal names the selection, `--sheet` in the CLI); without it, every grid sheet. A non-grid sheet named explicitly
 * is refused; left out otherwise and counted.
 */
export function feishuSelectSheets(
	listed: readonly FeishuSheetEntry[],
	selection: readonly string[] | undefined,
	name = 'sheet',
) {
	if (!selection) {
		const grids = listed.filter((sheet) => sheet.grid);
		if (!grids.length) throw new FeishuFlowInputError('The spreadsheet has no grid sheet to export');
		return { sheets: grids, skipped: listed.length - grids.length };
	}
	const sheets = selection.map((value, index) => {
		const byId = listed.find((sheet) => sheet.sheetId === value);
		const byTitle = listed.filter((sheet) => sheet.title === value);
		if (!byId && byTitle.length > 1)
			throw new FeishuFlowInputError(`${name} ${index + 1} names more than one sheet; give its sheet ID`);
		const sheet = byId ?? byTitle[0];
		if (!sheet) throw new FeishuFlowInputError(`${name} ${index + 1} is not a sheet of the spreadsheet`);
		if (!sheet.grid) throw new FeishuFlowInputError(`${name} ${index + 1} is not a grid sheet`);
		return sheet;
	});
	if (new Set(sheets.map((sheet) => sheet.sheetId)).size !== sheets.length)
		throw new FeishuFlowInputError(`${name} names the same sheet twice`);
	return { sheets, skipped: 0 };
}

/** The spreadsheet sheet a grid matches by its exact title; two of the same title are refused. */
export function feishuMatchSheetTitle(listed: readonly FeishuSheetEntry[], name: string, position: number) {
	const found = listed.filter((entry) => entry.title === name);
	if (found.length > 1)
		throw new FeishuFlowInputError(`Workbook sheet ${position} matches more than one sheet of the spreadsheet`);
	return found[0];
}

export interface FeishuReadGridInput {
	spreadsheetToken: string;
	/** The sheets by sheet ID or exact title, in this order; every grid sheet when omitted. */
	sheets?: readonly string[];
	/** Also find the cells that hold a formula (a second read of each sheet, in the formula view). */
	formulas?: boolean;
	/** A check of the selected sheets before any value is read (at most one for a CSV, say). */
	check?(sheets: readonly FeishuSheetEntry[]): void;
	/** How refusals name the selection (`--sheet` in the CLI); `sheet` by default. */
	selectionName?: string;
	/** What a refusal of too many grid cells suggests. */
	remedy?: string;
	/** How progress names the flow. */
	label?: string;
}

export interface FeishuReadGridSheet extends FeishuSheetEntry {
	/** The cells in plain form, trailing empty cells and rows dropped. */
	cells: FeishuGridCell[][];
	/** Cells whose value had to be projected to text (links, mentions). */
	projected: number;
	/** The 0-based cells holding a formula, with `formulas`. */
	formulaCells?: [number, number][];
}

/**
 * The values of a spreadsheet's sheets as grids, as one caller: the sheets listed, selected and checked against the
 * read bound (at most 2 million grid cells) before any value is read, then each read in row blocks. Progress goes to
 * `ports.progress`. An XLSX or CSV encoding of the grids is the caller's.
 */
export async function feishuReadGrid(
	service: IFeishuService,
	input: FeishuReadGridInput,
	options: Omit<FeishuFlowOptions, 'dryRun'> = {},
): Promise<{ sheets: FeishuReadGridSheet[]; skipped: number; reads: number }> {
	const { spreadsheetToken: token, label = 'sheets read' } = input;
	const { signal } = options;
	const call = await feishuBindFlow(service, options);
	const binding = { context: call.context };
	const listed = await feishuListSheets(service, token, binding, signal);
	const { sheets, skipped } = feishuSelectSheets(listed, input.sheets, input.selectionName);
	input.check?.(sheets);
	feishuCheckGrids(sheets, input.remedy ?? 'read fewer sheets');
	const readValues = feishuBoundValuesReader(service, binding, signal);
	const read: FeishuReadGridSheet[] = [];
	let reads = 0;
	for (const [index, sheet] of sheets.entries()) {
		const grid = await feishuReadSheetGrid(readValues, token, sheet);
		reads += grid.reads;
		const formulas = input.formulas
			? await feishuReadFormulaCells(readValues, token, sheet.sheetId, {
					height: sheet.rows ?? 0,
					width: sheet.columns ?? 0,
				})
			: undefined;
		reads += formulas?.reads ?? 0;
		read.push({
			...sheet,
			cells: grid.rows,
			projected: grid.projected,
			...(formulas ? { formulaCells: formulas.cells } : {}),
		});
		options.ports?.progress?.({
			message: `Feishu ${label}: read sheet ${index + 1} of ${sheets.length}`,
			done: index + 1,
			total: sheets.length,
		});
	}
	return { sheets: read, skipped, reads };
}

export const FEISHU_GRID_WRITE_MODES = ['append', 'overwrite'] as const;
export type FeishuGridWriteMode = (typeof FEISHU_GRID_WRITE_MODES)[number];

/** One grid ready to write: its batches over a placeholder sheet ID, checked against the v2 limits. */
export interface FeishuGridImport {
	position: number;
	name: string;
	rows: number;
	columns: number;
	formulas: number;
	merges: number;
	batches: { first: number; last: number; columns: number; cells: string; rows: FeishuGridCell[][] }[];
}

/** Check one grid (its title and cells) and split it into the v2 batches for `mode`. */
export function feishuGridImport(sheet: FeishuGridSheet, index: number, mode: FeishuGridWriteMode): FeishuGridImport {
	const position = index + 1;
	if (!sheet.name || sheet.name !== sheet.name.trim())
		throw new FeishuFlowInputError(`Workbook sheet ${position} has a name with leading or trailing spaces`);
	for (const row of sheet.rows)
		for (const cell of row)
			if (typeof cell === 'string' && cell.length > FEISHU_SHEETS_MAX_CELL)
				throw new FeishuFlowInputError(
					`Workbook sheet ${position} has a cell with more than ${FEISHU_SHEETS_MAX_CELL} characters`,
				);
	const size = feishuRowsSize(sheet.rows);
	const base = { position, name: sheet.name, ...size, formulas: sheet.formulas ?? 0, merges: sheet.merges ?? 0 };
	if (!size.rows || !size.columns) return { ...base, batches: [] };
	// An overwrite covers the file's whole range, its empty cells included, so every row is as wide as the widest.
	const rows =
		mode === 'overwrite'
			? sheet.rows.map((row) => [...row, ...Array.from({ length: size.columns - row.length }, () => null)])
			: sheet.rows;
	try {
		const fit = mode === 'overwrite' ? 'rows-and-columns' : 'columns';
		const batches = feishuSheetBatches({ sheet: PLACEHOLDER, column: 1, row: 1 }, rows, fit);
		return {
			...base,
			batches: batches.map((batch) => ({
				first: batch.first,
				last: batch.last,
				columns: batch.columns,
				cells: batch.range.slice(batch.range.indexOf('!') + 1),
				rows: batch.rows,
			})),
		};
	} catch (error) {
		if (error instanceof FeishuServiceError)
			throw new FeishuFlowInputError(`Workbook sheet ${position}: ${error.message}`);
		throw error;
	}
}

/** Where each grid goes: an existing sheet ID, a sheet to add at `add`, or nowhere (an empty grid). */
type GridTarget = string | { add: number } | undefined;

/** The steps of a grid write: per grid with values, an `addSheet` when it is new, then its value batches in order. */
function gridSteps(
	token: string,
	sheets: readonly FeishuGridImport[],
	targets: readonly GridTarget[],
	mode: FeishuGridWriteMode,
	insertDataOption: 'OVERWRITE' | 'INSERT_ROWS' | undefined,
): FeishuStep[] {
	const steps: FeishuStep[] = [];
	for (const [index, sheet] of sheets.entries()) {
		const target = targets[index];
		if (!sheet.batches.length || target === undefined) continue;
		const produced = `sheet${sheet.position}`;
		const added = typeof target === 'object';
		if (added)
			steps.push(
				feishuStep({
					tool: 'addSheet',
					label: `sheet ${sheet.position}: add`,
					input: () => ({ spreadsheetToken: token, title: sheet.name, index: target.add }),
					produces: {
						name: produced,
						format: SheetIdFormat,
						placeholder: PLACEHOLDER,
						read: (output) => {
							const replies = feishuAsRecord(output).replies;
							const reply = Array.isArray(replies) ? feishuAsRecord(replies[0]) : {};
							return feishuAsRecord(feishuAsRecord(reply.addSheet).properties).sheetId;
						},
					},
				}),
			);
		const sheetId = (values: Readonly<Record<string, string>>) => (added ? values[produced]! : target);
		const uses = added ? { uses: [produced] } : {};
		for (const batch of sheet.batches) {
			const label = `sheet ${sheet.position}: rows ${batch.first}..${batch.last}`;
			const range = (values: Readonly<Record<string, string>>) => `${sheetId(values)}!${batch.cells}`;
			steps.push(
				mode === 'overwrite'
					? feishuStep({
							tool: 'writeSpreadsheetValues',
							label,
							...uses,
							input: (values) => ({ spreadsheetToken: token, range: range(values), values: batch.rows }),
						})
					: feishuStep({
							tool: 'appendSpreadsheetValues',
							label,
							...uses,
							input: (values) => ({
								spreadsheetToken: token,
								range: range(values),
								values: batch.rows,
								insertDataOption,
							}),
						}),
			);
		}
	}
	return steps;
}

export interface FeishuWriteGridInput {
	spreadsheetToken: string;
	/** Grids by sheet title: each goes into the sheet of the same exact title, or a new sheet added after the others. */
	sheets: readonly FeishuGridSheet[];
	/** `append` (default: the first empty rows) or `overwrite` (from A1 over the grid's range). */
	mode?: FeishuGridWriteMode;
	/** For append: `INSERT_ROWS` (default; nothing is overwritten) or `OVERWRITE`. */
	insertDataOption?: 'OVERWRITE' | 'INSERT_ROWS';
	/** For overwrite: replace the Feishu formula cells in the range written; without it such a cell stops the write. */
	replaceFormulas?: boolean;
	/** How refusals name the formula override (`--replace-formulas` in the CLI). */
	replaceFormulasName?: string;
}

/** The plan of a grid write, its summary once done, and what a preview shows. */
export function feishuWriteGridPlan(
	input: FeishuWriteGridInput,
	ports: FeishuFlowOptions['ports'] = {},
	/** The notes the summary and the preview carry, by mode (the CLI explains its options there). */
	notes?: { append: string; overwrite: string; preview: string; previewOverwrite: string },
): FeishuPlan & { summary(done: FeishuPlanDone): Record<string, unknown> } {
	const token = input.spreadsheetToken;
	const mode = input.mode ?? 'append';
	if (input.insertDataOption && mode === 'overwrite')
		throw new FeishuFlowInputError('The insert data option applies to append only');
	if (input.replaceFormulas && mode !== 'overwrite')
		throw new FeishuFlowInputError('Replacing formulas applies to overwrite only');
	// Feishu's own default (OVERWRITE) can overwrite rows below the first empty one: insert unless asked not to.
	const insertDataOption = mode === 'append' ? (input.insertDataOption ?? 'INSERT_ROWS') : undefined;
	const replaceFormulas = input.replaceFormulas === true;
	const replaceName = input.replaceFormulasName ?? 'replaceFormulas';
	const sheets = input.sheets.map((sheet, index) => feishuGridImport(sheet, index, mode));
	if (!sheets.some((sheet) => sheet.batches.length))
		throw new FeishuFlowInputError('The selected workbook sheets are empty; nothing to import');
	let targets: GridTarget[] = [];
	let labels: string[] = [];
	/** Formula cells an overwrite replaces, by grid index, and the reads that found them. */
	let replaced: number[] = [];
	let reads = 0;
	const summary = (done: FeishuPlanDone) => ({
		spreadsheetToken: token,
		mode,
		sheets: sheets.map((sheet, index) => {
			const target = targets[index];
			const sheetId = typeof target === 'object' ? done.values[`sheet${sheet.position}`] : target;
			return {
				name: sheet.name,
				...(sheetId ? { sheetId } : {}),
				created: typeof target === 'object',
				rows: sheet.rows,
				columns: sheet.columns,
				batches: sheet.batches.length,
				...(sheet.formulas ? { formulas: sheet.formulas } : {}),
				...(sheet.merges ? { merges: sheet.merges } : {}),
				...(replaced[index] ? { replacedFormulas: replaced[index] } : {}),
			};
		}),
		steps: done.steps,
		...(mode === 'overwrite' ? { replacedFormulas: replaced.reduce((total, count) => total + count, 0), reads } : {}),
		...(notes ? { note: mode === 'overwrite' ? notes.overwrite : notes.append } : {}),
	});
	/**
	 * The formula cells of the range each existing sheet is written over (the grid's range within its sheet), read in
	 * the formula view before any write; any of them stops the write unless `replaceFormulas`.
	 */
	const checkFormulas = async (read: FeishuPlanRead, listed: readonly FeishuSheetEntry[]) => {
		const readValues: FeishuValuesReader = (request) => read('readSpreadsheetValues', request);
		const checked = sheets.filter((sheet, index) => typeof targets[index] === 'string' && sheet.batches.length);
		for (const [done, sheet] of checked.entries()) {
			const entry = listed.find((item) => item.sheetId === targets[sheet.position - 1])!;
			const size = {
				height: Math.min(sheet.rows, entry.rows ?? sheet.rows),
				width: Math.min(sheet.columns, entry.columns ?? sheet.columns),
			};
			const found = await feishuReadFormulaCells(readValues, token, entry.sheetId, size);
			reads += found.reads;
			replaced[sheet.position - 1] = found.cells.length;
			ports.progress?.({
				message: `Feishu sheets import: checked sheet ${done + 1} of ${checked.length} for formulas`,
				done: done + 1,
				total: checked.length,
			});
		}
		const total = replaced.reduce((sum, count) => sum + count, 0);
		if (!total || replaceFormulas) return;
		const where = sheets
			.filter((sheet) => replaced[sheet.position - 1])
			.map((sheet) => `sheet ${sheet.position}: ${replaced[sheet.position - 1]}`)
			.join(', ');
		throw new FeishuFlowInputError(
			`${mode === 'overwrite' && input.replaceFormulasName ? '--mode overwrite' : 'An overwrite'} would replace ${total} Feishu formula cell${total === 1 ? '' : 's'} with static values ` +
				`(workbook ${where}); nothing was written; pass ${replaceName} to replace them`,
		);
	};
	return {
		summary,
		async build(read) {
			const listed = feishuSheetEntries(await read('listSheets', { spreadsheetToken: token }));
			let added = 0;
			targets = sheets.map((sheet) => {
				const found = feishuMatchSheetTitle(listed, sheet.name, sheet.position);
				if (found && !found.grid)
					throw new FeishuFlowInputError(`Workbook sheet ${sheet.position} matches a sheet that is not a grid`);
				if (found) return found.sheetId;
				// A new sheet goes after the existing ones, in order; an empty one is never added.
				return sheet.batches.length ? { add: listed.length + added++ } : undefined;
			});
			replaced = sheets.map(() => 0);
			// An append is not checked: where Feishu puts its rows is known only once it runs.
			if (mode === 'overwrite') await checkFormulas(read, listed);
			const steps = gridSteps(token, sheets, targets, mode, insertDataOption);
			labels = steps.map((step) => step.label ?? step.tool);
			return steps;
		},
		preview: () => ({
			steps: gridSteps(
				token,
				sheets,
				sheets.map(() => PLACEHOLDER),
				mode,
				insertDataOption,
			),
			info: {
				mode,
				...(replaceFormulas ? { replaceFormulas } : {}),
				// Positions and sizes only: no sheet names or cell values.
				sheets: sheets.map((sheet) => ({
					sheet: sheet.position,
					rows: sheet.rows,
					columns: sheet.columns,
					batches: sheet.batches.length,
					...(sheet.formulas ? { formulas: sheet.formulas } : {}),
					...(sheet.merges ? { merges: sheet.merges } : {}),
				})),
				...(notes ? { note: mode === 'overwrite' ? notes.previewOverwrite : notes.preview } : {}),
			},
		}),
		progress(completed) {
			const done = completed
				? `completed ${completed} of ${labels.length} steps (through ${labels[completed - 1]})`
				: `completed none of ${labels.length} steps`;
			return mode === 'append'
				? `${done}; rerunning will append again`
				: `${done}; rerunning writes the same cells again`;
		},
		detail: (completed) => ({ completed, steps: labels.length, sheets: targets.length }),
		finalize: {
			run: async (done) => summary(done),
			skipped: (done, reason) => ({ reason, ...summary(done) }),
		},
	};
}

/** Every tool a grid write may call, by mode. */
export const FEISHU_GRID_WRITE_TOOLS = {
	append: ['listSheets', 'addSheet', 'appendSpreadsheetValues'],
	overwrite: ['listSheets', 'readSpreadsheetValues', 'addSheet', 'writeSpreadsheetValues'],
} as const;

/**
 * Write grids into the sheets of the same exact title (a title no sheet has is added), as one caller: `append` fills
 * the first empty rows (inserting rows by default), `overwrite` writes from A1 over each grid's range after reading it
 * in the formula view (a Feishu formula there stops it before any write unless `replaceFormulas`). More than 5000
 * rows go in row batches. A failure partway throws a {@link FeishuFlowError} saying which steps completed. A dry run
 * previews the batches without reading anything.
 */
export async function feishuWriteGrid(
	service: IFeishuService,
	input: FeishuWriteGridInput,
	options: FeishuFlowOptions = {},
): Promise<Record<string, unknown> | FeishuFlowPreview> {
	const plan = feishuWriteGridPlan(input, options.ports);
	const mode = input.mode ?? 'append';
	return (await feishuRunPlan(service, 'sheets import', plan, FEISHU_GRID_WRITE_TOOLS[mode], options)) as never;
}
