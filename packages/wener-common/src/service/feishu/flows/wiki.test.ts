import { describe, expect, it } from 'vitest';
import { fixtureService, lost, PROVIDER_USER, providerService } from './flows.fixture';
import { feishuDeleteWikiNode, feishuMoveDocsToWiki, feishuWriteWikiNode } from './wiki';

/** The wiki flows: lookups and writes as one caller, the user identity on every call, waits and their ends. */
const SPACE = '7034502641455497244';
const NODE = 'wikcnAbCdEfGhIjKlMn';
const DOC = 'doxcnAbCdEfGhIjKlMn';
const USER = { identity: 'user' } as const;
const FAST = { attempts: 2, intervalMs: 100, maxIntervalMs: 100 };
const found = { node: { node_token: NODE, space_id: SPACE, obj_type: 'docx', obj_token: DOC } };

describe('Feishu wiki flows on an in-process provider as the user', () => {
	const routes = {
		'GET wiki/v2/spaces/get_node': () => found,
		'GET wiki/v2/spaces/my_library': () => ({ space: { space_id: SPACE } }),
		[`POST wiki/v2/spaces/${SPACE}/nodes`]: () => ({ node: { ...found.node, node_token: 'wikcnNewNewNewNewNe' } }),
		[`POST wiki/v2/spaces/${SPACE}/nodes/${NODE}/update_title`]: () => ({}),
		[`DELETE wiki/v2/spaces/${SPACE}/nodes/${DOC}`]: () => ({ task_id: 'tDel1' }),
		'GET wiki/v2/tasks/tDel1': () => ({ task: { simple_task_result: { status: 'success' } } }),
		[`POST wiki/v2/spaces/${SPACE}/nodes/move_docs_to_wiki`]: () => ({ task_id: 'tMove1' }),
		'GET wiki/v2/tasks/tMove1': () => ({ task: { move_result: [{ status: 0, node: { node_token: 'wikcnMoved' } }] } }),
	};

	it('creates in the personal library, renames after a lookup, deletes and moves in, every request as the user', async () => {
		const { service, requests } = providerService(routes);
		await feishuWriteWikiNode(
			service,
			{ tool: 'createWikiNode', locate: { library: true }, input: ({ spaceId }) => ({ spaceId, title: 'T' }) },
			USER,
		);
		await feishuWriteWikiNode(
			service,
			{
				tool: 'renameWikiNode',
				locate: { node: DOC, objType: 'docx' },
				input: ({ spaceId, nodeToken }) => ({ spaceId, nodeToken: nodeToken!, title: 'T2' }),
			},
			USER,
		);
		const deleted = await feishuDeleteWikiNode(service, { token: DOC, objType: 'docx', wait: FAST }, USER);
		expect(deleted).toMatchObject({ space_id: SPACE, token: DOC, task_id: 'tDel1', status: 'done' });
		const moved = await feishuMoveDocsToWiki(
			service,
			{ spaceId: SPACE, objType: 'docx', objToken: DOC, wait: FAST },
			USER,
		);
		expect(moved).toMatchObject({ task_id: 'tMove1', status: 'done', wiki_token: 'wikcnMoved' });
		expect(requests.map((request) => request.route)).toEqual([
			'GET wiki/v2/spaces/my_library',
			`POST wiki/v2/spaces/${SPACE}/nodes`,
			'GET wiki/v2/spaces/get_node',
			`POST wiki/v2/spaces/${SPACE}/nodes/${NODE}/update_title`,
			'GET wiki/v2/spaces/get_node',
			`DELETE wiki/v2/spaces/${SPACE}/nodes/${DOC}`,
			'GET wiki/v2/tasks/tDel1',
			`POST wiki/v2/spaces/${SPACE}/nodes/move_docs_to_wiki`,
			'GET wiki/v2/tasks/tMove1',
		]);
		expect(new Set(requests.map((request) => request.auth))).toEqual(new Set([PROVIDER_USER]));
	});
});

describe('Feishu wiki flows: binding, waits and refusals', () => {
	it('binds the lookup, the deletion and the wait to the first caller, and refuses a switched one', async () => {
		let caller = 'cli_app:ou_owner';
		const { service, calls } = fixtureService(
			{
				getWikiNode: () => found,
				deleteWikiNode: () => {
					caller = 'cli_app:ou_other';
					return { task_id: 'tDel1' };
				},
				getWikiTask: () => ({ task: { simple_task_result: { status: 'success' } } }),
			},
			() => caller,
		);
		await expect(feishuDeleteWikiNode(service, { token: NODE, wait: FAST })).rejects.toThrow('caller changed');
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['getWikiNode', 'cli_app:ou_owner'],
			['deleteWikiNode', 'cli_app:ou_owner'],
			['getWikiTask', 'cli_app:ou_owner'],
		]);
	});

	it('answers a failed or unfinished deletion task, and pending when told not to wait', async () => {
		for (const [status, expected] of [
			['failed', 'failed'],
			['processing', 'unknown'],
		] as const) {
			const { service } = fixtureService({
				getWikiNode: () => found,
				deleteWikiNode: () => ({ task_id: 'tDel1' }),
				getWikiTask: () => ({ task: { simple_task_result: { status } } }),
			});
			await expect(feishuDeleteWikiNode(service, { token: NODE, wait: FAST })).resolves.toMatchObject({
				task_id: 'tDel1',
				status: expected,
			});
		}
		const { service, calls } = fixtureService({
			getWikiNode: () => found,
			deleteWikiNode: () => ({ task_id: 'tDel1' }),
		});
		await expect(feishuDeleteWikiNode(service, { token: NODE, wait: false })).resolves.toMatchObject({
			status: 'pending',
		});
		expect(calls.map((call) => call.tool)).not.toContain('getWikiTask');
	});

	it('refuses before deleting: another space, another document type, a shortcut by its document, a bad wait', async () => {
		const cases = [
			[{ token: NODE, spaceId: '7001' }, found, 'not in the given space'],
			[{ token: DOC, objType: 'sheet' as const }, found, 'holds another document type'],
			[{ token: DOC, objType: 'docx' as const }, { node: { ...found.node, node_type: 'shortcut' } }, 'is a shortcut'],
			[{ token: NODE, wait: { attempts: 0 } }, found, 'Wait attempts'],
		] as const;
		for (const [input, answer, message] of cases) {
			const { service, calls } = fixtureService({ getWikiNode: () => answer });
			await expect(feishuDeleteWikiNode(service, input)).rejects.toThrow(message);
			expect(calls.map((call) => call.tool)).not.toContain('deleteWikiNode');
		}
	});

	it('reports a deletion that went through but answered an unusable task ID as unknown', async () => {
		const { service } = fixtureService({
			getWikiNode: () => found,
			deleteWikiNode: () => ({ task_id: 'a|b' }),
		});
		await expect(feishuDeleteWikiNode(service, { token: NODE })).rejects.toMatchObject({
			report: { status: 'unknown', steps: [{ tool: 'deleteWikiNode', outcome: 'unknown' }] },
		});
	});

	it('answers an approval request without waiting, and previews without a lookup or a request', async () => {
		const { service, calls } = fixtureService({ moveDocsToWiki: () => ({ applied: true }) });
		await expect(
			feishuMoveDocsToWiki(service, { spaceId: SPACE, objType: 'docx', objToken: DOC, apply: true }),
		).resolves.toEqual({ applied: true, source: { obj_type: 'docx', obj_token: DOC }, status: 'applied' });
		expect(calls.map((call) => call.tool)).toEqual(['whoami', 'moveDocsToWiki']);
		const preview = fixtureService({});
		await expect(feishuDeleteWikiNode(preview.service, { token: NODE }, { dryRun: true })).resolves.toMatchObject({
			dryRun: true,
			reads: [{ method: 'GET', path: '/open-apis/wiki/v2/spaces/get_node' }],
			requests: [{ tool: 'deleteWikiNode' }],
		});
		expect(preview.calls.map((call) => [call.tool, call.input.dryRun])).toEqual([['deleteWikiNode', true]]);
	});

	it('reports a deletion whose task could not be read with its task ID and the read that checks it', async () => {
		const { service } = fixtureService({
			getWikiNode: () => found,
			deleteWikiNode: () => ({ task_id: 'tDel1' }),
			getWikiTask: () => {
				throw lost();
			},
		});
		await expect(feishuDeleteWikiNode(service, { token: NODE, wait: FAST })).rejects.toMatchObject({
			report: {
				status: 'unknown',
				steps: [
					{ tool: 'deleteWikiNode', outcome: 'done', produced: { task_id: 'tDel1' } },
					{ tool: 'getWikiTask', outcome: 'unknown' },
				],
				detail: {
					task_id: 'tDel1',
					task_type: 'delete_node',
					check: { tool: 'getWikiTask', input: { taskId: 'tDel1', taskType: 'delete_node' } },
				},
			},
		});
		const out = fixtureService({
			getWikiNode: () => found,
			deleteWikiNode: () => ({ task_id: 'tDel1' }),
			getWikiTask: () => ({ task: { simple_task_result: { status: 'processing' } } }),
		});
		await expect(feishuDeleteWikiNode(out.service, { token: NODE, wait: FAST })).resolves.toMatchObject({
			status: 'unknown',
			check: { input: { taskId: 'tDel1' } },
		});
	});
});
