import { FeishuServiceError, FeishuServiceErrorCodes } from './errors';

/**
 * Pure Sheets v2 write planning: the range, the data footprint and row batches. No I/O. Limits are the
 * documented ones for "Write data to a single range" and "Append data": at most 5000 rows and 100 columns per
 * request, at most 50000 characters a cell.
 */
export const FEISHU_SHEETS_MAX_ROWS = 5000;
export const FEISHU_SHEETS_MAX_COLUMNS = 100;
export const FEISHU_SHEETS_MAX_CELL = 50_000;

/** `SHEET_ID!A1` or `SHEET_ID!A1:C3`: a sheet prefix and a start cell, with an optional end cell. */
const RANGE = /^([A-Za-z0-9_-]{1,64})!([A-Z]{1,3})([1-9][0-9]{0,6})(?::([A-Z]{1,3})([1-9][0-9]{0,6}))?$/u;

export interface FeishuSheetRange {
	sheet: string;
	column: number;
	row: number;
	end?: { column: number; row: number };
}

/** Column letters to a 1-based number (`A` → 1, `AA` → 27). */
export function feishuColumnNumber(letters: string): number {
	return [...letters].reduce((total, letter) => total * 26 + (letter.charCodeAt(0) - 64), 0);
}

/** A 1-based column number to letters. */
export function feishuColumnLetters(column: number): string {
	let letters = '';
	for (let value = column; value > 0; value = Math.floor((value - 1) / 26))
		letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
	return letters;
}

/** Parse a write range; `undefined` when it is not `SHEET_ID!A1` or `SHEET_ID!A1:C3` with the end after the start. */
export function feishuParseSheetRange(value: string): FeishuSheetRange | undefined {
	const match = RANGE.exec(value);
	if (!match) return undefined;
	const [, sheet, startColumn, startRow, endColumn, endRow] = match;
	const range: FeishuSheetRange = { sheet: sheet!, column: feishuColumnNumber(startColumn!), row: Number(startRow) };
	if (endColumn && endRow) {
		range.end = { column: feishuColumnNumber(endColumn), row: Number(endRow) };
		if (range.end.column < range.column || range.end.row < range.row) return undefined;
	}
	return range;
}

export interface FeishuSheetBatch<T> {
	range: string;
	rows: T[][];
	/** 1-based data rows this batch carries. */
	first: number;
	last: number;
	columns: number;
}

const invalid = (message: string) => new FeishuServiceError(FeishuServiceErrorCodes.InvalidInput, message);

/**
 * Split rows into requests of at most 5000 rows. Each request writes the data footprint: from the range's top
 * row for that batch, from the start column to the widest row. `fit` checks the data inside an end cell:
 * `rows-and-columns` for a write, `columns` for an append (which finds empty rows itself).
 */
export function feishuSheetBatches<T>(
	range: FeishuSheetRange,
	rows: readonly (readonly T[])[],
	fit: 'rows-and-columns' | 'columns',
): FeishuSheetBatch<T>[] {
	if (!rows.length) throw invalid('Sheets values must have at least one row');
	// A loop, not a spread: 200000 rows would overflow the argument list.
	let columns = 0;
	for (const row of rows) if (row.length > columns) columns = row.length;
	if (columns < 1) throw invalid('Sheets values must have at least one column');
	if (columns > FEISHU_SHEETS_MAX_COLUMNS)
		throw invalid(`Sheets values may have at most ${FEISHU_SHEETS_MAX_COLUMNS} columns`);
	if (range.end && columns > range.end.column - range.column + 1)
		throw invalid('Sheets values have more columns than the range');
	if (range.end && fit === 'rows-and-columns' && rows.length > range.end.row - range.row + 1)
		throw invalid('Sheets values have more rows than the range');
	const last = range.column + columns - 1;
	if (last > 18_278) throw invalid('Sheets values extend past the last column');
	const batches: FeishuSheetBatch<T>[] = [];
	for (let start = 0; start < rows.length; start += FEISHU_SHEETS_MAX_ROWS) {
		const chunk = rows.slice(start, start + FEISHU_SHEETS_MAX_ROWS).map((row) => [...row]);
		// An append always starts searching at the range's top row; a write moves down with each batch.
		const top = fit === 'columns' ? range.row : range.row + start;
		const bottom = top + chunk.length - 1;
		batches.push({
			range: `${range.sheet}!${feishuColumnLetters(range.column)}${top}:${feishuColumnLetters(last)}${bottom}`,
			rows: chunk,
			first: start + 1,
			last: start + chunk.length,
			columns,
		});
	}
	return batches;
}
