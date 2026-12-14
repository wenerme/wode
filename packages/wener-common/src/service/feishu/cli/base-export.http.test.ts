import { describe, expect, it, vi } from 'vitest';
import { CliUsageError } from '../../../cli/CliCommand';
import type { ServiceCliWriteOptions } from '../../cli/ServiceCliDefinition';
import { createFeishuServiceToolClient } from './client';
import { type Answer, cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `base export` end to end: every page as one account, one file through the host's write port, never cut short. */
const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';
const LINK = `https://acme.feishu.cn/base/${APP}?table=${TABLE}`;
const FIELDS = `bitable/v1/apps/${APP}/tables/${TABLE}/fields`;
const SEARCH = `bitable/v1/apps/${APP}/tables/${TABLE}/records/search`;
const feishu = { domain: 'feishu' } as const;

/** A host file system that keeps the write policy: new files only, or replacing a regular file. */
function disk(entries: Record<string, 'file' | 'link'> = {}) {
	const state = new Map(Object.entries(entries));
	const written = new Map<string, string>();
	const writeBytes = vi.fn(async (path: string, content: Uint8Array, options?: ServiceCliWriteOptions) => {
		const kind = state.get(path);
		if (kind && options?.existing === 'refuse') throw new CliUsageError('Output file already exists');
		if (kind && kind !== 'file' && options?.existing === 'replace')
			throw new CliUsageError('Output path is a link or not a regular file');
		state.set(path, 'file');
		written.set(path, new TextDecoder().decode(content));
	});
	return { writeBytes, written };
}

const record = (index: number) => ({
	record_id: `rec${index}`,
	fields: {
		Name: [{ type: 'text', text: index === 0 ? 'Plan, "v2"\nnext' : `Task ${index}` }],
		Due: 1675526400000 + index * 86_400_000,
		Owner: [{ id: `ou_${index}`, name: `User ${index}` }],
		Hidden: 'not a column',
	},
});
/** `count` records over pages of two, cursor `p<n>`. */
function routes(count = 3, fields: unknown[] = []) {
	return {
		[`GET ${FIELDS}`]: () => ({
			items: fields.length
				? fields
				: [
						{ field_id: 'fld1', field_name: 'Name', type: 1 },
						{ field_id: 'fld2', field_name: 'Due', type: 5 },
						{ field_id: 'fld3', field_name: 'Owner', type: 11 },
					],
			has_more: false,
		}),
		[`POST ${SEARCH}`]: (seen: Seen) => {
			const page = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
			const items = [page * 2, page * 2 + 1].filter((index) => index < count).map(record);
			const more = (page + 1) * 2 < count;
			return { items, has_more: more, ...(more ? { page_token: `p${page + 1}` } : {}), total: count };
		},
	};
}

const CSV =
	'record_id,Name,Due,Owner\r\n' +
	'rec0,"Plan, ""v2""\nnext",2023-02-04T16:00:00.000Z,User 0\r\n' +
	'rec1,Task 1,2023-02-05T16:00:00.000Z,User 1\r\n' +
	'rec2,Task 2,2023-02-06T16:00:00.000Z,User 2\r\n';

describe('Feishu base export', () => {
	it('writes every record as CSV to a new file, reading the fields and every page as one account', async () => {
		const { writeBytes, written } = disk();
		const progress = vi.fn();
		const { seen, result } = await runCommand('base', 'export', [LINK], { out: 'tasks.csv' }, routes(), {
			identity: 'user',
			serviceConfig: feishu,
			context: { writeBytes, progress },
		});
		expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.auth])).toEqual([
			['GET', FIELDS, { page_size: '100' }, USER],
			['POST', SEARCH, { page_size: '500' }, USER],
			['POST', SEARCH, { page_size: '500', page_token: 'p1' }, USER],
		]);
		expect(writeBytes.mock.calls.map(([path, , options]) => [path, options?.existing])).toEqual([
			['tasks.csv', 'refuse'],
		]);
		expect(written.get('tasks.csv')).toBe(CSV);
		expect(result).toEqual({
			path: 'tasks.csv',
			format: 'csv',
			tableId: TABLE,
			records: 3,
			columns: 4,
			omittedFields: { outsideView: 0, unnamed: 0 },
			pages: 2,
			bytes: new TextEncoder().encode(CSV).byteLength,
			note: expect.stringContaining('CSV is a text projection'),
		});
		expect(progress).toHaveBeenCalledWith('Feishu base export: 3 records from 2 page(s)');
	});

	it('writes JSON Lines as returned, without reading the fields', async () => {
		const { writeBytes, written } = disk();
		const { seen, result } = await runCommand('base', 'export', [APP, TABLE], { out: 'tasks.JSONL' }, routes(), {
			context: { writeBytes },
		});
		expect(seen.map((entry) => [entry.path, entry.auth])).toEqual([
			[SEARCH, TENANT],
			[SEARCH, TENANT],
		]);
		expect(written.get('tasks.JSONL')).toBe(`${[0, 1, 2].map((index) => JSON.stringify(record(index))).join('\n')}\n`);
		expect(result).toMatchObject({ format: 'jsonl', records: 3, pages: 2 });
		expect(result).not.toHaveProperty('columns');
		expect(result).not.toHaveProperty('omittedFields');
	});

	it('takes the columns of a view, or the --field names in order, and refuses a field the table lacks', async () => {
		const view = disk();
		// The view shows Name and Due; the table also has Owner, which the CSV then leaves out and counts.
		const viewRoutes: Record<string, Answer> = routes(1);
		const all = routes(1)[`GET ${FIELDS}`];
		viewRoutes[`GET ${FIELDS}`] = (seen: Seen) =>
			seen.query.view_id
				? {
						items: (all().items as { field_name: string }[]).filter((field) => field.field_name !== 'Owner'),
						has_more: false,
					}
				: all();
		const byView = await runCommand('base', 'export', [APP, TABLE], { out: 'v.csv', view: 'vewAbc' }, viewRoutes, {
			context: { writeBytes: view.writeBytes },
		});
		expect(byView.seen.map((entry) => [entry.path, entry.query, entry.body])).toEqual([
			[FIELDS, { page_size: '100', view_id: 'vewAbc' }, undefined],
			[FIELDS, { page_size: '100' }, undefined],
			[SEARCH, { page_size: '500' }, { view_id: 'vewAbc' }],
		]);
		expect(view.written.get('v.csv')).toBe(
			'record_id,Name,Due\r\nrec0,"Plan, ""v2""\nnext",2023-02-04T16:00:00.000Z\r\n',
		);
		expect(byView.result).toMatchObject({ columns: 3, omittedFields: { outsideView: 1, unnamed: 0 } });
		const picked = disk();
		const byField = await runCommand(
			'base',
			'export',
			[APP, TABLE],
			{ out: 'f.csv', view: 'vewAbc', field: ['Owner', 'Name'] },
			routes(1),
			{ context: { writeBytes: picked.writeBytes } },
		);
		// Every field of the table is listed for the types; the view still picks the records.
		expect(byField.seen.map((entry) => [entry.path, entry.query, entry.body])).toEqual([
			[FIELDS, { page_size: '100' }, undefined],
			[SEARCH, { page_size: '500' }, { view_id: 'vewAbc', field_names: ['Owner', 'Name'] }],
		]);
		// The --field names are the columns asked for: nothing counts as left out.
		expect(byField.result).toMatchObject({ columns: 3, omittedFields: { outsideView: 0, unnamed: 0 } });
		expect(picked.written.get('f.csv')).toBe('record_id,Owner,Name\r\nrec0,User 0,"Plan, ""v2""\nnext"\r\n');
		const missing = disk();
		await expect(
			runCommand('base', 'export', [APP, TABLE], { out: 'm.csv', field: ['Name', 'Nope'] }, routes(1), {
				context: { writeBytes: missing.writeBytes },
			}),
		).rejects.toThrow('--field 2 is not a field of the table');
		expect(missing.writeBytes).not.toHaveBeenCalled();
	});

	it('counts and reports the listed fields without a field_name, which cannot head a column', async () => {
		const { writeBytes, written } = disk();
		const progress = vi.fn();
		const { result } = await runCommand(
			'base',
			'export',
			[APP, TABLE],
			{ out: 'u.csv' },
			routes(1, [
				{ field_id: 'fld1', field_name: 'Name', type: 1 },
				{ field_id: 'fld9', type: 1 },
				{ field_id: 'fld8' },
			]),
			{ context: { writeBytes, progress } },
		);
		expect(written.get('u.csv')).toBe('record_id,Name\r\nrec0,"Plan, ""v2""\nnext"\r\n');
		expect(result).toMatchObject({ columns: 2, omittedFields: { outsideView: 0, unnamed: 2 } });
		expect(progress).toHaveBeenCalledWith(
			'Feishu base export: 2 field(s) without a field_name are left out of the CSV',
		);
	});

	it('adds the created and modified time and user after the fields with --automatic-fields', async () => {
		const { writeBytes, written } = disk();
		const automatic = {
			[`GET ${FIELDS}`]: () => ({ items: [{ field_name: 'Name', type: 1 }], has_more: false }),
			[`POST ${SEARCH}`]: () => ({
				items: [
					{
						record_id: 'rec0',
						fields: { Name: 'A' },
						created_time: 1675526400000,
						created_by: { id: 'ou_1', name: 'Amanda' },
						last_modified_time: 1675612800000,
						last_modified_by: { id: 'ou_2' },
					},
				],
				has_more: false,
			}),
		};
		const { seen, result } = await runCommand(
			'base',
			'export',
			[APP, TABLE],
			{ out: 'a.csv', 'automatic-fields': true },
			automatic,
			{ context: { writeBytes } },
		);
		expect(seen[1]?.body).toEqual({ automatic_fields: true });
		expect(written.get('a.csv')).toBe(
			'record_id,Name,created_time,created_by,last_modified_time,last_modified_by\r\n' +
				'rec0,A,2023-02-04T16:00:00.000Z,Amanda,2023-02-05T16:00:00.000Z,ou_2\r\n',
		);
		expect(result).toMatchObject({ records: 1, columns: 6 });
	});

	it('only creates new files, and with --overwrite replaces a regular file in one step', async () => {
		const existing = disk({ 'tasks.csv': 'file' });
		const refused = runCommand('base', 'export', [APP, TABLE], { out: 'tasks.csv' }, routes(), {
			context: { writeBytes: existing.writeBytes },
		});
		await expect(refused).rejects.toThrow(
			'Cannot write --out: Output file already exists; pass --overwrite to replace it',
		);
		const replaced = disk({ 'tasks.csv': 'file' });
		await runCommand('base', 'export', [APP, TABLE], { out: 'tasks.csv', overwrite: true }, routes(), {
			context: { writeBytes: replaced.writeBytes },
		});
		expect(replaced.writeBytes.mock.calls.map(([, , options]) => options?.existing)).toEqual(['replace']);
		expect(replaced.written.get('tasks.csv')).toBe(CSV);
		const link = disk({ 'tasks.csv': 'link' });
		await expect(
			runCommand('base', 'export', [APP, TABLE], { out: 'tasks.csv', overwrite: true }, routes(), {
				context: { writeBytes: link.writeBytes },
			}),
		).rejects.toThrow('Cannot write --out: Output path is a link or not a regular file');
	});

	it('writes nothing when the records exceed --max-records, and stops reading at the page that passes it', async () => {
		const { writeBytes } = disk();
		const test = routeHarness(routes(7));
		const ctx = cliContext([APP, TABLE], { out: 'big.jsonl', 'max-records': '3' }, { writeBytes });
		try {
			const client = await createFeishuServiceToolClient(test.runtime, 'im', { readOnly: true });
			await expect((await command('base', 'export').prepare(ctx))(client, {})).rejects.toThrow(
				'The table has more than 3 matching records; raise --max-records (at most 100000) or narrow the export with --view, --filter or --field',
			);
		} finally {
			await test.runtime.close();
		}
		// Pages of two: the second page reaches four records, so the third is never asked for.
		expect(test.seen.map((entry) => entry.query.page_token)).toEqual([undefined, 'p1']);
		expect(writeBytes).not.toHaveBeenCalled();
	});

	it.each([
		[[APP, TABLE], {}, '--out is required'],
		[[APP, TABLE], { out: 'tasks.xlsx' }, '--out must name a .csv or .jsonl (.ndjson) file'],
		[[APP, TABLE], { out: ' ' }, '--out must be a local path'],
		[[APP, TABLE], { out: 'a.csv', 'max-records': '0' }, '--max-records must be an integer between 1 and 100000'],
		[[APP, TABLE], { out: 'a.csv', 'max-records': '100001' }, '--max-records must be an integer between 1 and 100000'],
		[[APP], { out: 'a.csv' }, 'Table ID is required'],
		[['https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKlMn'], { out: 'a.csv' }, 'App token is a wiki link'],
		[[APP, TABLE], { out: 'a.csv', view: 'vewAbc', filter: '{}' }, '--view cannot be combined with --filter or --sort'],
		[[APP, TABLE], { out: 'a.csv', filter: '{"conjunction":"xor"}' }, 'Invalid filter.conjunction'],
		[[APP, TABLE], { out: 'a.csv', sort: '[]' }, 'Invalid sort'],
		[[APP, TABLE], { out: 'a.csv', 'page-all': true }, '--page-all does not apply to this mode of feishu base export'],
	] as const)('refuses %j %j before any request or write', async (args, options, message) => {
		const { writeBytes } = disk();
		const test = routeHarness(routes());
		const ctx = cliContext([...args], options as never, { writeBytes, serviceConfig: feishu });
		const run = async () => (await command('base', 'export').prepare(ctx))({} as never, {});
		await expect(run()).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		expect(writeBytes).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('refuses a host without file output before reading any input', async () => {
		const ctx = cliContext([APP, TABLE], { out: 'a.csv', filter: '@filter.json' });
		await expect(Promise.resolve().then(() => command('base', 'export').prepare(ctx))).rejects.toThrow(
			'Host does not support file output for --out',
		);
		expect(ctx.readText).not.toHaveBeenCalled();
		expect(command('base', 'export').requires).toEqual([
			{ ports: ['writeBytes'], writePolicies: ['refuse'] },
			{ when: ['overwrite'], writePolicies: ['replace'] },
		]);
	});
});
