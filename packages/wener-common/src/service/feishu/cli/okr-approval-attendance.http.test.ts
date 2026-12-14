import { describe, expect, it } from 'vitest';
import { cliContext, command, runCommand, type Seen, TENANT, USER } from './routes.fixture';

const CYCLE = '7342342398472398471';
const OBJ = '7342342398472398473';
const KR = '7342342398472398474';
const ALIGN = '7342342398472398475';
const IND = '7342342398472398476';
const PROG = '7342342398472398477';
const COMMENT = '7342342398472398478';
const DEF_CODE = '7C468A54-8745-2245-9675-08B7C63E7A85';
const INST_CODE = '81D31358-93AF-92D6-7425-01A5D67C4E71';
const TASK_ID = '123456';

const yes = { yes: true };
const highRisk = { yes: true, 'confirm-high-risk': true };
const req = ({ method, path, query, body }: Seen) => ({ method, path, query, body });

const page =
	(key: string, idKey = 'id') =>
	(seen: Seen) =>
		seen.query.page_token
			? { [key]: [{ [idKey]: '2' }], has_more: false, page_token: '' }
			: { [key]: [{ [idKey]: '1' }], has_more: true, page_token: 'p2' };

const routes = {
	'GET okr/v2/categories': page('items'),
	'GET okr/v2/cycles': page('items'),
	[`GET okr/v2/cycles/${CYCLE}/objectives`]: page('items'),
	[`POST okr/v2/cycles/${CYCLE}/objectives`]: () => ({ objective_id: OBJ }),
	[`GET okr/v2/objectives/${OBJ}`]: () => ({ objective: { id: OBJ, cycle_id: CYCLE } }),
	[`PATCH okr/v2/objectives/${OBJ}`]: () => ({ objective: { id: OBJ, score: 0.8 } }),
	[`DELETE okr/v2/objectives/${OBJ}`]: () => ({ objective_id: OBJ }),
	[`PUT okr/v2/cycles/${CYCLE}/objectives_position`]: () => ({ items: [{ id: OBJ }] }),
	[`PUT okr/v2/cycles/${CYCLE}/objectives_weight`]: () => ({ items: [{ id: OBJ, weight: 0.5 }] }),
	[`GET okr/v2/objectives/${OBJ}/key_results`]: page('items'),
	[`POST okr/v2/objectives/${OBJ}/key_results`]: () => ({ key_result_id: KR }),
	[`GET okr/v2/key_results/${KR}`]: () => ({ key_result: { id: KR, objective_id: OBJ } }),
	[`PATCH okr/v2/key_results/${KR}`]: () => ({ key_result: { id: KR, score: 0.9 } }),
	[`DELETE okr/v2/key_results/${KR}`]: () => ({ key_result_id: KR }),
	[`PUT okr/v2/objectives/${OBJ}/key_results_position`]: () => ({ items: [{ id: KR }] }),
	[`PUT okr/v2/objectives/${OBJ}/key_results_weight`]: () => ({ items: [{ id: KR, weight: 1 }] }),
	[`GET okr/v2/objectives/${OBJ}/alignments`]: page('items'),
	[`GET okr/v2/alignments/${ALIGN}`]: () => ({ alignment: { id: ALIGN } }),
	[`POST okr/v2/objectives/${OBJ}/alignments`]: () => ({ alignment_id: ALIGN }),
	[`DELETE okr/v2/alignments/${ALIGN}`]: () => ({ alignment_id: ALIGN }),
	[`GET okr/v2/objectives/${OBJ}/indicators`]: () => ({ indicator: { id: IND } }),
	[`GET okr/v2/key_results/${KR}/indicators`]: () => ({ indicator: { id: IND } }),
	[`PATCH okr/v2/indicators/${IND}`]: () => ({ indicator: { id: IND, current_value: 75 } }),
	[`GET okr/v2/objectives/${OBJ}/progresses`]: page('items'),
	[`GET okr/v2/key_results/${KR}/progresses`]: page('items'),
	[`GET okr/v1/progress_records/${PROG}`]: () => ({ progress_id: PROG }),
	'POST okr/v1/progress_records': () => ({ progress_id: PROG }),
	[`PUT okr/v1/progress_records/${PROG}`]: () => ({ progress_id: PROG }),
	[`DELETE okr/v1/progress_records/${PROG}`]: () => ({}),
	'GET okr/v2/comments': page('items'),
	[`GET okr/v2/comments/${COMMENT}`]: () => ({ comment: { id: COMMENT } }),
	'POST okr/v2/comments': () => ({ comment_id: COMMENT }),
	[`PATCH okr/v2/comments/${COMMENT}`]: () => ({ comment: { id: COMMENT } }),
	[`POST okr/v2/comments/${COMMENT}/solve`]: () => ({ affected_comments: [{ id: COMMENT }] }),
	[`POST okr/v2/comments/${COMMENT}/reopen`]: () => ({ affected_comments: [{ id: COMMENT }] }),
	[`DELETE okr/v2/comments/${COMMENT}`]: () => ({}),
	'POST approval/v4/approvals/search_launchable': () => ({
		approvals: [{ approval_code: DEF_CODE, approval_name: 'Leave' }],
		has_more: false,
	}),
	[`GET approval/v4/approvals/${DEF_CODE}/detail`]: () => ({ approval_name: 'Leave', form: '[]', node_list: [] }),
	'GET approval/v4/instances/detail': () => ({ instance_code: INST_CODE, status: 'PENDING' }),
	'GET approval/v4/instances/initiated': page('instances', 'instance_code'),
	'POST approval/v4/instances/initiate': () => ({ instance_code: INST_CODE }),
	'POST approval/v4/instances/recall': () => ({}),
	'POST approval/v4/instances/add_cc': () => ({}),
	'GET approval/v4/tasks': page('tasks', 'id'),
	'POST approval/v4/tasks/pass': () => ({}),
	'POST approval/v4/tasks/refuse': () => ({}),
	'POST approval/v4/tasks/forward': () => ({}),
	'POST approval/v4/instances/remind': () => ({}),
	'POST approval/v4/tasks/add_sign': () => ({}),
	'POST approval/v4/tasks/rollback': () => ({}),
	'POST attendance/v1/user_tasks/query': () => ({
		user_task_results: [{ result_id: 'r1', user_id: 'emp_1', day: 20261128 }],
	}),
};

describe('Feishu OKR, Approval and Attendance commands', () => {
	it('enforces write and high-risk gates before reading @file inputs', async () => {
		const reject = async (
			group: string,
			name: string,
			args: string[],
			options: Record<string, unknown>,
			msg: string,
		) => {
			const ctx = cliContext(args, options as never);
			await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(msg);
			expect(ctx.readText).not.toHaveBeenCalled();
		};
		await reject('okr objective', 'create', [CYCLE], { content: '@body.txt' }, 'requires --yes');
		await reject('okr alignment', 'delete', [ALIGN], yes, 'requires --confirm-high-risk');
		await reject('okr objective', 'delete', [OBJ], yes, 'requires --confirm-high-risk');
		await reject('okr progress', 'delete', [PROG], yes, 'requires --confirm-high-risk');
		await reject('okr comment', 'delete', [COMMENT], yes, 'requires --confirm-high-risk');
		await reject(
			'approval instance',
			'create',
			[],
			{ ...yes, 'approval-code': DEF_CODE, form: '@f.json' },
			'requires --confirm-high-risk',
		);
		await reject(
			'approval task',
			'approve',
			[INST_CODE, TASK_ID],
			{ ...yes, form: '@f.json' },
			'requires --confirm-high-risk',
		);
		await reject(
			'attendance task',
			'query',
			[],
			{ 'employee-type': 'employee_id', user: ['e1'], from: '20261101', to: '20261128' },
			'requires --yes',
		);
	});

	it('refuses --as bot for user-only approval and okr comment write operations', async () => {
		await expect(
			runCommand('approval definition', 'get', [DEF_CODE], {}, routes, { identity: 'tenant' }),
		).rejects.toThrow('identity is not supported');
		await expect(
			runCommand('approval task', 'list', [], { topic: '1' }, routes, { identity: 'tenant' }),
		).rejects.toThrow('identity is not supported');
		await expect(
			runCommand(
				'okr comment',
				'create',
				[],
				{ ...yes, 'target-type': 'cycle', 'target-id': CYCLE, content: 'hi' },
				routes,
				{ identity: 'tenant' },
			),
		).rejects.toThrow('identity is not supported');
	});

	it('sends expected OKR requests, converts plain content, numbers, and deletes with high-risk confirmation', async () => {
		const createObj = await runCommand(
			'okr objective',
			'create',
			[CYCLE],
			{ ...yes, content: 'Ship v2', weight: '0.5', score: '0.2' },
			routes,
			{ identity: 'user' },
		);
		expect(createObj.seen.map((s) => [req(s), s.auth])).toEqual([
			[
				{
					method: 'POST',
					path: `okr/v2/cycles/${CYCLE}/objectives`,
					query: { user_id_type: 'open_id' },
					body: {
						content: {
							blocks: [
								{
									type: 'paragraph',
									paragraph: { elements: [{ type: 'text_run', text_run: { content: 'Ship v2' } }] },
								},
							],
						},
						weight: 0.5,
						score: 0.2,
					},
				},
				USER,
			],
		]);

		const delAlign = await runCommand('okr alignment', 'delete', [ALIGN], highRisk, routes, { identity: 'tenant' });
		expect(delAlign.seen.map((s) => [req(s), s.auth])).toEqual([
			[{ method: 'DELETE', path: `okr/v2/alignments/${ALIGN}`, query: {}, body: undefined }, TENANT],
		]);

		const progress = await runCommand(
			'okr progress',
			'create',
			[],
			{ ...yes, 'target-type': 'objective', 'target-id': OBJ, content: 'Halfway', percent: '50', status: 'normal' },
			routes,
			{ identity: 'user' },
		);
		expect(progress.seen[0]?.body).toMatchObject({
			target_id: OBJ,
			target_type: 2,
			progress_rate: { percent: 50, status: 0 },
		});

		const comment = await runCommand(
			'okr comment',
			'create',
			[],
			{ ...yes, 'target-type': 'cycle', 'target-id': CYCLE, content: 'Good' },
			routes,
			{ identity: 'user' },
		);
		expect(comment.seen[0]?.body).toMatchObject({
			target: { target_type: 'cycle', target_id: CYCLE },
		});
	});

	it('paginates with --page-all and signals exit 3 on incomplete pages', async () => {
		const partial = await runCommand(
			'okr period',
			'list',
			[],
			{ user: 'ou_1', 'page-all': true, 'page-limit': '1' },
			routes,
			{ identity: 'user' },
		);
		expect(partial.result).toMatchObject({ hasMore: true, pageToken: 'p2', pages: 1 });
		expect(command('okr period', 'list').moreResults!(partial.result)).toContain('--page-token p2');

		const full = await runCommand('approval task', 'list', [], { topic: '1', 'page-all': true }, routes, {
			identity: 'user',
		});
		expect(full.result).toMatchObject({ hasMore: false, pages: 2, tasks: [{ id: '1' }, { id: '2' }] });
		expect(command('approval task', 'list').moreResults!(full.result)).toBeUndefined();
	});

	it('runs approval and attendance requests with expected shapes and integer conversions', async () => {
		const addSign = await runCommand(
			'approval task',
			'add-sign',
			[INST_CODE, TASK_ID],
			{ ...highRisk, user: ['ou_1'], type: '2', method: '1', comment: 'please review' },
			routes,
			{ identity: 'user' },
		);
		expect(addSign.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: 'approval/v4/tasks/add_sign',
				query: {},
				body: {
					instance_code: INST_CODE,
					task_id: TASK_ID,
					add_sign_user_ids: ['ou_1'],
					add_sign_type: 2,
					approval_method: 1,
					comment: 'please review',
				},
			},
		]);

		const att = await runCommand(
			'attendance task',
			'query',
			[],
			{
				...yes,
				'employee-type': 'employee_id',
				user: ['emp_1'],
				from: '20261101',
				to: '20261128',
				'need-overtime': true,
			},
			routes,
			{ identity: 'tenant' },
		);
		expect(att.seen.map(req)).toEqual([
			{
				method: 'POST',
				path: 'attendance/v1/user_tasks/query',
				query: { employee_type: 'employee_id' },
				body: {
					user_ids: ['emp_1'],
					check_date_from: 20261101,
					check_date_to: 20261128,
					need_overtime_result: true,
				},
			},
		]);
	});
});
