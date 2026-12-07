import { describe, expect, it } from 'vitest';
import { serviceCliListOutput } from '../../cli/createServiceCliCommand';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `wiki spaces|nodes|node` over a fake fetch: identities, pages, link inputs and follow-up commands. */
const SPACE = '7034502641455497244';
const NODE = 'wikcnAbCdEfGhIjKlMn';
const DOC = 'doxcnAbCdEfGhIjKlMn';
const NODES = `wiki/v2/spaces/${SPACE}/nodes`;
const feishu = { serviceConfig: { domain: 'feishu' } } as const;
const pages = (count: number) => (seen: Seen) => {
	const index = seen.query.page_token ? Number(seen.query.page_token.slice(1)) : 0;
	const more = index + 1 < count;
	return {
		items: [{ node_token: `wikNode${index}`, obj_type: 'docx', title: `Page ${index}` }],
		has_more: more,
		...(more ? { page_token: `p${index + 1}` } : {}),
	};
};
const node = { node_token: NODE, space_id: SPACE, obj_type: 'docx', obj_token: DOC, title: 'Plan', has_child: true };
const routes = {
	'GET wiki/v2/spaces': () => ({ items: [{ space_id: SPACE, name: 'Team' }], has_more: false }),
	[`GET ${NODES}`]: pages(3),
	'GET wiki/v2/spaces/get_node': () => ({ node }),
};

describe('Feishu wiki reads', () => {
	it.each([
		['tenant', TENANT],
		['user', USER],
	] as const)('lists spaces as %s with its own bearer', async (identity, bearer) => {
		const { seen, result } = await runCommand('wiki', 'spaces', [], { 'page-size': '20' }, routes, { identity });
		expect(seen.map((entry) => [entry.method, entry.path, entry.query, entry.auth])).toEqual([
			['GET', 'wiki/v2/spaces', { page_size: '20' }, bearer],
		]);
		expect(result).toEqual({ items: [{ space_id: SPACE, name: 'Team' }], has_more: false, hasMore: false });
		expect(command('wiki', 'spaces').table!(result).rows).toEqual([[SPACE, 'Team', undefined, undefined]]);
	});

	it('pages through the children of a parent node given by links, as one account, and writes JSONL', async () => {
		const { seen, result } = await runCommand(
			'wiki',
			'nodes',
			[`https://acme.feishu.cn/wiki/space/${SPACE}`],
			{ parent: `https://acme.feishu.cn/wiki/${NODE}`, 'page-all': true, 'page-size': '1' },
			routes,
			feishu,
		);
		expect(seen.map((entry) => [entry.path, entry.query])).toEqual([
			[NODES, { parent_node_token: NODE, page_size: '1' }],
			[NODES, { parent_node_token: NODE, page_size: '1', page_token: 'p1' }],
			[NODES, { parent_node_token: NODE, page_size: '1', page_token: 'p2' }],
		]);
		expect(result).toMatchObject({ pages: 3, hasMore: false });
		const lines = serviceCliListOutput(command('wiki', 'nodes'), { output: 'jsonl' }, result);
		expect((lines as { node_token: string }[]).map((entry) => entry.node_token)).toEqual([
			'wikNode0',
			'wikNode1',
			'wikNode2',
		]);
		expect(command('wiki', 'nodes').table!(result).rows[0]).toEqual([
			'wikNode0',
			'docx',
			undefined,
			'Page 0',
			undefined,
		]);
	});

	it('looks a node up by wiki link and suggests the commands for the object and its children', async () => {
		const { seen, result } = await runCommand('wiki', 'node', [`https://acme.feishu.cn/wiki/${NODE}`], {}, routes, {
			...feishu,
			identity: 'user',
		});
		expect(seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
			['wiki/v2/spaces/get_node', { token: NODE }, USER],
		]);
		expect(result).toEqual({
			node,
			next: [
				`woctl feishu docs get ${DOC} --as user`,
				`woctl feishu docs export ${DOC} --output value --format markdown --as user`,
				`woctl feishu wiki nodes ${SPACE} --parent ${NODE} --as user`,
			],
		});
		expect(command('wiki', 'node').table!(result).rows).toEqual([[NODE, 'docx', DOC, 'Plan', SPACE, true]]);
	});

	it('finds the node that holds a document from its link, or from a bare token with --obj-type', async () => {
		const byLink = await runCommand('wiki', 'node', [`https://acme.feishu.cn/docx/${DOC}`], {}, routes, feishu);
		const byToken = await runCommand('wiki', 'node', [DOC], { 'obj-type': 'docx' }, routes);
		const byNode = await runCommand('wiki', 'node', [NODE], { 'obj-type': 'wiki' }, routes);
		expect([...byLink.seen, ...byToken.seen, ...byNode.seen].map((entry) => entry.query)).toEqual([
			{ token: DOC, obj_type: 'docx' },
			{ token: DOC, obj_type: 'docx' },
			{ token: NODE },
		]);
	});

	it('puts only identifiers of a checked shape into the suggested commands', async () => {
		const { result } = await runCommand(
			'wiki',
			'node',
			[NODE],
			{},
			{
				'GET wiki/v2/spaces/get_node': () => ({
					node: { obj_type: 'docx', obj_token: 'a;b', node_token: NODE, space_id: 'x$(y)', has_child: true },
				}),
			},
		);
		expect(result).toMatchObject({ next: [] });
	});

	it.each([
		['nodes', ['my_library'], {}, 'wiki space get my_library'],
		['nodes', [`https://acme.feishu.cn/wiki/${NODE}`], {}, 'Space ID must be a numeric ID or a wiki space link'],
		['nodes', [SPACE], { parent: `https://acme.feishu.cn/docx/${DOC}` }, '--parent must be a wiki link or token'],
		['nodes', [SPACE], { parent: '' }, '--parent is required'],
		['nodes', [SPACE], { 'page-size': '51' }, '--page-size must be an integer between 1 and 50'],
		['nodes', [`https://acme.larksuite.com/wiki/space/${SPACE}`], {}, 'The link is a Lark link'],
		['node', [`https://acme.feishu.cn/drive/folder/${DOC}`], {}, 'Token must be a wiki or document link or token'],
		['node', [`https://acme.feishu.cn/docx/${DOC}/extra`], {}, 'Token must be a wiki or document link or token'],
		['node', [`https://acme.feishu.cn/docx/${DOC}`], { 'obj-type': 'sheet' }, '--obj-type sheet does not match'],
		['node', [`https://acme.feishu.cn/wiki/${NODE}`], { 'obj-type': 'docx' }, '--obj-type docx does not match'],
		['node', [NODE], { 'obj-type': 'folder' }, '--obj-type must be one of'],
		['node', [`https://acme.larksuite.com/wiki/${NODE}`], {}, 'The link is a Lark link'],
		['spaces', [], { 'page-limit': '2' }, '--page-limit requires --page-all'],
		// The contract's own schema refuses what the CLI passes through.
		['nodes', ['../7001'], {}, 'Invalid spaceId: Wiki space ID must be numeric'],
		['node', ['a/b'], {}, 'Invalid token'],
	] as const)('wiki %s refuses %j %j before any request', async (name, args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], options as never, feishu);
		await expect(Promise.resolve().then(() => command('wiki', name).prepare(ctx))).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
