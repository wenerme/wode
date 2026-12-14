import { LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { createLinearCliFixture } from '../cli/helper.fixture';
import { linearLocalPreview } from '../cli/command/preview';
import { connection, issue, pageInfo, viewer } from '../linear.fixture';
import { createLinearService } from '../server';
import { createIssueFriendly, updateIssueFriendly } from './issue';

const UUID_TEAM = '11111111-1111-4111-8111-111111111111';
const UUID_STATE_PROGRESS = '22222222-2222-4222-8222-222222222221';
const UUID_STATE_DONE = '22222222-2222-4222-8222-222222222222';
const UUID_USER_ME = '33333333-3333-4333-8333-333333333331';
const UUID_USER_ALICE = '33333333-3333-4333-8333-333333333332';
const UUID_PROJECT = '44444444-4444-4444-8444-444444444441';
const UUID_LABEL_BUG = '55555555-5555-4555-8555-555555555551';
const UUID_LABEL_URGENT = '55555555-5555-4555-8555-555555555552';
const UUID_PARENT = '66666666-6666-4666-8666-666666666660';
const UUID_ISSUE = '66666666-6666-4666-8666-666666666661';
const UUID_CYCLE = '77777777-7777-4777-8777-777777777771';
const UUID_MILESTONE = '88888888-8888-4888-8888-888888888881';

function createGraphqlMockFetch() {
	const requests: Array<{ operation: string; variables: Record<string, unknown> }> = [];
	const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
		const body = JSON.parse(String(init?.body)) as { query: string; variables: Record<string, unknown> };
		const opMatch = /(?:query|mutation)\s+(\w+)/u.exec(body.query);
		const operation = opMatch?.[1] ?? 'Unknown';
		requests.push({ operation, variables: body.variables });

		const respond = (data: unknown) =>
			new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } });

		switch (operation) {
			case 'LinearViewer':
				return respond({ viewer: { ...viewer, id: UUID_USER_ME, name: 'Current User', displayName: 'me' } });
			case 'LinearTeams':
				return respond({
					teams: {
						nodes: [{ id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering', description: null }],
						pageInfo,
					},
				});
			case 'LinearIssueStates':
				return respond({
					team: {
						states: {
							nodes: [
								{ id: UUID_STATE_PROGRESS, name: 'In Progress', type: 'started', color: null, position: 1 },
								{ id: UUID_STATE_DONE, name: 'Done', type: 'completed', color: null, position: 2 },
							],
							pageInfo,
						},
					},
				});
			case 'LinearUsers':
				return respond({
					users: {
						nodes: [
							{ id: UUID_USER_ME, name: 'Current User', displayName: 'me', email: 'me@example.com', active: true },
							{
								id: UUID_USER_ALICE,
								name: 'Alice Chen',
								displayName: 'alice',
								email: 'alice@example.com',
								active: true,
							},
						],
						pageInfo,
					},
				});
			case 'LinearProjects':
				return respond({
					projects: {
						nodes: [
							{
								id: UUID_PROJECT,
								slugId: 'q4-launch',
								name: 'Q4 Launch',
								description: null,
								createdAt: '2026-01-01T00:00:00.000Z',
								updatedAt: '2026-01-01T00:00:00.000Z',
								url: 'https://linear.app/acme/project/q4-launch',
								teams: { nodes: [] },
							},
						],
						pageInfo,
					},
				});
			case 'LinearLabels':
				return respond({
					issueLabels: {
						nodes: [
							{
								id: UUID_LABEL_BUG,
								name: 'Bug',
								color: '#ff0000',
								team: { id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering' },
							},
							{ id: UUID_LABEL_URGENT, name: 'Urgent', color: '#ffaa00', team: null },
						],
						pageInfo,
					},
				});
			case 'LinearIssue': {
				const requestedId = String(body.variables.id ?? '');
				const resolvedId = requestedId === 'WEN-10' ? UUID_PARENT : UUID_ISSUE;
				return respond({
					issue: {
						...issue(),
						id: resolvedId,
						identifier: requestedId.toUpperCase(),
						team: { id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering', description: null },
					},
				});
			}
			case 'LinearIssueCreate':
				return respond({
					issueCreate: {
						success: true,
						issue: {
							...issue(),
							id: UUID_ISSUE,
							identifier: 'WEN-42',
							title: String((body.variables.input as Record<string, unknown>)?.title ?? ''),
						},
					},
				});
			case 'LinearIssueUpdate':
				return respond({
					issueUpdate: {
						success: true,
						issue: { ...issue(), id: String(body.variables.id ?? UUID_ISSUE), identifier: 'WEN-42' },
					},
				});
			default:
				throw new Error(`Unexpected GraphQL operation: ${operation}`);
		}
	});
	return { fetch, requests };
}

describe('Linear flows/issue.ts end-to-end with mock GraphQL', () => {
	test('createIssueFriendly resolves team key, state name, @me, project slug, parent URL, and extended fields', async () => {
		const { fetch, requests } = createGraphqlMockFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			const created = await createIssueFriendly(service, {
				title: 'Ship P0-d writes',
				description: 'Detailed markdown body',
				team: 'WEN',
				state: 'In Progress',
				assignee: '@me',
				project: 'q4-launch',
				parent: 'https://linear.app/acme/issue/WEN-10/parent-epic',
				cycle: UUID_CYCLE,
				milestone: UUID_MILESTONE,
				priority: 2,
				estimate: 5,
				dueDate: '2026-12-01',
				labels: [UUID_LABEL_BUG, UUID_LABEL_URGENT],
			});
			expect(created).toMatchObject({ id: UUID_ISSUE, identifier: 'WEN-42', title: 'Ship P0-d writes' });

			const createReq = requests.find((r) => r.operation === 'LinearIssueCreate');
			expect(createReq?.variables).toEqual({
				input: {
					teamId: UUID_TEAM,
					title: 'Ship P0-d writes',
					description: 'Detailed markdown body',
					stateId: UUID_STATE_PROGRESS,
					assigneeId: UUID_USER_ME,
					projectId: UUID_PROJECT,
					parentId: UUID_PARENT,
					cycleId: UUID_CYCLE,
					projectMilestoneId: UUID_MILESTONE,
					priority: 2,
					estimate: 5,
					dueDate: '2026-12-01',
					labelIds: [UUID_LABEL_BUG, UUID_LABEL_URGENT],
				},
			});
		} finally {
			await service.close();
		}
	});

	test('createIssueFriendly skips all lookup queries when every reference is already a UUID', async () => {
		const { fetch, requests } = createGraphqlMockFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			await createIssueFriendly(service, {
				title: 'Direct UUID call',
				teamId: UUID_TEAM,
				stateId: UUID_STATE_PROGRESS,
				assigneeId: UUID_USER_ME,
				projectId: UUID_PROJECT,
				parentId: UUID_PARENT,
				labelIds: [UUID_LABEL_BUG],
			});
			expect(requests.map((r) => r.operation)).toEqual(['LinearIssueCreate']);
		} finally {
			await service.close();
		}
	});

	test('createIssueFriendly resolves comma-separated label names end-to-end via listLabels', async () => {
		const { fetch, requests } = createGraphqlMockFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			await createIssueFriendly(service, {
				title: 'With label names',
				team: 'WEN',
				labels: 'Bug, Urgent',
			});
			expect(requests.some((r) => r.operation === 'LinearLabels')).toBe(true);
			const createReq = requests.find((r) => r.operation === 'LinearIssueCreate');
			expect(createReq?.variables).toEqual({
				input: {
					teamId: UUID_TEAM,
					title: 'With label names',
					labelIds: [UUID_LABEL_BUG, UUID_LABEL_URGENT],
				},
			});
		} finally {
			await service.close();
		}
	});

	test('updateIssueFriendly resolves Linear URL, state name via issue team, email assignee, and explicit null clears', async () => {
		const { fetch, requests } = createGraphqlMockFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			await updateIssueFriendly(service, {
				id: 'https://linear.app/acme/issue/WEN-42/ship-p0d',
				state: 'Done',
				assignee: 'alice@example.com',
				project: null,
				parent: null,
				cycle: null,
				milestone: null,
				estimate: null,
				dueDate: null,
			});

			// Only one LinearIssue lookup is needed to get both UUID and teamId.
			expect(requests.filter((r) => r.operation === 'LinearIssue')).toHaveLength(1);
			const updateReq = requests.find((r) => r.operation === 'LinearIssueUpdate');
			expect(updateReq?.variables).toEqual({
				id: UUID_ISSUE,
				input: {
					stateId: UUID_STATE_DONE,
					assigneeId: UUID_USER_ALICE,
					projectId: null,
					parentId: null,
					cycleId: null,
					projectMilestoneId: null,
					estimate: null,
					dueDate: null,
				},
			});
		} finally {
			await service.close();
		}
	});

	test('dryRun previews never touch network, redact body/titles, and report pendingResolution fields', async () => {
		const previewService = await linearLocalPreview('https://example.test/graphql');
		try {
			const createPreview = await createIssueFriendly(previewService, {
				title: 'Top secret title',
				description: 'Top secret markdown body',
				team: 'WEN',
				state: 'In Progress',
				assignee: '@me',
				parent: 'https://linear.app/acme/issue/WEN-10/secret-parent',
				dryRun: true,
			});
			expect(createPreview).toMatchObject({
				dryRun: true,
				operation: 'createIssue',
				kind: 'mutation',
				risk: 'write',
				pendingResolution: ['teamId', 'stateId', 'assigneeId', 'parentId'],
				variables: {
					input: {
						teamId: '<redacted>',
						title: '<redacted>',
						description: '<redacted>',
						stateId: '<redacted>',
						assigneeId: '<redacted>',
						parentId: '<redacted>',
					},
				},
			});
			expect(JSON.stringify(createPreview)).not.toContain('Top secret');
			expect(JSON.stringify(createPreview)).not.toContain('WEN');

			// All-UUID dry-run omits pendingResolution.
			const uuidPreview = await createIssueFriendly(previewService, {
				title: 'Secret UUID create',
				teamId: UUID_TEAM,
				dryRun: true,
			});
			expect(uuidPreview).not.toHaveProperty('pendingResolution');

			const updatePreview = await updateIssueFriendly(previewService, {
				id: 'https://linear.app/acme/issue/WEN-42/secret-slug',
				description: 'Secret updated body',
				assignee: null,
				state: 'Done',
				dryRun: true,
			});
			expect(updatePreview).toMatchObject({
				dryRun: true,
				operation: 'updateIssue',
				kind: 'mutation',
				risk: 'write',
				pendingResolution: ['id', 'stateId'],
				variables: {
					id: '<redacted>',
					input: {
						description: '<redacted>',
						stateId: '<redacted>',
						assigneeId: null,
					},
				},
			});
			expect(JSON.stringify(updatePreview)).not.toContain('Secret');
			expect(JSON.stringify(updatePreview)).not.toContain('WEN-42');
		} finally {
			await previewService.close();
		}
	});

	test('fails fast locally on empty update or invalid URL/date before any network request', async () => {
		const { fetch } = createGraphqlMockFetch();
		const service = await createLinearService(connection({ apiKey: 'example-key', readOnly: false }), { fetch });
		try {
			await expect(updateIssueFriendly(service, { id: 'WEN-42' })).rejects.toMatchObject({
				code: LinearServiceErrorCodes.ValidationFailed,
				message: expect.stringContaining('at least one change'),
			});
			await expect(
				createIssueFriendly(service, { title: 'Test', team: 'WEN', dueDate: '2026-02-30' }),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.ValidationFailed });
			await expect(
				createIssueFriendly(service, { title: 'Test', team: 'WEN', parent: 'https://evil.example/issue/WEN-1' }),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.ValidationFailed });
			expect(fetch).not.toHaveBeenCalled();
		} finally {
			await service.close();
		}
	});

	test('read-only services fail before issuing any resolve queries, while dryRun still previews', async () => {
		const { fetch } = createGraphqlMockFetch();
		const roService = await createLinearService(connection({ apiKey: 'example-key', readOnly: true }), { fetch });
		try {
			await expect(
				createIssueFriendly(roService, { title: 'Blocked create', team: 'WEN', assignee: '@me' }),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
			await expect(
				updateIssueFriendly(roService, { id: 'WEN-42', state: 'Done', assignee: '@me' }),
			).rejects.toMatchObject({ code: LinearServiceErrorCodes.ReadOnly });
			expect(fetch).not.toHaveBeenCalled();

			// dryRun remains allowed on a read-only service with zero network calls.
			const preview = await createIssueFriendly(roService, {
				title: 'Allowed dry-run',
				team: 'WEN',
				dryRun: true,
			});
			expect(preview).toMatchObject({ dryRun: true, operation: 'createIssue', pendingResolution: ['teamId'] });
			expect(fetch).not.toHaveBeenCalled();
		} finally {
			await roService.close();
		}
	});

	test('updateIssueFriendly throws explicit ValidationFailed when issue has no team for state resolution', async () => {
		const mockService = {
			whoami: vi.fn(),
			listTeam: vi.fn(),
			listIssueState: vi.fn(),
			listUser: vi.fn(),
			listProject: vi.fn(),
			getIssue: vi.fn(async () => ({ ...issue(), id: UUID_ISSUE, team: undefined }) as never),
			createIssue: vi.fn(),
			updateIssue: vi.fn(),
		};
		await expect(updateIssueFriendly(mockService as never, { id: UUID_ISSUE, state: 'Done' })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('has no team'),
		});
		expect(mockService.listIssueState).not.toHaveBeenCalled();
		expect(mockService.updateIssue).not.toHaveBeenCalled();
	});

	test('CLI issue create/update resolve defaultTeam key, @me, and Linear URL end-to-end', async () => {
		const fixture = createLinearCliFixture({ readOnly: false, defaultTeam: 'WEN' });
		fixture.client.listTeam.mockResolvedValue({
			nodes: [{ id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering', description: null }],
			pageInfo,
		} as never);
		fixture.client.whoami.mockResolvedValue({ ...viewer, id: UUID_USER_ME } as never);
		fixture.client.getIssue.mockResolvedValue({
			...issue(),
			id: UUID_PARENT,
			identifier: 'WEN-10',
			team: { id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering', description: null },
		} as never);

		await fixture.cli.execute(
			[
				'linear',
				'issue',
				'create',
				'Friendly CLI issue',
				'--assignee',
				'@me',
				'--parent',
				'WEN-10',
				'--estimate',
				'3',
				'--yes',
			],
			fixture.context,
		);
		expect(fixture.client.createIssue).toHaveBeenCalledWith(
			expect.objectContaining({
				teamId: UUID_TEAM,
				title: 'Friendly CLI issue',
				assigneeId: UUID_USER_ME,
				parentId: UUID_PARENT,
				estimate: 3,
			}),
			{ signal: fixture.context.signal },
		);

		fixture.client.getIssue.mockResolvedValueOnce({
			...issue(),
			id: UUID_ISSUE,
			identifier: 'WEN-42',
			team: { id: UUID_TEAM, key: 'WEN', name: 'Wener Engineering', description: null },
		} as never);
		fixture.client.listIssueState.mockResolvedValueOnce({
			nodes: [{ id: UUID_STATE_DONE, name: 'Done', type: 'completed', color: null, position: 1 }],
			pageInfo,
		} as never);
		await fixture.cli.execute(
			[
				'linear',
				'issue',
				'update',
				'https://linear.app/acme/issue/WEN-42/slug',
				'--state',
				'Done',
				'--clear-estimate',
				'--yes',
			],
			fixture.context,
		);
		expect(fixture.client.updateIssue).toHaveBeenCalledWith(
			expect.objectContaining({ id: UUID_ISSUE, stateId: UUID_STATE_DONE, estimate: null }),
			{ signal: fixture.context.signal },
		);
	});
});
