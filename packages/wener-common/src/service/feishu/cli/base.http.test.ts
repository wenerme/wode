import { describe, expect, it } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `base get|tables|fields|records` over a fake fetch: identities, links, pages, record queries and refusals. */
const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';
const LINK = `https://acme.feishu.cn/base/${APP}?table=${TABLE}&view=vewAbc`;
const APP_PATH = `bitable/v1/apps/${APP}`;
const SEARCH = `${APP_PATH}/tables/${TABLE}/records/search`;
const feishu = { serviceConfig: { domain: 'feishu' } } as const;
/** `count` pages of one entry each, cursor `p<n>`. */
const pages =
	(count: number, entry: (index: number) => Record<string, unknown>) =>
	(seen: Seen): Record<string, unknown> => {
		const index = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
		const more = index + 1 < count;
		return { items: [entry(index)], has_more: more, ...(more ? { page_token: `p${index + 1}` } : {}) };
	};
const routes = {
	[`GET ${APP_PATH}`]: () => ({ app: { app_token: APP, name: 'Tracker', revision: 7, time_zone: 'Asia/Shanghai' } }),
	[`GET ${APP_PATH}/tables`]: pages(2, (index) => ({ table_id: `tbl${index}`, name: `Table ${index}` })),
	[`GET ${APP_PATH}/tables/${TABLE}/fields`]: () => ({
		items: [{ field_id: 'fld1', field_name: 'Name', type: 1, ui_type: 'Text', is_primary: true }],
		has_more: false,
	}),
	[`POST ${SEARCH}`]: pages(3, (index) => ({
		record_id: `rec${index}`,
		fields: { Name: [{ type: 'text', text: `Task ${index}` }], Tags: ['P0', 'Blocked'] },
	})),
};
const filter = { conjunction: 'and', conditions: [{ field_name: 'Status', operator: 'is', value: ['Done'] }] };

describe('Feishu Base reads', () => {
	it.each([
		['tenant', TENANT],
		['user', USER],
	] as const)('gets the app from a Base link as %s with its own bearer', async (identity, bearer) => {
		const { seen, result } = await runCommand('base', 'get', [LINK], {}, routes, { identity, ...feishu });
		expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.auth])).toEqual([
			['GET', APP_PATH, {}, bearer],
		]);
		expect(result).toEqual({ app: { app_token: APP, name: 'Tracker', revision: 7, time_zone: 'Asia/Shanghai' } });
		expect(command('base', 'get').table!(result).rows).toEqual([[APP, 'Tracker', 7, undefined, 'Asia/Shanghai']]);
	});

	it('pages through the tables as one account and writes one table per line', async () => {
		const { seen, result } = await runCommand('base', 'tables', [APP], { 'page-all': true, 'page-size': '1' }, routes, {
			identity: 'user',
		});
		expect(seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
			[`${APP_PATH}/tables`, { page_size: '1' }, USER],
			[`${APP_PATH}/tables`, { page_size: '1', page_token: 'p1' }, USER],
		]);
		expect(result).toMatchObject({ pages: 2, hasMore: false });
		expect(serviceCliListOutput(command('base', 'tables'), { output: 'jsonl' }, result)).toEqual([
			{ table_id: 'tbl0', name: 'Table 0' },
			{ table_id: 'tbl1', name: 'Table 1' },
		]);
	});

	it('lists fields of the table a Base link names, or of an explicit table, with a view', async () => {
		const byLink = await runCommand('base', 'fields', [LINK], { view: 'vewAbc' }, routes, feishu);
		const byArgs = await runCommand('base', 'fields', [APP, TABLE], {}, routes);
		expect([...byLink.seen, ...byArgs.seen].map((entry) => [entry.path, entry.query])).toEqual([
			[`${APP_PATH}/tables/${TABLE}/fields`, { view_id: 'vewAbc' }],
			[`${APP_PATH}/tables/${TABLE}/fields`, {}],
		]);
		expect(command('base', 'fields').table!(byArgs.result).rows).toEqual([['fld1', 'Name', 1, 'Text', true]]);
	});

	it('searches records of a view with chosen fields, every page, and keeps the records as returned', async () => {
		const { seen, result } = await runCommand(
			'base',
			'records',
			[LINK],
			{ view: 'vewAbc', field: ['Name', 'Tags', 'Name'], 'automatic-fields': true, 'page-all': true },
			routes,
			feishu,
		);
		const body = { view_id: 'vewAbc', field_names: ['Name', 'Tags'], automatic_fields: true };
		expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.body])).toEqual([
			['POST', SEARCH, {}, body],
			['POST', SEARCH, { page_token: 'p1' }, body],
			['POST', SEARCH, { page_token: 'p2' }, body],
		]);
		const records = serviceCliListOutput(command('base', 'records'), { output: 'jsonl' }, result) as unknown[];
		expect(records).toHaveLength(3);
		expect(records[0]).toEqual({
			record_id: 'rec0',
			fields: { Name: [{ type: 'text', text: 'Task 0' }], Tags: ['P0', 'Blocked'] },
		});
		// For people, the table shows each value as its CSV text.
		expect(command('base', 'records').table!(result)).toMatchObject({
			headers: ['record_id', 'Name', 'Tags'],
			rows: [
				['rec0', 'Task 0', 'P0, Blocked'],
				['rec1', 'Task 1', 'P0, Blocked'],
				['rec2', 'Task 2', 'P0, Blocked'],
			],
		});
	});

	it('reads a filter and sort as JSON (inline or from a file) and sends them as Feishu takes them', async () => {
		const files: Record<string, string> = {
			'@filter.json': JSON.stringify(filter),
			'@sort.json': '[{"field_name":"Name","desc":true}]',
		};
		const { seen } = await runCommand(
			'base',
			'records',
			[APP, TABLE],
			{ filter: '@filter.json', sort: '@sort.json', 'user-id-type': 'union_id', 'page-size': '500' },
			routes,
			{ context: { readText: async (value: string) => files[value] ?? value } },
		);
		expect(seen.map((entry) => [entry.query, entry.body])).toEqual([
			[
				{ page_size: '500', user_id_type: 'union_id' },
				{ filter, sort: [{ field_name: 'Name', desc: true }] },
			],
		]);
	});

	it.each([
		[
			'get',
			[`https://acme.feishu.cn/wiki/wikcnAbCdEfGhIjKlMn`],
			{},
			'App token is a wiki link; find the object behind it first with: woctl feishu resolve <link>',
		],
		['get', [`https://acme.larksuite.com/base/${APP}`], {}, 'The link is a Lark link'],
		['get', [`https://acme.feishu.cn/docx/${APP}`], {}, 'App token must be a bitable link or ID'],
		['get', [APP, TABLE], {}, 'Give one app token or Base link'],
		['tables', [APP], { 'page-size': '101' }, '--page-size must be an integer between 1 and 100'],
		['fields', [APP], {}, 'Table ID is required, as an argument or a Base link with ?table='],
		['fields', [LINK, 'tblOther1'], {}, 'Table ID does not match the table of the Base link'],
		['fields', [APP, TABLE, 'extra'], {}, 'Give an app token or Base link, and at most a table ID'],
		['fields', [APP, TABLE], { view: ' ' }, '--view requires a view ID'],
		[
			'records',
			[APP, TABLE],
			{ view: 'vewAbc', filter: '@filter.json' },
			'--view cannot be combined with --filter or --sort',
		],
		['records', [APP, TABLE], { view: 'vewAbc', sort: '-' }, '--view cannot be combined with --filter or --sort'],
		['records', [APP, TABLE], { filter: '-', sort: '-' }, 'Only one of --filter and --sort can read stdin'],
		['records', [APP, TABLE], { field: ['Name', ''] }, '--field requires a field name'],
		['records', [APP, TABLE], { 'page-size': '501' }, '--page-size must be an integer between 1 and 500'],
		['records', [APP, TABLE], { 'page-limit': '2' }, '--page-limit requires --page-all'],
		// The contract schema refuses what the CLI passes through.
		['records', [APP, 'a/b'], {}, 'Invalid tableId'],
		['get', ['a/b'], {}, 'Invalid appToken'],
	] as const)('base %s refuses %j %j before any request or input', async (name, args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], options as never, feishu);
		await expect(Promise.resolve().then(() => command('base', name).prepare(ctx))).rejects.toThrow(message);
		expect(ctx.readText).not.toHaveBeenCalled();
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it.each([
		['not JSON', '{', '--filter must contain valid JSON'],
		[
			'an unknown operator',
			JSON.stringify({ conjunction: 'and', conditions: [{ field_name: 'A', operator: 'near' }] }),
			'Invalid filter.conditions.0.operator',
		],
		[
			'nested children',
			JSON.stringify({ conjunction: 'and', children: [{ conjunction: 'or', children: [] }] }),
			'Invalid filter.children.0: has an unknown key',
		],
		[
			'an unknown key, without naming it',
			JSON.stringify({ conjunction: 'and', secretKey: 'x' }),
			'Invalid filter: has an unknown key',
		],
	])('refuses a filter that is %s before any request, without echoing it', async (_name, text, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([APP, TABLE], { filter: text });
		const prepared = Promise.resolve().then(() => command('base', 'records').prepare(ctx));
		await expect(prepared).rejects.toThrow(message);
		await expect(prepared).rejects.not.toThrow(/secretKey|near/u);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('suggests the Base commands for a Base link, offline, including its table records', async () => {
		const { result, fetch } = await runCommand(undefined, 'resolve', [LINK], {}, {});
		expect(result).toMatchObject({
			kind: 'bitable',
			token: APP,
			extra: { table: TABLE, view: 'vewAbc' },
			next: [
				`woctl feishu base get ${APP}`,
				`woctl feishu base tables ${APP}`,
				`woctl feishu base records ${APP} ${TABLE}`,
				`woctl feishu drive stat --file bitable:${APP} --with-url`,
			],
		});
		expect(fetch).not.toHaveBeenCalled();
	});

	it('points a wiki node that holds a Base at the Base commands', async () => {
		const node = {
			node_token: 'wikcnAbCdEfGhIjKlMn',
			space_id: '7034502641455497244',
			obj_type: 'bitable',
			obj_token: APP,
		};
		const { result } = await runCommand(
			'wiki',
			'node',
			['wikcnAbCdEfGhIjKlMn'],
			{},
			{ 'GET wiki/v2/spaces/get_node': () => ({ node }) },
			{ identity: 'user' },
		);
		expect(result).toMatchObject({
			next: [
				`woctl feishu base get ${APP} --as user`,
				`woctl feishu base tables ${APP} --as user`,
				`woctl feishu drive stat --file bitable:${APP} --with-url --as user`,
			],
		});
	});
});
