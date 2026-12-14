import { describe, expect, it } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import { FeishuSearchDocsOutputSchema, feishuSearchTime } from '../schema/search';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `docs search` over a fake fetch: the request body, both identities, scopes, times, pages and refusals. */
const SPACE = '7034502641455497244';
const SEARCH = 'search/v2/doc_wiki/search';
const cursor = (n: number) => JSON.stringify({ Mode: 0, offset: n, shown: 'k_1' });
const unit = (title: string) => ({
	entity_type: 'DOC',
	title_highlighted: `<h>${title}</h>`,
	result_meta: { doc_types: 'DOCX', update_time: 1795830000, url: `https://acme.feishu.cn/docx/${title}` },
});
const pages = (seen: Seen) => {
	const at = typeof (seen.body as { page_token?: string }).page_token === 'string' ? 1 : 0;
	return at
		? { res_units: [unit('b')], has_more: false, page_token: cursor(2), total: 2 }
		: { res_units: [unit('a')], has_more: true, page_token: cursor(1), total: 2 };
};
const routes = { [`POST ${SEARCH}`]: pages };
const feishu = { serviceConfig: { domain: 'feishu' } } as const;

describe('Feishu docs search', () => {
	it('reads a time bound as Unix seconds: epoch, RFC 3339 with an offset, or a date covering its UTC day', () => {
		expect(feishuSearchTime(1795830000)).toBe(1795830000);
		expect(feishuSearchTime('1795830000000')).toBe(1795830000);
		expect(feishuSearchTime('2026-12-01T18:00:00+08:00')).toBe(1796119200);
		expect(feishuSearchTime('2026-12-01')).toBe(1796083200);
		expect(feishuSearchTime('2026-12-01', 'to')).toBe(1796169599);
		for (const bad of ['2026-12-01T18:00:00', '2026-02-30', 'tomorrow', '0', 1e13])
			expect(feishuSearchTime(bad)).toBeUndefined();
	});

	it.each([
		['user', USER],
		['tenant', TENANT],
	] as const)('searches both sides with every filter as %s', async (identity, auth) => {
		const { seen, result } = await runCommand(
			'docs',
			'search',
			['release plan'],
			{
				owner: ['ou_owner'],
				creator: ['ou_creator'],
				sharer: ['ou_sharer'],
				chat: ['oc_chat'],
				type: ['docx', 'WIKI'],
				'created-since': '2026-11-01',
				'created-until': '2026-11-02',
				'edited-since': '2026-11-01T10:20:00+08:00',
				'only-title': true,
				sort: 'default',
				'page-size': '20',
			},
			routes,
			{ identity },
		);
		const filter = {
			creator_ids: ['ou_owner'],
			original_creator_ids: ['ou_creator'],
			sharer_ids: ['ou_sharer'],
			chat_ids: ['oc_chat'],
			doc_types: ['DOCX', 'WIKI'],
			create_time: { start: 1793491200, end: 1793663999 },
			// My edit times are kept by hour: the start is rounded down.
			my_edit_time: { start: 1793498400 },
			only_title: true,
			sort_type: 'DEFAULT_TYPE',
		};
		expect(seen.map((entry) => [entry.method, entry.path, entry.body, entry.auth])).toEqual([
			['POST', SEARCH, { query: 'release plan', doc_filter: filter, wiki_filter: filter, page_size: 20 }, auth],
		]);
		expect(result).toMatchObject({ hasMore: true, pageToken: cursor(1), total: 2 });
		expect(command('docs', 'search').table!(result).rows).toEqual([
			['DOC', 'DOCX', '<h>a</h>', 1795830000, 'https://acme.feishu.cn/docx/a'],
		]);
		expect(command('docs', 'search').moreResults!(result)).toContain('--page-token <pageToken from --json>');
	});

	it('limits to a space (wiki only) or folders (documents only), and pages through every result as one caller', async () => {
		const { seen, result } = await runCommand(
			'docs',
			'search',
			[],
			{ space: [`https://acme.feishu.cn/wiki/space/${SPACE}`], 'page-all': true, 'opened-since': '7d' },
			routes,
			{ ...feishu, identity: 'user' },
		);
		expect(seen.map((entry) => Object.keys(entry.body as object))).toEqual([
			['query', 'wiki_filter'],
			['query', 'wiki_filter', 'page_token'],
		]);
		const first = seen[0]!.body as { wiki_filter: { space_ids: string[]; open_time: { start: number } } };
		expect(first.wiki_filter.space_ids).toEqual([SPACE]);
		expect(Math.abs(first.wiki_filter.open_time.start - (Date.now() / 1000 - 7 * 86_400))).toBeLessThan(60);
		expect((seen[1]!.body as { page_token: string }).page_token).toBe(cursor(1));
		expect(result).toMatchObject({ pages: 2, hasMore: false });
		const lines = serviceCliListOutput(command('docs', 'search'), { output: 'jsonl' }, result);
		expect((lines as { title_highlighted: string }[]).map((entry) => entry.title_highlighted)).toEqual([
			'<h>a</h>',
			'<h>b</h>',
		]);
		const folder = await runCommand('docs', 'search', ['x'], { folder: ['fldcnFolder1'] }, routes);
		expect(folder.seen[0]!.body).toEqual({ query: 'x', doc_filter: { folder_tokens: ['fldcnFolder1'] } });
	});

	it('keeps whatever Feishu answers in a result: numbers or strings, and fields it does not name', () => {
		const parsed = FeishuSearchDocsOutputSchema.parse({
			res_units: [
				{ entity_type: 'DOC', result_meta: { update_time: '1795830000', create_time: 1795830000, extra: [1] } },
			],
			total: '9',
			has_more: true,
			page_token: cursor(1),
			hasMore: true,
			pageToken: cursor(1),
			notice: 'x',
		});
		expect(parsed).toMatchObject({
			total: '9',
			notice: 'x',
			res_units: [{ result_meta: { update_time: '1795830000' } }],
		});
		expect(FeishuSearchDocsOutputSchema.parse({ res_units: [], total: 0, hasMore: false })).toMatchObject({ total: 0 });
	});

	it('runs on a read-only service', async () => {
		const { seen } = await runCommand('docs', 'search', ['x'], {}, routes, { readOnly: true });
		expect(seen.map((entry) => entry.body)).toEqual([{ query: 'x', doc_filter: {}, wiki_filter: {} }]);
	});

	it.each([
		[['a', 'b'], {}, 'Quote a query'],
		[['x'.repeat(31)], {}, 'at most 30 characters'],
		[['x'], { folder: ['fldcnF'], space: [SPACE] }, '--folder and --space cannot be combined'],
		[['x'], { type: ['pdf'] }, '--type must be one of'],
		[['x'], { owner: ['alice'] }, 'Must be an open_id'],
		[['x'], { chat: ['ou_x'] }, 'Must be a chat ID'],
		[['x'], { 'created-since': 'yesterday' }, '--created-since must be'],
		[['x'], { sort: 'title' }, '--sort must be one of'],
		[['x'], { 'page-size': '21' }, '--page-size must be an integer between 1 and 20'],
		[['x'], { space: ['my_library'] }, 'wiki space get my_library'],
	] as const)('refuses %j %j before any request', async (args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], options as never, feishu);
		await expect(
			Promise.resolve().then(async () => (await command('docs', 'search').prepare(ctx))(undefined as never, {})),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
