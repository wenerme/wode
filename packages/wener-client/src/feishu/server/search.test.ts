import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';
import { FEISHU_SEARCH_PAGE_TOKEN_MAX } from './search';

describe('FeishuSearchApi', () => {
	it('posts the query and the filters given, keeps the page, and the cursor only while more remain', async () => {
		const bodies: unknown[] = [];
		const cursor = JSON.stringify({ Mode: 0, offset: 1, search_cold: true });
		const answers = [
			{ res_units: [{ title_highlighted: 'A' }], has_more: true, page_token: cursor, total: 3 },
			{ res_units: [{ title_highlighted: 'B' }], has_more: false, page_token: cursor },
			{},
		];
		const { client } = fixture({
			'POST search/v2/doc_wiki/search': (_url, init) => {
				bodies.push(JSON.parse(String(init.body)));
				return ok(answers.shift());
			},
		});
		await expect(
			client.search.searchDocWiki({ query: 'plan', docFilter: { doc_types: ['DOCX'] }, wikiFilter: {}, pageSize: 5 }),
		).resolves.toEqual({
			res_units: [{ title_highlighted: 'A' }],
			has_more: true,
			page_token: cursor,
			total: 3,
			hasMore: true,
			pageToken: cursor,
		});
		await expect(
			client.search.searchDocWiki({ query: '', wikiFilter: { space_ids: ['7001'] }, pageToken: cursor }),
		).resolves.toMatchObject({ hasMore: false, page_token: cursor });
		await expect(client.search.searchDocWiki({ query: '', docFilter: {} })).resolves.toEqual({
			res_units: [],
			hasMore: false,
		});
		expect(bodies).toEqual([
			{ query: 'plan', doc_filter: { doc_types: ['DOCX'] }, wiki_filter: {}, page_size: 5 },
			{ query: '', wiki_filter: { space_ids: ['7001'] }, page_token: cursor },
			{ query: '', doc_filter: {} },
		]);
	});

	it('refuses a search without a side to search, and malformed pages', async () => {
		const answers = [
			{ res_units: ['x'] },
			{ res_units: [], has_more: 'yes' },
			{ res_units: [], page_token: 'x'.repeat(FEISHU_SEARCH_PAGE_TOKEN_MAX + 1) },
		];
		const { client, fetch } = fixture({ 'POST search/v2/doc_wiki/search': () => ok(answers.shift()) });
		await expect(client.search.searchDocWiki({ query: 'x' })).rejects.toThrow('needs a document or wiki filter');
		expect(fetch).not.toHaveBeenCalled();
		await expect(client.search.searchDocWiki({ query: '', docFilter: {} })).rejects.toThrow('response is invalid');
		await expect(client.search.searchDocWiki({ query: '', docFilter: {} })).rejects.toThrow(
			'pagination response is invalid',
		);
		await expect(client.search.searchDocWiki({ query: '', docFilter: {} })).rejects.toThrow(
			'pagination response is invalid',
		);
	});
});
