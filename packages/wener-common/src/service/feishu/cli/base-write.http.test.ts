import { describe, expect, it, vi } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `base create|copy|update`, `base table|field|view|record …` over a fake fetch. */
const APP = 'bascnAbCdEfGhIjKlMn';
const TABLE = 'tblAbCdEf123';
const FIELD = 'fldAbCdEf123';
const VIEW = 'vewAbCdEf123';
const REC1 = 'recAbCdEf001';
const REC2 = 'recAbCdEf002';
const FOLDER = 'fldcnAbCdEf123';
const LINK = `https://acme.feishu.cn/base/${APP}`;
const FOLDER_LINK = `https://acme.feishu.cn/drive/folder/${FOLDER}`;
const APP_PATH = `bitable/v1/apps/${APP}`;
const TABLE_PATH = `${APP_PATH}/tables/${TABLE}`;
const feishu = { serviceConfig: { domain: 'feishu' } } as const;
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const req = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const routes = {
	'POST bitable/v1/apps': () => ({
		app: {
			app_token: APP,
			name: 'Tracker',
			revision: 1,
			folder_token: FOLDER,
			url: LINK,
			default_table_id: TABLE,
			time_zone: 'Asia/Shanghai',
		},
	}),
	[`POST ${APP_PATH}/copy`]: () => ({
		app: { app_token: 'bascnCopy123', name: 'Tracker Copy', revision: 1, folder_token: FOLDER, time_zone: 'UTC' },
	}),
	[`PUT ${APP_PATH}`]: () => ({
		app: { app_token: APP, name: 'Renamed', is_advanced: true, time_zone: 'Asia/Shanghai' },
	}),
	[`POST ${APP_PATH}/tables`]: () => ({
		table_id: TABLE,
		default_view_id: VIEW,
		field_id_list: [FIELD],
	}),
	[`PATCH ${TABLE_PATH}`]: () => ({ name: 'Orders' }),
	[`DELETE ${TABLE_PATH}`]: () => ({}),
	[`POST ${TABLE_PATH}/fields`]: () => ({
		field: {
			field_id: FIELD,
			field_name: 'Score',
			type: 2,
			ui_type: 'Number',
			is_primary: false,
			property: null,
		},
	}),
	[`PUT ${TABLE_PATH}/fields/${FIELD}`]: () => ({
		field: {
			field_id: FIELD,
			field_name: 'Total',
			type: 2,
			ui_type: 'Currency',
			is_primary: false,
			property: null,
		},
	}),
	[`DELETE ${TABLE_PATH}/fields/${FIELD}`]: () => ({ field_id: FIELD, deleted: true }),
	[`GET ${TABLE_PATH}/views`]: (seen: Seen) =>
		seen.query.page_token
			? { items: [{ view_id: 'vew2', view_name: 'Kanban', view_type: 'kanban', property: null }], has_more: false }
			: {
					items: [{ view_id: VIEW, view_name: 'Grid', view_type: 'grid', view_public_level: 'Public' }],
					has_more: true,
					page_token: 'p2',
				},
	[`POST ${TABLE_PATH}/views`]: () => ({
		view: { view_id: 'vewNew', view_name: 'Board', view_type: 'kanban' },
	}),
	[`DELETE ${TABLE_PATH}/views/${VIEW}`]: () => ({}),
	[`POST ${TABLE_PATH}/records/batch_get`]: () => ({
		records: [{ record_id: REC1, fields: { Title: [{ text: 'Alpha', type: 'text' }] } }],
		forbidden_record_ids: null,
		absent_record_ids: [REC2],
	}),
	[`POST ${TABLE_PATH}/records`]: () => ({
		record: { record_id: REC1, fields: { Title: 'Alpha' }, record_url: `${LINK}?record=${REC1}` },
	}),
	[`PUT ${TABLE_PATH}/records/${REC1}`]: () => ({
		record: { record_id: REC1, fields: { Title: 'Beta' }, record_url: `${LINK}?record=${REC1}` },
	}),
	[`DELETE ${TABLE_PATH}/records/${REC1}`]: () => ({ deleted: true, record_id: REC1 }),
	[`POST ${TABLE_PATH}/records/batch_create`]: () => ({
		records: [{ record_id: REC1, fields: { Title: 'One' } }],
	}),
	[`POST ${TABLE_PATH}/records/batch_update`]: () => ({
		records: [{ record_id: REC1, fields: { Title: 'One Updated' } }],
	}),
	[`POST ${TABLE_PATH}/records/batch_delete`]: () => ({
		records: [
			{ deleted: true, record_id: REC1 },
			{ deleted: true, record_id: REC2 },
		],
	}),
};

describe('Feishu Base write, view and batch-get commands', () => {
	it.each([
		['tenant', TENANT],
		['user', USER],
	] as const)('creates, copies and updates a Base app as %s with links', async (identity, auth) => {
		const created = await runCommand(
			'base',
			'create',
			[],
			{ ...yes, name: 'Tracker', folder: FOLDER_LINK, 'time-zone': 'Asia/Shanghai' },
			routes,
			{ identity, ...feishu },
		);
		expect(created.seen.map((s) => [s.auth, req(s)])).toEqual([
			[
				auth,
				{
					method: 'POST',
					path: 'bitable/v1/apps',
					query: {},
					body: { name: 'Tracker', folder_token: FOLDER, time_zone: 'Asia/Shanghai' },
				},
			],
		]);
		expect(command('base', 'create').table!(created.result).rows).toEqual([
			[APP, 'Tracker', 1, undefined, 'Asia/Shanghai'],
		]);

		const copied = await runCommand(
			'base',
			'copy',
			[LINK],
			{ ...yes, name: 'Tracker Copy', folder: FOLDER, 'without-content': true, 'time-zone': 'UTC' },
			routes,
			{ identity, ...feishu },
		);
		expect(copied.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${APP_PATH}/copy`,
				query: {},
				body: { name: 'Tracker Copy', folder_token: FOLDER, without_content: true, time_zone: 'UTC' },
			},
		]);

		const updated = await runCommand(
			'base',
			'update',
			[LINK],
			{ ...highRisk, name: 'Renamed', advanced: 'true' },
			routes,
			{
				identity,
				...feishu,
			},
		);
		expect(updated.seen.map(req)).toEqual([
			{ method: 'PUT', path: APP_PATH, query: {}, body: { name: 'Renamed', is_advanced: true } },
		]);
	});

	it('creates, renames and deletes Base tables', async () => {
		const created = await runCommand(
			'base table',
			'create',
			[LINK],
			{ ...yes, name: 'Items', 'default-view-name': 'All', fields: '[{"field_name":"Title","type":1}]' },
			routes,
			feishu,
		);
		expect(created.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${APP_PATH}/tables`,
				query: {},
				body: { table: { name: 'Items', default_view_name: 'All', fields: [{ field_name: 'Title', type: 1 }] } },
			},
		]);

		const renamed = await runCommand('base table', 'rename', [APP, TABLE], { ...yes, name: 'Orders' }, routes);
		expect(renamed.seen.map(req)).toEqual([{ method: 'PATCH', path: TABLE_PATH, query: {}, body: { name: 'Orders' } }]);

		const deleted = await runCommand('base table', 'delete', [APP, TABLE], highRisk, routes);
		expect(deleted.seen.map(req)).toEqual([{ method: 'DELETE', path: TABLE_PATH, query: {}, body: undefined }]);
	});

	it('creates, updates (high-risk) and deletes Base fields', async () => {
		const created = await runCommand(
			'base field',
			'create',
			[APP, TABLE],
			{
				...yes,
				name: 'Score',
				type: '2',
				'ui-type': 'Number',
				property: '{"formatter":"0.0"}',
				description: '{"text":"Numeric score"}',
				'idempotency-key': 'tok-1',
			},
			routes,
		);
		expect(created.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/fields`,
				query: { client_token: 'tok-1' },
				body: {
					field_name: 'Score',
					type: 2,
					ui_type: 'Number',
					property: { formatter: '0.0' },
					description: { text: 'Numeric score' },
				},
			},
		]);
		expect(command('base field', 'create').table!(created.result).rows).toEqual([[FIELD, 'Score', 2, 'Number', false]]);

		const updated = await runCommand(
			'base field',
			'update',
			[APP, TABLE, FIELD],
			{ ...highRisk, name: 'Total', type: '2', 'ui-type': 'Currency' },
			routes,
		);
		expect(updated.seen.map(req)).toEqual([
			{
				method: 'PUT',
				path: `${TABLE_PATH}/fields/${FIELD}`,
				query: {},
				body: { field_name: 'Total', type: 2, ui_type: 'Currency' },
			},
		]);

		const deleted = await runCommand('base field', 'delete', [APP, TABLE, FIELD], highRisk, routes);
		expect(deleted.seen.map(req)).toEqual([
			{ method: 'DELETE', path: `${TABLE_PATH}/fields/${FIELD}`, query: {}, body: undefined },
		]);
	});

	it('lists (paginated), creates and deletes Base views', async () => {
		const listed = await runCommand(
			'base view',
			'list',
			[LINK, TABLE],
			{ 'page-all': true, 'page-size': '1', 'user-id-type': 'open_id' },
			routes,
			{ readOnly: true, ...feishu },
		);
		expect(listed.seen.map(req)).toEqual([
			{
				method: 'GET',
				path: `${TABLE_PATH}/views`,
				query: { page_size: '1', user_id_type: 'open_id' },
				body: undefined,
			},
			{
				method: 'GET',
				path: `${TABLE_PATH}/views`,
				query: { page_size: '1', page_token: 'p2', user_id_type: 'open_id' },
				body: undefined,
			},
		]);
		expect(serviceCliListOutput(command('base view', 'list'), { output: 'jsonl' }, listed.result)).toEqual([
			{ view_id: VIEW, view_name: 'Grid', view_type: 'grid', view_public_level: 'Public' },
			{ view_id: 'vew2', view_name: 'Kanban', view_type: 'kanban', property: null },
		]);

		const created = await runCommand(
			'base view',
			'create',
			[APP, TABLE],
			{ ...yes, name: 'Board', type: 'kanban' },
			routes,
		);
		expect(created.seen.map(req)).toEqual([
			{ method: 'POST', path: `${TABLE_PATH}/views`, query: {}, body: { view_name: 'Board', view_type: 'kanban' } },
		]);

		const deleted = await runCommand('base view', 'delete', [APP, TABLE, VIEW], highRisk, routes);
		expect(deleted.seen.map(req)).toEqual([
			{ method: 'DELETE', path: `${TABLE_PATH}/views/${VIEW}`, query: {}, body: undefined },
		]);
	});

	it('batch-gets records as a read (allowed on read-only services) and runs single/batch record writes', async () => {
		const got = await runCommand(
			'base record',
			'get',
			[APP, TABLE],
			{ 'record-id': [REC1, REC2], 'with-shared-url': true, 'automatic-fields': true, 'user-id-type': 'union_id' },
			routes,
			{ readOnly: true },
		);
		expect(got.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/records/batch_get`,
				query: {},
				body: {
					record_ids: [REC1, REC2],
					user_id_type: 'union_id',
					with_shared_url: true,
					automatic_fields: true,
				},
			},
		]);
		expect(got.result).toMatchObject({ absent_record_ids: [REC2] });

		const created = await runCommand(
			'base record',
			'create',
			[APP, TABLE],
			{
				...yes,
				fields: '{"Title":"Alpha"}',
				'idempotency-key': 'rec-tok-1',
				'ignore-consistency-check': true,
				'user-id-type': 'open_id',
			},
			routes,
		);
		expect(created.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/records`,
				query: { user_id_type: 'open_id', client_token: 'rec-tok-1', ignore_consistency_check: 'true' },
				body: { fields: { Title: 'Alpha' } },
			},
		]);

		const updated = await runCommand(
			'base record',
			'update',
			[APP, TABLE, REC1],
			{ ...yes, fields: '{"Title":"Beta"}' },
			routes,
		);
		expect(updated.seen.map(req)).toEqual([
			{ method: 'PUT', path: `${TABLE_PATH}/records/${REC1}`, query: {}, body: { fields: { Title: 'Beta' } } },
		]);

		const deleted = await runCommand('base record', 'delete', [APP, TABLE, REC1], highRisk, routes);
		expect(deleted.seen.map(req)).toEqual([
			{ method: 'DELETE', path: `${TABLE_PATH}/records/${REC1}`, query: {}, body: undefined },
		]);

		const batchCreated = await runCommand(
			'base record',
			'batch-create',
			[APP, TABLE],
			{ ...yes, records: '[{"fields":{"Title":"One"}}]', 'idempotency-key': 'batch-1' },
			routes,
		);
		expect(batchCreated.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/records/batch_create`,
				query: { client_token: 'batch-1' },
				body: { records: [{ fields: { Title: 'One' } }] },
			},
		]);

		const batchUpdated = await runCommand(
			'base record',
			'batch-update',
			[APP, TABLE],
			{ ...yes, records: `[{"record_id":"${REC1}","fields":{"Title":"One Updated"}}]` },
			routes,
		);
		expect(batchUpdated.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/records/batch_update`,
				query: {},
				body: { records: [{ record_id: REC1, fields: { Title: 'One Updated' } }] },
			},
		]);

		const batchDeleted = await runCommand(
			'base record',
			'batch-delete',
			[APP, TABLE],
			{ ...highRisk, 'record-id': [REC1, REC2] },
			routes,
		);
		expect(batchDeleted.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: `${TABLE_PATH}/records/batch_delete`,
				query: {},
				body: { records: [REC1, REC2] },
			},
		]);
	});

	it('previews writes offline without leaking values, blocks read-only and missing high-risk confirmation before reading files', async () => {
		const dry = await runCommand(
			'base record',
			'create',
			[APP, TABLE],
			{ 'dry-run': true, fields: '{"Secret":"do-not-leak"}' },
			routes,
			{ readOnly: true },
		);
		expect(dry.seen).toEqual([]);
		expect(dry.fetch).not.toHaveBeenCalled();
		expect(JSON.stringify(dry.result)).not.toContain('do-not-leak');
		expect(JSON.stringify(dry.result)).not.toContain(APP);
		expect(dry.result).toMatchObject({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/bitable/v1/apps/{app_token}/tables/{table_id}/records',
					body: { fields: '<redacted>' },
				},
			],
		});

		const readText = vi.fn(async () => '{"Title":"should-not-be-read"}');
		await expect(
			runCommand('base record', 'create', [APP, TABLE], { ...yes, fields: '@secret.json' }, routes, {
				readOnly: true,
				context: { readText },
			}),
		).rejects.toThrow();

		// High-risk writes require --confirm-high-risk even when --yes is passed, before reading any @file.
		const readTextHighRisk = vi.fn(async () => '{"formatter":"0.0"}');
		const rw = routeHarness(routes, { readOnly: false });
		await expect(
			Promise.resolve().then(() =>
				command('base field', 'update').prepare(
					cliContext(
						[APP, TABLE, FIELD],
						{ ...yes, name: 'X', type: '2', property: '@prop.json' },
						{ readText: readTextHighRisk },
					),
				),
			),
		).rejects.toThrow('--confirm-high-risk');
		expect(readTextHighRisk).not.toHaveBeenCalled();
		expect(rw.fetch).not.toHaveBeenCalled();

		const highRiskCases: Array<[string, string, string[], Record<string, string | boolean | string[]>]> = [
			['base', 'update', [APP], { ...yes, advanced: 'false' }],
			['base table', 'delete', [APP, TABLE], yes],
			['base field', 'delete', [APP, TABLE, FIELD], yes],
			['base view', 'delete', [APP, TABLE, VIEW], yes],
			['base record', 'delete', [APP, TABLE, REC1], yes],
			['base record', 'batch-delete', [APP, TABLE], { ...yes, 'record-id': [REC1] }],
		];
		for (const [group, name, args, opts] of highRiskCases) {
			await expect(runCommand(group, name, args, opts, routes)).rejects.toThrow('--confirm-high-risk');
		}
	});

	it('refuses oversized batches (>500), invalid JSON shapes, wiki links and empty updates before contacting Feishu', async () => {
		const tooManyCreate = JSON.stringify(Array.from({ length: 501 }, () => ({ fields: { A: '1' } })));
		await expect(
			runCommand('base record', 'batch-create', [APP, TABLE], { ...yes, records: tooManyCreate }, routes),
		).rejects.toThrow();

		const tooManyIds = Array.from({ length: 501 }, (_, i) => `rec${i}`);
		await expect(
			runCommand('base record', 'batch-delete', [APP, TABLE], { ...highRisk, 'record-id': tooManyIds }, routes),
		).rejects.toThrow();

		await expect(
			runCommand('base record', 'create', [APP, TABLE], { ...yes, fields: '[1,2]' }, routes),
		).rejects.toThrow('JSON object');

		await expect(
			runCommand('base record', 'batch-create', [APP, TABLE], { ...yes, records: '{"fields":{}}' }, routes),
		).rejects.toThrow('JSON array');

		await expect(runCommand('base', 'update', [APP], highRisk, routes)).rejects.toThrow('Provide --name or --advanced');

		await expect(
			runCommand('base', 'copy', ['https://acme.feishu.cn/wiki/wikcnXXXX'], yes, routes, feishu),
		).rejects.toThrow('resolve');
	});
});
