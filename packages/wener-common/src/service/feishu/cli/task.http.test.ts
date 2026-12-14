import { describe, expect, it } from 'vitest';
import { feishuTaskRfc3339, feishuTaskTime } from '../schema/task';
import { cliContext, command, runCommand, type Seen, TENANT, USER } from './routes.fixture';
import { feishuReminderMinutes, feishuTaskGuid } from './task';

/** `task …` and `tasklist …` over a fake fetch: request shapes, identities, gates and pages. */
const G = '8f0e2c4a-1111-2222-3333-444455556666';
const L = 'c1d2e3f4-1111-2222-3333-444455556666';
const task = (seen: Seen) => ({ task: { guid: G, summary: 'S', status: 'todo', seen: seen.path } });
const tasklist = () => ({ tasklist: { guid: L, name: 'N' } });
const pageOf = (seen: Seen) =>
	seen.query.page_token
		? { items: [{ guid: 'g2' }], has_more: false, page_token: '' }
		: { items: [{ guid: 'g1' }], has_more: true, page_token: 'p2' };
const routes = {
	'POST task/v2/tasks': task,
	[`GET task/v2/tasks/${G}`]: task,
	[`PATCH task/v2/tasks/${G}`]: task,
	[`DELETE task/v2/tasks/${G}`]: () => ({}),
	'GET task/v2/tasks': pageOf,
	'GET task/v2/task_v2/list_related_task': pageOf,
	'POST task/v2/tasks/search': pageOf,
	[`POST task/v2/tasks/${G}/add_members`]: task,
	[`POST task/v2/tasks/${G}/remove_members`]: task,
	[`POST task/v2/tasks/${G}/add_reminders`]: task,
	[`POST task/v2/tasks/${G}/remove_reminders`]: task,
	[`POST task/v2/tasks/${G}/set_ancestor_task`]: () => ({}),
	[`POST task/v2/tasks/${G}/add_tasklist`]: task,
	[`POST task/v2/tasks/${G}/remove_tasklist`]: task,
	'POST task/v2/comments': () => ({ comment: { id: '7001', content: 'c' } }),
	'GET task/v2/comments': pageOf,
	'GET task/v2/tasklists': pageOf,
	'POST task/v2/tasklists': tasklist,
	[`GET task/v2/tasklists/${L}`]: tasklist,
	[`DELETE task/v2/tasklists/${L}`]: () => ({}),
	[`GET task/v2/tasklists/${L}/tasks`]: pageOf,
	'POST task/v2/tasklists/search': pageOf,
	[`POST task/v2/tasklists/${L}/add_members`]: tasklist,
	[`POST task/v2/tasklists/${L}/remove_members`]: tasklist,
};
const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const request = ({ method, path, query, body }: Seen) => ({ method, path, query, body });
const open = { user_id_type: 'open_id' };

describe('Feishu task times and arguments', () => {
	it('reads epoch seconds or milliseconds, RFC 3339 with an offset, and dates as all day (UTC midnight)', () => {
		expect(feishuTaskTime(1798732800)).toEqual({ timestamp: '1798732800000', is_all_day: false });
		expect(feishuTaskTime('1798732800000')).toEqual({ timestamp: '1798732800000', is_all_day: false });
		expect(feishuTaskTime('2026-12-01T18:00:00+08:00')).toEqual({ timestamp: '1796119200000', is_all_day: false });
		expect(feishuTaskTime('2026-12-01')).toEqual({ timestamp: '1796083200000', is_all_day: true });
		for (const bad of ['2026-12-01T18:00:00', '2026-02-30', 'tomorrow', '0', '-1', 1e13])
			expect(feishuTaskTime(bad)).toBeUndefined();
		// Only 10-digit seconds or 13-digit milliseconds up to 2100: a compact date is never read as a 1970 epoch.
		for (const bad of ['20261201', '202612011800', '999999999', '17987328000', 20261201, '4102444801'])
			expect(feishuTaskTime(bad), String(bad)).toBeUndefined();
		expect(feishuTaskTime('1798732800123')).toEqual({ timestamp: '1798732800123', is_all_day: false });
		expect(feishuTaskRfc3339('2026-12-01T18:00:00+08:00')).toBe('2026-12-01T10:00:00Z');
		// A date covers its whole UTC day: from its first second as a lower bound, to its last as an upper bound.
		expect(feishuTaskRfc3339('2026-12-01')).toBe('2026-12-01T00:00:00Z');
		expect(feishuTaskRfc3339('2026-12-01', 'end')).toBe('2026-12-01T23:59:59Z');
		expect(feishuTaskRfc3339('2026-12-01T18:00:00+08:00', 'end')).toBe('2026-12-01T10:00:00Z');
		expect(feishuTaskRfc3339(1796083200, 'end')).toBe('2026-12-01T00:00:00Z');
	});

	it('takes a GUID or an applink with guid=, never a display number', () => {
		expect(feishuTaskGuid(` https://applink.feishu.cn/client/todo/detail?guid=${G} `, 'Task GUID')).toBe(G);
		expect(() => feishuTaskGuid('t123', 'Task GUID')).toThrow('not a display number');
		expect(() => feishuTaskGuid('https://example.com/x', 'Task GUID')).toThrow('no guid parameter');
		expect(feishuReminderMinutes({ before: '2h' })).toBe(120);
		expect(feishuReminderMinutes({ before: '15' })).toBe(15);
		expect(() => feishuReminderMinutes({ before: '1w' })).toThrow('--before');
	});
});

describe('Feishu task commands', () => {
	it('creates a task with times, members and a tasklist as either identity', async () => {
		for (const [identity, auth] of [
			['user', USER],
			['tenant', TENANT],
		] as const) {
			const { seen, result } = await runCommand(
				'task',
				'create',
				[],
				{
					...yes,
					summary: 'Ship',
					description: 'notes',
					due: '2026-12-01',
					start: '1798732800',
					assignee: ['ou_a'],
					follower: ['cli_app'],
					tasklist: `https://applink.feishu.cn/client/todo/tasklist?guid=${L}`,
					milestone: true,
					'idempotency-key': 'k-1',
				},
				routes,
				{ identity },
			);
			expect(seen.map((entry) => [request(entry), entry.auth])).toEqual([
				[
					{
						method: 'POST',
						path: 'task/v2/tasks',
						query: open,
						body: {
							summary: 'Ship',
							description: 'notes',
							due: { timestamp: '1796083200000', is_all_day: true },
							start: { timestamp: '1798732800000', is_all_day: false },
							members: [
								{ id: 'ou_a', role: 'assignee', type: 'user' },
								{ id: 'cli_app', role: 'follower', type: 'app' },
							],
							tasklists: [{ tasklist_guid: L }],
							is_milestone: true,
							client_token: 'k-1',
						},
					},
					auth,
				],
			]);
			expect(command('task', 'create').table!(result).rows[0]?.slice(0, 2)).toEqual([G, 'S']);
		}
	});

	it('refuses invalid input before reading the description or credentials', async () => {
		const reject = async (name: string, args: string[], options: Record<string, unknown>, message: string) => {
			const ctx = cliContext(args, options as never);
			await expect(Promise.resolve().then(() => command('task', name).prepare(ctx))).rejects.toThrow(message);
			expect(ctx.readText).not.toHaveBeenCalled();
		};
		await reject(
			'create',
			[],
			{ ...yes, summary: 'x', due: '2026-12-01 18:00', description: '@d.md' },
			'--due must be',
		);
		await reject('create', [], { summary: 'x', description: '@d.md' }, 'requires --yes');
		await reject('create', [], { ...yes, description: '@d.md' }, '--summary is required');
		await reject('update', [G], { ...yes, due: '1', clear: ['due'], description: '@d.md' }, 'cannot be combined');
		await reject('delete', [G], yes, 'requires --confirm-high-risk');
	});

	it('updates named fields and clears others', async () => {
		const update = await runCommand('task', 'update', [G], { ...yes, summary: 'New', clear: ['due'] }, routes);
		expect(update.seen.map(request)).toEqual([
			{
				method: 'PATCH',
				path: `task/v2/tasks/${G}`,
				query: open,
				body: { task: { summary: 'New' }, update_fields: ['summary', 'due'] },
			},
		]);
		const remove = await runCommand('task', 'delete', [G], highRisk, routes);
		expect(remove.seen.map(request)).toEqual([
			{ method: 'DELETE', path: `task/v2/tasks/${G}`, query: {}, body: undefined },
		]);
	});

	it('completes or reopens after reading the task, as one caller, only when its state changes', async () => {
		const state = (completedAt: string) => ({
			...routes,
			[`GET task/v2/tasks/${G}`]: () => ({ task: { guid: G, completed_at: completedAt } }),
		});
		for (const [identity, auth] of [
			['user', USER],
			['tenant', TENANT],
		] as const) {
			const complete = await runCommand('task', 'complete', [G], yes, state('0'), { identity });
			expect(complete.seen.map((entry) => [entry.method, entry.auth])).toEqual([
				['GET', auth],
				['PATCH', auth],
			]);
			const body = complete.seen[1]!.body as { task: { completed_at: string }; update_fields: string[] };
			expect(body.update_fields).toEqual(['completed_at']);
			expect(Number(body.task.completed_at)).toBeGreaterThan(1.7e12);
			expect(Number(body.task.completed_at) % 1000).toBe(0);
			expect(complete.result).toMatchObject({ task: { guid: G }, changed: true });
		}
		// Already completed: the completion time is kept and nothing is written.
		const kept = await runCommand('task', 'complete', [G], yes, state('1795812958000'));
		expect(kept.seen.map((entry) => entry.method)).toEqual(['GET']);
		expect(kept.result).toEqual({
			task: { guid: G, completed_at: '1795812958000' },
			changed: false,
			note: 'The task is already completed; nothing was changed',
		});
		const reopen = await runCommand('task', 'reopen', [G], yes, state('1795812958000'));
		expect(reopen.seen.map(request).at(-1)).toEqual({
			method: 'PATCH',
			path: `task/v2/tasks/${G}`,
			query: open,
			body: { task: { completed_at: '0' }, update_fields: ['completed_at'] },
		});
		const open_ = await runCommand('task', 'reopen', [G], yes, state('0'));
		expect(open_.seen.map((entry) => entry.method)).toEqual(['GET']);
		expect(open_.result).toMatchObject({ changed: false, note: 'The task is already open; nothing was changed' });
		expect(command('task', 'complete').table!(kept.result).rows[0]?.[0]).toBe(G);
	});

	it('previews complete as the read it makes and the write it may skip, without a request', async () => {
		const { seen, result } = await runCommand('task', 'complete', [G], { 'dry-run': true }, routes);
		expect(seen).toEqual([]);
		expect(result).toEqual({
			dryRun: true,
			reads: [{ method: 'GET', path: '/open-apis/task/v2/tasks/{task_guid}' }],
			note: 'The task is read first; the update is skipped when it is already completed',
			requests: [
				{
					method: 'PATCH',
					path: '/open-apis/task/v2/tasks/{task_guid}',
					query: { user_id_type: '<redacted>' },
					body: { task: '<redacted>', update_fields: '<redacted>' },
				},
			],
		});
		await expect(Promise.resolve().then(() => command('task', 'reopen').prepare(cliContext([G], {})))).rejects.toThrow(
			'requires --yes',
		);
	});

	it('previews a create locally without values or a request', async () => {
		const { seen, result } = await runCommand(
			'task',
			'create',
			[],
			{ 'dry-run': true, summary: 'secret title', assignee: ['ou_secret'] },
			routes,
		);
		expect(seen).toEqual([]);
		expect(JSON.stringify(result)).not.toMatch(/secret/u);
		expect(result).toMatchObject({ dryRun: true, requests: [{ method: 'POST', path: '/open-apis/task/v2/tasks' }] });
	});

	it('lists my tasks and related tasks with pages; related, search and tasklist search are user only', async () => {
		const mine = await runCommand('task', 'list', [], { completed: 'false', 'page-all': true }, routes, {
			identity: 'tenant',
		});
		expect(mine.seen.map((entry) => entry.query)).toEqual([
			{ type: 'my_tasks', completed: 'false', ...open },
			{ type: 'my_tasks', completed: 'false', page_token: 'p2', ...open },
		]);
		expect(mine.result).toMatchObject({ items: [{ guid: 'g1' }, { guid: 'g2' }], pages: 2, hasMore: false });
		const related = await runCommand('task', 'related', [], { 'page-size': '100' }, routes, { identity: 'user' });
		expect(related.seen.map((entry) => [entry.path, entry.query, entry.auth])).toEqual([
			['task/v2/task_v2/list_related_task', { page_size: '100', ...open }, USER],
		]);
		expect(command('task', 'related').moreResults!(related.result)).toContain('--page-token p2');
		for (const [group, name, args] of [
			['task', 'related', []],
			['task', 'search', ['x']],
			['tasklist', 'search', ['x']],
		] as const) {
			const ctx = cliContext([...args], {}, { identity: 'tenant' });
			await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(
				`Requested Feishu identity is not supported by ${group} ${name}`,
			);
		}
	});

	it('searches tasks with filters and RFC 3339 due bounds', async () => {
		const { seen } = await runCommand(
			'task',
			'search',
			[' release '],
			{
				assignee: ['ou_a'],
				completed: 'true',
				'due-from': '2026-12-01',
				'due-to': '2026-12-02T00:00:00+08:00',
				'page-size': '30',
			},
			routes,
			{ identity: 'user' },
		);
		expect(seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'task/v2/tasks/search',
				query: { page_size: '30' },
				body: {
					query: 'release',
					filter: {
						assignee_ids: ['ou_a'],
						is_completed: true,
						due_time: { start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-01T16:00:00Z' },
					},
				},
			},
		]);
		// A date-only upper bound includes that whole UTC day.
		const day = await runCommand('task', 'search', [], { 'due-from': '2026-12-01', 'due-to': '2026-12-01' }, routes, {
			identity: 'user',
		});
		expect((day.seen[0]!.body as { filter: unknown }).filter).toEqual({
			due_time: { start_time: '2026-12-01T00:00:00Z', end_time: '2026-12-01T23:59:59Z' },
		});
		await expect(
			Promise.resolve().then(() => command('task', 'search').prepare(cliContext([], {}, { identity: 'user' }))),
		).rejects.toThrow('Provide a query or at least one filter');
	});

	it('adds and removes members, comments, reminders and the ancestor', async () => {
		const add = await runCommand('task member', 'add', [G], { ...yes, follower: ['ou_me'] }, routes);
		expect(add.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: `task/v2/tasks/${G}/add_members`,
				query: open,
				body: { members: [{ id: 'ou_me', role: 'follower', type: 'user' }] },
			},
		]);
		await expect(
			Promise.resolve().then(() =>
				command('task member', 'remove').prepare(cliContext([G], { ...yes, follower: 'x' })),
			),
		).rejects.toThrow('requires --confirm-high-risk');
		const remove = await runCommand('task member', 'remove', [G], { ...highRisk, assignee: ['ou_a'] }, routes);
		expect(remove.seen[0]!.body).toEqual({ members: [{ id: 'ou_a', role: 'assignee', type: 'user' }] });
		const comment = await runCommand('task comment', 'create', [G], { ...yes, content: 'hi', 'reply-to': '7' }, routes);
		expect(comment.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'task/v2/comments',
				query: open,
				body: { content: 'hi', resource_type: 'task', resource_id: G, reply_to_comment_id: '7' },
			},
		]);
		const comments = await runCommand('task comment', 'list', [G], { direction: 'desc' }, routes);
		expect(comments.seen[0]!.query).toEqual({ resource_type: 'task', resource_id: G, direction: 'desc', ...open });
		const reminder = await runCommand('task reminder', 'add', [G], { ...yes, before: '1d' }, routes);
		expect(reminder.seen[0]!.body).toEqual({ reminders: [{ relative_fire_minute: 1440 }] });
		const unremind = await runCommand('task reminder', 'remove', [G], { ...yes, reminder: ['r1'] }, routes);
		expect(unremind.seen[0]!.body).toEqual({ reminder_ids: ['r1'] });
		const independent = await runCommand('task', 'set-ancestor', [G], yes, routes);
		expect(independent.seen[0]!.body).toEqual({});
	});
});

describe('Feishu tasklist commands', () => {
	it('creates, reads, fills and deletes a tasklist', async () => {
		const create = await runCommand(
			'tasklist',
			'create',
			[],
			{ ...yes, name: 'Q4', editor: ['ou_a'], viewer: ['ou_b'] },
			routes,
		);
		expect(create.seen.map(request)).toEqual([
			{
				method: 'POST',
				path: 'task/v2/tasklists',
				query: open,
				body: {
					name: 'Q4',
					members: [
						{ id: 'ou_a', role: 'editor', type: 'user' },
						{ id: 'ou_b', role: 'viewer', type: 'user' },
					],
				},
			},
		]);
		const add = await runCommand('tasklist', 'add-task', [L, G], yes, routes);
		expect(add.seen.map(request)).toEqual([
			{ method: 'POST', path: `task/v2/tasks/${G}/add_tasklist`, query: open, body: { tasklist_guid: L } },
		]);
		const remove = await runCommand('tasklist', 'remove-task', [L, G], yes, routes);
		expect(remove.seen[0]).toMatchObject({ path: `task/v2/tasks/${G}/remove_tasklist`, body: { tasklist_guid: L } });
		const tasks = await runCommand('tasklist', 'tasks', [L], { completed: 'true', 'page-all': true }, routes);
		expect(tasks.result).toMatchObject({ items: [{ guid: 'g1' }, { guid: 'g2' }], pages: 2 });
		const members = await runCommand('tasklist member', 'remove', [L], { ...highRisk, viewer: ['ou_b'] }, routes);
		expect(members.seen[0]!.body).toEqual({ members: [{ id: 'ou_b', role: 'viewer', type: 'user' }] });
		const removed = await runCommand('tasklist', 'delete', [L], highRisk, routes);
		expect(removed.seen.map(request)).toEqual([
			{ method: 'DELETE', path: `task/v2/tasklists/${L}`, query: {}, body: undefined },
		]);
		const search = await runCommand(
			'tasklist',
			'search',
			[],
			{ creator: ['ou_a'], 'created-to': '2026-12-01' },
			routes,
			{
				identity: 'user',
			},
		);
		expect(search.seen[0]!.body).toEqual({
			query: '',
			filter: { user_id: ['ou_a'], create_time: { end_time: '2026-12-01T23:59:59Z' } },
		});
	});
});
