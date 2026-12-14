import { describe, expect, it } from 'vitest';
import { feishuBaseCellText, feishuCsvField, feishuCsvRow, feishuEncodeBaseExport } from './base-values';

const decode = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

describe('Feishu Base cell text', () => {
	it.each([
		['missing', undefined, undefined, ''],
		['null', null, undefined, ''],
		['a single select', 'Done', 3, 'Done'],
		['a checkbox', true, 7, 'true'],
		['an unchecked box', false, 7, 'false'],
		['a number', 0.5, 2, '0.5'],
		['a number in a date field, as UTC', 1675526400000, 5, '2023-02-04T16:00:00.000Z'],
		['a created time', 0, 1001, '1970-01-01T00:00:00.000Z'],
		['a date beyond what a Date holds, as printed', 9e15, 1002, '9000000000000000'],
		['a timestamp in a number field, as printed', 1675526400000, 2, '1675526400000'],
		[
			'rich text segments, joined without a separator',
			[
				{ type: 'text', text: 'See ' },
				{ type: 'mention', text: '@Amanda', token: 'ou_x', mentionType: 'User' },
				{ type: 'text', text: ' ' },
				{ type: 'url', text: 'the plan', link: 'https://example.com' },
			],
			1,
			'See @Amanda the plan',
		],
		['a multi select', ['P0', 'Blocked'], 4, 'P0, Blocked'],
		[
			'people, by name and else by ID',
			[{ id: 'ou_1', name: 'Amanda', email: 'a@example.com' }, { id: 'ou_2' }],
			11,
			'Amanda, ou_2',
		],
		['a hyperlink, as its link', { link: 'https://open.feishu.cn', text: 'Open' }, 15, 'https://open.feishu.cn'],
		[
			'attachments, by name',
			[
				{ file_token: 'boxA', name: 'a.png', size: 1 },
				{ file_token: 'boxB', name: 'b.pdf' },
			],
			17,
			'a.png, b.pdf',
		],
		['a link, as record IDs', { link_record_ids: ['recA', 'recB'] }, 18, 'recA, recB'],
		['a formula, under its own type', { type: 5, value: [1675526400000] }, 20, '2023-02-04T16:00:00.000Z'],
		['a text lookup', { type: 1, value: [{ type: 'text', text: 'OK' }] }, 19, 'OK'],
		[
			'a location, by full address',
			{ full_address: 'Beijing, Haidian', name: 'Office', location: '116.3,40.0' },
			22,
			'Beijing, Haidian',
		],
		['groups, by name', [{ id: 'oc_1', name: 'Team' }], 23, 'Team'],
		['an unknown object, as compact JSON', { a: 1, b: [true] }, undefined, '{"a":1,"b":[true]}'],
		['an empty array', [], 4, ''],
	] as const)('renders %s', (_name, value, type, text) => {
		expect(feishuBaseCellText(value, type)).toBe(text);
	});
});

describe('Feishu Base CSV', () => {
	it('quotes only fields with a comma, a quote, CR or LF, doubling quotes, and ends rows in CRLF', () => {
		expect(feishuCsvField('plain')).toBe('plain');
		expect(feishuCsvField('a,b')).toBe('"a,b"');
		expect(feishuCsvField('say "hi"')).toBe('"say ""hi"""');
		expect(feishuCsvField('line\nbreak')).toBe('"line\nbreak"');
		expect(feishuCsvField('cr\rhere')).toBe('"cr\rhere"');
		// Cells are written verbatim: no formula guard, no trimming.
		expect(feishuCsvField('=1+1')).toBe('=1+1');
		expect(feishuCsvField(' padded ')).toBe(' padded ');
		expect(feishuCsvRow(['a', '', 'b,c'])).toBe('a,,"b,c"\r\n');
	});

	it('writes a record_id column, then the columns in order, with each value by its field type', () => {
		const records = [
			{ record_id: 'rec1', fields: { Name: [{ type: 'text', text: 'Plan, "v2"' }], Due: 1675526400000, Extra: 'x' } },
			{ record_id: 'rec2' },
		];
		const csv = feishuEncodeBaseExport(
			'csv',
			records,
			[{ name: 'Name', type: 1 }, { name: 'Due', type: 5 }, { name: 'Missing' }],
			1024,
		);
		expect(decode(csv)).toBe(
			'record_id,Name,Due,Missing\r\nrec1,"Plan, ""v2""",2023-02-04T16:00:00.000Z,\r\nrec2,,,\r\n',
		);
	});

	it('reads a column marked record from the record itself, as the automatic fields come', () => {
		const csv = feishuEncodeBaseExport(
			'csv',
			[{ record_id: 'rec1', fields: { created_time: 'a field' }, created_time: 0 }],
			[{ name: 'created_time' }, { name: 'created_time', type: 1001, record: true }],
			1024,
		);
		expect(decode(csv)).toBe('record_id,created_time,created_time\r\nrec1,a field,1970-01-01T00:00:00.000Z\r\n');
	});

	it('writes JSON Lines as returned, one record a line, and refuses a file over the limit instead of cutting it', () => {
		const records = [{ record_id: 'rec1', fields: { Name: 'A' }, future: 1 }, { record_id: 'rec2' }];
		const jsonl = '{"record_id":"rec1","fields":{"Name":"A"},"future":1}\n{"record_id":"rec2"}\n';
		expect(decode(feishuEncodeBaseExport('jsonl', records, [], 1024))).toBe(jsonl);
		const size = new TextEncoder().encode(jsonl).byteLength;
		expect(feishuEncodeBaseExport('jsonl', records, [], size)).toBeDefined();
		expect(feishuEncodeBaseExport('jsonl', records, [], size - 1)).toBeUndefined();
		// The limit counts UTF-8 bytes, not characters.
		expect(feishuEncodeBaseExport('csv', [{ record_id: '记录' }], [], 'record_id\r\n'.length + 6)).toBeUndefined();
		expect(feishuEncodeBaseExport('csv', [{ record_id: '记录' }], [], 'record_id\r\n'.length + 8)).toBeDefined();
	});
});
