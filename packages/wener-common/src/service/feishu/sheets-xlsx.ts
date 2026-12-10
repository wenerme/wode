import type { ServiceCliXlsxCell } from '../cli/ServiceCliDefinition';
import { feishuCsvRow } from './base-values';
import { feishuColumnLetters } from './sheets-values';

/**
 * Pure rules for Sheets and local XLSX round trips (`sheets export|diff|import`): limits, the plain form of a cell read
 * from Feishu, the text a cell compares and exports as, XLSX sheet names, the cell comparison and CSV. No I/O.
 */

const MIB = 1024 * 1024;
/** The largest local XLSX read for an import or a diff. */
export const FEISHU_SHEETS_XLSX_MAX_BYTES = 64 * MIB;
/**
 * Cells parsed at most from a local XLSX: the used ranges of the sheets read (rows times the widest row, from A1),
 * together.
 */
export const FEISHU_SHEETS_XLSX_MAX_CELLS = 500_000;
/** Grid cells (rows times columns of each sheet's grid) read at most from Feishu for one export or diff. */
export const FEISHU_SHEETS_READ_MAX_CELLS = 2_000_000;
/** Cells one read asks for: a sheet is read in blocks of whole rows of about this size, far below a 10 MB response. */
export const FEISHU_SHEETS_READ_BLOCK_CELLS = 20_000;
/** The largest export file. */
export const FEISHU_SHEETS_EXPORT_MAX_BYTES = 256 * MIB;
/** What one XLSX worksheet holds: characters a cell, rows, columns and characters of its name. */
export const FEISHU_XLSX_MAX_TEXT = 32_767;
export const FEISHU_XLSX_MAX_ROWS = 1_048_576;
export const FEISHU_XLSX_MAX_COLUMNS = 16_384;
export const FEISHU_XLSX_MAX_NAME = 31;
/** Changed cells listed per sheet by default and at most; the count is always complete. */
export const FEISHU_SHEETS_DIFF_SAMPLES = 20;
export const FEISHU_SHEETS_DIFF_SAMPLES_MAX = 1000;

const isRecord = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * A cell as Feishu returns it (read with `UnformattedValue` and dates as `FormattedString`) in plain form: text,
 * numbers and booleans as they are, empty text as empty, and an object or a list (a link, a mention, rich text
 * segments) as its text, which `projected` reports. One without text becomes its compact JSON, never nothing.
 */
export function feishuSheetPlainCell(value: unknown): { cell: ServiceCliXlsxCell; projected: boolean } {
	if (value === undefined || value === null || value === '') return { cell: null, projected: false };
	if (typeof value === 'string' || typeof value === 'boolean') return { cell: value, projected: false };
	if (typeof value === 'number') return { cell: Number.isFinite(value) ? value : String(value), projected: false };
	if (Array.isArray(value) && value.length && value.every((part) => isRecord(part) && typeof part.text === 'string'))
		return { cell: value.map((part) => (part as { text: string }).text).join(''), projected: true };
	if (isRecord(value) && typeof value.text === 'string') return { cell: value.text, projected: true };
	return { cell: JSON.stringify(value), projected: true };
}

/**
 * Whether a cell read with `valueRenderOption=Formula` holds a formula: text starting with `=` or a formula object. That
 * view cannot tell a formula from text stored literally with a leading `=`, so such text counts as a formula: a check
 * built on it may refuse too much, never too little.
 */
export function feishuSheetFormulaCell(value: unknown): boolean {
	if (typeof value === 'string') return value.startsWith('=');
	return isRecord(value) && value.type === 'formula';
}

/** The text a cell compares and exports to CSV as: empty, the text, a number in its shortest form, TRUE or FALSE. */
export function feishuCellText(cell: ServiceCliXlsxCell | undefined): string {
	if (cell === null || cell === undefined) return '';
	if (typeof cell === 'boolean') return cell ? 'TRUE' : 'FALSE';
	return String(cell);
}

const empty = (cell: ServiceCliXlsxCell | undefined) => cell === null || cell === undefined || cell === '';

/** The rows without trailing empty cells, then without trailing empty rows; the input is not changed. */
export function feishuTrimRows(rows: readonly (readonly (ServiceCliXlsxCell | undefined)[] | undefined)[]) {
	const out: ServiceCliXlsxCell[][] = [];
	let used = 0;
	for (const row of rows) {
		let end = row?.length ?? 0;
		while (end > 0 && empty(row![end - 1])) end--;
		const kept = Array.from({ length: end }, (_, index) => row![index] ?? null);
		out.push(kept);
		if (end) used = out.length;
	}
	return out.slice(0, used);
}

/** Rows and the widest row of a block of cells. */
export function feishuRowsSize(rows: readonly (readonly unknown[])[]): { rows: number; columns: number } {
	let columns = 0;
	for (const row of rows) if (row.length > columns) columns = row.length;
	return { rows: rows.length, columns };
}

/** At most `max` UTF-16 units of `text`, never splitting a surrogate pair. */
function truncate(text: string, max: number): string {
	let out = '';
	for (const character of text) {
		if (out.length + character.length > max) break;
		out += character;
	}
	return out;
}

/**
 * XLSX sheet names for Feishu sheet titles, in order: characters XLSX forbids (`[]:*?/\` and control characters) become
 * `_`, quotes at either end are dropped, a name is cut to 31 characters, an empty one becomes `SheetN`, and a name equal
 * to an earlier one ignoring case gets a ` (2)`, ` (3)` … suffix.
 */
export function feishuXlsxSheetNames(titles: readonly string[]): string[] {
	const used = new Set<string>();
	return titles.map((title, index) => {
		let base = truncate(
			title.replace(/[[\]:*?/\\\u0000-\u001f\u007f]/gu, '_').replace(/^'+|'+$/gu, ''),
			FEISHU_XLSX_MAX_NAME,
		);
		if (!base.trim()) base = `Sheet${index + 1}`;
		let name = base;
		for (let suffix = 2; used.has(name.toLowerCase()); suffix++)
			name = `${truncate(base, FEISHU_XLSX_MAX_NAME - ` (${suffix})`.length)} (${suffix})`;
		used.add(name.toLowerCase());
		return name;
	});
}

/** Characters an XLSX file (XML 1.0) cannot hold: control characters other than tab, LF and CR, and lone surrogates. */
const XML_UNSAFE =
	/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;

/** Whether a text fits one XLSX cell: its length and its characters. */
export function feishuXlsxTextProblem(text: string): 'text' | 'character' | undefined {
	if (text.length > FEISHU_XLSX_MAX_TEXT) return 'text';
	return XML_UNSAFE.test(text) ? 'character' : undefined;
}

/** Whether the cells fit one XLSX worksheet: rows, columns, text length and characters. */
export function feishuXlsxFits(
	rows: readonly (readonly ServiceCliXlsxCell[])[],
): 'rows' | 'columns' | 'text' | 'character' | undefined {
	if (rows.length > FEISHU_XLSX_MAX_ROWS) return 'rows';
	for (const row of rows) {
		if (row.length > FEISHU_XLSX_MAX_COLUMNS) return 'columns';
		for (const cell of row) {
			const problem = typeof cell === 'string' ? feishuXlsxTextProblem(cell) : undefined;
			if (problem) return problem;
		}
	}
	return undefined;
}

export interface FeishuSheetCellChange {
	/** The A1 name of the cell. */
	cell: string;
	source: string;
	target: string;
}

export interface FeishuSheetComparison {
	/** The compared extent: the larger of both sides in rows and in columns. */
	rows: number;
	columns: number;
	changedCells: number;
	/**
	 * Cells that compare the same as text but hold different types (a number and text, a boolean and text); they do not
	 * count as changed.
	 */
	typeChangedCells: number;
	/** The first changed cells, row by row, at most the requested number. */
	samples: FeishuSheetCellChange[];
}

const cellType = (cell: ServiceCliXlsxCell | undefined) => (empty(cell) ? 'empty' : typeof cell);

/**
 * Compare two blocks of cells from A1 by their text ({@link feishuCellText}) over the extent of both; a type difference
 * alone is counted apart and leaves the cell unchanged.
 */
export function feishuCompareSheetCells(
	source: readonly (readonly ServiceCliXlsxCell[])[],
	target: readonly (readonly ServiceCliXlsxCell[])[],
	maxSamples: number,
): FeishuSheetComparison {
	const rows = Math.max(source.length, target.length);
	const columns = Math.max(feishuRowsSize(source).columns, feishuRowsSize(target).columns);
	const samples: FeishuSheetCellChange[] = [];
	let changedCells = 0;
	let typeChangedCells = 0;
	for (let row = 0; row < rows; row++) {
		const left = source[row];
		const right = target[row];
		for (let column = 0; column < columns; column++) {
			const a = feishuCellText(left?.[column]);
			const b = feishuCellText(right?.[column]);
			if (a === b) {
				if (cellType(left?.[column]) !== cellType(right?.[column])) typeChangedCells++;
				continue;
			}
			changedCells++;
			if (samples.length < maxSamples)
				samples.push({ cell: `${feishuColumnLetters(column + 1)}${row + 1}`, source: a, target: b });
		}
	}
	return { rows, columns, changedCells, typeChangedCells, samples };
}

/**
 * Of the target's formula cells (0-based row and column), those inside the source's range (rows times its widest row,
 * from A1) whose text compares the same: cells a comparison shows unchanged that an overwrite from the source replaces
 * with a static value.
 */
export function feishuSameFormulaCells(
	source: readonly (readonly ServiceCliXlsxCell[])[],
	target: readonly (readonly ServiceCliXlsxCell[])[],
	formulas: readonly (readonly [number, number])[],
): number {
	const { rows, columns } = feishuRowsSize(source);
	let same = 0;
	for (const [row, column] of formulas)
		if (
			row < rows &&
			column < columns &&
			feishuCellText(source[row]?.[column]) === feishuCellText(target[row]?.[column])
		)
			same++;
	return same;
}

/**
 * One sheet as CSV: RFC 4180, every row as wide as the widest, cells by {@link feishuCellText}, CRLF line ends, UTF-8
 * without a BOM. `undefined` when it would exceed `maxBytes`; nothing is cut short.
 */
export function feishuEncodeSheetCsv(
	rows: readonly (readonly ServiceCliXlsxCell[])[],
	maxBytes: number,
): Uint8Array | undefined {
	const { columns } = feishuRowsSize(rows);
	const encoder = new TextEncoder();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (const row of rows) {
		const bytes = encoder.encode(
			feishuCsvRow(Array.from({ length: columns }, (_, index) => feishuCellText(row[index]))),
		);
		size += bytes.byteLength;
		if (size > maxBytes) return undefined;
		chunks.push(bytes);
	}
	const content = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		content.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return content;
}
