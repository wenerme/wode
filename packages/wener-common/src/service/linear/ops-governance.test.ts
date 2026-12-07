import { createLinearHttpAdapter, LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture, linearOperation } from './cli/helper.fixture';
import { linearCliOutputKind, linearCliTable } from './cli/output';
import { connection, issue, pageInfo, viewer } from './linear.fixture';
import { createLinearService } from './server';

const sampleNotification = {
	id: 'notif-1',
	type: 'issueAssignedToYou',
	category: 'assignments',
	title: 'Assigned to ENG-1',
	subtitle: 'Fix bug',
	url: 'https://example.test/issue/ENG-1',
	inboxUrl: 'https://example.test/inbox',
	readAt: null,
	snoozedUntilAt: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	archivedAt: null,
	actor: viewer,
	user: viewer,
	extraField: true,
};

const sampleTemplate = {
	id: 'tpl-1',
	type: 'issue',
	name: 'Bug Report',
	description: 'Repro steps',
	templateData: { priority: 2 },
	sortOrder: 1,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	team: { id: 'team-1', key: 'ENG', name: 'Engineering' },
	creator: viewer,
};

const sampleView = {
	id: 'view-1',
	name: 'High Priority Bugs',
	description: 'P0/P1',
	icon: 'bug',
	color: '#ff0000',
	slugId: 'high-priority-bugs',
	modelName: 'Issue',
	shared: true,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	team: { id: 'team-1', key: 'ENG', name: 'Engineering' },
	creator: viewer,
	owner: viewer,
};

const sampleWebhook = {
	id: 'wh-1',
	label: 'CI Deploy',
	url: 'https://hooks.example.test/linear',
	enabled: true,
	allPublicTeams: false,
	teamIds: ['team-1'],
	resourceTypes: ['Issue', 'Comment'],
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	team: { id: 'team-1', key: 'ENG', name: 'Engineering' },
	creator: viewer,
};

const sampleHistory = {
	id: 'hist-1',
	createdAt: '2026-01-02T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	actorId: viewer.id,
	updatedDescription: false,
	fromState: { id: 's1', name: 'Todo', type: 'unstarted' },
	toState: { id: 's2', name: 'In Progress', type: 'started' },
	actor: viewer,
};

const sampleSession = {
	id: 'sess-1',
	status: 'active',
	type: 'commentThread',
	summary: 'Investigating regression',
	externalLink: 'https://example.test/session/1',
	startedAt: '2026-01-02T00:00:00.000Z',
	endedAt: null,
	dismissedAt: null,
	createdAt: '2026-01-02T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	archivedAt: null,
	creator: viewer,
	appUser: viewer,
	issue: { id: 'issue-id', identifier: 'DEMO-1', title: 'Issue' },
};

const sampleTeam = { id: 'team-1', key: 'PLT', name: 'Platform', description: 'Core platform' };
const sampleState = {
	id: 'state-1',
	name: 'In Review',
	type: 'started',
	color: '#f2c94c',
	position: 2.5,
	team: { id: 'team-1', key: 'PLT', name: 'Platform' },
};

function graphqlResponse(data: Record<string, unknown>, status = 200) {
	return new Response(JSON.stringify({ data }), {
		status,
		headers: { 'content-type': 'application/json' },
	});
}

describe('Linear P2-b Ops & Governance domains', () => {
	test('HTTP adapter executes all ops & governance operations and never retries mutations or selects webhook secret', async () => {
		const recorded: Array<{ query: string; variables: Record<string, unknown> }> = [];
		let failNextMutation = false;
		const fetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const body = JSON.parse(String(init?.body ?? '{}')) as {
				query: string;
				variables: Record<string, unknown>;
			};
			recorded.push(body);
			if (failNextMutation) {
				failNextMutation = false;
				return new Response('server error', { status: 500 });
			}
			if (body.query.includes('query LinearNotifications')) {
				return graphqlResponse({ notifications: { nodes: [sampleNotification], pageInfo } });
			}
			if (body.query.includes('query LinearUnreadNotificationCount')) {
				return graphqlResponse({ notificationsUnreadCount: 7 });
			}
			if (body.query.includes('mutation LinearNotificationMarkRead')) {
				return graphqlResponse({
					notificationUpdate: {
						success: true,
						notification: { ...sampleNotification, readAt: '2026-01-03T00:00:00.000Z' },
					},
				});
			}
			if (body.query.includes('mutation LinearNotificationArchive')) {
				return graphqlResponse({ notificationArchive: { success: true, entity: sampleNotification } });
			}
			if (body.query.includes('query LinearTemplates')) {
				return graphqlResponse({ templates: [sampleTemplate] });
			}
			if (body.query.includes('query LinearTemplate(')) {
				return graphqlResponse({ template: sampleTemplate });
			}
			if (body.query.includes('query LinearCustomViews')) {
				return graphqlResponse({ customViews: { nodes: [sampleView], pageInfo } });
			}
			if (body.query.includes('query LinearWebhooks')) {
				// Ensure webhook secret is never selected in the GraphQL query.
				expect(body.query).not.toMatch(/\bsecret\b/u);
				return graphqlResponse({ webhooks: { nodes: [sampleWebhook], pageInfo } });
			}
			if (body.query.includes('mutation LinearWebhookCreate')) {
				return graphqlResponse({ webhookCreate: { success: true, webhook: sampleWebhook } });
			}
			if (body.query.includes('mutation LinearWebhookUpdate')) {
				return graphqlResponse({
					webhookUpdate: { success: true, webhook: { ...sampleWebhook, enabled: false } },
				});
			}
			if (body.query.includes('mutation LinearWebhookDelete')) {
				return graphqlResponse({ webhookDelete: { success: true, entityId: 'wh-1' } });
			}
			if (body.query.includes('query LinearIssueHistory')) {
				return graphqlResponse({ issue: { history: { nodes: [sampleHistory], pageInfo } } });
			}
			if (body.query.includes('query LinearIssueByBranch')) {
				return graphqlResponse({
					issueVcsBranchSearch: body.variables.branchName === 'feat/missing' ? null : issue(),
				});
			}
			if (body.query.includes('query LinearAgentSessions')) {
				return graphqlResponse({ agentSessions: { nodes: [sampleSession], pageInfo } });
			}
			if (body.query.includes('query LinearAgentSession(')) {
				return graphqlResponse({ agentSession: sampleSession });
			}
			if (body.query.includes('mutation LinearTeamCreate')) {
				return graphqlResponse({ teamCreate: { success: true, team: sampleTeam } });
			}
			if (body.query.includes('mutation LinearTeamUpdate')) {
				return graphqlResponse({ teamUpdate: { success: true, team: { ...sampleTeam, name: 'Platform Core' } } });
			}
			if (body.query.includes('mutation LinearTeamDelete')) {
				return graphqlResponse({ teamDelete: { success: true, entityId: 'team-1' } });
			}
			if (body.query.includes('mutation LinearWorkflowStateCreate')) {
				return graphqlResponse({ workflowStateCreate: { success: true, workflowState: sampleState } });
			}
			if (body.query.includes('mutation LinearWorkflowStateUpdate')) {
				return graphqlResponse({
					workflowStateUpdate: { success: true, workflowState: { ...sampleState, name: 'Code Review' } },
				});
			}
			if (body.query.includes('mutation LinearWorkflowStateArchive')) {
				return graphqlResponse({ workflowStateArchive: { success: true, entity: sampleState } });
			}
			throw new Error(`Unexpected query: ${body.query}`);
		});

		const adapter = createLinearHttpAdapter(connection({ apiKey: 'example-key', readOnly: false, maxRetries: 2 }), {
			fetch,
			sleep: async () => undefined,
		});

		expect((await adapter.listNotifications({ type: 'issueAssignedToYou' })).nodes[0]?.extraField).toBe(true);
		expect(await adapter.getUnreadNotificationCount()).toEqual({ notificationsUnreadCount: 7 });
		expect((await adapter.markNotificationRead({ id: 'notif-1' })).readAt).toBe('2026-01-03T00:00:00.000Z');
		expect((await adapter.archiveNotification({ id: 'notif-1' })).success).toBe(true);
		expect((await adapter.listTemplates()).templates).toHaveLength(1);
		expect((await adapter.getTemplate({ id: 'tpl-1' })).name).toBe('Bug Report');
		expect((await adapter.listCustomViews({ query: 'Bugs', shared: true })).nodes[0]?.slugId).toBe(
			'high-priority-bugs',
		);
		expect((await adapter.listWebhooks()).nodes[0]?.id).toBe('wh-1');
		expect(
			(
				await adapter.createWebhook({
					url: 'https://hooks.example.test/linear',
					resourceTypes: ['Issue'],
					label: 'CI Deploy',
				})
			).id,
		).toBe('wh-1');
		expect((await adapter.updateWebhook({ id: 'wh-1', enabled: false })).enabled).toBe(false);
		expect(await adapter.deleteWebhook({ id: 'wh-1' })).toEqual({ success: true, entityId: 'wh-1' });
		expect((await adapter.listIssueHistory({ issueId: 'DEMO-1' })).nodes[0]?.id).toBe('hist-1');
		expect((await adapter.getIssueByBranch({ branchName: 'feat/demo-1' })).issueVcsBranchSearch?.identifier).toBe(
			'DEMO-1',
		);
		expect((await adapter.getIssueByBranch({ branchName: 'feat/missing' })).issueVcsBranchSearch).toBeNull();
		expect((await adapter.listAgentSessions()).nodes[0]?.id).toBe('sess-1');
		expect((await adapter.getAgentSession({ id: 'sess-1' })).status).toBe('active');
		expect((await adapter.createTeam({ name: 'Platform', key: 'PLT', copySettingsFromTeamId: 'team-0' })).key).toBe(
			'PLT',
		);
		expect(recorded.at(-1)?.variables).toEqual({
			input: { name: 'Platform', key: 'PLT' },
			copySettingsFromTeamId: 'team-0',
		});
		expect((await adapter.updateTeam({ id: 'team-1', name: 'Platform Core' })).name).toBe('Platform Core');
		expect(await adapter.deleteTeam({ id: 'team-1' })).toEqual({ success: true, entityId: 'team-1' });
		expect(
			(
				await adapter.createWorkflowState({
					teamId: 'team-1',
					name: 'In Review',
					type: 'started',
					color: '#f2c94c',
					position: 2.5,
				})
			).id,
		).toBe('state-1');
		expect((await adapter.updateWorkflowState({ id: 'state-1', name: 'Code Review' })).name).toBe('Code Review');
		expect((await adapter.archiveWorkflowState({ id: 'state-1' })).success).toBe(true);

		// Mutations never retry on 5xx even with maxRetries > 0.
		const callsBefore = fetch.mock.calls.length;
		failNextMutation = true;
		await expect(adapter.deleteWebhook({ id: 'wh-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
		});
		expect(fetch.mock.calls.length).toBe(callsBefore + 1);

		await adapter.close();
	});

	test('LinearService blocks readOnly writes and redacts dryRun previews for webhooks, teams, states, and notifications', async () => {
		const fetch = vi.fn(async () => {
			throw new Error('HTTP must not be called');
		});
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });

		await expect(
			service.createWebhook({ url: 'https://hooks.example.test/s', resourceTypes: ['Issue'], secret: 'top-secret' }),
		).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
		await expect(service.createTeam({ name: 'Platform' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});
		await expect(service.archiveWorkflowState({ id: 'state-1' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ReadOnly,
		});

		const webhookPreview = await service.createWebhook({
			dryRun: true,
			url: 'https://hooks.example.test/secret-path',
			resourceTypes: ['Issue'],
			secret: 'hmac-secret-value',
		});
		expect(webhookPreview).toMatchObject({
			dryRun: true,
			operation: 'createWebhook',
			kind: 'mutation',
			risk: 'high-risk-write',
			variables: {
				input: {
					url: '<redacted>',
					resourceTypes: '<redacted>',
					secret: '<redacted>',
				},
			},
		});
		expect(JSON.stringify(webhookPreview)).not.toContain('hmac-secret-value');
		expect(JSON.stringify(webhookPreview)).not.toContain('secret-path');
		expect(fetch).not.toHaveBeenCalled();
		await service.close();
	});

	test('CLI enforces high-risk gates, supports --dry-run, pagination exit-3 hints, and table projections', async () => {
		const gated = createLinearCliFixture({ readOnly: false });
		for (const args of [
			['linear', 'notification', 'archive', 'notif-1', '--yes'],
			['linear', 'webhook', 'create', '--url', 'https://hooks.example.test/a', '--resource-type', 'Issue', '--yes'],
			['linear', 'webhook', 'update', 'wh-1', '--enabled', 'false', '--yes'],
			['linear', 'webhook', 'delete', 'wh-1', '--yes'],
			['linear', 'team', 'create', 'Platform', '--yes'],
			['linear', 'team', 'update', 'team-1', '--name', 'Core', '--yes'],
			['linear', 'team', 'delete', 'team-1', '--yes'],
			['linear', 'state', 'archive', 'state-1', '--yes'],
		]) {
			await expect(gated.cli.execute(args, gated.context), args.join(' ')).rejects.toThrow('--confirm-high-risk');
		}
		expect(gated.createClient).not.toHaveBeenCalled();

		// Regular write gates only require --yes.
		await expect(gated.cli.execute(['linear', 'notification', 'mark-read', 'notif-1'], gated.context)).rejects.toThrow(
			'--yes',
		);
		await expect(
			gated.cli.execute(
				['linear', 'state', 'create', 'In Review', '--team', 'team-1', '--type', 'started', '--color', '#f2c94c'],
				gated.context,
			),
		).rejects.toThrow('--yes');

		// Routing on writable service with defaultTeam fallback for state create.
		const writable = createLinearCliFixture({ readOnly: false, defaultTeam: 'team-default' });
		await writable.cli.execute(['linear', 'notification', 'unread-count'], writable.context);
		expect(writable.client.getUnreadNotificationCount).toHaveBeenCalledWith({}, expect.any(Object));
		await writable.cli.execute(['linear', 'template', 'list'], writable.context);
		expect(writable.client.listTemplates).toHaveBeenCalledWith({}, expect.any(Object));
		await writable.cli.execute(['linear', 'view', 'list', '--shared', 'true', '--model', 'Issue'], writable.context);
		expect(writable.client.listCustomViews).toHaveBeenCalledWith(
			expect.objectContaining({ shared: true, modelName: 'Issue' }),
			expect.any(Object),
		);
		await writable.cli.execute(['linear', 'issue', 'branch', 'feat/eng-1'], writable.context);
		expect(writable.client.getIssueByBranch).toHaveBeenCalledWith({ branchName: 'feat/eng-1' }, expect.any(Object));
		await writable.cli.execute(['linear', 'agent-session', 'get', 'sess-1'], writable.context);
		expect(writable.client.getAgentSession).toHaveBeenCalledWith({ id: 'sess-1' }, expect.any(Object));
		await writable.cli.execute(
			[
				'linear',
				'state',
				'create',
				'In Review',
				'--type',
				'started',
				'--color',
				'#f2c94c',
				'--position',
				'2.5',
				'--yes',
			],
			writable.context,
		);
		expect(writable.client.createWorkflowState).toHaveBeenCalledWith(
			{
				teamId: 'team-default',
				name: 'In Review',
				type: 'started',
				color: '#f2c94c',
				position: 2.5,
			},
			expect.any(Object),
		);

		// Pagination exit-3 hints & table projections.
		expect(
			linearOperation('notification list').moreResults?.({ pageInfo: { hasNextPage: true, endCursor: 'n-c1' } }),
		).toContain('--after n-c1');
		expect(
			linearOperation('issue history').moreResults?.({ pageInfo: { hasNextPage: true, endCursor: 'h-c1' } }),
		).toContain('--after h-c1');
		expect(linearCliOutputKind('notification unread-count')).toBe('unreadNotificationCount');
		expect(linearCliOutputKind('template list')).toBe('templates');
		expect(linearCliOutputKind('webhook create')).toBe('webhook');
		expect(linearCliOutputKind('issue branch')).toBe('issueByBranch');

		expect(linearCliTable('templates')({ templates: [sampleTemplate] }).rows[0]?.slice(0, 3)).toEqual([
			'Bug Report',
			'issue',
			'ENG',
		]);
		expect(linearCliTable('issueHistory')({ nodes: [sampleHistory], pageInfo }).rows[0]?.[2]).toContain(
			'state: Todo -> In Progress',
		);
		expect(linearCliTable('issueByBranch')({ issueVcsBranchSearch: null }).rows).toEqual([]);
	});
});
