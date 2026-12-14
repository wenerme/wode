import { describe, expect, it } from 'vitest';
import { cliContext, command, routeHarness, runCommand, type Seen, TENANT, USER } from './routes.fixture';

/** `wiki space|member …` and the node writes over a fake fetch: request shapes, lookups, identities, gates, waits. */
const SPACE = '7034502641455497244';
const LIBRARY = '7537000000000000001';
const NODE = 'wikcnAbCdEfGhIjKlMn';
const PARENT = 'wikcnParentParentPa';
const DOC = 'doxcnAbCdEfGhIjKlMn';
const feishu = { serviceConfig: { domain: 'feishu' } } as const;
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const request = ({ method, path, query, body }: Seen) => ({ method, path, query, body });
const node = (token = NODE) => ({ node_token: token, space_id: SPACE, obj_type: 'docx', obj_token: DOC, title: 'T' });
const NODES = `wiki/v2/spaces/${SPACE}/nodes`;
/** Node writes sit under `wiki node`, next to the read; moving a document in is `wiki move-docs`. */
const wikiGroup = (name: string) => (name === 'move-docs' ? 'wiki' : 'wiki node');
const routes = {
	'GET wiki/v2/spaces/my_library': () => ({ space: { space_id: LIBRARY, space_type: 'my_library' } }),
	[`GET wiki/v2/spaces/${SPACE}`]: () => ({ space: { space_id: SPACE, name: 'Team' } }),
	'POST wiki/v2/spaces': () => ({ space: { space_id: SPACE, name: 'New' } }),
	[`DELETE wiki/v2/spaces/${SPACE}`]: () => ({ task_id: 'tDel1' }),
	'GET wiki/v2/tasks/tDel1': () => ({ task: { task_id: 'tDel1', delete_space_result: { status: 'success' } } }),
	[`GET wiki/v2/spaces/${SPACE}/members`]: (seen: Seen) =>
		seen.query.page_token
			? { members: [{ member_id: 'ou_2', member_type: 'openid', member_role: 'member' }], has_more: false }
			: {
					members: [{ member_id: 'ou_1', member_type: 'openid', member_role: 'admin' }],
					has_more: true,
					page_token: 'm2',
				},
	[`POST wiki/v2/spaces/${SPACE}/members`]: (seen: Seen) => ({ member: seen.body }),
	[`DELETE wiki/v2/spaces/${SPACE}/members/ou_1`]: (seen: Seen) => ({ member: seen.body }),
	'GET wiki/v2/spaces/get_node': (seen: Seen) => ({ node: node(seen.query.token === PARENT ? PARENT : NODE) }),
	[`POST ${NODES}`]: (seen: Seen) => ({ node: { ...node('wikcnCreatedCreated'), seen: seen.body } }),
	[`POST wiki/v2/spaces/${LIBRARY}/nodes`]: () => ({ node: { ...node('wikcnDraftDraftDraf'), space_id: LIBRARY } }),
	[`POST ${NODES}/${NODE}/copy`]: () => ({ node: node('wikcnCopiedCopiedCo') }),
	[`POST ${NODES}/${NODE}/move`]: () => ({ node: node() }),
	[`POST ${NODES}/${NODE}/update_title`]: () => ({}),
	[`DELETE ${NODES}/${NODE}`]: () => ({}),
	[`DELETE ${NODES}/${DOC}`]: () => ({ task_id: 'tNode1' }),
	'GET wiki/v2/tasks/tNode1': () => ({ task: { task_id: 'tNode1', simple_task_result: { status: 'success' } } }),
	[`POST ${NODES}/move_docs_to_wiki`]: () => ({ task_id: 'tMove1' }),
	'GET wiki/v2/tasks/tMove1': () => ({
		task: { task_id: 'tMove1', move_result: [{ status: 0, node: node('wikcnMovedMovedMove') }] },
	}),
	[`POST wiki/v2/nodes/${NODE}/move_wiki_to_docs`]: () => ({ task_id: 'tDrive1' }),
	'GET wiki/v2/tasks/tDrive1': () => ({
		task: { task_id: 'tDrive1', move_wiki_to_docs_result: { status: 0, obj_token: DOC, obj_type: 'docx' } },
	}),
};

describe('Feishu wiki spaces and members', () => {
	it('resolves the personal library as the user, and refuses it as the bot before any request', async () => {
		const { seen, result } = await runCommand('wiki space', 'get', ['my_library'], {}, routes, { identity: 'user' });
		expect(seen.map((entry) => [entry.path, entry.auth])).toEqual([['wiki/v2/spaces/my_library', USER]]);
		expect(command('wiki space', 'get').table!(result).rows).toEqual([[LIBRARY, undefined, 'my_library', undefined]]);
		const bot = routeHarness(routes);
		await expect(runCommand('wiki space', 'get', ['my_library'], {}, routes, { identity: 'tenant' })).rejects.toThrow(
			'my_library is the personal library of the signed-in user',
		);
		await bot.runtime.close();
	});

	it('creates a space as the user only, and deletes one, waiting for the deletion task', async () => {
		const created = await runCommand(
			'wiki space',
			'create',
			[],
			{ ...highRisk, name: 'New', description: 'D' },
			routes,
			{
				identity: 'user',
			},
		);
		expect(created.seen.map(request)).toEqual([
			{ method: 'POST', path: 'wiki/v2/spaces', query: {}, body: { name: 'New', description: 'D' } },
		]);
		await expect(
			runCommand('wiki space', 'create', [], { ...highRisk, name: 'New' }, routes, { identity: 'tenant' }),
		).rejects.toThrow();
		await expect(
			Promise.resolve().then(() => command('wiki space', 'create').prepare(cliContext([], { yes: true, name: 'N' }))),
		).rejects.toThrow('--confirm-high-risk');
		const deleted = await runCommand('wiki space', 'delete', [SPACE], { ...highRisk, wait: true }, routes);
		expect(deleted.seen.map((entry) => [entry.method, entry.path, entry.query, entry.auth])).toEqual([
			['DELETE', `wiki/v2/spaces/${SPACE}`, {}, TENANT],
			['GET', 'wiki/v2/tasks/tDel1', { task_type: 'delete_space' }, TENANT],
		]);
		expect(deleted.result).toMatchObject({ task_id: 'tDel1', ready: true });
	});

	it('pages members, adds and removes one with its type and role, as either identity', async () => {
		const listed = await runCommand('wiki member', 'list', [SPACE], { 'page-all': true, 'page-size': '1' }, routes);
		expect(listed.seen.map((entry) => entry.query)).toEqual([{ page_size: '1' }, { page_size: '1', page_token: 'm2' }]);
		expect(listed.result).toMatchObject({ members: [{ member_id: 'ou_1' }, { member_id: 'ou_2' }], pages: 2 });
		expect(command('wiki member', 'list').table!(listed.result).rows).toEqual([
			['openid', 'ou_1', 'admin'],
			['openid', 'ou_2', 'member'],
		]);
		const member = { 'member-type': 'openid', 'member-id': 'ou_1', role: 'member' };
		const added = await runCommand('wiki member', 'add', [SPACE], { ...highRisk, ...member, notify: false }, routes, {
			identity: 'user',
		});
		expect(added.seen.map((entry) => [request(entry), entry.auth])).toEqual([
			[
				{
					method: 'POST',
					path: `wiki/v2/spaces/${SPACE}/members`,
					query: { need_notification: 'false' },
					body: { member_type: 'openid', member_id: 'ou_1', member_role: 'member' },
				},
				USER,
			],
		]);
		const removed = await runCommand('wiki member', 'remove', [SPACE], { ...highRisk, ...member }, routes);
		expect(removed.seen.map(request)).toEqual([
			{
				method: 'DELETE',
				path: `wiki/v2/spaces/${SPACE}/members/ou_1`,
				query: {},
				body: { member_type: 'openid', member_role: 'member' },
			},
		]);
	});

	it.each([
		['add', { ...highRisk, 'member-type': 'openid', 'member-id': 'ou_1' }, '--role is required'],
		[
			'add',
			{ ...highRisk, 'member-type': 'group', 'member-id': 'ou_1', role: 'member' },
			'--member-type must be one of',
		],
		['add', { yes: true, 'member-type': 'openid', 'member-id': 'ou_1', role: 'member' }, '--confirm-high-risk'],
		['remove', { ...highRisk, 'member-id': 'ou_1', role: 'admin' }, '--member-type is required'],
	] as const)('wiki member %s refuses %j before any request', async (name, options, message) => {
		const test = routeHarness(routes);
		await expect(
			Promise.resolve().then(() => command('wiki member', name).prepare(cliContext([SPACE], options))),
		).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('refuses adding a department as the bot before any request', async () => {
		const test = routeHarness(routes);
		const ctx = cliContext(
			[SPACE],
			{ ...highRisk, 'member-type': 'opendepartmentid', 'member-id': 'od_1', role: 'member' },
			{ identity: 'tenant' },
		);
		await expect(Promise.resolve().then(() => command('wiki member', 'add').prepare(ctx))).rejects.toThrow(
			'only with --as user',
		);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});

describe('Feishu wiki node writes', () => {
	it('creates a node in a given space with one request, or finds the space from the parent as one caller', async () => {
		const direct = await runCommand('wiki node', 'create', [], { ...yes, space: SPACE, title: 'Plan' }, routes);
		expect(direct.seen.map(request)).toEqual([
			{ method: 'POST', path: NODES, query: {}, body: { obj_type: 'docx', node_type: 'origin', title: 'Plan' } },
		]);
		const parent = await runCommand(
			'wiki node',
			'create',
			[],
			{ ...yes, parent: `https://acme.feishu.cn/wiki/${PARENT}`, 'obj-type': 'sheet' },
			routes,
			{ ...feishu, identity: 'user' },
		);
		expect(parent.seen.map((entry) => [entry.method, entry.path, entry.query, entry.body, entry.auth])).toEqual([
			['GET', 'wiki/v2/spaces/get_node', { token: PARENT }, undefined, USER],
			['POST', NODES, {}, { obj_type: 'sheet', node_type: 'origin', parent_node_token: PARENT }, USER],
		]);
		// A document link as the parent is looked up by its type; the node token is what is sent.
		const doc = await runCommand(
			'wiki node',
			'create',
			[],
			{ ...yes, space: SPACE, parent: `https://acme.feishu.cn/docx/${DOC}` },
			routes,
			feishu,
		);
		expect(doc.seen.map((entry) => [entry.path, entry.query])).toEqual([
			['wiki/v2/spaces/get_node', { token: DOC, obj_type: 'docx' }],
			[NODES, {}],
		]);
		expect(doc.seen[1]!.body).toMatchObject({ parent_node_token: NODE });
	});

	it('creates in the personal library and as a shortcut', async () => {
		const library = await runCommand(
			'wiki node',
			'create',
			[],
			{ ...yes, space: 'my_library', title: 'Draft' },
			routes,
			{
				identity: 'user',
			},
		);
		expect(library.seen.map((entry) => [entry.method, entry.path])).toEqual([
			['GET', 'wiki/v2/spaces/my_library'],
			['POST', `wiki/v2/spaces/${LIBRARY}/nodes`],
		]);
		const shortcut = await runCommand(
			'wiki node',
			'create',
			[],
			{ ...yes, space: SPACE, 'shortcut-to': NODE },
			{
				...routes,
				[`POST wiki/v2/spaces/${SPACE}/nodes`]: (seen: Seen) => ({ node: { ...node(), seen: seen.body } }),
			},
		);
		expect(shortcut.seen[0]!.body).toEqual({ obj_type: 'docx', node_type: 'shortcut', origin_node_token: NODE });
	});

	it('copies (high-risk), moves and renames with the space given or found from the node', async () => {
		const copied = await runCommand(
			'wiki node',
			'copy',
			[NODE],
			{ ...highRisk, space: SPACE, 'to-parent': PARENT, title: 'Copy' },
			routes,
		);
		expect(copied.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: `${NODES}/${NODE}/copy`,
				query: {},
				body: { target_parent_token: PARENT, title: 'Copy' },
			},
		]);
		const moved = await runCommand(
			'wiki node',
			'move',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ ...yes, 'to-space': SPACE },
			routes,
			feishu,
		);
		expect(moved.seen.map((entry) => [entry.method, entry.path, entry.query, entry.body])).toEqual([
			['GET', 'wiki/v2/spaces/get_node', { token: DOC, obj_type: 'docx' }, undefined],
			['POST', `${NODES}/${NODE}/move`, {}, { target_space_id: SPACE }],
		]);
		const renamed = await runCommand('wiki node', 'rename', [NODE], { ...yes, title: 'Plan v2' }, routes, {
			identity: 'user',
		});
		expect(renamed.seen.map((entry) => [entry.method, entry.path, entry.body, entry.auth])).toEqual([
			['GET', 'wiki/v2/spaces/get_node', undefined, USER],
			['POST', `${NODES}/${NODE}/update_title`, { title: 'Plan v2' }, USER],
		]);
	});

	it('refuses a node in another space than --space, after the lookup and before the write', async () => {
		await expect(
			runCommand(
				'wiki node',
				'rename',
				[`https://acme.feishu.cn/docx/${DOC}`],
				{ ...yes, space: '7001', title: 'X' },
				routes,
				feishu,
			),
		).rejects.toThrow('The wiki node is not in the given space; nothing was sent');
	});

	it('deletes a node after looking it up, and waits for an asynchronous deletion of a document', async () => {
		const quick = await runCommand('wiki node', 'delete', [NODE], highRisk, routes);
		expect(quick.seen.map(request)).toEqual([
			{ method: 'GET', path: 'wiki/v2/spaces/get_node', query: { token: NODE }, body: undefined },
			{
				method: 'DELETE',
				path: `${NODES}/${NODE}`,
				query: {},
				body: { obj_type: 'wiki', include_children: true },
			},
		]);
		expect(quick.result).toEqual({
			space_id: SPACE,
			token: NODE,
			obj_type: 'wiki',
			include_children: true,
			status: 'done',
		});
		const slow = await runCommand(
			'wiki node',
			'delete',
			[DOC],
			{ ...highRisk, 'obj-type': 'docx', 'keep-children': true, wait: true },
			routes,
			{ identity: 'user' },
		);
		expect(slow.seen.map((entry) => [entry.method, entry.path, entry.query, entry.auth])).toEqual([
			['GET', 'wiki/v2/spaces/get_node', { token: DOC, obj_type: 'docx' }, USER],
			['DELETE', `${NODES}/${DOC}`, {}, USER],
			['GET', 'wiki/v2/tasks/tNode1', { task_type: 'delete_node' }, USER],
		]);
		expect(slow.seen[1]!.body).toEqual({ obj_type: 'docx', include_children: false });
		expect(slow.result).toMatchObject({ task_id: 'tNode1', status: 'done', checks: 1 });
		// Without --wait an asynchronous deletion answers its task to check later.
		const later = await runCommand('wiki node', 'delete', [DOC], { ...highRisk, 'obj-type': 'docx' }, routes);
		expect(later.seen.map((entry) => entry.method)).toEqual(['GET', 'DELETE']);
		expect(later.result).toMatchObject({ token: DOC, task_id: 'tNode1', status: 'pending' });
	});

	it('fails a deletion whose task failed, naming the task and the command that checks it', async () => {
		const failing = {
			...routes,
			'GET wiki/v2/tasks/tNode1': () => ({ task: { simple_task_result: { status: 'failure' } } }),
		};
		await expect(
			runCommand('wiki node', 'delete', [DOC], { ...highRisk, 'obj-type': 'docx', wait: true }, failing, {
				identity: 'user',
			}),
		).rejects.toMatchObject({
			message: expect.stringContaining('task failed; check it with: woctl feishu drive task tNode1 --kind wiki'),
			report: {
				status: 'partial',
				detail: { space_id: SPACE, token: DOC, task_id: 'tNode1', task_type: 'delete_node' },
			},
		});
	});

	it('refuses to delete a shortcut by its document token, before any write', async () => {
		const shortcut = {
			...routes,
			'GET wiki/v2/spaces/get_node': () => ({ node: { ...node(), node_type: 'shortcut' } }),
		};
		const test = routeHarness(shortcut);
		await expect(
			runCommand('wiki node', 'delete', [DOC], { ...highRisk, 'obj-type': 'docx' }, shortcut),
		).rejects.toThrow('The node is a shortcut');
		await test.runtime.close();
	});

	it('moves a document in and follows its task with --wait; an approval request is not waited for', async () => {
		const moved = await runCommand(
			'wiki',
			'move-docs',
			[`https://acme.feishu.cn/docx/${DOC}`],
			{ ...yes, space: SPACE, parent: PARENT, wait: true },
			routes,
			feishu,
		);
		expect(moved.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: `${NODES}/move_docs_to_wiki`,
				query: {},
				body: { obj_type: 'docx', obj_token: DOC, parent_wiki_token: PARENT },
			},
			{ method: 'GET', path: 'wiki/v2/tasks/tMove1', query: { task_type: 'move' }, body: undefined },
		]);
		expect(moved.result).toMatchObject({ task_id: 'tMove1', status: 'done', wiki_token: 'wikcnMovedMovedMove' });
		const pending = await runCommand('wiki', 'move-docs', [DOC], { ...yes, space: SPACE, 'obj-type': 'docx' }, routes);
		expect(pending.seen.map((entry) => entry.method)).toEqual(['POST']);
		expect(pending.result).toEqual({
			task_id: 'tMove1',
			source: { obj_type: 'docx', obj_token: DOC },
			status: 'pending',
			check: { tool: 'getWikiTask', input: { taskId: 'tMove1', taskType: 'move' } },
		});
		const applied = await runCommand(
			'wiki',
			'move-docs',
			[DOC],
			{ ...yes, space: SPACE, 'obj-type': 'docx', apply: true, wait: true },
			{ ...routes, [`POST ${NODES}/move_docs_to_wiki`]: () => ({ applied: true }) },
		);
		expect(applied.seen.map((entry) => entry.method)).toEqual(['POST']);
		expect(applied.seen[0]!.body).toMatchObject({ apply: true });
		expect(applied.result).toEqual({ applied: true, source: { obj_type: 'docx', obj_token: DOC }, status: 'applied' });
		// A task whose status cannot be read names it and the command that checks it later.
		const lostRead = runCommand(
			'wiki',
			'move-docs',
			[DOC],
			{ ...yes, space: SPACE, 'obj-type': 'docx', wait: true },
			{
				...routes,
				'GET wiki/v2/tasks/tMove1': () => new Response('bad', { status: 503 }),
			},
		);
		await expect(lostRead).rejects.toMatchObject({
			message: expect.stringContaining('drive task tMove1 --kind wiki --task-type move'),
			report: { detail: { task_id: 'tMove1', next: expect.stringContaining('drive task tMove1') } },
		});
	});

	it('moves a node to Drive and follows the move_wiki_to_docs task', async () => {
		const { seen, result } = await runCommand(
			'wiki node',
			'move-to-drive',
			[NODE],
			{ ...yes, folder: 'fldcnFolderFolderFo', wait: true },
			routes,
		);
		expect(seen.map(request)).toEqual([
			{
				method: 'POST',
				path: `wiki/v2/nodes/${NODE}/move_wiki_to_docs`,
				query: {},
				body: { folder_token: 'fldcnFolderFolderFo' },
			},
			{ method: 'GET', path: 'wiki/v2/tasks/tDrive1', query: { task_type: 'move_wiki_to_docs' }, body: undefined },
		]);
		expect(result).toMatchObject({ task_id: 'tDrive1', ready: true });
	});

	it('previews node writes in this process, listing the lookup and showing no value', async () => {
		for (const [name, args, options] of [
			['create', [], { space: 'my_library', title: 'secret title' }],
			['rename', [NODE], { title: 'secret title' }],
			['delete', [NODE], {}],
			['move-docs', [DOC], { space: SPACE, 'obj-type': 'docx', wait: true }],
		] as const) {
			const { seen, result } = await runCommand(
				wikiGroup(name),
				name,
				[...args],
				{ ...options, 'dry-run': true },
				routes,
			);
			expect(seen).toEqual([]);
			expect(JSON.stringify(result)).not.toMatch(/secret|wikcn|doxcn/u);
			expect(result).toMatchObject({ dryRun: true });
		}
		const rename = await runCommand('wiki node', 'rename', [NODE], { title: 'secret', 'dry-run': true }, routes);
		expect(rename.result).toEqual({
			dryRun: true,
			reads: [{ method: 'GET', path: '/open-apis/wiki/v2/spaces/get_node' }],
			note: 'The node is looked up first for its space and node token',
			requests: [
				{
					method: 'POST',
					path: '/open-apis/wiki/v2/spaces/{space_id}/nodes/{node_token}/update_title',
					query: {},
					body: { title: '<redacted>' },
				},
			],
		});
	});

	it('refuses the personal library as the bot before any request', async () => {
		const test = routeHarness(routes);
		const ctx = cliContext([], { ...yes, space: 'my_library' }, { identity: 'tenant' });
		await expect(Promise.resolve().then(() => command('wiki node', 'create').prepare(ctx))).rejects.toThrow(
			'pass --as user',
		);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});

	it('refuses real writes on a read-only service before any request, and previews there', async () => {
		for (const [name, args, options] of [
			['create', [], { space: SPACE }],
			['delete', [NODE], {}],
			['move-docs', [DOC], { space: SPACE, 'obj-type': 'docx' }],
		] as const) {
			const test = routeHarness(routes);
			const ctx = cliContext([...args], { ...highRisk, ...options } as never, { readOnly: true });
			await expect(Promise.resolve().then(() => command(wikiGroup(name), name).prepare(ctx))).rejects.toThrow(
				'read-only',
			);
			expect(test.fetch).not.toHaveBeenCalled();
			await test.runtime.close();
		}
		const preview = await runCommand('wiki node', 'delete', [NODE], { 'dry-run': true }, routes, { readOnly: true });
		expect(preview.seen).toEqual([]);
		expect(preview.result).toMatchObject({ dryRun: true });
	});

	it.each([
		['create', [], {}, 'Provide --space'],
		['create', [], { space: 'my_library', parent: `https://acme.feishu.cn/docx/${DOC}` }, 'must be a node token'],
		['create', [], { space: SPACE, 'obj-type': 'file' }, 'A file node can only be a shortcut'],
		['copy', [NODE], { 'to-space': SPACE, 'to-parent': PARENT }, 'Provide one of --to-space or --to-parent'],
		['move', [NODE], {}, 'Provide --to-space or --to-parent'],
		['rename', [NODE], {}, '--title is required'],
		['move-docs', [DOC], { space: SPACE }, '--obj-type is required for a bare token'],
		['move-docs', [`https://acme.feishu.cn/wiki/${NODE}`], { space: SPACE }, 'is a wiki link'],
		['delete', [NODE], { space: 'my_library' }, 'wiki space get my_library'],
		['delete', [`https://acme.feishu.cn/docx/${DOC}`], { 'obj-type': 'sheet' }, 'does not match'],
	] as const)('wiki %s refuses %j %j before any request', async (name, args, options, message) => {
		const test = routeHarness(routes);
		const ctx = cliContext([...args], { ...highRisk, ...options } as never, feishu);
		const prepared = Promise.resolve().then(async () =>
			(await command(wikiGroup(name), name).prepare(ctx))(undefined as never, {}),
		);
		await expect(prepared).rejects.toThrow(message);
		expect(test.fetch).not.toHaveBeenCalled();
		await test.runtime.close();
	});
});
