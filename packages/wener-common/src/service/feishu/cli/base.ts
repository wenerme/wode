import type { CliTable } from '../../../cli/render/CliTable';
import { type ServiceCliInputContext, serviceCliString, serviceCliStrings } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import { feishuBaseCellText } from '../base-values';
import type { FeishuServiceInputs } from '../FeishuServiceContract';
import * as s from '../schema';
import { feishuCommand } from './command';
import { feishuAsRecord } from '../flows/bind';
import { feishuArg, feishuFlag, feishuOptions, feishuPageInput, feishuReadJson, feishuUserIdType } from './input';
import { feishuCliTable } from './output';
import { feishuRefToken } from './ref';

/**
 * Base (bitable) reads, after lark-cli `base +base-get`, `+table-list`, `+field-list` and `+record-list|+record-search`
 * but over the public `bitable/v1` API: an app by its token or `/base/<token>` link, its tables, a table's fields and
 * records. A Base link that names a table (`?table=tbl…`) stands for both the app and the table; its `view` is not
 * applied (pass `--view`). A wiki link is refused with a pointer to `resolve`, as everywhere. No typed write.
 */

type RefContext = Pick<ServiceCliInputContext, 'args' | 'serviceConfig'>;

const APP_LABEL = 'App token';
export const FEISHU_BASE_APP_ARGUMENT = '<app-token-or-link>';
export const FEISHU_BASE_TABLE_ARGUMENTS = '<app-token-or-link> [table-id]';
/** Filter and sort JSON is small; a larger one is refused before it is parsed. */
const QUERY_JSON_BYTES = 64 * 1024;

/** The app token from the first argument (a token or a Base link), and the table a link names. */
function baseApp(context: RefContext): { appToken: string; table?: string } {
	const ref = feishuRefToken(context, feishuArg(context.args, 0, APP_LABEL), APP_LABEL, ['bitable']);
	return { appToken: ref.token, ...(ref.extra?.table ? { table: ref.extra.table } : {}) };
}

/** An app-only command takes its app token and nothing else. */
export function feishuBaseAppInput(context: RefContext): { appToken: string } {
	if (context.args.length > 1) throw new ServiceCliInputError('Give one app token or Base link');
	return { appToken: baseApp(context).appToken };
}

/**
 * The app and table: the table ID as the second argument, or from a Base link's `?table=`; both must agree when given.
 * Messages name the argument, never the value.
 */
export function feishuBaseTableInput(context: RefContext): { appToken: string; tableId: string } {
	if (context.args.length > 2) throw new ServiceCliInputError('Give an app token or Base link, and at most a table ID');
	const { appToken, table } = baseApp(context);
	const explicit = context.args[1]?.trim();
	if (explicit && table && explicit !== table)
		throw new ServiceCliInputError('Table ID does not match the table of the Base link');
	const tableId = explicit || table;
	if (!tableId) throw new ServiceCliInputError('Table ID is required, as an argument or a Base link with ?table=');
	return { appToken, tableId };
}

/** The options that choose which records and fields a read or export returns. */
export const feishuBaseRecordQueryOptions = [
	{
		name: 'view',
		description: 'View ID: only the records of that view, in its order; cannot be combined with --filter or --sort',
	},
	{
		name: 'field',
		aliases: ['fields'],
		repeatable: true,
		description: 'Field name to return, exactly as the table names it; repeat for each field (default: all)',
	},
	{
		name: 'filter',
		description:
			'Filter as JSON, @file or - for stdin, as Feishu takes it: ' +
			'{"conjunction":"and","conditions":[{"field_name":"Status","operator":"is","value":["Done"]}]}',
	},
	{
		name: 'sort',
		description: 'Sort as a JSON array, @file or - for stdin: [{"field_name":"Updated","desc":true}]',
	},
	{ name: 'automatic-fields', type: 'boolean', description: 'Also return the created and modified time and user' },
	feishuOptions.userIdType,
] as const;

/** The record-query part of a search input, as the options give it. */
export type FeishuBaseRecordQuery = Pick<
	FeishuServiceInputs['searchBaseRecords'],
	'viewId' | 'fieldNames' | 'filter' | 'sort' | 'automaticFields' | 'userIdType'
>;

/**
 * The record query from the options: pure checks first, then `--filter` and `--sort` are read (files and stdin last).
 * The contract schema validates their shape; an unknown key is refused without being named.
 */
export async function feishuBaseRecordQuery(context: ServiceCliInputContext): Promise<FeishuBaseRecordQuery> {
	const { options } = context;
	const view = serviceCliString(options, 'view');
	if (view !== undefined && !view.trim()) throw new ServiceCliInputError('--view requires a view ID');
	const fields = serviceCliStrings(options, 'field');
	// Field names are matched exactly upstream, so they are not trimmed; a blank one is refused.
	if (fields?.some((name) => !name.trim())) throw new ServiceCliInputError('--field requires a field name');
	const filter = serviceCliString(options, 'filter');
	const sort = serviceCliString(options, 'sort');
	if (view !== undefined && (filter !== undefined || sort !== undefined))
		throw new ServiceCliInputError(
			'--view cannot be combined with --filter or --sort, which make Feishu ignore the view',
		);
	if (filter === '-' && sort === '-') throw new ServiceCliInputError('Only one of --filter and --sort can read stdin');
	const automaticFields = feishuFlag(options, 'automatic-fields');
	const userIdType = feishuUserIdType(options);
	return {
		...(view === undefined ? {} : { viewId: view.trim() }),
		...(fields ? { fieldNames: [...new Set(fields)] } : {}),
		...(automaticFields ? { automaticFields } : {}),
		...(userIdType ? { userIdType } : {}),
		// Parsed JSON of any shape, typed as the field it fills: the contract schema checks it before anything is sent.
		...(filter === undefined
			? {}
			: {
					filter: (await feishuReadJson(
						context,
						filter,
						'filter',
						QUERY_JSON_BYTES,
					)) as FeishuBaseRecordQuery['filter'],
				}),
		...(sort === undefined
			? {}
			: { sort: (await feishuReadJson(context, sort, 'sort', QUERY_JSON_BYTES)) as FeishuBaseRecordQuery['sort'] }),
	};
}

/** At most this many field columns in the records table; JSON keeps every field. */
const TABLE_FIELDS = 20;

/**
 * Records for people: `record_id`, then the field names in the order they first appear (at most 20), each cell as its
 * CSV text (`base-values.ts`). JSON and JSONL keep the records as returned.
 */
export function feishuBaseRecordsTable(value: unknown): CliTable {
	const source = feishuAsRecord(value);
	const items = Array.isArray(source.items) ? source.items.map(feishuAsRecord) : [];
	const names = new Set<string>();
	for (const item of items)
		for (const name of Object.keys(feishuAsRecord(item.fields))) if (names.size < TABLE_FIELDS) names.add(name);
	const headers = ['record_id', ...names];
	const pageToken = typeof source.pageToken === 'string' ? source.pageToken : undefined;
	return {
		kind: 'list',
		headers,
		rows: items.map((item) => [
			item.record_id,
			...[...names].map((name) => feishuBaseCellText(feishuAsRecord(item.fields)[name])),
		]),
		...(source.hasMore === true ? { pagination: { hasNext: true } } : {}),
		...(pageToken ? { footer: `Next page: --page-token ${pageToken}` } : {}),
	};
}

const LINK = 'https://acme.feishu.cn/base/bascnXXXX?table=tblXXXX';

export const feishuBaseReadCommands = [
	feishuCommand('getBaseApp', {
		group: 'base',
		name: 'get',
		arguments: FEISHU_BASE_APP_ARGUMENT,
		description: 'Get a Base (bitable) app: name, revision and time zone; a wiki link must be resolved first',
		examples: [{ command: 'woctl feishu base get bascnXXXX --json' }, { command: `woctl feishu base get '${LINK}'` }],
		table: feishuCliTable('baseApp'),
		input: (context) => feishuBaseAppInput(context),
	}),
	feishuCommand('listBaseTables', {
		pagination: {},
		group: 'base',
		name: 'tables',
		arguments: FEISHU_BASE_APP_ARGUMENT,
		description: 'List the tables of a Base app',
		examples: [{ command: 'woctl feishu base tables bascnXXXX --page-all --json' }],
		options: feishuOptions.page(s.FEISHU_BITABLE_TABLES_PAGE_MAX),
		table: feishuCliTable('baseTables'),
		input: (context) => ({
			...feishuBaseAppInput(context),
			...feishuPageInput(context.options, s.FEISHU_BITABLE_TABLES_PAGE_MAX),
		}),
	}),
	feishuCommand('listBaseFields', {
		pagination: {},
		group: 'base',
		name: 'fields',
		arguments: FEISHU_BASE_TABLE_ARGUMENTS,
		description:
			'List the fields of a Base table (field_id, field_name, type, ui_type); the table comes from the second ' +
			'argument or the ?table= of a Base link',
		examples: [
			{ command: 'woctl feishu base fields bascnXXXX tblXXXX --page-all --json' },
			{ command: `woctl feishu base fields '${LINK}' --view vewXXXX` },
		],
		options: [
			{ name: 'view', description: 'View ID: the fields as Feishu lists them for that view' },
			...feishuOptions.page(s.FEISHU_BITABLE_FIELDS_PAGE_MAX),
		],
		table: feishuCliTable('baseFields'),
		input(context) {
			const view = serviceCliString(context.options, 'view');
			if (view !== undefined && !view.trim()) throw new ServiceCliInputError('--view requires a view ID');
			return {
				...feishuBaseTableInput(context),
				...(view === undefined ? {} : { viewId: view.trim() }),
				...feishuPageInput(context.options, s.FEISHU_BITABLE_FIELDS_PAGE_MAX),
			};
		},
	}),
	feishuCommand('searchBaseRecords', {
		pagination: {},
		group: 'base',
		name: 'records',
		arguments: FEISHU_BASE_TABLE_ARGUMENTS,
		description:
			'List or search the records of a Base table: a view, or a JSON filter and sort, and the fields to return; ' +
			`up to ${s.FEISHU_BITABLE_RECORDS_PAGE_MAX} a page`,
		examples: [
			{ command: `woctl feishu base records '${LINK}' --page-all --output jsonl` },
			{ command: 'woctl feishu base records bascnXXXX tblXXXX --view vewXXXX --field Name --field Status --json' },
			{
				command:
					'woctl feishu base records bascnXXXX tblXXXX ' +
					`--filter '{"conjunction":"and","conditions":[{"field_name":"Status","operator":"is","value":["Done"]}]}' ` +
					`--sort '[{"field_name":"Updated","desc":true}]' --page-all --output jsonl`,
			},
		],
		options: [...feishuBaseRecordQueryOptions, ...feishuOptions.page(s.FEISHU_BITABLE_RECORDS_PAGE_MAX)],
		table: feishuBaseRecordsTable,
		input: async (context) => ({
			...feishuBaseTableInput(context),
			...feishuPageInput(context.options, s.FEISHU_BITABLE_RECORDS_PAGE_MAX),
			...(await feishuBaseRecordQuery(context)),
		}),
	}),
];
