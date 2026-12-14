import { describe, expect, test, vi } from 'vitest';
import { createServiceCliCommand } from '../../cli/createServiceCliCommand';
import type { ServiceCliOptions } from '../../cli/ServiceCliDefinition';
import { LinearServiceProvider } from '../LinearServiceProvider';
import type { LinearServiceClient } from '../client';
import { LinearMethodInputs, LinearMethodOutputs, LinearServiceContract, LinearTools } from '../LinearServiceContract';
import { LinearOperations } from '../operations';
import { LinearCliDefinition } from './commands';
import {
	createLinearClientFixture,
	createLinearCliFixture,
	linearToolNames,
	linearOperation as operation,
} from './helper.fixture';

describe('Linear declarative CLI', () => {
	test('contract and provider operations share all eleven input and output schemas', () => {
		expect(Object.keys(LinearServiceContract)).toEqual(linearToolNames);
		expect(Object.keys(LinearServiceProvider.operations ?? {})).toEqual(linearToolNames);
		for (const key of linearToolNames) {
			expect(LinearOperations[key].input.safeParse({})).toEqual(LinearMethodInputs[key].safeParse({}));
			expect(LinearOperations[key].tool).toEqual(LinearTools[key]);
			expect(LinearServiceContract[key]['~orpc'].inputSchema).toBe(LinearMethodInputs[key]);
			expect(LinearServiceContract[key]['~orpc'].outputSchema).toBe(LinearMethodOutputs[key]);
		}
	});
	test('retains all operations including read-ext and api/schema and marks static mutations', () => {
		expect(
			LinearCliDefinition.commands.map((item) => `${'group' in item ? `${item.group} ` : ''}${item.name}`),
		).toEqual([
			'whoami',
			'team list',
			'state list',
			'user list',
			'project list',
			'issue list',
			'issue get',
			'issue create',
			'issue update',
			'issue archive',
			'issue unarchive',
			'issue delete',
			'issue add-label',
			'issue remove-label',
			'comment list',
			'comment create',
			'comment update',
			'comment resolve',
			'comment unresolve',
			'comment delete',
			'issue link',
			'attachment update',
			'attachment delete',
			'issue relation add',
			'issue relation delete',
			'document list',
			'document search',
			'document get',
			'document create',
			'document update',
			'document delete',
			'initiative list',
			'initiative get',
			'initiative create',
			'initiative update',
			'initiative archive',
			'initiative unarchive',
			'initiative delete',
			'initiative add-project',
			'initiative remove-project',
			'initiative-update list',
			'initiative-update create',
			'release list',
			'release get',
			'release create',
			'release update',
			'release archive',
			'release-pipeline list',
			'release-pipeline get',
			'org get',
			'rate-limit',
			'project create',
			'project update',
			'project archive',
			'project unarchive',
			'project delete',
			'project search',
			'project status list',
			'project label list',
			'project-update list',
			'project-update get',
			'project-update create',
			'project-update update',
			'project-update archive',
			'milestone list',
			'milestone get',
			'milestone create',
			'milestone update',
			'milestone delete',
			'cycle list',
			'cycle get',
			'cycle create',
			'cycle update',
			'cycle archive',
			'label get',
			'label create',
			'label update',
			'label delete',
			'issue attach',
			'issue batch-update',
			'issue batch-archive',
			'notification list',
			'notification unread-count',
			'notification mark-read',
			'notification archive',
			'template list',
			'template get',
			'view list',
			'webhook list',
			'webhook create',
			'webhook update',
			'webhook delete',
			'issue history',
			'issue branch',
			'agent-session list',
			'agent-session get',
			'team create',
			'team update',
			'team delete',
			'state create',
			'state update',
			'state archive',
			'issue search',
			'issue mine',
			'team get',
			'team members',
			'user get',
			'project get',
			'label list',
			'issue relation list',
			'attachment list',
			'issue children',
			'api',
			'schema',
		]);
		expect(LinearCliDefinition.commands[0]?.aliases).toEqual(['status']);
		expect(
			LinearCliDefinition.commands
				.filter((item) => 'mutating' in item && item.mutating)
				.map((item) => `${'group' in item ? `${item.group} ` : ''}${item.name}`),
		).toEqual([
			'issue create',
			'issue update',
			'issue archive',
			'issue unarchive',
			'issue delete',
			'issue add-label',
			'issue remove-label',
			'comment create',
			'comment update',
			'comment resolve',
			'comment unresolve',
			'comment delete',
			'issue link',
			'attachment update',
			'attachment delete',
			'issue relation add',
			'issue relation delete',
			'document create',
			'document update',
			'document delete',
			'initiative create',
			'initiative update',
			'initiative archive',
			'initiative unarchive',
			'initiative delete',
			'initiative add-project',
			'initiative remove-project',
			'initiative-update create',
			'release create',
			'release update',
			'release archive',
			'project create',
			'project update',
			'project archive',
			'project unarchive',
			'project delete',
			'project-update create',
			'project-update update',
			'project-update archive',
			'milestone create',
			'milestone update',
			'milestone delete',
			'cycle create',
			'cycle update',
			'cycle archive',
			'label create',
			'label update',
			'label delete',
			'issue attach',
			'issue batch-update',
			'issue batch-archive',
			'notification mark-read',
			'notification archive',
			'webhook create',
			'webhook update',
			'webhook delete',
			'team create',
			'team update',
			'team delete',
			'state create',
			'state update',
			'state archive',
		]);
	});

	test('all operations prepare typed DTOs and propagate cancellation', async () => {
		const client = createLinearClientFixture();
		const signal = new AbortController().signal;
		const teamUuid = '11111111-1111-4111-8111-111111111111';
		const issueUuid = '22222222-2222-4222-8222-222222222222';
		const labelUuidA = '33333333-3333-4333-8333-333333333331';
		const labelUuidB = '33333333-3333-4333-8333-333333333332';
		const parentUuid = '44444444-4444-4444-8444-444444444444';
		const cycleUuid = '55555555-5555-4555-8555-555555555555';
		const milestoneUuid = '66666666-6666-4666-8666-666666666666';
		const cases: Array<[string, keyof typeof client, string[], ServiceCliOptions, object]> = [
			['whoami', 'whoami', [], {}, {}],
			[
				'team list',
				'listTeam',
				[],
				{ limit: '7', after: 'cursor', 'include-archived': true },
				{ first: 7, after: 'cursor', includeArchived: true },
			],
			['state list', 'listIssueState', [], { team: 't' }, { teamId: 't', first: 50 }],
			['user list', 'listUser', [], { query: 'User' }, { query: 'User', first: 50 }],
			['project list', 'listProject', [], { team: 't', query: 'Project' }, { teamId: 't', query: 'Project' }],
			[
				'issue list',
				'listIssue',
				[],
				{ team: 't', assignee: 'u', project: 'p', state: 's', query: 'Issue', 'updated-after': '2026-10-01T00:00:00Z' },
				{
					teamId: 't',
					assigneeId: 'u',
					projectId: 'p',
					stateId: 's',
					query: 'Issue',
					updatedAfter: '2026-10-01T00:00:00Z',
				},
			],
			['issue get', 'getIssue', ['LIN-1'], {}, { id: 'LIN-1' }],
			[
				'issue create',
				'createIssue',
				['Title'],
				{
					team: teamUuid,
					yes: true,
					description: '  Text  ',
					label: [labelUuidA, labelUuidB],
					priority: '2',
					estimate: '3',
					parent: parentUuid,
					cycle: cycleUuid,
					milestone: milestoneUuid,
					'due-date': '2026-10-07',
				},
				{
					teamId: teamUuid,
					title: 'Title',
					description: 'Text',
					labelIds: [labelUuidA, labelUuidB],
					priority: 2,
					estimate: 3,
					parentId: parentUuid,
					cycleId: cycleUuid,
					projectMilestoneId: milestoneUuid,
					dueDate: '2026-10-07',
				},
			],
			[
				'issue update',
				'updateIssue',
				[issueUuid],
				{
					yes: true,
					'clear-assignee': true,
					'clear-project': true,
					'clear-due-date': true,
					'clear-parent': true,
					'clear-cycle': true,
					'clear-milestone': true,
					'clear-estimate': true,
				},
				{
					id: issueUuid,
					assigneeId: null,
					projectId: null,
					dueDate: null,
					parentId: null,
					cycleId: null,
					projectMilestoneId: null,
					estimate: null,
				},
			],
			[
				'issue archive',
				'archiveIssue',
				['LIN-1'],
				{ yes: true, 'confirm-high-risk': true, trash: true },
				{ id: 'LIN-1', trash: true },
			],
			['issue unarchive', 'unarchiveIssue', ['LIN-1'], { yes: true, 'confirm-high-risk': true }, { id: 'LIN-1' }],
			[
				'issue delete',
				'deleteIssue',
				['LIN-1'],
				{ yes: true, 'confirm-high-risk': true, 'permanently-delete': true },
				{ id: 'LIN-1', permanentlyDelete: true },
			],
			['issue add-label', 'addIssueLabel', ['LIN-1', labelUuidA], { yes: true }, { id: 'LIN-1', labelId: labelUuidA }],
			[
				'issue remove-label',
				'removeIssueLabel',
				['LIN-1', labelUuidA],
				{ yes: true },
				{ id: 'LIN-1', labelId: labelUuidA },
			],
			['comment list', 'listComment', ['LIN-1'], { after: 'cursor' }, { issueId: 'LIN-1', first: 50, after: 'cursor' }],
			[
				'comment create',
				'createComment',
				['LIN-1', '  Comment  '],
				{ yes: true, 'parent-id': 'comment-parent' },
				{ issueId: 'LIN-1', body: 'Comment', parentId: 'comment-parent' },
			],
			[
				'comment update',
				'updateComment',
				['comment-1', '  Edited  '],
				{ yes: true },
				{ id: 'comment-1', body: 'Edited' },
			],
			[
				'comment resolve',
				'resolveComment',
				['comment-1'],
				{ yes: true, 'resolving-comment-id': 'comment-2' },
				{ id: 'comment-1', resolvingCommentId: 'comment-2' },
			],
			['comment unresolve', 'unresolveComment', ['comment-1'], { yes: true }, { id: 'comment-1' }],
			['comment delete', 'deleteComment', ['comment-1'], { yes: true, 'confirm-high-risk': true }, { id: 'comment-1' }],
			[
				'issue link',
				'createAttachment',
				['LIN-1', 'https://github.com/org/repo/pull/42'],
				{ yes: true, title: 'PR #42', subtitle: 'Ready' },
				{ issueId: 'LIN-1', url: 'https://github.com/org/repo/pull/42', title: 'PR #42', subtitle: 'Ready' },
			],
			[
				'attachment update',
				'updateAttachment',
				['att-1'],
				{ yes: true, title: 'Updated PR', subtitle: 'Merged' },
				{ id: 'att-1', title: 'Updated PR', subtitle: 'Merged' },
			],
			['attachment delete', 'deleteAttachment', ['att-1'], { yes: true, 'confirm-high-risk': true }, { id: 'att-1' }],
			[
				'issue relation add',
				'createIssueRelation',
				['LIN-1', 'blocks', 'LIN-2'],
				{ yes: true },
				{ issueId: 'LIN-1', type: 'blocks', relatedIssueId: 'LIN-2' },
			],
			[
				'issue relation delete',
				'deleteIssueRelation',
				['rel-1'],
				{ yes: true, 'confirm-high-risk': true },
				{ id: 'rel-1' },
			],
		];
		for (const [name, method, args, options, expected] of cases) {
			const run = await operation(name).prepare({ args, options, readText: async (value) => value });
			await run(client, { signal });
			expect(client[method]).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(expected), { signal });
		}
	});

	test('confirmation, conflicts, malformed fields and empty updates fail before reading files', async () => {
		const readText = vi.fn(async () => 'text');
		for (const name of ['issue create', 'issue update', 'comment create']) {
			await expect(
				operation(name).prepare({ args: ['LIN-1', '@unread'], options: { description: '@unread' }, readText }),
			).rejects.toThrow('requires --yes');
		}
		for (const name of ['assignee', 'project', 'due-date']) {
			await expect(
				operation('issue update').prepare({
					args: ['LIN-1'],
					options: { yes: true, description: '@unread', [`clear-${name}`]: true, [name]: 'value' },
					readText,
				}),
			).rejects.toThrow(`--clear-${name} cannot be combined with --${name}`);
		}
		await expect(
			operation('issue update').prepare({ args: ['LIN-1'], options: { yes: true }, readText }),
		).rejects.toThrow('requires at least one change');
		await expect(
			operation('issue create').prepare({
				args: ['Title'],
				options: { team: 't', yes: true, priority: '5', description: '@unread' },
				readText,
			}),
		).rejects.toThrow('--priority');
		expect(readText).not.toHaveBeenCalled();
	});

	test('host receives bounded text requests and UTF-8 byte overflow is rejected', async () => {
		const readText = vi.fn(async () => '  File content\n');
		const run = await operation('comment create').prepare({
			args: ['LIN-1', '@body.md'],
			options: { yes: true },
			readText,
		});
		expect(readText).toHaveBeenCalledExactlyOnceWith('@body.md', { maxBytes: 100_000, label: 'Linear comment' });
		const client = createLinearClientFixture();
		await run(client, {});
		expect(client.createComment).toHaveBeenCalledWith(
			{ issueId: 'LIN-1', body: 'File content' },
			{ signal: undefined },
		);
		await expect(
			operation('comment create').prepare({
				args: ['LIN-1', '@body.md'],
				options: { yes: true },
				readText: async () => '界'.repeat(33_334),
			}),
		).rejects.toThrow('100000 bytes');
	});

	test('issue list reads JSON or @file filters only after validating basic options', async () => {
		const readText = vi.fn(async (value: string) =>
			value === '@filter.json' ? '{"or":[{"state":{"type":{"eq":"started"}}}]}' : value,
		);
		const inline = await operation('issue list').prepare({
			args: [],
			options: { limit: '7', filter: '{"priority":{"gt":0}}' },
			readText,
		});
		expect(readText).toHaveBeenCalledExactlyOnceWith('{"priority":{"gt":0}}', {
			maxBytes: 100_000,
			label: 'Linear issue filter',
		});
		const client = createLinearClientFixture();
		await inline(client, {});
		expect(client.listIssue).toHaveBeenCalledWith(
			expect.objectContaining({ first: 7, filter: { priority: { gt: 0 } } }),
			{ signal: undefined },
		);
		const file = await operation('issue list').prepare({ args: [], options: { filter: '@filter.json' }, readText });
		expect(readText).toHaveBeenLastCalledWith('@filter.json', { maxBytes: 100_000, label: 'Linear issue filter' });
		await file(client, {});
		expect(client.listIssue).toHaveBeenLastCalledWith(
			expect.objectContaining({ first: 50, filter: { or: [{ state: { type: { eq: 'started' } } }] } }),
			{ signal: undefined },
		);
		const invalidLimitRead = vi.fn(async () => '[]');
		await expect(
			operation('issue list').prepare({
				args: [],
				options: { limit: '101', filter: '@filter.json' },
				readText: invalidLimitRead,
			}),
		).rejects.toThrow('--limit');
		expect(invalidLimitRead).not.toHaveBeenCalled();
		for (const filter of ['[]', 'null', 'true', '1', '"text"']) {
			await expect(
				operation('issue list').prepare({ args: [], options: { filter }, readText: async (value) => value }),
			).rejects.toThrow('must be a JSON object');
		}
		await expect(
			operation('issue list').prepare({ args: [], options: { filter: '{invalid' }, readText: async (value) => value }),
		).rejects.toThrow('must contain valid JSON');
		await expect(
			operation('issue list').prepare({
				args: [],
				options: { filter: '@filter.json' },
				readText: async () => '界'.repeat(33_334),
			}),
		).rejects.toThrow('100000 bytes');
		expect(client.listIssue).toHaveBeenCalledTimes(2);
	});

	test('shared command mounting uses the same mutation input and file limits', async () => {
		const client = createLinearClientFixture();
		const readText = vi.fn(async () => 'Embedded file');
		const root = createServiceCliCommand<LinearServiceClient, undefined>(LinearCliDefinition, {
			readText,
			async run(op, _options, _context, prepare) {
				expect(op.mutating).toBe(true);
				await (await prepare())(client, {});
			},
		});
		const leaf = root.commands
			?.find((item) => item.name === 'comment')
			?.commands?.find((item) => item.name === 'create');
		await leaf?.run?.({ args: ['LIN-1', '@body.md'], options: { yes: true }, help: '' }, undefined);
		expect(readText).toHaveBeenCalledExactlyOnceWith('@body.md', undefined, {
			maxBytes: 100_000,
			label: 'Linear comment',
		});
		expect(client.createComment).toHaveBeenCalledWith(
			{ issueId: 'LIN-1', body: 'Embedded file' },
			{ signal: undefined },
		);
	});

	test('declarative parser preserves aliases, root options, repeated labels and clear flags', async () => {
		const { cli, client, context, emit } = createLinearCliFixture();
		const issueUuid = '22222222-2222-4222-8222-222222222222';
		const labelUuidA = '33333333-3333-4333-8333-333333333331';
		const labelUuidB = '33333333-3333-4333-8333-333333333332';
		await cli.execute(
			[
				'linear',
				'--context',
				'example',
				'issue',
				'update',
				issueUuid,
				'--label',
				labelUuidA,
				'--label',
				labelUuidB,
				'--clear-assignee',
				'--yes',
			],
			context,
		);
		expect(client.updateIssue).toHaveBeenCalledWith(
			expect.objectContaining({ id: issueUuid, labelIds: [labelUuidA, labelUuidB], assigneeId: null }),
			{ signal: context.signal },
		);
		expect(emit.mock.calls[0]?.[1].context).toBe('example');
		expect(emit.mock.calls[0]?.[2]).toMatchObject({ group: 'issue', name: 'update', table: expect.any(Function) });
		await cli.execute(['linear', 'team', 'ls', '--after', 'cursor', '--include-archived'], context);
		expect(client.listTeam).toHaveBeenCalledWith(
			{ first: 50, after: 'cursor', includeArchived: true },
			{ signal: context.signal },
		);
	});

	test.each(['team', 'state', 'user', 'project', 'issue', 'comment'])(
		'%s ls parses pagination with the same defaults',
		async (group) => {
			const { cli, client, context } = createLinearCliFixture();
			const args = ['linear', group, 'ls', '--limit', '1', '--after', 'next'];
			if (group === 'state') args.push('--team', 't');
			if (group === 'comment') args.push('LIN-1');
			await cli.execute(args, context);
			const method = {
				team: 'listTeam',
				state: 'listIssueState',
				user: 'listUser',
				project: 'listProject',
				issue: 'listIssue',
				comment: 'listComment',
			}[group] as keyof typeof client;
			expect(client[method]).toHaveBeenCalledWith(expect.objectContaining({ first: 1, after: 'next' }), {
				signal: context.signal,
			});
		},
	);

	test('all update fields, single labels and description-only updates reach the service', async () => {
		const { cli, client, context, readText } = createLinearCliFixture({ files: { 'body.md': '  Description\n' } });
		const issueUuid = '22222222-2222-4222-8222-222222222222';
		const stateUuid = '33333333-3333-4333-8333-333333333330';
		const userUuid = '44444444-4444-4444-8444-444444444440';
		const projectUuid = '55555555-5555-4555-8555-555555555550';
		const labelUuid = '66666666-6666-4666-8666-666666666660';
		await cli.execute(
			[
				'linear',
				'issue',
				'update',
				issueUuid,
				'--title',
				'  Revised  ',
				'--description',
				'@body.md',
				'--state',
				stateUuid,
				'--assignee',
				userUuid,
				'--project',
				projectUuid,
				'--priority',
				'0',
				'--due-date',
				'2026-10-07',
				'--label',
				labelUuid,
				'--yes',
			],
			context,
		);
		expect(client.updateIssue).toHaveBeenLastCalledWith(
			expect.objectContaining({
				id: issueUuid,
				title: 'Revised',
				description: 'Description',
				stateId: stateUuid,
				assigneeId: userUuid,
				projectId: projectUuid,
				priority: 0,
				dueDate: '2026-10-07',
				labelIds: [labelUuid],
			}),
			{ signal: context.signal },
		);
		expect(readText).toHaveBeenCalledWith('@body.md', context, {
			maxBytes: 100_000,
			label: 'Linear issue description',
		});
		await cli.execute(
			['linear', 'issue', 'update', issueUuid, '--description', '  Only description  ', '--yes'],
			context,
		);
		expect(client.updateIssue).toHaveBeenLastCalledWith(
			{ id: issueUuid, description: 'Only description' },
			{ signal: context.signal },
		);
	});

	test('help, describe, discovery and malformed input never create a client or read a file', async () => {
		const { cli, context, createClient, readText, root } = createLinearCliFixture();
		expect(cli.describe()[0]?.commands).toHaveLength(26);
		for (const args of [
			['linear', '--help'],
			['linear', 'issue', 'create', '--help'],
			['linear', '--list-services'],
		])
			await cli.execute(args, context);
		expect(root).toHaveBeenCalledTimes(1);
		for (const args of [
			['linear', 'comment', 'create', 'LIN-1'],
			['linear', 'issue', 'create', 'Title', '--team', 't', '--description', '@unread'],
			['linear', 'issue', 'get', 'LIN-1', 'extra'],
			['linear', 'issue', 'list', '--filter', '@unread', '--updated-after', 'invalid'],
			['linear', 'issue', 'list', '--list-services'],
			['linear', 'state', 'list', '--include-archived'],
			['linear', 'comment', 'list', 'LIN-1', '--include-archived'],
		])
			await expect(cli.execute(args, context)).rejects.toThrow();
		expect(createClient).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
	});

	test('the host can enforce read-only admission before prepare or @file input', async () => {
		const { cli, context, createClient, readText } = createLinearCliFixture({ readOnly: true });
		for (const args of [
			['linear', 'comment', 'create', 'LIN-1', '@unread', '--yes'],
			['linear', 'issue', 'create', 'Title', '--team', 't', '--description', '@unread', '--yes'],
			['linear', 'issue', 'update', 'LIN-1', '--description', '@unread', '--yes'],
		])
			await expect(cli.execute(args, context)).rejects.toThrow('read-only');
		expect(createClient).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
	});

	test('virtual @file input rejects bad UTF-8, whitespace and excessive bytes before client creation', async () => {
		for (const [content, message] of [
			[new Uint8Array([0xc3, 0x28]), 'valid UTF-8'],
			[' \n ', 'must not be empty'],
			['界'.repeat(33_334), '100000 bytes'],
		] as const) {
			const { cli, context, createClient } = createLinearCliFixture({ files: { 'body.md': content } });
			await expect(cli.execute(['linear', 'comment', 'create', 'LIN-1', '@body.md', '--yes'], context)).rejects.toThrow(
				message,
			);
			expect(createClient).not.toHaveBeenCalled();
		}
	});

	test('exact byte boundaries are accepted through the declarative builder', async () => {
		for (const content of ['a'.repeat(100_000), `${'界'.repeat(33_333)}a`]) {
			const { cli, context, client } = createLinearCliFixture({ files: { 'body.md': content } });
			await cli.execute(['linear', 'comment', 'create', 'LIN-1', '@body.md', '--yes'], context);
			expect(client.createComment).toHaveBeenCalledWith(
				{ issueId: 'LIN-1', body: content },
				{ signal: context.signal },
			);
		}
	});
});
