import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

describe('FeishuWikiApi', () => {
	it('looks a node up by token and requires the object it holds', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'GET wiki/v2/spaces/get_node': (url) => {
				seen.push(Object.fromEntries(url.searchParams));
				return ok(
					url.searchParams.get('token') === 'wikA1'
						? { node: { obj_token: 'doxB2', obj_type: 'docx', title: 'Plan', extra: 1 } }
						: { node: { title: 'no object' } },
				);
			},
		});
		await expect(client.wiki.getNode({ token: 'wikA1' })).resolves.toEqual({
			node: { obj_token: 'doxB2', obj_type: 'docx', title: 'Plan', extra: 1 },
		});
		await expect(client.wiki.getNode({ token: 'wikZ9', objType: 'docx' })).rejects.toThrow('response is invalid');
		expect(seen).toEqual([{ token: 'wikA1' }, { token: 'wikZ9', obj_type: 'docx' }]);
	});

	it('lists spaces and child nodes one page at a time, keeping the raw page and adding the cursor', async () => {
		const seen: unknown[] = [];
		const { client } = fixture({
			'GET wiki/v2/spaces': (url) => {
				seen.push(['spaces', Object.fromEntries(url.searchParams)]);
				return ok({ items: [{ space_id: '7001', name: 'Team' }], has_more: true, page_token: 'p2', extra: 1 });
			},
			'GET wiki/v2/spaces/7001/nodes': (url) => {
				seen.push(['nodes', Object.fromEntries(url.searchParams)]);
				// An empty page may leave the list out.
				return ok({ has_more: false });
			},
		});
		await expect(client.wiki.listSpaces({ pageSize: 20 })).resolves.toEqual({
			items: [{ space_id: '7001', name: 'Team' }],
			has_more: true,
			page_token: 'p2',
			extra: 1,
			hasMore: true,
			pageToken: 'p2',
		});
		await expect(
			client.wiki.listNodes({ spaceId: '7001', parentNodeToken: 'wikParent1', pageToken: 'c+1' }),
		).resolves.toEqual({ items: [], has_more: false, hasMore: false });
		expect(seen).toEqual([
			['spaces', { page_size: '20' }],
			['nodes', { parent_node_token: 'wikParent1', page_token: 'c+1' }],
		]);
	});

	it('reads a page without has_more that still hands a cursor as having more, and trusts an explicit false', async () => {
		const answers = [
			{ items: [{ space_id: '7001' }], page_token: 'p2' },
			{ items: [{ space_id: '7002' }], has_more: false, page_token: 'p3' },
			{ items: [] },
		];
		const { client } = fixture({ 'GET wiki/v2/spaces': () => ok(answers.shift()) });
		await expect(client.wiki.listSpaces({})).resolves.toMatchObject({ hasMore: true, pageToken: 'p2' });
		await expect(client.wiki.listSpaces({})).resolves.toMatchObject({ hasMore: false, pageToken: 'p3' });
		await expect(client.wiki.listSpaces({})).resolves.toEqual({ items: [], hasMore: false });
	});

	it('refuses space IDs that would leave the route, and lists whose entries are not records', async () => {
		const { client, fetch } = fixture({
			'GET wiki/v2/spaces': () => ok({ items: ['not a record'] }),
			'GET wiki/v2/spaces/7001/nodes': () => ok({ items: [{}], has_more: 'yes' }),
		});
		for (const spaceId of ['../x', 'a%2Fb', 'a/b', ''])
			await expect(client.wiki.listNodes({ spaceId })).rejects.toThrow(/space_id is (?:invalid|required)/u);
		await expect(client.wiki.listNodes({ spaceId: '7001', parentNodeToken: ' ' })).rejects.toThrow(
			'parent_node_token is required',
		);
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('/nodes'))).toHaveLength(0);
		await expect(client.wiki.listSpaces()).rejects.toThrow('response is invalid');
		await expect(client.wiki.listNodes({ spaceId: '7001' })).rejects.toThrow('pagination response is invalid');
	});

	it('sends each write to its route with only the fields given, and requires the results it reads', async () => {
		const seen: unknown[] = [];
		const record = (name: string, data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname.replace('/open-apis/', ''),
				Object.fromEntries(url.searchParams),
				init.body === undefined ? undefined : JSON.parse(String(init.body)),
			]);
			return ok(name === 'none' ? {} : data);
		};
		const node = { node: { node_token: 'wikN1' } };
		const { client } = fixture({
			'GET wiki/v2/spaces/my_library': record('space', { space: { space_id: '7537' } }),
			'POST wiki/v2/spaces': record('space', { space: { space_id: '7001' } }),
			'DELETE wiki/v2/spaces/7001': record('task', { task_id: 't1' }),
			'GET wiki/v2/spaces/7001/members': record('members', { members: [{ member_id: 'ou_1' }], has_more: false }),
			'POST wiki/v2/spaces/7001/members': record('member', { member: { member_id: 'ou_1' } }),
			'DELETE wiki/v2/spaces/7001/members/ou_1': record('member', { member: { member_id: 'ou_1' } }),
			'POST wiki/v2/spaces/7001/nodes': record('node', node),
			'POST wiki/v2/spaces/7001/nodes/wikN1/copy': record('node', node),
			'POST wiki/v2/spaces/7001/nodes/wikN1/move': record('node', node),
			'POST wiki/v2/spaces/7001/nodes/wikN1/update_title': record('none', {}),
			'DELETE wiki/v2/spaces/7001/nodes/wikN1': record('none', {}),
			'POST wiki/v2/spaces/7001/nodes/move_docs_to_wiki': record('task', { task_id: 't2' }),
			'POST wiki/v2/nodes/wikN1/move_wiki_to_docs': record('task', { task_id: 't3' }),
		});
		await expect(client.wiki.getSpace({ spaceId: 'my_library' })).resolves.toEqual({ space: { space_id: '7537' } });
		await client.wiki.createSpace({ name: 'Team' });
		await expect(client.wiki.deleteSpace({ spaceId: '7001' })).resolves.toEqual({ task_id: 't1' });
		await expect(client.wiki.listMembers({ spaceId: '7001', pageSize: 10 })).resolves.toMatchObject({
			members: [{ member_id: 'ou_1' }],
			hasMore: false,
		});
		const member = { spaceId: '7001', memberType: 'openid', memberId: 'ou_1', memberRole: 'member' } as const;
		await client.wiki.addMember({ ...member, needNotification: false });
		await client.wiki.removeMember(member);
		await client.wiki.createNode({ spaceId: '7001', objType: 'docx', nodeType: 'origin', title: 'Plan' });
		await client.wiki.copyNode({ spaceId: '7001', nodeToken: 'wikN1', targetParentToken: 'wikP1' });
		await client.wiki.moveNode({ spaceId: '7001', nodeToken: 'wikN1', targetSpaceId: '7002' });
		await client.wiki.updateNodeTitle({ spaceId: '7001', nodeToken: 'wikN1', title: 'New' });
		await client.wiki.deleteNode({ spaceId: '7001', token: 'wikN1', objType: 'wiki', includeChildren: false });
		await client.wiki.moveDocsToWiki({ spaceId: '7001', objType: 'docx', objToken: 'doxD1' });
		await client.wiki.moveNodeToDrive({ nodeToken: 'wikN1' });
		expect(seen).toEqual([
			['GET', 'wiki/v2/spaces/my_library', {}, undefined],
			['POST', 'wiki/v2/spaces', {}, { name: 'Team' }],
			['DELETE', 'wiki/v2/spaces/7001', {}, undefined],
			['GET', 'wiki/v2/spaces/7001/members', { page_size: '10' }, undefined],
			[
				'POST',
				'wiki/v2/spaces/7001/members',
				{ need_notification: 'false' },
				{ member_type: 'openid', member_id: 'ou_1', member_role: 'member' },
			],
			['DELETE', 'wiki/v2/spaces/7001/members/ou_1', {}, { member_type: 'openid', member_role: 'member' }],
			['POST', 'wiki/v2/spaces/7001/nodes', {}, { obj_type: 'docx', node_type: 'origin', title: 'Plan' }],
			['POST', 'wiki/v2/spaces/7001/nodes/wikN1/copy', {}, { target_parent_token: 'wikP1' }],
			['POST', 'wiki/v2/spaces/7001/nodes/wikN1/move', {}, { target_space_id: '7002' }],
			['POST', 'wiki/v2/spaces/7001/nodes/wikN1/update_title', {}, { title: 'New' }],
			['DELETE', 'wiki/v2/spaces/7001/nodes/wikN1', {}, { obj_type: 'wiki', include_children: false }],
			['POST', 'wiki/v2/spaces/7001/nodes/move_docs_to_wiki', {}, { obj_type: 'docx', obj_token: 'doxD1' }],
			['POST', 'wiki/v2/nodes/wikN1/move_wiki_to_docs', {}, {}],
		]);
	});

	it('refuses a node or space answer without its record, and member IDs that would leave the route', async () => {
		const { client, fetch } = fixture({
			'POST wiki/v2/spaces/7001/nodes': () => ok({}),
			'POST wiki/v2/spaces': () => ok({ space: 'x' }),
		});
		await expect(client.wiki.createNode({ spaceId: '7001', objType: 'docx', nodeType: 'origin' })).rejects.toThrow(
			'response is invalid',
		);
		await expect(client.wiki.createSpace({ name: 'X' })).rejects.toThrow('response is invalid');
		await expect(
			client.wiki.removeMember({ spaceId: '7001', memberType: 'email', memberId: '../a', memberRole: 'admin' }),
		).rejects.toThrow('member_id is invalid');
		await expect(client.wiki.updateNodeTitle({ spaceId: '7001', nodeToken: 'wikN1', title: ' ' })).rejects.toThrow(
			'title is required',
		);
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('members'))).toHaveLength(0);
	});
});
