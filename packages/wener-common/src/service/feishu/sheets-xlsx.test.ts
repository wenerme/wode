import { describe, expect, it } from 'vitest';
import {
	feishuCellText,
	feishuCompareSheetCells,
	feishuEncodeSheetCsv,
	feishuSameFormulaCells,
	feishuSheetFormulaCell,
	feishuSheetPlainCell,
	feishuTrimRows,
	feishuXlsxFits,
	feishuXlsxSheetNames,
} from './sheets-xlsx';

describe('Feishu sheets and XLSX cell rules', () => {
	it('reads Feishu cells in plain form and marks objects turned into text', () => {
		expect([null, undefined, '', 'a', 0, 1.5, Number.NaN, true].map((value) => feishuSheetPlainCell(value))).toEqual([
			{ cell: null, projected: false },
			{ cell: null, projected: false },
			{ cell: null, projected: false },
			{ cell: 'a', projected: false },
			{ cell: 0, projected: false },
			{ cell: 1.5, projected: false },
			{ cell: 'NaN', projected: false },
			{ cell: true, projected: false },
		]);
		const link = { type: 'url', text: 'site', link: 'https://example.com' };
		const segments = [
			{ type: 'text', text: 'Hi ' },
			{ type: 'mention', text: '@Ann', mentionType: 0 },
		];
		expect(feishuSheetPlainCell(link)).toEqual({ cell: 'site', projected: true });
		expect(feishuSheetPlainCell(segments)).toEqual({ cell: 'Hi @Ann', projected: true });
		// Without text, an object is kept as its JSON rather than dropped.
		expect(feishuSheetPlainCell({ type: 'embed-image', fileToken: 'boxcn' })).toEqual({
			cell: '{"type":"embed-image","fileToken":"boxcn"}',
			projected: true,
		});
		expect(feishuSheetPlainCell([1, 2])).toEqual({ cell: '[1,2]', projected: true });
	});

	it('compares and exports cells as text', () => {
		expect([null, '', 'x', 0.1 + 0.2, 10, true, false].map((cell) => feishuCellText(cell))).toEqual([
			'',
			'',
			'x',
			'0.30000000000000004',
			'10',
			'TRUE',
			'FALSE',
		]);
	});

	it('drops trailing empty cells and rows only', () => {
		expect(feishuTrimRows([[null, 'a', '', null], [], [null, ''], ['b'], [null], []])).toEqual([
			[null, 'a'],
			[],
			[],
			['b'],
		]);
		expect(feishuTrimRows([[null], [''], undefined])).toEqual([]);
		const sparse: (string[] | undefined)[] = [];
		sparse[2] = ['c'];
		expect(feishuTrimRows(sparse)).toEqual([[], [], ['c']]);
	});

	it('makes valid, unique XLSX sheet names from titles', () => {
		expect(
			feishuXlsxSheetNames(['Q1/Q2', "'quoted'", 'a'.repeat(40), 'Data', 'data', 'DATA', '', '[x]:*?\\', '\u0001']),
		).toEqual(['Q1_Q2', 'quoted', 'a'.repeat(31), 'Data', 'data (2)', 'DATA (3)', 'Sheet7', '_x_____', '_']);
		// A suffix still fits 31 characters, and a surrogate pair is never split.
		const [first, second] = feishuXlsxSheetNames(['b'.repeat(31), 'B'.repeat(31)]);
		expect([first, second]).toEqual(['b'.repeat(31), `${'B'.repeat(27)} (2)`]);
		expect(feishuXlsxSheetNames([`${'c'.repeat(30)}😀`])).toEqual(['c'.repeat(30)]);
	});

	it('finds what an XLSX sheet cannot hold', () => {
		expect(feishuXlsxFits([['a', 1, true, null, 'tab\tline\nend']])).toBeUndefined();
		expect(feishuXlsxFits([['x'.repeat(32_768)]])).toBe('text');
		expect(feishuXlsxFits([['bell\u0007']])).toBe('character');
		expect(feishuXlsxFits([['\ud800']])).toBe('character');
		expect(feishuXlsxFits([['😀']])).toBeUndefined();
		expect(feishuXlsxFits([Array.from({ length: 16_385 }, () => null)])).toBe('columns');
	});

	it('compares cells as text over the extent of both sides, with bounded samples and a full count', () => {
		const source = [
			['id', 'name'],
			[1, 'a'],
			[2, 'b', 'extra'],
		];
		const target = [
			['id', 'name'],
			['1', 'a'],
			[3, 'b'],
			[null, 'only remote'],
		];
		expect(feishuCompareSheetCells(source, target, 2)).toEqual({
			rows: 4,
			columns: 3,
			changedCells: 3,
			// The number 1 and the text "1" compare the same; the type difference is counted apart.
			typeChangedCells: 1,
			samples: [
				{ cell: 'A3', source: '2', target: '3' },
				{ cell: 'C3', source: 'extra', target: '' },
			],
		});
		expect(feishuCompareSheetCells(source, source, 0)).toMatchObject({
			changedCells: 0,
			typeChangedCells: 0,
			samples: [],
		});
		// Empty and empty text are the same type; TRUE as text and as a boolean are not.
		expect(feishuCompareSheetCells([[null, true, 'x']], [['', 'TRUE', 'x']], 5)).toMatchObject({
			changedCells: 0,
			typeChangedCells: 1,
		});
	});

	it('finds formula cells in the formula view and counts those an overwrite would hide', () => {
		expect(
			['=SUM(A1)', { type: 'formula', text: '=A1' }, 'text', '', null, 3, { type: 'url', text: '=x' }].map((value) =>
				feishuSheetFormulaCell(value),
			),
		).toEqual([true, true, false, false, false, false, false]);
		const source = [
			[1, 2],
			[3, null],
		];
		const target = [
			[1, 5],
			[3, null, 9],
		];
		// A1 and A2 and the empty B2 are the same; B1 changed; C2 lies outside the file's range.
		expect(
			feishuSameFormulaCells(source, target, [
				[0, 0],
				[0, 1],
				[1, 0],
				[1, 1],
				[1, 2],
			]),
		).toBe(3);
	});

	it('encodes one sheet as rectangular RFC 4180 CSV within a byte limit', () => {
		const rows = [['a', 'b,c'], ['"q"'], [1, true, null]];
		const csv = new TextDecoder().decode(feishuEncodeSheetCsv(rows, 1024));
		expect(csv).toBe('a,"b,c",\r\n"""q""",,\r\n1,TRUE,\r\n');
		expect(feishuEncodeSheetCsv(rows, 10)).toBeUndefined();
		expect(feishuEncodeSheetCsv([], 10)).toEqual(new Uint8Array());
	});
});
