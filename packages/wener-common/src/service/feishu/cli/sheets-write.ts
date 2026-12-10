import type { FeishuSheetCell } from '@wener/client/feishu/server';
import { z } from 'zod';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { CsvError, feishuParseCsv } from '../content';
import { FeishuServiceError } from '../errors';
import * as s from '../schema';
import {
	FEISHU_SHEETS_MAX_CELL,
	type FeishuSheetBatch,
	type FeishuSheetRange,
	feishuParseSheetRange,
	feishuSheetBatches,
} from '../sheets-values';
import { type FeishuCallOutcome, type FeishuPlan, feishuCommand, feishuStep } from './command';
import { feishuArg, feishuEnum, feishuInteger, feishuOneOf, feishuRequired } from './input';
import { feishuRefArg } from './ref';

/**
 * Sheets v2 writes: `write` overwrites a range, `append` fills the first empty rows, `add-sheet` adds a sheet.
 * Values come from `--values` (a JSON array of rows) or `--csv` (RFC 4180, every field text); more than 5000
 * rows are sent in row batches, each a step bound to the same account.
 */

const MAX_INPUT = 8 * 1024 * 1024;
const valuesOptions = [
	{
		name: 'values',
		description: 'JSON array of rows (text, numbers, booleans, null or typed cell objects), @file or - for stdin',
	},
	{ name: 'csv', description: 'RFC 4180 CSV as @file or - for stdin; every field is written as text' },
];
const rangeArgument = '<spreadsheet-token> <range>';
const JsonRows = z.array(z.array(s.FeishuSheetCellSchema.or(z.undefined()).transform((value) => value ?? null)));

/** The token and range arguments, checked before any input is read. */
function target(context: ServiceCliInputContext): { token: string; range: FeishuSheetRange } {
	const token = feishuRefArg(context, 0, 'Spreadsheet token', ['sheet']);
	const range = feishuParseSheetRange(feishuArg(context.args, 1, 'Range'));
	if (!range)
		throw new ServiceCliInputError('Range must be SHEET_ID!A1 or SHEET_ID!A1:C3 with the end after the start');
	return { token, range };
}

/** Read the rows from `--values` or `--csv`; nothing is echoed back on failure. */
async function readRows(context: ServiceCliInputContext): Promise<FeishuSheetCell[][]> {
	const source = feishuOneOf(context.options, ['values', 'csv']);
	if (source.name === 'csv' && !(source.value.startsWith('@') || source.value === '-'))
		throw new ServiceCliInputError('--csv takes @file or - for stdin');
	const text = await context.readText(source.value, { label: `Feishu ${source.name}`, maxBytes: MAX_INPUT });
	let rows: FeishuSheetCell[][];
	if (source.name === 'csv') {
		try {
			rows = feishuParseCsv(text);
		} catch (error) {
			if (error instanceof CsvError) throw new ServiceCliInputError(error.message);
			throw error;
		}
	} else {
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			throw new ServiceCliInputError('--values must contain valid JSON');
		}
		const parsed = JsonRows.safeParse(json);
		if (!parsed.success)
			throw new ServiceCliInputError(
				`--values must be an array of rows of cells (text up to ${FEISHU_SHEETS_MAX_CELL} characters, numbers, ` +
					'booleans, null or objects)',
			);
		rows = parsed.data;
	}
	if (rows.some((row) => row.some((cell) => typeof cell === 'string' && cell.length > FEISHU_SHEETS_MAX_CELL)))
		throw new ServiceCliInputError(`A cell has more than ${FEISHU_SHEETS_MAX_CELL} characters`);
	return rows;
}

function batches(range: FeishuSheetRange, rows: FeishuSheetCell[][], fit: 'rows-and-columns' | 'columns') {
	try {
		return feishuSheetBatches(range, rows, fit);
	} catch (error) {
		if (error instanceof FeishuServiceError) throw new ServiceCliInputError(error.message);
		throw error;
	}
}

/** What the confirmed batches wrote, and what a rerun does: a write rewrites the same cells, an append appends again. */
function progress(kind: 'write' | 'append', all: readonly FeishuSheetBatch<FeishuSheetCell>[]) {
	const rows = all.at(-1)!.last;
	return (completed: number, _values: unknown, _outcome: FeishuCallOutcome) => {
		const done = completed ? `rows 1..${all[completed - 1]!.last} of ${rows}` : `none of ${rows} rows`;
		return kind === 'write'
			? `wrote ${done}; rerunning writes the same cells again`
			: `appended ${done}; rerunning will append again`;
	};
}

function valuesPlan(
	kind: 'write' | 'append',
	token: string,
	all: FeishuSheetBatch<FeishuSheetCell>[],
	insertDataOption?: 'OVERWRITE' | 'INSERT_ROWS',
): FeishuPlan {
	const label = (batch: FeishuSheetBatch<FeishuSheetCell>) => `rows ${batch.first}..${batch.last}`;
	const steps = all.map((batch) =>
		kind === 'write'
			? feishuStep({
					tool: 'writeSpreadsheetValues',
					label: label(batch),
					input: () => ({ spreadsheetToken: token, range: batch.range, values: batch.rows }),
				})
			: feishuStep({
					tool: 'appendSpreadsheetValues',
					label: label(batch),
					input: () => ({ spreadsheetToken: token, range: batch.range, values: batch.rows, insertDataOption }),
				}),
	);
	return {
		build: async () => steps,
		preview: () => ({
			steps,
			info: { batches: all.length, sizes: all.map((batch) => ({ rows: batch.rows.length, columns: batch.columns })) },
		}),
		progress: progress(kind, all),
	};
}

export const feishuSheetsWriteCommands = [
	feishuCommand('writeSpreadsheetValues', {
		group: 'sheets',
		name: 'write',
		arguments: rangeArgument,
		description:
			'Write rows to a range starting at its top-left cell (Sheets v2); more than 5000 rows go in row batches',
		options: valuesOptions,
		examples: [
			{ command: `woctl feishu sheets write sht_xxx 'SHEET_ID!A1:C3' --values '[["a",1,true]]' --yes` },
			{ command: "woctl feishu sheets write sht_xxx 'SHEET_ID!A1' --csv @data.csv --dry-run --json" },
		],
		async steps(context) {
			const { token, range } = target(context);
			return valuesPlan('write', token, batches(range, await readRows(context), 'rows-and-columns'));
		},
	}),
	feishuCommand('appendSpreadsheetValues', {
		group: 'sheets',
		name: 'append',
		arguments: rangeArgument,
		description:
			'Append rows into the first empty rows from the top of a range (Sheets v2); not idempotent, so a rerun ' +
			'appends again',
		options: [
			...valuesOptions,
			{
				name: 'insert-data-option',
				description:
					`${s.FeishuSheetInsertDataOptionSchema.options.join(' or ')}; defaults to INSERT_ROWS (rows are inserted, ` +
					'nothing is overwritten); OVERWRITE writes into the first rows whose first cell is empty and may overwrite ' +
					'rows below them',
			},
		],
		examples: [
			{
				command: "woctl feishu sheets append sht_xxx 'SHEET_ID!A1:C1' --csv @rows.csv --yes",
			},
		],
		async steps(context) {
			const { token, range } = target(context);
			// Feishu's own default (OVERWRITE) can overwrite rows below the first empty one: insert unless asked not to.
			const option =
				feishuEnum(context.options, 'insert-data-option', s.FeishuSheetInsertDataOptionSchema.options) ?? 'INSERT_ROWS';
			return valuesPlan('append', token, batches(range, await readRows(context), 'columns'), option);
		},
	}),
	feishuCommand('addSheet', {
		group: 'sheets',
		name: 'add-sheet',
		argument: 'spreadsheet-token',
		description: 'Add a sheet to a spreadsheet (Sheets v2); Feishu places it first unless --index is given',
		options: [
			{ name: 'title', description: 'Required sheet title' },
			{ name: 'index', description: 'Zero-based position of the new sheet' },
		],
		examples: [{ command: 'woctl feishu sheets add-sheet sht_xxx --title "Q3" --index 1 --yes' }],
		input: ({ args, options, serviceConfig }) => ({
			spreadsheetToken: feishuRefArg({ args, serviceConfig }, 0, 'Spreadsheet token', ['sheet']),
			title: feishuRequired(options, 'title').trim(),
			index: feishuInteger(options, 'index', 0, 10_000),
		}),
	}),
];
