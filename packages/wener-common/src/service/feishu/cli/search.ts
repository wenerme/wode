import { serviceCliString, serviceCliStrings, type ServiceCliOptions } from '../../cli/ServiceCliDefinition';
import { ServiceCliInputError } from '../../cli/ServiceCliInputError';
import * as s from '../schema';
import { feishuCommand } from './command';
import { feishuEnum, feishuFlag, feishuOptions, feishuPageInput } from './input';
import { feishuCliTable } from './output';
import { feishuRefToken } from './ref';
import { feishuWikiSpaceRef } from './wiki';

/**
 * `docs search`: documents and wiki nodes by keyword and filters, after lark-cli `drive +search` (Search v2
 * `doc_wiki/search`, user or bot). `drive list --query` keeps the older user-only search for now.
 */

const TYPES = s.FeishuDocSearchTypeSchema.options;
const SORTS = s.FeishuDocSearchSortSchema.options;
const RELATIVE = /^(\d{1,4})([dmy])$/u;
const DAYS = { d: 1, m: 30, y: 365 } as const;
const TIMES = [
	['created', 'the documents were created'],
	['opened', 'you opened them (Feishu caps the window at about three months)'],
	['edited', 'you edited them (rounded out to whole hours)'],
	['commented', 'you commented on them (rounded out to whole hours)'],
] as const;
const timeNote =
	'7d, 1m (30 days) or 1y (365 days) ago, epoch seconds, an RFC 3339 date-time with a UTC offset, or YYYY-MM-DD (a UTC day)';

/** A time option: a relative age becomes epoch seconds now; anything else the contract checks. */
function time(options: ServiceCliOptions, name: string): string | number | undefined {
	const value = serviceCliString(options, name)?.trim();
	if (value === undefined) return undefined;
	const relative = RELATIVE.exec(value);
	if (relative)
		return Math.floor(Date.now() / 1000) - Number(relative[1]) * DAYS[relative[2] as keyof typeof DAYS] * 86_400;
	if (s.feishuSearchTime(value) === undefined) throw new ServiceCliInputError(`--${name} must be ${timeNote}`);
	return value;
}
function window(options: ServiceCliOptions, name: string) {
	const from = time(options, `${name}-since`);
	const to = time(options, `${name}-until`);
	return from === undefined && to === undefined
		? undefined
		: { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
}

const repeatable = (name: string, description: string) => ({ name, description, repeatable: true });

export const feishuSearchCommands = [
	feishuCommand('searchDocs', {
		pagination: { itemsKey: 'res_units' },
		group: 'docs',
		name: 'search',
		arguments: '[query]',
		description:
			'Search documents and wiki nodes by keyword (at most 30 characters; intitle:, "phrase", OR and -word work) ' +
			'and filters, as the user or the bot; an empty query browses by filter',
		examples: [
			{ command: "woctl feishu --as user docs search 'release plan' --type docx --edited-since 30d --json" },
			{ command: 'woctl feishu docs search --space 7034502641455497244 --only-title --page-all --output jsonl' },
			{
				command: "woctl feishu --as user docs search '' --creator ou_xxx --created-since 2026-11-01 --sort create_time",
			},
		],
		options: [
			repeatable('owner', 'Owner open_id (Feishu matches creator_ids by owner); repeat up to 20'),
			repeatable('creator', 'Open_id of the person who created the document; repeat up to 20'),
			repeatable('sharer', 'Open_id of a person who shared it; repeat up to 20'),
			repeatable('chat', 'Chat ID (oc_…) it was shared in; repeat up to 20'),
			repeatable('type', `Document type: ${TYPES.join(', ')}; repeat for each`),
			repeatable('folder', 'Folder token or link: documents in it only (wiki is then not searched); repeatable'),
			repeatable('space', 'Wiki space ID or link: nodes in it only (documents are then not searched); repeatable'),
			...TIMES.flatMap(([name, what]) => [
				{ name: `${name}-since`, description: `From when ${what}: ${timeNote}` },
				{ name: `${name}-until`, description: `Until when ${what}` },
			]),
			{ name: 'only-title', type: 'boolean', description: 'Match titles only' },
			{ name: 'only-comment', type: 'boolean', description: 'Search comments only' },
			{ name: 'sort', description: `Sort: ${SORTS.join(', ')}` },
			...feishuOptions.page(20),
		],
		table: feishuCliTable('docSearch', 'res_units'),
		input(context) {
			const { args, options } = context;
			if (args.length > 1) throw new ServiceCliInputError('Quote a query with spaces as one argument');
			const list = (name: string) => serviceCliStrings(options, name)?.map((value) => value.trim());
			const folders = list('folder')?.map((value) => feishuRefToken(context, value, '--folder', ['folder']).token);
			const spaces = list('space')?.map((value) => feishuWikiSpaceRef(context, value, '--space'));
			if (folders && spaces) throw new ServiceCliInputError('--folder and --space cannot be combined');
			const types = list('type')?.map((value) => {
				const type = TYPES.find((entry) => entry === value.toLowerCase());
				if (!type) throw new ServiceCliInputError(`--type must be one of ${TYPES.join(', ')}`);
				return type;
			});
			const ranges = Object.fromEntries(
				TIMES.flatMap(([name]) => {
					const value = window(options, name);
					return value ? [[name, value]] : [];
				}),
			);
			return {
				query: args[0]?.trim() ?? '',
				...(list('owner') ? { ownerIds: list('owner') } : {}),
				...(list('creator') ? { creatorIds: list('creator') } : {}),
				...(list('sharer') ? { sharerIds: list('sharer') } : {}),
				...(list('chat') ? { chatIds: list('chat') } : {}),
				...(types ? { types } : {}),
				...(folders ? { folderTokens: folders } : {}),
				...(spaces ? { spaceIds: spaces } : {}),
				...ranges,
				...(feishuFlag(options, 'only-title') ? { onlyTitle: true } : {}),
				...(feishuFlag(options, 'only-comment') ? { onlyComment: true } : {}),
				...(feishuEnum(options, 'sort', SORTS) ? { sort: feishuEnum(options, 'sort', SORTS) } : {}),
				...feishuPageInput(options, 20),
			};
		},
	}),
];
