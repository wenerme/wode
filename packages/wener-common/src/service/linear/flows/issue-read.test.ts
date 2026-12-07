import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { Cli, type CliContext } from '../../../cli/Cli';
import { createServiceCliCommand } from '../../cli/createServiceCliCommand';
import { SERVICE_CLI_EXIT_MORE_RESULTS } from '../../cli/ServiceCliDefinition';
import { LinearServiceErrorCodes } from '@wener/client/linear';
import { LinearCliDefinition } from '../cli/commands';
import { createLinearClientFixture, createLinearCliFixture } from '../cli/helper.fixture';
import { linearCliOutputKind, linearCliOutputRows, linearCliTable } from '../cli/output';
import { linearIssueDetailMoreResults, linearIssueRelationsMoreResults } from '../cli/read-ext';
import { comment, connection, issue, pageInfo, viewer } from '../linear.fixture';
import { createLinearService } from '../server';
import {
	getLinearIssueDetail,
	isLinearTeamKeyCandidate,
	listLinearStatesReadOnly,
	resolveLinearTeamIdReadOnly,
} from './issue-read';

function jsonResponse(payload: unknown): Response {
	return new Response(JSON.stringify(payload), {
		status: 200,
		headers: { 'content-type': 'application/json' },
	});
}

function richIssue() {
	return {
		...issue(),
		parent: { id: 'parent-1', identifier: 'DEMO-0', title: 'Parent epic', extraParentFlag: true },
		cycle: {
			id: 'cycle-1',
			number: 12,
			name: 'Sprint 12',
			startsAt: '2026-11-01T00:00:00Z',
			endsAt: '2026-11-14T00:00:00Z',
		},
		projectMilestone: { id: 'ms-1', name: 'M1 Launch', targetDate: '2026-12-01' },
		futureUpstreamField: 'preserved',
	};
}

describe('Linear P0-c read extensions: end-to-end GraphQL fixtures on readOnly service', () => {
	test('readOnly service allows all extended read operations and preserves unknown upstream fields', async () => {
		const seen: Array<{ query: string; variables: Record<string, unknown> }> = [];
		const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
			const req = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
			seen.push(req);
			if (req.query.includes('LinearSearchIssues')) {
				return jsonResponse({
					data: {
						searchIssues: {
							nodes: [{ ...richIssue(), searchScore: 0.98 }],
							pageInfo: { hasNextPage: true, endCursor: 'search-c1' },
							totalCount: 42,
							extraSearchMeta: 'ok',
						},
					},
				});
			}
			if (req.query.includes('LinearMyIssues')) {
				return jsonResponse({
					data: {
						issues: {
							nodes: [richIssue()],
							pageInfo,
						},
					},
				});
			}
			if (req.query.includes('LinearTeam(')) {
				return jsonResponse({
					data: {
						team: { id: 'team-1', key: 'ENG', name: 'Engineering', description: 'Core', timezone: 'UTC' },
					},
				});
			}
			if (req.query.includes('LinearTeamMembers')) {
				return jsonResponse({
					data: {
						team: {
							members: {
								nodes: [{ ...viewer, roleTitle: 'Staff' }],
								pageInfo,
							},
						},
					},
				});
			}
			if (req.query.includes('LinearUser(')) {
				return jsonResponse({
					data: {
						user: { ...viewer, timezone: 'Asia/Shanghai' },
					},
				});
			}
			if (req.query.includes('LinearProject(')) {
				return jsonResponse({
					data: {
						project: {
							id: 'proj-1',
							name: 'Alpha',
							description: 'Roadmap',
							status: { id: 'ps-1', name: 'Started', type: 'started', color: '#0f0' },
							priority: 1,
							health: 'onTrack',
							startDate: '2026-01-01',
							targetDate: '2026-12-31',
							createdAt: '2026-01-01T00:00:00Z',
							updatedAt: '2026-02-01T00:00:00Z',
							url: 'https://linear.app/demo/project/alpha',
							teams: { nodes: [{ id: 'team-1', key: 'ENG', name: 'Engineering', description: null }] },
							extraLead: 'alice',
						},
					},
				});
			}
			if (req.query.includes('LinearLabels')) {
				return jsonResponse({
					data: {
						issueLabels: {
							nodes: [
								{
									id: 'lbl-1',
									name: 'bug',
									description: 'Defect',
									color: '#f00',
									isGroup: false,
									team: { id: 'team-1', key: 'ENG', name: 'Engineering' },
									extraLabel: 1,
								},
							],
							pageInfo,
						},
					},
				});
			}
			if (req.query.includes('LinearWorkflowStates')) {
				return jsonResponse({
					data: {
						workflowStates: {
							nodes: [
								{
									id: 'st-1',
									name: 'In Progress',
									type: 'started',
									color: '#ff0',
									position: 1,
									team: { id: 'team-1', key: 'ENG', name: 'Engineering' },
									extraState: true,
								},
							],
							pageInfo,
						},
					},
				});
			}
			if (req.query.includes('LinearIssueRelations')) {
				return jsonResponse({
					data: {
						issue: {
							id: 'issue-1',
							identifier: 'DEMO-1',
							relations: {
								nodes: [
									{
										id: 'rel-1',
										type: 'blocks',
										createdAt: '2026-01-01T00:00:00Z',
										updatedAt: '2026-01-01T00:00:00Z',
										issue: { id: 'issue-1', identifier: 'DEMO-1', title: 'Issue' },
										relatedIssue: { id: 'issue-2', identifier: 'DEMO-2', title: 'Downstream' },
										extraRel: 'out',
									},
								],
								pageInfo,
							},
							inverseRelations: {
								nodes: [
									{
										id: 'rel-2',
										type: 'related',
										createdAt: '2026-01-02T00:00:00Z',
										updatedAt: '2026-01-02T00:00:00Z',
										issue: { id: 'issue-0', identifier: 'DEMO-0', title: 'Upstream' },
										relatedIssue: { id: 'issue-1', identifier: 'DEMO-1', title: 'Issue' },
									},
								],
								pageInfo,
							},
						},
					},
				});
			}
			if (req.query.includes('LinearIssueAttachments')) {
				return jsonResponse({
					data: {
						issue: {
							attachments: {
								nodes: [
									{
										id: 'att-1',
										title: 'PR #42',
										subtitle: 'Merged',
										url: 'https://github.com/org/repo/pull/42',
										sourceType: 'github',
										createdAt: '2026-01-01T00:00:00Z',
										updatedAt: '2026-01-02T00:00:00Z',
										creator: viewer,
										metadata: { prNumber: 42 },
									},
								],
								pageInfo,
							},
						},
					},
				});
			}
			if (req.query.includes('LinearIssueChildren')) {
				return jsonResponse({
					data: {
						issue: {
							children: {
								nodes: [{ ...richIssue(), id: 'child-1', identifier: 'DEMO-99', title: 'Subtask' }],
								pageInfo,
							},
						},
					},
				});
			}
			if (req.query.includes('LinearIssues(')) {
				return jsonResponse({ data: { issues: { nodes: [richIssue()], pageInfo } } });
			}
			if (req.query.includes('LinearIssue(')) {
				return jsonResponse({ data: { issue: richIssue() } });
			}
			if (req.query.includes('LinearComments')) {
				return jsonResponse({ data: { issue: { comments: { nodes: [comment], pageInfo } } } });
			}
			throw new Error(`Unexpected GraphQL query: ${req.query}`);
		});

		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });
		try {
			expect(service.readOnly).toBe(true);

			const search = await service.searchIssues({
				term: 'oauth timeout',
				teamId: 'team-1',
				includeComments: true,
				filter: { priority: { lte: 2 } },
				first: 10,
			});
			expect(search).toMatchObject({
				totalCount: 42,
				extraSearchMeta: 'ok',
				pageInfo: { hasNextPage: true, endCursor: 'search-c1' },
			});
			expect(search.nodes[0]).toMatchObject({
				identifier: 'DEMO-1',
				searchScore: 0.98,
				futureUpstreamField: 'preserved',
				parent: { identifier: 'DEMO-0', extraParentFlag: true },
				cycle: { number: 12 },
				projectMilestone: { name: 'M1 Launch' },
			});
			expect(seen[0]?.variables).toEqual({
				term: 'oauth timeout',
				first: 10,
				after: undefined,
				includeArchived: false,
				includeComments: true,
				teamId: 'team-1',
				filter: { priority: { lte: 2 } },
			});

			await service.listMyIssues({ teamId: 'team-1', priority: 1, labelId: 'lbl-1', cycleId: 'cycle-1' });
			expect(seen.at(-1)?.variables.filter).toEqual({
				assignee: { isMe: { eq: true } },
				team: { id: { eq: 'team-1' } },
				state: { type: { nin: ['completed', 'canceled'] } },
				labels: { some: { id: { eq: 'lbl-1' } } },
				cycle: { id: { eq: 'cycle-1' } },
				priority: { eq: 1 },
			});

			await service.listMyIssues({ includeCompleted: true });
			expect(seen.at(-1)?.variables.filter).toEqual({
				assignee: { isMe: { eq: true } },
			});

			const team = await service.getTeam({ id: 'team-1' });
			expect(team).toMatchObject({ key: 'ENG', timezone: 'UTC' });

			const members = await service.listTeamMembers({ teamId: 'team-1', query: 'Example' });
			expect(members.nodes[0]).toMatchObject({ id: 'user-id', roleTitle: 'Staff' });
			expect(seen.at(-1)?.variables.filter).toEqual({
				or: [{ name: { containsIgnoreCase: 'Example' } }, { email: { containsIgnoreCase: 'Example' } }],
			});

			const user = await service.getUser({ id: 'user-id' });
			expect(user).toMatchObject({ id: 'user-id', timezone: 'Asia/Shanghai' });

			const project = await service.getProject({ id: 'proj-1' });
			expect(project).toMatchObject({ id: 'proj-1', extraLead: 'alice' });

			const labels = await service.listLabels({ teamId: 'team-1', query: 'bug' });
			expect(labels.nodes[0]).toMatchObject({ name: 'bug', extraLabel: 1 });
			expect(seen.at(-1)?.variables.filter).toEqual({
				team: { id: { eq: 'team-1' } },
				name: { containsIgnoreCase: 'bug' },
			});

			const states = await service.listWorkflowStates({ teamKey: 'ENG' });
			expect(states.nodes[0]).toMatchObject({ name: 'In Progress', extraState: true });
			expect(seen.at(-1)?.variables.filter).toEqual({
				team: { key: { eqIgnoreCase: 'ENG' } },
			});

			const rels = await service.listIssueRelations({ issueId: 'DEMO-1' });
			expect(rels.relations.nodes[0]).toMatchObject({ type: 'blocks', extraRel: 'out' });
			expect(rels.inverseRelations.nodes[0]).toMatchObject({ type: 'related' });

			const atts = await service.listIssueAttachments({ issueId: 'DEMO-1' });
			expect(atts.nodes[0]).toMatchObject({ title: 'PR #42', metadata: { prNumber: 42 } });

			const children = await service.listIssueChildren({ issueId: 'DEMO-1' });
			expect(children.nodes[0]).toMatchObject({ identifier: 'DEMO-99' });

			// Extended issue list filters (labelId, cycleId, priority).
			await service.listIssue({ projectId: 'proj-1', labelId: 'lbl-1', cycleId: 'cycle-1', priority: 2 });
			expect(seen.at(-1)?.variables.filter).toEqual({
				project: { id: { eq: 'proj-1' } },
				labels: { some: { id: { eq: 'lbl-1' } } },
				cycle: { id: { eq: 'cycle-1' } },
				priority: { eq: 2 },
			});

			// Expanded issue detail over the read-only service.
			const expanded = await getLinearIssueDetail(service, {
				id: 'DEMO-1',
				withComments: true,
				withRelations: true,
				withAttachments: true,
				withChildren: true,
			});
			expect(expanded.identifier).toBe('DEMO-1');
			expect(expanded.comments?.nodes).toHaveLength(1);
			expect(expanded.relations?.nodes).toHaveLength(1);
			expect(expanded.inverseRelations?.nodes).toHaveLength(1);
			expect(expanded.attachments?.nodes).toHaveLength(1);
			expect(expanded.children?.nodes).toHaveLength(1);
		} finally {
			await service.close();
		}
	});
});

describe('Linear P0-c read flows: detail expansion, team key resolution, and browser boundary', () => {
	test('getLinearIssueDetail performs a single call when no with* flag is enabled', async () => {
		const client = createLinearClientFixture();
		client.getIssue.mockResolvedValue(richIssue() as never);
		const result = await getLinearIssueDetail(client, { id: 'DEMO-1' });
		expect(result.identifier).toBe('DEMO-1');
		expect(client.getIssue).toHaveBeenCalledTimes(1);
		expect(client.listComment).not.toHaveBeenCalled();
		expect(client.listIssueRelations).not.toHaveBeenCalled();
		expect(client.listIssueAttachments).not.toHaveBeenCalled();
		expect(client.listIssueChildren).not.toHaveBeenCalled();
	});

	test('resolveLinearTeamIdReadOnly skips lookup for UUID/lowercase IDs and resolves uppercase keys', async () => {
		expect(isLinearTeamKeyCandidate('ENG')).toBe(true);
		expect(isLinearTeamKeyCandidate('OPS_2')).toBe(true);
		expect(isLinearTeamKeyCandidate('t')).toBe(false);
		expect(isLinearTeamKeyCandidate('team-id')).toBe(false);
		expect(isLinearTeamKeyCandidate('550e8400-e29b-41d4-a716-446655440000')).toBe(false);

		const client = createLinearClientFixture();
		client.listTeam.mockResolvedValue({
			nodes: [
				{ id: 'uuid-eng', key: 'ENG', name: 'Engineering', description: null },
				{ id: 'uuid-ops', key: 'OPS', name: 'Operations', description: null },
			],
			pageInfo,
		} as never);

		expect(await resolveLinearTeamIdReadOnly(client, '550e8400-e29b-41d4-a716-446655440000')).toBe(
			'550e8400-e29b-41d4-a716-446655440000',
		);
		expect(client.listTeam).not.toHaveBeenCalled();

		expect(await resolveLinearTeamIdReadOnly(client, 'ENG')).toBe('uuid-eng');
		expect(client.listTeam).toHaveBeenCalledTimes(1);

		// Unknown key fails loudly with NotFound instead of silently forwarding the key as a UUID.
		await expect(resolveLinearTeamIdReadOnly(client, 'NOPE')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.NotFound,
		});

		// Ambiguous case-insensitive matches fail loudly with ValidationFailed.
		const ambiguousClient = createLinearClientFixture();
		ambiguousClient.listTeam.mockResolvedValue({
			nodes: [
				{ id: 'uuid-1', key: 'ENG', name: 'Eng 1', description: null },
				{ id: 'uuid-2', key: 'eng', name: 'Eng 2', description: null },
			],
			pageInfo,
		} as never);
		await expect(resolveLinearTeamIdReadOnly(ambiguousClient, 'ENG')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
		});

		// Truncated team list refuses to silently miss or return an unresolved key.
		const truncatedClient = createLinearClientFixture();
		let pageNum = 0;
		truncatedClient.listTeam.mockImplementation(async () => {
			pageNum += 1;
			return {
				nodes: [{ id: `uuid-${pageNum}`, key: `T${pageNum}`, name: `Team ${pageNum}`, description: null }],
				pageInfo: { hasNextPage: true, endCursor: `cur-${pageNum}` },
			} as never;
		});
		await expect(resolveLinearTeamIdReadOnly(truncatedClient, 'ENG')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
	});

	test('listLinearStatesReadOnly queries global workflowStates when team is omitted and resolves keys when provided', async () => {
		const client = createLinearClientFixture();
		client.listWorkflowStates.mockResolvedValue({ nodes: [], pageInfo } as never);
		client.listTeam.mockResolvedValue({
			nodes: [{ id: 'uuid-eng', key: 'ENG', name: 'Engineering', description: null }],
			pageInfo,
		} as never);
		client.listIssueState.mockResolvedValue({ nodes: [], pageInfo } as never);

		await listLinearStatesReadOnly(client, { first: 20 });
		expect(client.listWorkflowStates).toHaveBeenCalledWith({ first: 20, after: undefined, includeArchived: false }, {});

		await listLinearStatesReadOnly(client, { team: 'ENG', first: 10 });
		expect(client.listIssueState).toHaveBeenCalledWith({ teamId: 'uuid-eng', first: 10, after: undefined }, {});
	});

	test('flows/issue-read.ts remains strictly browser-safe with zero node: or cli/ imports', () => {
		const source = readFileSync(fileURLToPath(new URL('./issue-read.ts', import.meta.url)), 'utf8');
		expect(source).not.toMatch(/from\s+['"]node:/u);
		expect(source).not.toMatch(/from\s+['"]\.\.\/cli\b/u);
	});
});

describe('Linear P0-c CLI read commands, pagination exit 3, and output formatting', () => {
	test('routes all new read commands on a read-only service without prompting', async () => {
		const { cli, client, context, emit } = createLinearCliFixture({ readOnly: true });
		client.listTeam.mockResolvedValue({
			nodes: [{ id: 'uuid-eng', key: 'ENG', name: 'Engineering', description: null }],
			pageInfo,
		} as never);
		client.getIssue.mockResolvedValue(richIssue() as never);
		client.listComment.mockResolvedValue({ nodes: [comment], pageInfo } as never);
		client.listIssueRelations.mockResolvedValue({
			id: 'issue-id',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo },
			inverseRelations: { nodes: [], pageInfo },
		} as never);
		client.listIssueAttachments.mockResolvedValue({ nodes: [], pageInfo } as never);
		client.listIssueChildren.mockResolvedValue({ nodes: [], pageInfo } as never);

		await cli.execute(
			['linear', 'issue', 'search', 'oauth timeout', '--team', 't1', '--include-comments', '--limit', '15'],
			context,
		);
		expect(client.searchIssues).toHaveBeenCalledWith(
			expect.objectContaining({ term: 'oauth timeout', teamId: 't1', includeComments: true, first: 15 }),
			{ signal: context.signal },
		);

		await cli.execute(['linear', 'issue', 'mine', '--all-states', '--priority', '1', '--label', 'lbl-1'], context);
		expect(client.listMyIssues).toHaveBeenCalledWith(
			expect.objectContaining({ includeCompleted: true, priority: 1, labelId: 'lbl-1' }),
			{ signal: context.signal },
		);

		await cli.execute(['linear', 'team', 'get', 'ENG'], context);
		expect(client.getTeam).toHaveBeenCalledWith({ id: 'ENG' }, { signal: context.signal });

		await cli.execute(['linear', 'team', 'members', 'ENG', '--query', 'ada'], context);
		expect(client.listTeamMembers).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'ENG', query: 'ada' }), {
			signal: context.signal,
		});

		await cli.execute(['linear', 'user', 'get', 'u-1'], context);
		expect(client.getUser).toHaveBeenCalledWith({ id: 'u-1' }, { signal: context.signal });

		await cli.execute(['linear', 'project', 'view', 'p-1'], context);
		expect(client.getProject).toHaveBeenCalledWith({ id: 'p-1' }, { signal: context.signal });

		await cli.execute(['linear', 'label', 'ls', '--team', 't-1', '--query', 'bug'], context);
		expect(client.listLabels).toHaveBeenCalledWith(expect.objectContaining({ teamId: 't-1', query: 'bug' }), {
			signal: context.signal,
		});

		await cli.execute(['linear', 'issue', 'relation', 'ls', 'DEMO-1', '--limit', '25'], context);
		expect(client.listIssueRelations).toHaveBeenCalledWith(expect.objectContaining({ issueId: 'DEMO-1', first: 25 }), {
			signal: context.signal,
		});

		await cli.execute(['linear', 'attachment', 'ls', 'DEMO-1'], context);
		expect(client.listIssueAttachments).toHaveBeenCalledWith(
			expect.objectContaining({ issueId: 'DEMO-1', first: 50 }),
			{ signal: context.signal },
		);

		await cli.execute(['linear', 'issue', 'children', 'DEMO-1'], context);
		expect(client.listIssueChildren).toHaveBeenCalledWith(expect.objectContaining({ issueId: 'DEMO-1', first: 50 }), {
			signal: context.signal,
		});

		// state list without --team lists global workflow states; with uppercase key resolves via listTeam.
		await cli.execute(['linear', 'state', 'list', '--limit', '20'], context);
		expect(client.listWorkflowStates).toHaveBeenCalledWith(
			expect.objectContaining({ first: 20, includeArchived: false }),
			{ signal: context.signal },
		);

		await cli.execute(['linear', 'state', 'list', '--team', 'ENG'], context);
		expect(client.listIssueState).toHaveBeenCalledWith(expect.objectContaining({ teamId: 'uuid-eng', first: 50 }), {
			signal: context.signal,
		});

		// issue list extended flags & conflict guard.
		await cli.execute(
			[
				'linear',
				'issue',
				'list',
				'--project',
				'p-1',
				'--label',
				'l-1',
				'--cycle',
				'c-1',
				'--priority',
				'2',
				'--search',
				'auth',
			],
			context,
		);
		expect(client.listIssue).toHaveBeenCalledWith(
			expect.objectContaining({ projectId: 'p-1', labelId: 'l-1', cycleId: 'c-1', priority: 2, query: 'auth' }),
			{ signal: context.signal },
		);
		await expect(cli.execute(['linear', 'issue', 'list', '--query', 'a', '--search', 'b'], context)).rejects.toThrow(
			'--search cannot be combined with --query',
		);

		// issue get --with-* expands relations, comments, attachments, and children in parallel.
		emit.mockClear();
		await cli.execute(
			[
				'linear',
				'issue',
				'view',
				'DEMO-1',
				'--with-comments',
				'--with-relations',
				'--with-attachments',
				'--with-children',
			],
			context,
		);
		expect(emit.mock.calls[0]?.[0]).toMatchObject({
			identifier: 'DEMO-1',
			comments: { nodes: [comment] },
			relations: { nodes: [] },
			inverseRelations: { nodes: [] },
			attachments: { nodes: [] },
			children: { nodes: [] },
		});
	});

	test('issue search supports --page-all merging and triggers exit code 3 when truncated', async () => {
		const notice = vi.fn();
		const cli = new Cli('test');
		const client = createLinearClientFixture();
		client.searchIssues
			.mockResolvedValueOnce({
				nodes: [{ ...richIssue(), identifier: 'DEMO-1' }],
				pageInfo: { hasNextPage: true, endCursor: 'cur-1' },
			} as never)
			.mockResolvedValueOnce({
				nodes: [{ ...richIssue(), identifier: 'DEMO-2' }],
				pageInfo: { hasNextPage: true, endCursor: 'cur-2' },
			} as never);

		const emitted: unknown[] = [];
		cli.add(
			createServiceCliCommand(LinearCliDefinition, {
				readText: async (v) => v,
				notice,
				async run(_op, _opts, ctx: CliContext, prepare) {
					const invoke = await prepare({ readOnly: true });
					emitted.push(await invoke(client, { signal: ctx.signal }));
				},
			}),
		);

		const ctx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const result = await cli.execute(['linear', 'issue', 'search', 'timeout', '--page-all', '--page-limit', '2'], ctx);
		expect(result?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenCalledWith(expect.stringContaining('--after cur-2 --page-all'), ctx);
		expect(client.searchIssues).toHaveBeenCalledTimes(2);
		expect(emitted[0]).toMatchObject({
			nodes: [{ identifier: 'DEMO-1' }, { identifier: 'DEMO-2' }],
			pages: 2,
			hasMore: true,
			endCursor: 'cur-2',
		});
	});

	test('output projections format labels, attachments, and outgoing/inverse relations cleanly', () => {
		expect(linearCliOutputKind('issue search')).toBe('issues');
		expect(linearCliOutputKind('issue mine')).toBe('issues');
		expect(linearCliOutputKind('issue relation list')).toBe('relations');
		expect(linearCliOutputKind('attachment list')).toBe('attachments');
		expect(linearCliOutputKind('label list')).toBe('labels');

		const labelRows = linearCliOutputRows('labels', {
			nodes: [{ id: 'l1', name: 'bug', color: '#f00', isGroup: false, team: { id: 't1', key: 'ENG', name: 'Eng' } }],
		});
		expect(labelRows[0]).toMatchObject({ name: 'bug', team: 'ENG' });

		const attRows = linearCliOutputRows('attachments', {
			nodes: [{ id: 'a1', title: 'PR', url: 'https://example.test', creator: { name: 'Ada', displayName: 'Ada L.' } }],
		});
		expect(attRows[0]).toMatchObject({ title: 'PR', creator: 'Ada L.' });

		const relTable = linearCliTable('relations')({
			id: 'i1',
			identifier: 'DEMO-1',
			relations: {
				nodes: [{ id: 'r1', type: 'blocks', issue: { identifier: 'DEMO-1' }, relatedIssue: { identifier: 'DEMO-2' } }],
				pageInfo: { hasNextPage: true, endCursor: 'rel-next' },
			},
			inverseRelations: {
				nodes: [{ id: 'r2', type: 'related', issue: { identifier: 'DEMO-0' }, relatedIssue: { identifier: 'DEMO-1' } }],
				pageInfo: { hasNextPage: false, endCursor: null },
			},
		});
		expect(relTable.rows).toEqual([
			['outgoing', 'blocks', 'DEMO-1', 'DEMO-2', 'r1'],
			['inverse', 'related', 'DEMO-0', 'DEMO-1', 'r2'],
		]);
		expect(relTable.footer).toBe('2 item(s), next rel-next');
	});

	test('issue relation list exits with code 3 when either relations or inverseRelations hasNextPage', async () => {
		expect(
			linearIssueRelationsMoreResults({
				relations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
				inverseRelations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
			}),
		).toBeUndefined();

		const notice = vi.fn();
		const cli = new Cli('test');
		const client = createLinearClientFixture();
		cli.add(
			createServiceCliCommand(LinearCliDefinition, {
				readText: async (v) => v,
				notice,
				async run(_op, _opts, ctx: CliContext, prepare) {
					const invoke = await prepare({ readOnly: true });
					await invoke(client, { signal: ctx.signal });
				},
			}),
		);

		// Case 1: outgoing relations truncated.
		client.listIssueRelations.mockResolvedValueOnce({
			id: 'i1',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'rel-c1' } },
			inverseRelations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
		} as never);
		const ctx1: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const res1 = await cli.execute(['linear', 'issue', 'relation', 'list', 'DEMO-1'], ctx1);
		expect(res1?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('relations'), ctx1);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('--after rel-c1'), ctx1);

		// Case 2: inverseRelations truncated (with unsafe cursor sanitized).
		client.listIssueRelations.mockResolvedValueOnce({
			id: 'i1',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
			inverseRelations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'bad\u001b[31mcur' } },
		} as never);
		const ctx2: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const res2 = await cli.execute(['linear', 'issue', 'relation', 'list', 'DEMO-1'], ctx2);
		expect(res2?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('inverseRelations'), ctx2);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('--after <endCursor from --json>'), ctx2);

		// Case 3: both truncated simultaneously.
		client.listIssueRelations.mockResolvedValueOnce({
			id: 'i1',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'rel-c1' } },
			inverseRelations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'inv-c1' } },
		} as never);
		const ctx3: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const res3 = await cli.execute(['linear', 'issue', 'relation', 'list', 'DEMO-1'], ctx3);
		expect(res3?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('relations: --after rel-c1'), ctx3);
		expect(notice).toHaveBeenLastCalledWith(expect.stringContaining('inverseRelations: --after inv-c1'), ctx3);

		// Case 4: neither truncated -> exit 0.
		notice.mockClear();
		client.listIssueRelations.mockResolvedValueOnce({
			id: 'i1',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
			inverseRelations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
		} as never);
		const ctx4: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const res4 = await cli.execute(['linear', 'issue', 'relation', 'list', 'DEMO-1'], ctx4);
		expect(res4?.exitCode ?? 0).toBe(0);
		expect(notice).not.toHaveBeenCalled();
	});

	test('issue get --with-* exits with code 3 and lists follow-up commands when any sub-resource is truncated', async () => {
		expect(linearIssueDetailMoreResults(richIssue())).toBeUndefined();

		const notice = vi.fn();
		const cli = new Cli('test');
		const client = createLinearClientFixture();
		client.getIssue.mockResolvedValue(richIssue() as never);
		client.listComment.mockResolvedValue({
			nodes: [comment],
			pageInfo: { hasNextPage: true, endCursor: 'cmt-1' },
		} as never);
		client.listIssueRelations.mockResolvedValue({
			id: 'issue-id',
			identifier: 'DEMO-1',
			relations: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
			inverseRelations: { nodes: [], pageInfo: { hasNextPage: true, endCursor: 'inv-1' } },
		} as never);
		client.listIssueAttachments.mockResolvedValue({
			nodes: [],
			pageInfo: { hasNextPage: true, endCursor: 'att-1' },
		} as never);
		client.listIssueChildren.mockResolvedValue({
			nodes: [],
			pageInfo: { hasNextPage: true, endCursor: 'ch-1' },
		} as never);

		cli.add(
			createServiceCliCommand(LinearCliDefinition, {
				readText: async (v) => v,
				notice,
				async run(_op, _opts, ctx: CliContext, prepare) {
					const invoke = await prepare({ readOnly: true });
					await invoke(client, { signal: ctx.signal });
				},
			}),
		);

		const ctx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const result = await cli.execute(
			[
				'linear',
				'issue',
				'get',
				'DEMO-1',
				'--with-comments',
				'--with-relations',
				'--with-attachments',
				'--with-children',
			],
			ctx,
		);
		expect(result?.exitCode).toBe(SERVICE_CLI_EXIT_MORE_RESULTS);
		const hint = String(notice.mock.calls[0]?.[0] ?? '');
		expect(hint).toContain('comments');
		expect(hint).toContain('inverseRelations');
		expect(hint).toContain('attachments');
		expect(hint).toContain('children');
		expect(hint).toContain('woctl linear comment list DEMO-1 --after cmt-1 --page-all');
		expect(hint).toContain('woctl linear issue relation list DEMO-1 --after inv-1');
		expect(hint).toContain('woctl linear attachment list DEMO-1 --after att-1 --page-all');
		expect(hint).toContain('woctl linear issue children DEMO-1 --after ch-1 --page-all');

		// Plain `issue get` without --with-* exits 0 and emits no notice.
		notice.mockClear();
		const plainCtx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const plainRes = await cli.execute(['linear', 'issue', 'get', 'DEMO-1'], plainCtx);
		expect(plainRes?.exitCode ?? 0).toBe(0);
		expect(notice).not.toHaveBeenCalled();

		// Whole JSON output carries pageInfo and exits 0.
		notice.mockClear();
		const jsonCtx: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
		const jsonRes = await cli.execute(['linear', 'issue', 'get', 'DEMO-1', '--with-comments', '--json'], jsonCtx);
		expect(jsonRes?.exitCode ?? 0).toBe(0);
		expect(notice).not.toHaveBeenCalled();
	});
});
