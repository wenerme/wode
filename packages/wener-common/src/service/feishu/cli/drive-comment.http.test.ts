import { describe, expect, it } from 'vitest';
import { cliContext, command, runCommand, TENANT, USER } from './routes.fixture';

/** `drive comment …` and `drive comment reply …` over a fake fetch. */
const DOC = 'doxcnCommentDoc01';
const BASE = `drive/v1/files/${DOC}`;
const routes = {
	[`GET ${BASE}/comments`]: (seen: { query: Record<string, string> }) =>
		seen.query.page_token
			? { items: [{ comment_id: 'c2' }], has_more: false, page_token: 'c2' }
			: { items: [{ comment_id: 'c1' }], has_more: true, page_token: 'p2' },
	[`POST ${BASE}/comments/batch_query`]: () => ({ items: [{ comment_id: 'c1' }] }),
	[`POST ${BASE}/new_comments`]: () => ({ comment_id: 'c9', reply_id: 'r9' }),
	[`PATCH ${BASE}/comments/c1`]: () => ({}),
	[`GET ${BASE}/comments/c1/replies`]: () => ({ items: [{ reply_id: 'r1' }], has_more: false, page_token: '0' }),
	[`POST ${BASE}/comments/c1/replies`]: () => ({ reply_id: 'r2' }),
	[`PUT ${BASE}/comments/c1/replies/r2`]: () => ({}),
	[`DELETE ${BASE}/comments/c1/replies/r2`]: () => ({}),
	'POST drive/v1/files/shtcnCommentSheet1/new_comments': () => ({ comment_id: 'c8' }),
	'POST drive/v1/files/bascnCommentBase01/new_comments': () => ({ comment_id: 'c7' }),
	'POST drive/v1/files/sldcnCommentSlide1/new_comments': () => ({ comment_id: 'c6' }),
};
const HIGH = { yes: true, 'confirm-high-risk': true };

describe('Feishu drive comments over HTTP', () => {
	it('sends every comment and reply operation as bot and as user, from a link or a token with --type', async () => {
		const cases = [
			[
				'drive comment',
				'list',
				[`https://acme.feishu.cn/docx/${DOC}`],
				{ status: 'open', scope: 'whole' },
				['GET', `${BASE}/comments`, { file_type: 'docx', is_solved: 'false', is_whole: 'true' }, undefined],
			],
			[
				'drive comment',
				'get',
				[DOC, 'c1', 'c3'],
				{ type: 'docx', reactions: true },
				[
					'POST',
					`${BASE}/comments/batch_query`,
					{ file_type: 'docx' },
					{ comment_ids: ['c1', 'c3'], need_reaction: true },
				],
			],
			[
				'drive comment',
				'create',
				[DOC],
				{ type: 'docx', text: 'a <b>', mention: ['ou_1'], 'block-id': 'blk_1', yes: true },
				[
					'POST',
					`${BASE}/new_comments`,
					{},
					{
						file_type: 'docx',
						reply_elements: [
							{ type: 'text', text: 'a &lt;b&gt;' },
							{ type: 'mention_user', mention_user: 'ou_1' },
						],
						anchor: { block_id: 'blk_1' },
					},
				],
			],
			[
				'drive comment',
				'resolve',
				[DOC, 'c1'],
				{ type: 'docx', yes: true },
				['PATCH', `${BASE}/comments/c1`, { file_type: 'docx' }, { is_solved: true }],
			],
			[
				'drive comment',
				'reopen',
				[DOC, 'c1'],
				{ type: 'docx', yes: true },
				['PATCH', `${BASE}/comments/c1`, { file_type: 'docx' }, { is_solved: false }],
			],
			[
				'drive comment reply',
				'list',
				[DOC, 'c1'],
				{ type: 'docx', 'page-size': '10' },
				['GET', `${BASE}/comments/c1/replies`, { file_type: 'docx', page_size: '10' }, undefined],
			],
			[
				'drive comment reply',
				'create',
				[DOC, 'c1'],
				{ type: 'docx', link: ['https://example.com/a'], yes: true },
				[
					'POST',
					`${BASE}/comments/c1/replies`,
					{ file_type: 'docx' },
					{ content: { elements: [{ type: 'docs_link', docs_link: { url: 'https://example.com/a' } }] } },
				],
			],
			[
				'drive comment reply',
				'update',
				[DOC, 'c1', 'r2'],
				{
					type: 'docx',
					content: '[{"type":"text","text":"fixed"}]',
					yes: true,
				},
				[
					'PUT',
					`${BASE}/comments/c1/replies/r2`,
					{ file_type: 'docx' },
					{ content: { elements: [{ type: 'text_run', text_run: { text: 'fixed' } }] } },
				],
			],
			[
				'drive comment reply',
				'delete',
				[DOC, 'c1', 'r2'],
				{ type: 'docx', ...HIGH },
				['DELETE', `${BASE}/comments/c1/replies/r2`, { file_type: 'docx' }, undefined],
			],
		] as const;
		for (const [group, name, args, options, expected] of cases)
			for (const identity of ['tenant', 'user'] as const) {
				const { seen } = await runCommand(group, name, [...args], options as never, routes, { identity });
				expect(
					seen.map((entry) => [entry.method, entry.path, entry.query, entry.body]),
					`${group} ${name}`,
				).toEqual([expected]);
				expect(seen[0]!.auth).toBe(identity === 'user' ? USER : TENANT);
			}
	});

	it('pages comments with --page-all and adds hasMore/pageToken only while more remain', async () => {
		const all = await runCommand('drive comment', 'list', [DOC], { type: 'docx', 'page-all': true }, routes);
		expect(all.result).toMatchObject({ items: [{ comment_id: 'c1' }, { comment_id: 'c2' }], hasMore: false, pages: 2 });
		const one = await runCommand('drive comment', 'list', [DOC], { type: 'docx' }, routes);
		expect(one.result).toMatchObject({ hasMore: true, pageToken: 'p2' });
		expect(command('drive comment', 'list').moreResults!(one.result)).toContain('--page-token p2');
		const replies = await runCommand('drive comment reply', 'list', [DOC, 'c1'], { type: 'docx' }, routes);
		expect(replies.result).toEqual({ items: [{ reply_id: 'r1' }], has_more: false, page_token: '0', hasMore: false });
	});

	it('anchors sheet, Base and slides comments from lark-cli style --block-id values', async () => {
		const sheet = await runCommand(
			'drive comment',
			'create',
			['https://acme.feishu.cn/sheets/shtcnCommentSheet1'],
			{ 'block-id': 'a281f9!AB12', text: 'x', yes: true },
			routes,
		);
		expect((sheet.seen[0]!.body as { anchor: unknown }).anchor).toEqual({
			block_id: 'a281f9',
			sheet_col: 27,
			sheet_row: 11,
		});
		const base = await runCommand(
			'drive comment',
			'create',
			['bascnCommentBase01'],
			{ type: 'bitable', 'block-id': 'tbl1!rec1!vew1', text: 'x', yes: true },
			routes,
		);
		expect((base.seen[0]!.body as { anchor: unknown }).anchor).toEqual({
			block_id: 'tbl1',
			base_record_id: 'rec1',
			base_view_id: 'vew1',
		});
		const slides = await runCommand(
			'drive comment',
			'create',
			['sldcnCommentSlide1'],
			{ type: 'slides', 'block-id': 'shape!el1', text: 'x', yes: true },
			routes,
		);
		expect((slides.seen[0]!.body as { anchor: unknown }).anchor).toEqual({
			block_id: 'el1',
			slide_block_type: 'shape',
		});
	});

	it.each([
		[[DOC], { text: 'x', yes: true }, '--type is required for a document token'],
		[[DOC], { type: 'docx', yes: true }, 'Provide --text, --mention, --link or --content'],
		[[DOC], { type: 'docx', text: 'x' }, 'requires --yes'],
		[[DOC], { type: 'docx', text: 'x', content: '[]', yes: true }, '--content cannot be combined'],
		[
			[DOC],
			{ type: 'docx', content: '[{"type":"text","text":" "}]', yes: true },
			'--content must be 1 to 100 elements',
		],
		[['shtcnCommentSheet1'], { type: 'sheet', text: 'x', yes: true }, 'A sheet comment is anchored to a cell'],
		[['shtcnCommentSheet1'], { type: 'sheet', 'block-id': 'D6', text: 'x', yes: true }, '<sheetId>!<cell>'],
		[['boxcnCommentFile01'], { type: 'file', 'block-id': 'b', text: 'x', yes: true }, 'whole-document comments only'],
		[['app1'], { type: 'apps', text: 'x', yes: true }, 'Comments on apps are not supported'],
		[['https://acme.feishu.cn/wiki/wikcnCommentWiki1'], { text: 'x', yes: true }, 'resolve <link>'],
		[[`https://acme.feishu.cn/docx/${DOC}`], { type: 'sheet', text: 'x', yes: true }, '--type sheet does not match'],
	] as const)('refuses create %j %j before any request', async (args, options, message) => {
		const run = runCommand('drive comment', 'create', [...args], options as never, routes);
		await expect(run).rejects.toThrow(message);
	});

	it('refuses text over the 10,000-character limit before any request', async () => {
		await expect(
			runCommand('drive comment', 'create', [DOC], { type: 'docx', text: 'x'.repeat(10_001), yes: true }, routes),
		).rejects.toThrow('Invalid elements.0.text');
		await expect(
			runCommand(
				'drive comment',
				'create',
				[DOC],
				{
					type: 'docx',
					content: JSON.stringify([
						{ type: 'text', text: 'x'.repeat(6000) },
						{ type: 'text', text: 'y'.repeat(6000) },
					]),
					yes: true,
				},
				routes,
			),
		).rejects.toThrow('at most 10000 characters of text');
	});

	it('refuses a reply delete without --confirm-high-risk, and previews on a read-only service without values', async () => {
		await expect(
			Promise.resolve().then(() =>
				command('drive comment reply', 'delete').prepare(cliContext([DOC, 'c1', 'r2'], { type: 'docx', yes: true })),
			),
		).rejects.toThrow('is a high-risk write and requires --confirm-high-risk');
		const preview = await runCommand(
			'drive comment',
			'create',
			[DOC],
			{ type: 'docx', text: 'secret-text', 'block-id': 'blk_secret', 'dry-run': true },
			{},
			{ readOnly: true },
		);
		expect(preview.result).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/drive/v1/files/{file_token}/new_comments',
					query: {},
					body: { file_type: 'docx', reply_elements: '<redacted>', anchor: '<redacted>' },
				},
			],
		});
		expect(preview.fetch).not.toHaveBeenCalled();
		expect(preview.getEnv).not.toHaveBeenCalled();
	});
});
