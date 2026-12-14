import { type ExcelizeFile, loadExcelize } from 'common/xlsx';
import { describe, expect, it } from 'vitest';
import { createNativeXlsx, xlsxDateKind, xlsxSerialText } from './workbook';

/** The Node host's XLSX codec on workbooks built in the test with excelize itself; no binary fixtures. */
const codec = createNativeXlsx();

async function workbook(build: (file: ExcelizeFile) => void) {
	const excelize = await loadExcelize();
	const file = excelize.NewFile();
	build(file);
	const written = file.WriteToBuffer();
	if (written.error) throw new Error(written.error);
	return written.buffer as Uint8Array;
}

const style = (file: ExcelizeFile, definition: Parameters<ExcelizeFile['NewStyle']>[0]) => file.NewStyle(definition).style;

describe('native XLSX codec', () => {
	it('reads text, numbers, booleans, dates and times, and keeps numeric-looking text as text', async () => {
		const content = await workbook((file) => {
			file.SetSheetRow('Sheet1', 'A1', ['name', 'amount', 'ok', 'when', 'share', 'id', 'time', 'spent', 'day']);
			file.SetSheetRow('Sheet1', 'A2', ['a', 1234.5, true, 45292.5, 0.25, '00123', 0.75, 1.5, 45292]);
			file.SetCellStyle('Sheet1', 'B2', 'B2', style(file, { NumFmt: 4 }));
			file.SetCellStyle('Sheet1', 'D2', 'D2', style(file, { NumFmt: 22 }));
			file.SetCellStyle('Sheet1', 'E2', 'E2', style(file, { NumFmt: 10 }));
			file.SetCellStyle('Sheet1', 'G2', 'G2', style(file, { CustomNumFmt: 'hh:mm' }));
			file.SetCellStyle('Sheet1', 'H2', 'H2', style(file, { NumFmt: 46 }));
			file.SetCellStyle('Sheet1', 'I2', 'I2', style(file, { CustomNumFmt: 'yyyy"年"m"月"d"日"' }));
			file.SetCellStr('Sheet1', 'A3', '=not a formula');
			file.SetCellValue('Sheet1', 'C3', false);
		});
		const read = await codec.read(content, { maxCells: 100 });
		expect(read).toEqual({
			names: ['Sheet1'],
			sheets: [
				{
					name: 'Sheet1',
					rows: [
						['name', 'amount', 'ok', 'when', 'share', 'id', 'time', 'spent', 'day'],
						// Display formats are dropped from numbers; dates and times become ISO 8601; a duration keeps its text.
						['a', 1234.5, true, '2024-01-01 12:00:00', 0.25, '00123', '18:00:00', '36:00:00', '2024-01-01'],
						['=not a formula', null, false],
					],
					formulas: 0,
					merges: 0,
				},
			],
		});
	});

	it('counts formulas (results as saved) and merges, trims empty edges, and reads only the sheets asked for', async () => {
		const content = await workbook((file) => {
			file.SetSheetRow('Sheet1', 'A1', [1, 2, null, 'end']);
			file.SetCellFormula('Sheet1', 'C1', 'A1+B1');
			file.SetCellValue('Sheet1', 'A3', 'merged');
			file.MergeCell('Sheet1', 'A3', 'B4');
			file.SetCellStr('Sheet1', 'D6', '');
			file.NewSheet('Empty');
			file.NewSheet('Other');
			file.SetCellValue('Other', 'B2', 'x');
		});
		const all = await codec.read(content, { maxCells: 100 });
		expect(all.names).toEqual(['Sheet1', 'Empty', 'Other']);
		expect(all.sheets).toEqual([
			// excelize writes a formula without a saved result, so the cell reads as empty.
			{ name: 'Sheet1', rows: [[1, 2, null, 'end'], [], ['merged']], formulas: 1, merges: 1 },
			{ name: 'Empty', rows: [], formulas: 0, merges: 0 },
			{ name: 'Other', rows: [[], [null, 'x']], formulas: 0, merges: 0 },
		]);
		const some = await codec.read(content, { maxCells: 100, sheets: ['Other', 'Missing'] });
		expect(some).toEqual({ names: ['Sheet1', 'Empty', 'Other'], sheets: [{ name: 'Other', rows: [[], [null, 'x']], formulas: 0, merges: 0 }] });
	});

	it('reads merged values from the top-left cell only', async () => {
		const content = await workbook((file) => {
			file.SetCellValue('Sheet1', 'A1', 'merged');
			file.MergeCell('Sheet1', 'A1', 'B2');
			file.SetCellValue('Sheet1', 'C2', 'after');
		});
		expect((await codec.read(content, { maxCells: 100 })).sheets[0]).toEqual({
			name: 'Sheet1',
			rows: [['merged'], [null, null, 'after']],
			formulas: 0,
			merges: 1,
		});
	});

	it('uses the 1904 date system when the workbook says so', async () => {
		const content = await workbook((file) => {
			file.SetWorkbookProps({ Date1904: true });
			file.SetCellValue('Sheet1', 'A1', 1);
			file.SetCellStyle('Sheet1', 'A1', 'A1', style(file, { NumFmt: 14 }));
		});
		expect((await codec.read(content, { maxCells: 10 })).sheets[0]!.rows).toEqual([['1904-01-02']]);
	});

	it('refuses more cells than allowed and bytes that are not a workbook, with fixed messages', async () => {
		const content = await workbook((file) => {
			for (let row = 1; row <= 4; row++) file.SetSheetRow('Sheet1', `A${row}`, ['a', 'b', 'c']);
		});
		await expect(codec.read(content, { maxCells: 11 })).rejects.toThrow('The workbook sheets read hold more than 11 cells');
		await expect(codec.read(content, { maxCells: 12 })).resolves.toMatchObject({ sheets: [{ rows: [['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'b', 'c']] }] });
		// A used range counts its rows times its widest row, empty cells included.
		const ragged = await workbook((file) => {
			file.SetCellValue('Sheet1', 'A1', 'a');
			file.SetCellValue('Sheet1', 'A2', 'b');
			file.SetCellValue('Sheet1', 'D3', 'c');
		});
		await expect(codec.read(ragged, { maxCells: 11 })).rejects.toThrow('The workbook sheets read hold more than 11 cells');
		await expect(codec.read(ragged, { maxCells: 12 })).resolves.toMatchObject({ sheets: [{ rows: [['a'], ['b'], [null, null, null, 'c']] }] });
		await expect(codec.read(new TextEncoder().encode('not a zip'), { maxCells: 10 })).rejects.toThrow(
			'Cannot read the file as an XLSX workbook',
		);
		const aborted = AbortSignal.abort();
		await expect(codec.read(content, { maxCells: 12, signal: aborted })).rejects.toThrow();
	});

	it('refuses a sheet by its declared used range before loading its rows, and counts the rows when it understates', async () => {
		// Two cells, but the sheet declares A1:Z1000 (26,000 cells): only the declared range can refuse it.
		const declared = await workbook((file) => {
			file.SetSheetRow('Sheet1', 'A1', ['a', 'b']);
			file.SetSheetDimension('Sheet1', 'A1:Z1000');
			file.NewSheet('Small');
			file.SetCellValue('Small', 'A1', 'x');
		});
		await expect(codec.read(declared, { maxCells: 25_999 })).rejects.toThrow(
			'The workbook sheets read declare more than 25999 cells in their used ranges',
		);
		// At the limit it reads as usual; a selection counts only the sheets it reads.
		await expect(codec.read(declared, { maxCells: 26_000 })).resolves.toMatchObject({ sheets: [{ rows: [['a', 'b']] }, { rows: [['x']] }] });
		await expect(codec.read(declared, { maxCells: 100, sheets: ['Small'] })).resolves.toMatchObject({ sheets: [{ name: 'Small' }] });
		// A range declared smaller than the rows (excelize itself writes A1) is checked against the rows read.
		const understated = await workbook((file) => {
			for (let row = 1; row <= 4; row++) file.SetSheetRow('Sheet1', `A${row}`, ['a', 'b', 'c']);
			file.SetSheetDimension('Sheet1', 'A1');
		});
		await expect(codec.read(understated, { maxCells: 11 })).rejects.toThrow('The workbook sheets read hold more than 11 cells');
	});

	it('writes sheets of values that read back the same, text staying text', async () => {
		const sheets = [
			{ name: 'Data', rows: [['=SUM(1,2)', 1.5, true, null, '2024-01-01', 'tab\tand\nline'], [], [null, 'x']] },
			{ name: '中文', rows: [] },
		];
		const content = await codec.write(sheets);
		const read = await codec.read(content, { maxCells: 100 });
		expect(read.names).toEqual(['Data', '中文']);
		expect(read.sheets.map((sheet) => [sheet.name, sheet.rows, sheet.formulas])).toEqual([
			['Data', [['=SUM(1,2)', 1.5, true, null, '2024-01-01', 'tab\tand\nline'], [], [null, 'x']], 0],
			['中文', [], 0],
		]);
	});

	it.each([
		[[], 'A workbook needs at least one sheet'],
		[[{ name: 'a/b', rows: [] }], 'A sheet name is not a valid XLSX sheet name'],
		[[{ name: 'x'.repeat(32), rows: [] }], 'A sheet name is not a valid XLSX sheet name'],
		[[{ name: "'q", rows: [] }], 'A sheet name is not a valid XLSX sheet name'],
		[[{ name: 'Data', rows: [] }, { name: 'DATA', rows: [] }], 'Two sheets have the same XLSX sheet name'],
		[[{ name: 'Data', rows: [['x'.repeat(32_768)]] }], 'A cell holds text an XLSX cell cannot hold'],
		[[{ name: 'Data', rows: [['bell\u0007']] }], 'A cell holds text an XLSX cell cannot hold'],
		[[{ name: 'Data', rows: [[Number.POSITIVE_INFINITY]] }], 'A cell holds a number an XLSX cell cannot hold'],
	])('refuses what XLSX cannot hold instead of cutting or merging it (%#)', async (sheets, message) => {
		await expect(codec.write(sheets)).rejects.toThrow(message);
	});

	it('maps date serials and number formats', () => {
		expect(
			[
				[0, false],
				[0.5, false],
				[1, false],
				[59, false],
				[60, false],
				[61, false],
				[45292.999999, false],
				[0, true],
				[2_958_465, false],
				[2_958_466, false],
				[-1, false],
			].map(([serial, date1904]) => xlsxSerialText(serial as number, date1904 as boolean)),
		).toEqual([
			'00:00:00',
			'12:00:00',
			'1900-01-01',
			'1900-02-28',
			'1900-02-29',
			'1900-03-01',
			'2024-01-02',
			'00:00:00',
			'9999-12-31',
			undefined,
			undefined,
		]);
		expect(
			[
				{ NumFmt: 14 },
				{ NumFmt: 46 },
				{ NumFmt: 4 },
				{ CustomNumFmt: 'yyyy-mm-dd' },
				{ CustomNumFmt: '[h]:mm' },
				{ CustomNumFmt: '#,##0.00;[Red]-#,##0.00' },
				{ CustomNumFmt: '0 "days"' },
				{ CustomNumFmt: '[$-409]mmm d' },
				undefined,
			].map((format) => xlsxDateKind(format)),
		).toEqual(['date', 'elapsed', undefined, 'date', 'elapsed', undefined, undefined, 'date', undefined]);
	});
});
