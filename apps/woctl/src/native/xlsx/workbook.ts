import { CliUsageError } from '@wener/common/cli';
import type {
	ServiceCliXlsx,
	ServiceCliXlsxCell,
	ServiceCliXlsxReadOptions,
	ServiceCliXlsxSheet,
	ServiceCliXlsxSheetInput,
	ServiceCliXlsxWorkbook,
} from '@wener/common/service/cli';
import type { ExcelizeFile } from 'common/xlsx';

/**
 * The Node host's XLSX codec (`ServiceCliXlsx`) on excelize-wasm, loaded on first use: workbook bytes to cell values
 * and back, with no file access. Failures are usage errors with fixed messages; excelize's own text never reaches them.
 */

/** excelize `CellType`. */
const CELL = { unset: 0, bool: 1, number: 6 } as const;
const NUMBER = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/u;
/** Built-in number formats that show a date or a time (ECMA-376 Part 1, 18.8.30, with the East Asian ones). */
const DATE_FORMATS: ReadonlySet<number> = new Set([
	14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 47, 50, 51, 52, 53, 54, 55, 56, 57, 58,
]);
/** The built-in elapsed time format `[h]:mm:ss`. */
const ELAPSED_FORMAT = 46;
const MAX_TEXT = 32_767;
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
/** Characters XML 1.0 cannot hold: control characters other than tab, LF and CR, and lone surrogates. */
const XML_UNSAFE =
	/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;
const SHEET_NAME_UNSAFE = /[[\]:*?/\\\u0000-\u001f\u007f]/u;

type DateKind = 'date' | 'elapsed' | undefined;

/** Whether a number format shows a date or time (`date`), an elapsed duration (`elapsed`), or neither. */
export function xlsxDateKind(format: { NumFmt?: number; CustomNumFmt?: string } | undefined): DateKind {
	const custom = format?.CustomNumFmt;
	if (custom) {
		// Quoted text, escaped and padding characters are literal; bracketed parts are colours, locales or elapsed units.
		const plain = custom.replace(/"[^"]*"/gu, '').replace(/\\./gu, '').replace(/[_*]./gu, '');
		if (/\[(?:h+|m+|s+)\]/iu.test(plain)) return 'elapsed';
		return /[ymdhs]/iu.test(plain.replace(/\[[^\]]*\]/gu, '')) ? 'date' : undefined;
	}
	const id = format?.NumFmt;
	if (id === ELAPSED_FORMAT) return 'elapsed';
	return id !== undefined && DATE_FORMATS.has(id) ? 'date' : undefined;
}

const pad = (value: number, size = 2) => String(value).padStart(size, '0');

/**
 * A date or time serial as ISO 8601 text: `YYYY-MM-DD`, with ` HH:MM:SS` when it has a time of day, or only the time
 * below one day. The 1900 system keeps Excel's 1900-02-29 (serial 60); `undefined` outside 0 to 9999-12-31.
 */
export function xlsxSerialText(serial: number, date1904: boolean): string | undefined {
	if (!Number.isFinite(serial) || serial < 0 || serial >= (date1904 ? 2_957_004 : 2_958_466)) return undefined;
	let days = Math.floor(serial);
	let seconds = Math.round((serial - days) * 86_400);
	if (seconds === 86_400) {
		days++;
		seconds = 0;
	}
	const time = `${pad(Math.floor(seconds / 3600))}:${pad(Math.floor(seconds / 60) % 60)}:${pad(seconds % 60)}`;
	if (days === 0) return time;
	let date: string;
	if (date1904) date = new Date(Date.UTC(1904, 0, 1 + days)).toISOString().slice(0, 10);
	else if (days === 60) date = '1900-02-29';
	else date = new Date(Date.UTC(1899, 11, (days < 60 ? 31 : 30) + days)).toISOString().slice(0, 10);
	return seconds ? `${date} ${time}` : date;
}

/** A 1-based column and row as an A1 cell name. */
function cellName(column: number, row: number): string {
	let letters = '';
	for (let value = column; value > 0; value = Math.floor((value - 1) / 26))
		letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
	return `${letters}${row}`;
}

/** A `<dimension ref>` (`A1`, `B2:D9`, `$A$1:$C$3`), capturing its last cell. */
const DIMENSION = /^(?:\$?[A-Z]{1,3}\$?[1-9][0-9]{0,6}:)?\$?([A-Z]{1,3})\$?([1-9][0-9]{0,6})$/u;

/**
 * The cells from A1 to the last cell of the used range a sheet declares (its `<dimension>`), found without loading
 * its rows; 0 when it declares none or one that does not parse. A file may omit or understate it, so the rows read
 * are counted again.
 */
function declaredCells(workbook: ExcelizeFile, sheet: string): number {
	const result = workbook.GetSheetDimension(sheet);
	const match = result.error ? null : DIMENSION.exec((result.dimension ?? '').toUpperCase());
	if (!match) return 0;
	let column = 0;
	for (const letter of match[1]!) column = column * 26 + letter.charCodeAt(0) - 64;
	return column * Number(match[2]);
}

async function excelize() {
	const { loadExcelize } = await import('common/xlsx');
	try {
		return await loadExcelize();
	} catch {
		throw new CliUsageError('The XLSX engine could not be loaded');
	}
}

function rowsOf(result: { result: string[][]; error: string | null }): string[][] {
	if (result.error) throw new CliUsageError('Cannot read a sheet of the workbook');
	return result.result ?? [];
}

/** One cell from its raw and its formatted text, by the rules of `ServiceCliXlsxSheet.rows`. */
function cellValue(
	workbook: ExcelizeFile,
	sheet: string,
	cell: string,
	raw: string,
	shown: string,
	date: (cell: string) => DateKind,
	date1904: boolean,
): ServiceCliXlsxCell {
	if (raw === '' && shown === '') return null;
	// Only text that reads as a number can be a number or a boolean; its type tells which ("00123" text stays text).
	const type = NUMBER.test(raw) ? workbook.GetCellType(sheet, cell) : undefined;
	if (type && !type.error) {
		if (type.cellType === CELL.bool) return raw === '1';
		if (type.cellType === CELL.unset || type.cellType === CELL.number) {
			const value = Number(raw);
			if (shown === raw) return value;
			const kind = date(cell);
			if (kind === 'date') return xlsxSerialText(value, date1904) ?? shown;
			return kind === 'elapsed' ? shown : value;
		}
	}
	// Text, an error value, a text formula result, or an ISO 8601 date cell (`t="d"`): as stored.
	return raw !== '' ? raw : shown;
}

function readSheet(
	workbook: ExcelizeFile,
	name: string,
	date1904: boolean,
	formats: Map<number, DateKind>,
	budget: { cells: number; max: number },
	signal?: AbortSignal,
): ServiceCliXlsxSheet {
	const tooMany = () => new CliUsageError(`The workbook sheets read hold more than ${budget.max} cells`);
	// The declared used range refuses a sheet before its rows are loaded; the rows read are counted again below. It also
	// covers formatted empty cells, so it may refuse a sheet whose values fit; its message says which check refused.
	if (budget.cells + declaredCells(workbook, name) > budget.max)
		throw new CliUsageError(`The workbook sheets read declare more than ${budget.max} cells in their used ranges`);
	const shown = rowsOf(workbook.GetRows(name));
	const raw = rowsOf(workbook.GetRows(name, { RawCellValue: true }));
	const height = Math.max(shown.length, raw.length);
	let widest = 0;
	for (let row = 0; row < height; row++)
		widest = Math.max(widest, shown[row]?.length ?? 0, raw[row]?.length ?? 0);
	// A used range is its rows times its widest row, from A1.
	budget.cells += height * widest;
	if (budget.cells > budget.max) throw tooMany();
	const date = (cell: string): DateKind => {
		const style = workbook.GetCellStyle(name, cell);
		if (style.error || !style.style) return undefined;
		if (!formats.has(style.style)) {
			const definition = workbook.GetStyle(style.style);
			formats.set(style.style, definition.error ? undefined : xlsxDateKind(definition.style));
		}
		return formats.get(style.style);
	};
	const rows: ServiceCliXlsxCell[][] = [];
	let formulas = 0;
	let used = 0;
	for (let row = 0; row < height; row++) {
		signal?.throwIfAborted();
		const shownRow = shown[row] ?? [];
		const rawRow = raw[row] ?? [];
		const width = Math.max(shownRow.length, rawRow.length);
		const cells: ServiceCliXlsxCell[] = [];
		let last = 0;
		for (let column = 0; column < width; column++) {
			const cell = cellName(column + 1, row + 1);
			const formula = workbook.GetCellFormula(name, cell);
			if (!formula.error && formula.formula) formulas++;
			const value = cellValue(workbook, name, cell, rawRow[column] ?? '', shownRow[column] ?? '', date, date1904);
			cells.push(value);
			if (value !== null && value !== '') last = column + 1;
		}
		cells.length = last;
		rows.push(cells);
		if (last) used = row + 1;
	}
	rows.length = used;
	const merges = workbook.GetMergeCells(name, true);
	return { name, rows, formulas, merges: merges.error ? 0 : (merges.mergeCells?.length ?? 0) };
}

async function readXlsx(content: Uint8Array, options: ServiceCliXlsxReadOptions): Promise<ServiceCliXlsxWorkbook> {
	const { signal } = options;
	signal?.throwIfAborted();
	const engine = await excelize();
	signal?.throwIfAborted();
	const workbook = engine.OpenReader(content);
	if (workbook.error) throw new CliUsageError('Cannot read the file as an XLSX workbook');
	const names = workbook.GetSheetList().list ?? [];
	const props = workbook.GetWorkbookProps();
	const date1904 = !props.error && props.props?.Date1904 === true;
	const wanted = options.sheets ? new Set(options.sheets) : undefined;
	const formats = new Map<number, DateKind>();
	const budget = { cells: 0, max: options.maxCells };
	const sheets = names
		.filter((name) => !wanted || wanted.has(name))
		.map((name) => readSheet(workbook, name, date1904, formats, budget, signal));
	return { names, sheets };
}

/** Refuse what one XLSX file cannot hold instead of letting the engine cut or replace it. */
function checkSheets(sheets: readonly ServiceCliXlsxSheetInput[]): void {
	if (!sheets.length) throw new CliUsageError('A workbook needs at least one sheet');
	const seen = new Set<string>();
	for (const sheet of sheets) {
		const name = sheet.name;
		if (!name || name.length > 31 || SHEET_NAME_UNSAFE.test(name) || name.startsWith("'") || name.endsWith("'"))
			throw new CliUsageError('A sheet name is not a valid XLSX sheet name');
		// Excel compares sheet names ignoring case; the engine would silently write both into one sheet.
		if (seen.has(name.toLowerCase())) throw new CliUsageError('Two sheets have the same XLSX sheet name');
		seen.add(name.toLowerCase());
		if (sheet.rows.length > MAX_ROWS) throw new CliUsageError(`A sheet has more than ${MAX_ROWS} rows`);
		for (const row of sheet.rows) {
			if (row.length > MAX_COLUMNS) throw new CliUsageError(`A sheet has more than ${MAX_COLUMNS} columns`);
			for (const cell of row)
				if (typeof cell === 'string' && (cell.length > MAX_TEXT || XML_UNSAFE.test(cell)))
					throw new CliUsageError('A cell holds text an XLSX cell cannot hold');
				else if (typeof cell === 'number' && !Number.isFinite(cell))
					throw new CliUsageError('A cell holds a number an XLSX cell cannot hold');
		}
	}
}

async function writeXlsx(
	sheets: readonly ServiceCliXlsxSheetInput[],
	options: { signal?: AbortSignal } = {},
): Promise<Uint8Array> {
	const { signal } = options;
	checkSheets(sheets);
	signal?.throwIfAborted();
	const engine = await excelize();
	const workbook = engine.NewFile();
	if (workbook.error) throw new CliUsageError('Cannot create an XLSX workbook');
	const fail = (result: { error?: string | null }) => {
		if (result.error) throw new CliUsageError('Cannot write the XLSX workbook');
	};
	const initial = workbook.GetSheetList().list?.[0];
	for (const [index, sheet] of sheets.entries()) {
		signal?.throwIfAborted();
		if (index === 0 && initial) {
			if (initial !== sheet.name) fail(workbook.SetSheetName(initial, sheet.name));
		} else fail(workbook.NewSheet(sheet.name));
		// Text is stored as text: a value starting with `=` is never a formula.
		for (const [row, cells] of sheet.rows.entries())
			if (cells.length) fail(workbook.SetSheetRow(sheet.name, `A${row + 1}`, [...cells]));
	}
	const written = workbook.WriteToBuffer();
	fail(written);
	const buffer = written.buffer;
	return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer as ArrayBuffer);
}

/** The codec the Node host gives service commands; excelize loads on the first read or write. */
export function createNativeXlsx(): ServiceCliXlsx {
	return { read: readXlsx, write: writeXlsx };
}
