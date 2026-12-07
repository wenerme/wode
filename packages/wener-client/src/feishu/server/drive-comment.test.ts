import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

/** Drive file edits, versions and comments over a fake fetch: the documented paths, queries and bodies. */
type Seen = [string | undefined, string, Record<string, string>, unknown];

function recorder() {
	const seen: Seen[] = [];
	const record = (data: unknown) => async (url: URL, init: RequestInit) => {
		const body =
			init.body instanceof FormData
				? Object.fromEntries(
						[...(init.body.entries() as Iterable<[string, unknown]>)].map(([key, value]) => [
							key,
							value instanceof Blob ? `<${value.size} bytes>` : value,
						]),
					)
				: init.body
					? JSON.parse(String(init.body))
					: undefined;
		seen.push([init.method, url.pathname.replace('/open-apis/', ''), Object.fromEntries(url.searchParams), body]);
		return ok(data);
	};
	return { seen, record };
}

describe('FeishuDriveApi uploads, renames and versions', () => {
	it('uploads under a wiki node, replaces a file in place and prepares a replacing multipart upload', async () => {
		const { seen, record } = recorder();
		const { client } = fixture({
			'POST drive/v1/files/upload_all': record({ file_token: 'box_1', version: '7' }),
			'POST drive/v1/files/upload_prepare': record({ upload_id: 'up_1', block_size: 4 * 1024 * 1024, block_num: 6 }),
		});
		const file = new Uint8Array([1, 2, 3]);
		await client.drive.uploadFile({ wikiToken: 'wik_1', fileName: 'a.md', file });
		await client.drive.uploadFile({ fileToken: 'box_1', fileName: 'a.md', file });
		await client.drive.prepareUpload({ fileToken: 'box_1', fileName: 'a.md', size: 21 * 1024 * 1024 });
		await expect(
			client.drive.uploadFile({ folderToken: 'fld_1', wikiToken: 'wik_1', fileName: 'a.md', file }),
		).rejects.toThrow('a folder or a wiki node, not both');
		expect(seen).toEqual([
			[
				'POST',
				'drive/v1/files/upload_all',
				{},
				{ file_name: 'a.md', parent_type: 'wiki', parent_node: 'wik_1', size: '3', file: '<3 bytes>' },
			],
			[
				'POST',
				'drive/v1/files/upload_all',
				{},
				{
					file_name: 'a.md',
					parent_type: 'explorer',
					parent_node: '',
					size: '3',
					file_token: 'box_1',
					file: '<3 bytes>',
				},
			],
			[
				'POST',
				'drive/v1/files/upload_prepare',
				{},
				{ file_name: 'a.md', parent_type: 'explorer', parent_node: '', size: 21 * 1024 * 1024, file_token: 'box_1' },
			],
		]);
	});

	it('renames, lists, reverts and deletes versions, and downloads one version', async () => {
		const { seen, record } = recorder();
		const { client } = fixture({
			'PATCH drive/v1/files/box_1': record({}),
			'GET drive/v1/files/box_1/history': record({ items: [{ version: '7', edit_time: 1700 }], has_more: true }),
			'POST drive/v1/files/box_1/revert': record({ version: '9' }),
			'POST drive/v1/files/box_1/version_del': record({}),
			'GET drive/v1/files/box_1/download': async (url) => {
				seen.push(['GET', url.pathname.replace('/open-apis/', ''), Object.fromEntries(url.searchParams), undefined]);
				return new Response(new Uint8Array([4, 5]), { headers: { 'content-type': 'text/markdown' } });
			},
		});
		await client.drive.renameFile({ fileToken: 'box_1', type: 'file', title: 'b.md' });
		await client.drive.listFileVersions({ fileToken: 'box_1', pageSize: 20, cursor: '1700' });
		await client.drive.revertFileVersion({ fileToken: 'box_1', version: '7' });
		await client.drive.deleteFileVersion({ fileToken: 'box_1', version: '7' });
		const { data } = await client.drive.downloadFile({ fileToken: 'box_1', version: '7' });
		expect([...data]).toEqual([4, 5]);
		expect(seen).toEqual([
			['PATCH', 'drive/v1/files/box_1', { type: 'file' }, { new_title: 'b.md' }],
			['GET', 'drive/v1/files/box_1/history', { only_tag: 'true', page_size: '20', last_edit_time: '1700' }, undefined],
			['POST', 'drive/v1/files/box_1/revert', {}, { version: '7' }],
			['POST', 'drive/v1/files/box_1/version_del', {}, { version: '7' }],
			['GET', 'drive/v1/files/box_1/download', { version: '7' }, undefined],
		]);
	});
});

describe('FeishuDriveCommentApi', () => {
	it('sends comments, replies and their states with the documented paths, queries and bodies', async () => {
		const { seen, record } = recorder();
		const base = 'drive/v1/files/dox_1';
		const { client } = fixture({
			[`GET ${base}/comments`]: record({ items: [], has_more: false }),
			[`POST ${base}/comments/batch_query`]: record({ items: [] }),
			[`POST ${base}/new_comments`]: record({ comment_id: 'c1', reply_id: 'r1' }),
			[`PATCH ${base}/comments/c1`]: record({}),
			[`GET ${base}/comments/c1/replies`]: record({ items: [], has_more: false }),
			[`POST ${base}/comments/c1/replies`]: record({ reply_id: 'r2' }),
			[`PUT ${base}/comments/c1/replies/r2`]: record({}),
			[`DELETE ${base}/comments/c1/replies/r2`]: record({}),
			'POST drive/v1/files/box_1/new_comments': record({ comment_id: 'c2' }),
		});
		const t = { fileToken: 'dox_1', fileType: 'docx' as const };
		const elements = [
			{ type: 'text' as const, text: 'a <b> c' },
			{ type: 'mention' as const, userId: 'ou_1' },
			{ type: 'link' as const, url: 'https://example.com' },
		];
		await client.driveComment.listComments({ ...t, solved: false, whole: true, pageSize: 50, pageToken: 'p1' });
		await client.driveComment.batchGetComments({ ...t, commentIds: ['c1'], needReaction: true });
		await client.driveComment.createComment({ ...t, elements, anchor: { blockId: 'blk_1' } });
		await client.driveComment.setCommentSolved({ ...t, commentId: 'c1', solved: true });
		await client.driveComment.listReplies({ ...t, commentId: 'c1', pageSize: 10 });
		await client.driveComment.createReply({ ...t, commentId: 'c1', elements });
		await client.driveComment.updateReply({ ...t, commentId: 'c1', replyId: 'r2', elements: [elements[0]!] });
		await client.driveComment.deleteReply({ ...t, commentId: 'c1', replyId: 'r2' });
		// A file takes whole comments, which its API anchors to a placeholder block.
		await client.driveComment.createComment({ fileToken: 'box_1', fileType: 'file', elements: [elements[0]!] });
		const v1 = [
			{ type: 'text_run', text_run: { text: 'a &lt;b&gt; c' } },
			{ type: 'person', person: { user_id: 'ou_1' } },
			{ type: 'docs_link', docs_link: { url: 'https://example.com' } },
		];
		expect(seen).toEqual([
			[
				'GET',
				`${base}/comments`,
				{ file_type: 'docx', is_solved: 'false', is_whole: 'true', page_size: '50', page_token: 'p1' },
				undefined,
			],
			['POST', `${base}/comments/batch_query`, { file_type: 'docx' }, { comment_ids: ['c1'], need_reaction: true }],
			[
				'POST',
				`${base}/new_comments`,
				{},
				{
					file_type: 'docx',
					reply_elements: [
						{ type: 'text', text: 'a &lt;b&gt; c' },
						{ type: 'mention_user', mention_user: 'ou_1' },
						{ type: 'link', link: 'https://example.com' },
					],
					anchor: { block_id: 'blk_1' },
				},
			],
			['PATCH', `${base}/comments/c1`, { file_type: 'docx' }, { is_solved: true }],
			['GET', `${base}/comments/c1/replies`, { file_type: 'docx', page_size: '10' }, undefined],
			['POST', `${base}/comments/c1/replies`, { file_type: 'docx' }, { content: { elements: v1 } }],
			['PUT', `${base}/comments/c1/replies/r2`, { file_type: 'docx' }, { content: { elements: [v1[0]] } }],
			['DELETE', `${base}/comments/c1/replies/r2`, { file_type: 'docx' }, undefined],
			[
				'POST',
				'drive/v1/files/box_1/new_comments',
				{},
				{
					file_type: 'file',
					reply_elements: [{ type: 'text', text: 'a &lt;b&gt; c' }],
					anchor: { block_id: 'test' },
				},
			],
		]);
	});

	it('refuses IDs that would leave the route', async () => {
		const { client, fetch } = fixture({});
		await expect(
			client.driveComment.deleteReply({ fileToken: 'dox_1', fileType: 'docx', commentId: '../c', replyId: 'r' }),
		).rejects.toThrow('comment_id is invalid');
		expect(fetch).not.toHaveBeenCalled();
	});
});
