import { describe, expect, it } from 'vitest';
import { local, ok } from '../provider.fixture';

describe('Feishu wiki handlers (local service)', () => {
	it('lists spaces and nodes and looks a node up on a read-only service, keeping the raw fields', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL) => {
			seen.push([url.pathname.replace('/open-apis/', ''), Object.fromEntries(url.searchParams)]);
			return ok(data);
		};
		const { feishu } = local(
			{
				'GET wiki/v2/spaces': record({ items: [{ space_id: '7001', name: 'Team', future: 1 }], has_more: false }),
				'GET wiki/v2/spaces/7001/nodes': record({
					items: [{ node_token: 'wikNode1', obj_type: 'docx', obj_token: 'doxObj1', has_child: true }],
					has_more: true,
					page_token: 'p2',
				}),
				'GET wiki/v2/spaces/get_node': record({
					node: { node_token: 'wikNode1', obj_type: 'docx', obj_token: 'doxObj1', title: 'Plan' },
				}),
			},
			true,
		);
		await expect(feishu.listWikiSpaces({ pageSize: 10 })).resolves.toEqual({
			items: [{ space_id: '7001', name: 'Team', future: 1 }],
			has_more: false,
			hasMore: false,
		});
		await expect(feishu.listWikiSpaces()).resolves.toMatchObject({ hasMore: false });
		await expect(
			feishu.listWikiNodes({ spaceId: '7001', parentNodeToken: 'wikParent1', pageToken: 'p1' }),
		).resolves.toEqual({
			items: [{ node_token: 'wikNode1', obj_type: 'docx', obj_token: 'doxObj1', has_child: true }],
			has_more: true,
			page_token: 'p2',
			hasMore: true,
			pageToken: 'p2',
		});
		await expect(feishu.getWikiNode({ token: 'doxObj1', objType: 'docx' })).resolves.toEqual({
			node: { node_token: 'wikNode1', obj_type: 'docx', obj_token: 'doxObj1', title: 'Plan' },
		});
		expect(seen).toEqual([
			['wiki/v2/spaces', { page_size: '10' }],
			['wiki/v2/spaces', {}],
			['wiki/v2/spaces/7001/nodes', { parent_node_token: 'wikParent1', page_token: 'p1' }],
			['wiki/v2/spaces/get_node', { token: 'doxObj1', obj_type: 'docx' }],
		]);
	});

	it('refuses a space ID that is not numeric, a node token with separators and a page size over 50', async () => {
		const { feishu, fetch } = local({});
		await expect(feishu.listWikiNodes({ spaceId: 'my_library' })).rejects.toThrow(
			'Invalid Feishu service input: check spaceId',
		);
		await expect(feishu.listWikiNodes({ spaceId: '../7001' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(feishu.listWikiNodes({ spaceId: '7001', parentNodeToken: 'a/b' })).rejects.toMatchObject({
			code: 'INVALID_INPUT',
		});
		await expect(feishu.listWikiSpaces({ pageSize: 51 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(feishu.getWikiNode({ token: 'wikNode1', objType: 'folder' as never })).rejects.toMatchObject({
			code: 'INVALID_INPUT',
		});
		expect(fetch).not.toHaveBeenCalled();
	});

	it('fails a node lookup whose answer does not name the object it holds', async () => {
		const { feishu } = local({ 'GET wiki/v2/spaces/get_node': () => ok({ node: { title: 'no object' } }) });
		await expect(feishu.getWikiNode({ token: 'wikNode1' })).rejects.toThrow('response is invalid');
	});
});
