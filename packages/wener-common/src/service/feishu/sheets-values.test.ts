import { describe, expect, it } from 'vitest';
import { feishuParseCsv } from './content';
import { feishuColumnLetters, feishuColumnNumber, feishuParseSheetRange, feishuSheetBatches } from './sheets-values';

describe('CSV parsing', () => {
	it.each([
		[
			'a,b\n1,2\n',
			[
				['a', 'b'],
				['1', '2'],
			],
		],
		[
			'a,b\r\n1,2',
			[
				['a', 'b'],
				['1', '2'],
			],
		],
		['\uFEFFa,,c', [['a', '', 'c']]],
		['"x, y","say ""hi""","line\nbreak"', [['x, y', 'say "hi"', 'line\nbreak']]],
		[
			'"",""\n,',
			[
				['', ''],
				['', ''],
			],
		],
		['a\n\nb', [['a'], [''], ['b']]],
		['=SUM(A1),007,true', [['=SUM(A1)', '007', 'true']]],
		['', []],
		// The end of the input ends a record only when it has content; a quoted empty field is content.
		['a\n""', [['a'], ['']]],
		['a\r\n""', [['a'], ['']]],
		['a\n""\n', [['a'], ['']]],
		['""', [['']]],
		['\n', [['']]],
		['a\n', [['a']]],
		['a\r\n\r\n', [['a'], ['']]],
		['a,', [['a', '']]],
		[',', [['', '']]],
		['"a""",b', [['a"', 'b']]],
	])('parses %j', (text, rows) => {
		expect(feishuParseCsv(text)).toEqual(rows);
	});

	it.each([
		['"open', 'CSV has an unterminated quoted field on line 1'],
		['a\n"b"c', 'CSV has text after a closing quote on line 2'],
		['a"b', 'CSV has a quote inside an unquoted field on line 1'],
	])('refuses %j with the line and no content', (text, message) => {
		expect(() => feishuParseCsv(text)).toThrow(message);
	});
});

describe('Sheets ranges and batches', () => {
	it('parses ranges with a sheet prefix and converts columns', () => {
		expect(feishuParseSheetRange('S1!B2:D9')).toEqual({ sheet: 'S1', column: 2, row: 2, end: { column: 4, row: 9 } });
		expect(feishuParseSheetRange('S1!AA10')).toEqual({ sheet: 'S1', column: 27, row: 10 });
		for (const bad of ['A1:B2', 'S1', 'S1!A0', 'S1!B2:A1', 'S1!a1', 'S 1!A1', 'S1!A1:B2:C3'])
			expect(feishuParseSheetRange(bad), bad).toBeUndefined();
		expect([1, 26, 27, 52, 703].map(feishuColumnLetters)).toEqual(['A', 'Z', 'AA', 'AZ', 'AAA']);
		expect(feishuColumnNumber('AAA')).toBe(703);
	});

	it('batches 200000 single-column rows without overflowing the argument list', () => {
		const rows = Array.from({ length: 200_000 }, (_, index) => [index]);
		const batches = feishuSheetBatches(feishuParseSheetRange('S1!A1')!, rows, 'rows-and-columns');
		expect(batches).toHaveLength(40);
		expect(batches.at(-1)).toMatchObject({ range: 'S1!A195001:A200000', first: 195_001, last: 200_000, columns: 1 });
	});

	it('writes the data footprint and moves each write batch down; an append batch starts at the top', () => {
		const rows = Array.from({ length: 12_001 }, (_, index) => [String(index), 'x']);
		const range = feishuParseSheetRange('S1!B3')!;
		expect(
			feishuSheetBatches(range, rows, 'rows-and-columns').map(({ range, first, last }) => [range, first, last]),
		).toEqual([
			['S1!B3:C5002', 1, 5000],
			['S1!B5003:C10002', 5001, 10000],
			['S1!B10003:C12003', 10001, 12001],
		]);
		expect(feishuSheetBatches(range, rows, 'columns').map((batch) => batch.range)).toEqual([
			'S1!B3:C5002',
			'S1!B3:C5002',
			'S1!B3:C2003',
		]);
		// Ragged rows use the widest row.
		expect(feishuSheetBatches(range, [['a'], ['a', 'b', 'c']], 'rows-and-columns')[0]!.range).toBe('S1!B3:D4');
	});

	it('checks the data against the range end and the request limits', () => {
		const range = feishuParseSheetRange('S1!A1:B2')!;
		expect(() => feishuSheetBatches(range, [['a', 'b', 'c']], 'rows-and-columns')).toThrow(
			'more columns than the range',
		);
		expect(() => feishuSheetBatches(range, [['a'], ['b'], ['c']], 'rows-and-columns')).toThrow(
			'more rows than the range',
		);
		expect(feishuSheetBatches(range, [['a'], ['b'], ['c']], 'columns')).toHaveLength(1);
		expect(() => feishuSheetBatches(feishuParseSheetRange('S1!A1')!, [Array(101).fill('x')], 'columns')).toThrow(
			'at most 100 columns',
		);
		expect(() => feishuSheetBatches(range, [], 'columns')).toThrow('at least one row');
	});
});
