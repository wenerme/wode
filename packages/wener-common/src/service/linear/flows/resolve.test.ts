import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LinearServiceErrorCodes } from '@wener/client/linear';
import { describe, expect, test, vi } from 'vitest';
import { issue, pageInfo, viewer } from '../linear.fixture';
import {
	createLinearResolveContext,
	isLinearUuid,
	type LinearResolveService,
	parseLinearIssueRef,
	resolveCycleId,
	resolveIssueId,
	resolveLabelIds,
	resolveMilestoneId,
	resolveProjectId,
	resolveStateId,
	resolveTeamId,
	resolveUserId,
	splitLinearLabelInputs,
} from './resolve';

const UUID_TEAM_1 = '11111111-1111-4111-8111-111111111111';
const UUID_TEAM_2 = '11111111-1111-4111-8111-111111111112';
const UUID_STATE_1 = '22222222-2222-4222-8222-222222222221';
const UUID_STATE_2 = '22222222-2222-4222-8222-222222222222';
const UUID_STATE_3 = '22222222-2222-4222-8222-222222222223';
const UUID_USER_1 = '33333333-3333-4333-8333-333333333331';
const UUID_USER_2 = '33333333-3333-4333-8333-333333333332';
const UUID_PROJECT_1 = '44444444-4444-4444-8444-444444444441';
const UUID_PROJECT_2 = '44444444-4444-4444-8444-444444444442';
const UUID_LABEL_1 = '55555555-5555-4555-8555-555555555551';
const UUID_LABEL_2 = '55555555-5555-4555-8555-555555555552';
const UUID_LABEL_3 = '55555555-5555-4555-8555-555555555553';
const UUID_ISSUE_1 = '66666666-6666-4666-8666-666666666661';
const UUID_CYCLE_1 = '77777777-7777-4777-8777-777777777771';
const UUID_MILESTONE_1 = '88888888-8888-4888-8888-888888888881';

function createResolveServiceMock(): LinearResolveService & {
	whoami: ReturnType<typeof vi.fn>;
	listTeam: ReturnType<typeof vi.fn>;
	listIssueState: ReturnType<typeof vi.fn>;
	listUser: ReturnType<typeof vi.fn>;
	listProject: ReturnType<typeof vi.fn>;
	listLabels: ReturnType<typeof vi.fn>;
	listMilestones: ReturnType<typeof vi.fn>;
	listCycles: ReturnType<typeof vi.fn>;
	getIssue: ReturnType<typeof vi.fn>;
	listCycle: ReturnType<typeof vi.fn>;
	listMilestone: ReturnType<typeof vi.fn>;
} {
	return {
		whoami: vi.fn(async () => ({ ...viewer, id: UUID_USER_1 })),
		listTeam: vi.fn(async () => ({
			nodes: [
				{ id: UUID_TEAM_1, key: 'WEN', name: 'Wener Core', description: null },
				{ id: UUID_TEAM_2, key: 'ENG', name: 'Engineering', description: null },
			],
			pageInfo,
		})),
		listIssueState: vi.fn(async () => ({
			nodes: [
				{ id: UUID_STATE_1, name: 'In Progress', type: 'started', color: null, position: 1 },
				{ id: UUID_STATE_2, name: 'In Review', type: 'started', color: null, position: 2 },
				{ id: UUID_STATE_3, name: 'Done', type: 'completed', color: null, position: 3 },
			],
			pageInfo,
		})),
		listUser: vi.fn(async () => ({
			nodes: [
				{ id: UUID_USER_1, name: 'Alice Chen', displayName: 'alice', email: 'alice@example.com', active: true },
				{ id: UUID_USER_2, name: 'Bob Lin', displayName: 'bob', email: 'bob@example.com', active: true },
			],
			pageInfo,
		})),
		listProject: vi.fn(async () => ({
			nodes: [
				{
					id: UUID_PROJECT_1,
					slugId: 'proj-alpha',
					name: 'Alpha Launch',
					description: null,
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
					url: 'https://linear.app/acme/project/alpha-launch-proj-alpha',
					teams: { nodes: [] },
				},
				{
					id: UUID_PROJECT_2,
					slugId: null,
					name: 'Beta Release',
					description: null,
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
					url: 'https://linear.app/acme/project/beta-release-b99001122',
					teams: { nodes: [] },
				},
			],
			pageInfo,
		})),
		getIssue: vi.fn(async ({ id }: { id: string }) => ({
			...issue(),
			id: UUID_ISSUE_1,
			identifier: id.toUpperCase(),
			team: { id: UUID_TEAM_1, key: 'WEN', name: 'Wener Core', description: null },
		})),
		listLabels: vi.fn(async () => ({
			nodes: [
				{ id: UUID_LABEL_1, name: 'Bug', team: { id: UUID_TEAM_1, key: 'WEN', name: 'Wener Core' } },
				{ id: UUID_LABEL_2, name: 'Bug', team: null },
				{ id: UUID_LABEL_3, name: 'Urgent', team: null },
			],
			pageInfo,
		})),
		listCycle: vi.fn(async () => ({
			nodes: [{ id: UUID_CYCLE_1, number: 12, name: 'Sprint 12' }],
			pageInfo,
		})),
		listCycles: vi.fn(async () => ({
			nodes: [
				{
					id: UUID_CYCLE_1,
					number: 12,
					name: 'Sprint 12',
					startsAt: '2026-01-01T00:00:00.000Z',
					endsAt: '2026-01-15T00:00:00.000Z',
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
				},
			],
			pageInfo,
		})),
		listMilestone: vi.fn(async () => ({
			nodes: [{ id: UUID_MILESTONE_1, name: 'GA Release' }],
			pageInfo,
		})),
		listMilestones: vi.fn(async () => ({
			nodes: [
				{
					id: UUID_MILESTONE_1,
					name: 'GA Release',
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
				},
			],
			pageInfo,
		})),
	};
}

describe('Linear flows/resolve.ts', () => {
	test('parseLinearIssueRef handles UUIDs, identifiers, and strict linear.app URLs', () => {
		expect(isLinearUuid(UUID_ISSUE_1)).toBe(true);
		expect(isLinearUuid('WEN-123')).toBe(false);
		expect(parseLinearIssueRef(UUID_ISSUE_1)).toEqual({ kind: 'uuid', value: UUID_ISSUE_1 });
		expect(parseLinearIssueRef('  wen-123  ')).toEqual({ kind: 'identifier', value: 'WEN-123' });
		expect(parseLinearIssueRef('https://linear.app/acme/issue/wen-42/fix-regression?tab=comments#top')).toEqual({
			kind: 'identifier',
			value: 'WEN-42',
		});
		expect(parseLinearIssueRef('https://linear.app/issue/ENG-7')).toEqual({ kind: 'identifier', value: 'ENG-7' });

		for (const bad of [
			'',
			'   ',
			'https://evil.example/acme/issue/WEN-123',
			'https://linear.app/acme/project/alpha',
			'not-an-issue',
			'12345',
		]) {
			expect(() => parseLinearIssueRef(bad), bad).toThrow();
		}
	});

	test('splitLinearLabelInputs splits comma-separated and repeated values while deduplicating', () => {
		expect(splitLinearLabelInputs(['Bug, Urgent', 'bug', '  P0 , , Urgent '])).toEqual(['Bug', 'Urgent', 'P0']);
		expect(splitLinearLabelInputs('a,b,a')).toEqual(['a', 'b']);
	});

	test('resolveTeamId resolves UUID, key, name, uses cache, and rejects ambiguous/missing teams', async () => {
		const service = createResolveServiceMock();
		const cache = createLinearResolveContext();

		// UUID fast-path makes zero network calls.
		expect(await resolveTeamId(service, UUID_TEAM_1, { cache })).toBe(UUID_TEAM_1);
		expect(service.listTeam).not.toHaveBeenCalled();

		expect(await resolveTeamId(service, 'wen', { cache })).toBe(UUID_TEAM_1);
		expect(await resolveTeamId(service, 'Engineering', { cache })).toBe(UUID_TEAM_2);
		expect(service.listTeam).toHaveBeenCalledTimes(1);

		await expect(resolveTeamId(service, 'UNKNOWN', { cache })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.NotFound,
		});

		// Ambiguous team name refuses to guess.
		service.listTeam.mockResolvedValueOnce({
			nodes: [
				{ id: UUID_TEAM_1, key: 'A', name: 'Platform', description: null },
				{ id: UUID_TEAM_2, key: 'B', name: 'Platform', description: null },
			],
			pageInfo,
		});
		await expect(resolveTeamId(service, 'Platform')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});
	});

	test('resolveStateId scopes to team, matches name or unique type, and rejects ambiguous types', async () => {
		const service = createResolveServiceMock();
		const cache = createLinearResolveContext();

		expect(await resolveStateId(service, 'WEN', UUID_STATE_1, { cache })).toBe(UUID_STATE_1);
		expect(service.listIssueState).not.toHaveBeenCalled();

		expect(await resolveStateId(service, 'WEN', 'in progress', { cache })).toBe(UUID_STATE_1);
		expect(await resolveStateId(service, UUID_TEAM_1, 'completed', { cache })).toBe(UUID_STATE_3);
		expect(service.listIssueState).toHaveBeenCalledTimes(1);

		// Two states have type 'started' -> ambiguous, must refuse.
		await expect(resolveStateId(service, UUID_TEAM_1, 'started', { cache })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});
		await expect(resolveStateId(service, UUID_TEAM_1, 'Missing State', { cache })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.NotFound,
		});
	});

	test('resolveUserId resolves UUID, @me/self, email, displayName, and rejects ambiguous users', async () => {
		const service = createResolveServiceMock();
		const cache = createLinearResolveContext();

		expect(await resolveUserId(service, UUID_USER_1, { cache })).toBe(UUID_USER_1);
		expect(service.whoami).not.toHaveBeenCalled();
		expect(service.listUser).not.toHaveBeenCalled();

		expect(await resolveUserId(service, '@me', { cache })).toBe(UUID_USER_1);
		expect(await resolveUserId(service, 'self', { cache })).toBe(UUID_USER_1);
		expect(service.whoami).toHaveBeenCalledTimes(1);

		expect(await resolveUserId(service, 'ALICE@EXAMPLE.COM', { cache })).toBe(UUID_USER_1);
		expect(service.listUser).toHaveBeenCalledWith(
			expect.objectContaining({ query: 'ALICE@EXAMPLE.COM' }),
			expect.any(Object),
		);

		// Name / displayName resolution scans the full untruncated user list without taking a narrow query shortcut.
		service.listUser.mockClear();
		service.listUser.mockResolvedValueOnce({
			nodes: [
				{ id: UUID_USER_1, name: 'Alice Chen', displayName: 'alice', email: 'alice@example.com', active: true },
				{ id: UUID_USER_2, name: 'Bob Lin', displayName: 'bobby', email: 'bob@example.com', active: true },
			],
			pageInfo,
		});
		expect(await resolveUserId(service, 'bobby', { cache })).toBe(UUID_USER_2);
		expect(service.listUser).toHaveBeenCalledExactlyOnceWith({ first: 100 }, { signal: undefined });

		// Ambiguity between user A's name and user C's displayName must be rejected even if a narrow query would only return A.
		const crossFieldService = createResolveServiceMock();
		crossFieldService.listUser.mockImplementation(async (input?: { query?: string }) => {
			const userA = { id: UUID_USER_1, name: 'bob', displayName: 'robert', email: 'a@example.com', active: true };
			const userC = { id: UUID_USER_2, name: 'Charlie', displayName: 'bob', email: 'c@example.com', active: true };
			if (input?.query) {
				// Simulate Linear's server-side filter which only searches `name` / `email`, missing userC's `displayName`.
				return { nodes: [userA], pageInfo };
			}
			return { nodes: [userA, userC], pageInfo };
		});
		await expect(resolveUserId(crossFieldService, 'bob')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});

		// Ambiguous duplicate names must fail without guessing.
		const ambiguousService = createResolveServiceMock();
		ambiguousService.listUser.mockResolvedValue({
			nodes: [
				{ id: UUID_USER_1, name: 'Alex', displayName: 'Alex', email: 'alex1@example.com', active: true },
				{ id: UUID_USER_2, name: 'Alex', displayName: 'Alex', email: 'alex2@example.com', active: true },
			],
			pageInfo,
		});
		await expect(resolveUserId(ambiguousService, 'Alex')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});
	});

	test('rejects truncated pagination (hasMore === true) instead of silently matching partial pages', async () => {
		const service = createResolveServiceMock();
		service.listTeam.mockResolvedValue({
			nodes: [{ id: UUID_TEAM_1, key: 'WEN', name: 'Wener Core', description: null }],
			pageInfo: { hasNextPage: true, endCursor: 'cursor-page-2' },
		});
		await expect(resolveTeamId(service, 'WEN', { maxPages: 1 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
			message: expect.stringMatching(/truncated.*UUID.*maxPages/u),
		});

		service.listUser.mockResolvedValue({
			nodes: [{ id: UUID_USER_1, name: 'bob', displayName: 'bob', email: 'bob@example.com', active: true }],
			pageInfo: { hasNextPage: true, endCursor: 'cursor-users-2' },
		});
		await expect(resolveUserId(service, 'bob', { maxPages: 1 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
			message: expect.stringMatching(/truncated.*UUID.*maxPages/u),
		});
	});

	test('resolveProjectId resolves UUID, slugId, URL slug fallback, name, and rejects ambiguity', async () => {
		const service = createResolveServiceMock();
		const cache = createLinearResolveContext();

		expect(await resolveProjectId(service, UUID_PROJECT_1, { cache })).toBe(UUID_PROJECT_1);
		expect(service.listProject).not.toHaveBeenCalled();

		expect(await resolveProjectId(service, 'proj-alpha', { cache })).toBe(UUID_PROJECT_1);
		expect(await resolveProjectId(service, 'b99001122', { cache })).toBe(UUID_PROJECT_2);
		expect(await resolveProjectId(service, 'alpha launch', { cache })).toBe(UUID_PROJECT_1);
		expect(service.listProject).toHaveBeenCalledTimes(1);

		service.listProject.mockResolvedValueOnce({
			nodes: [
				{
					id: UUID_PROJECT_1,
					slugId: 's1',
					name: 'Roadmap',
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
					url: 'https://linear.app/acme/project/roadmap-s1',
					teams: { nodes: [] },
				},
				{
					id: UUID_PROJECT_2,
					slugId: 's2',
					name: 'Roadmap',
					createdAt: '2026-01-01T00:00:00.000Z',
					updatedAt: '2026-01-01T00:00:00.000Z',
					url: 'https://linear.app/acme/project/roadmap-s2',
					teams: { nodes: [] },
				},
			],
			pageInfo,
		});
		await expect(resolveProjectId(service, 'Roadmap')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});
	});

	test('resolveLabelIds calls listLabels, preserves workspace+team scope, rejects ambiguity and truncation', async () => {
		const service = createResolveServiceMock();

		// All UUIDs -> zero network calls.
		expect(await resolveLabelIds(service, [UUID_LABEL_1, UUID_LABEL_2])).toEqual([UUID_LABEL_1, UUID_LABEL_2]);
		expect(service.listLabels).not.toHaveBeenCalled();

		// With teamId: team-scoped "Bug" breaks tie against workspace "Bug", and workspace "Urgent" is still found.
		expect(await resolveLabelIds(service, ['Bug, Urgent'], { teamId: UUID_TEAM_1 })).toEqual([
			UUID_LABEL_1,
			UUID_LABEL_3,
		]);
		expect(service.listLabels).toHaveBeenCalledTimes(1);

		// Another team's private label is excluded when teamId is specified.
		service.listLabels.mockResolvedValueOnce({
			nodes: [{ id: UUID_LABEL_1, name: 'Team2Only', team: { id: UUID_TEAM_2, key: 'ENG', name: 'Engineering' } }],
			pageInfo,
		});
		await expect(resolveLabelIds(service, ['Team2Only'], { teamId: UUID_TEAM_1 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.NotFound,
		});

		// Without teamId: two "Bug" labels are ambiguous and must fail.
		await expect(resolveLabelIds(service, ['Bug'])).rejects.toMatchObject({
			code: LinearServiceErrorCodes.ValidationFailed,
			message: expect.stringContaining('Ambiguous'),
		});

		// Truncated label pages fail closed.
		service.listLabels.mockResolvedValueOnce({
			nodes: [{ id: UUID_LABEL_3, name: 'Urgent', team: null }],
			pageInfo: { hasNextPage: true, endCursor: 'cursor-labels-2' },
		});
		await expect(resolveLabelIds(service, ['Urgent'], { maxPages: 1 })).rejects.toMatchObject({
			code: LinearServiceErrorCodes.OperationFailed,
			message: expect.stringMatching(/truncated.*UUID.*maxPages/u),
		});

		// Without listLabels/listLabel support, names fail explicitly while UUIDs still succeed.
		const noLabelList: Partial<Pick<LinearResolveService, 'listLabels' | 'listLabel'>> = {};
		expect(await resolveLabelIds(noLabelList, [UUID_LABEL_1])).toEqual([UUID_LABEL_1]);
		await expect(resolveLabelIds(noLabelList, ['Bug'])).rejects.toMatchObject({
			code: LinearServiceErrorCodes.InvalidRequest,
		});
	});

	test('resolveIssueId resolves UUID, identifier, Linear URL, and caches issue team', async () => {
		const service = createResolveServiceMock();
		const cache = createLinearResolveContext();

		expect(await resolveIssueId(service, UUID_ISSUE_1, { cache })).toBe(UUID_ISSUE_1);
		expect(service.getIssue).not.toHaveBeenCalled();

		expect(await resolveIssueId(service, 'https://linear.app/acme/issue/WEN-123/some-slug', { cache })).toBe(
			UUID_ISSUE_1,
		);
		expect(await resolveIssueId(service, 'wen-123', { cache })).toBe(UUID_ISSUE_1);
		expect(service.getIssue).toHaveBeenCalledTimes(1);
		expect(cache.issueTeamIds.get(UUID_ISSUE_1)).toBe(UUID_TEAM_1);
	});

	test('resolveCycleId and resolveMilestoneId support UUID fast-path and optional list hooks', async () => {
		const service = createResolveServiceMock();
		expect(await resolveCycleId(service, UUID_TEAM_1, UUID_CYCLE_1)).toBe(UUID_CYCLE_1);
		expect(await resolveCycleId(service, 'WEN', '12')).toBe(UUID_CYCLE_1);
		expect(await resolveCycleId(service, 'WEN', 'Sprint 12')).toBe(UUID_CYCLE_1);

		expect(await resolveMilestoneId(service, UUID_PROJECT_1, UUID_MILESTONE_1)).toBe(UUID_MILESTONE_1);
		expect(await resolveMilestoneId(service, 'proj-alpha', 'GA Release')).toBe(UUID_MILESTONE_1);

		const minimal: Pick<LinearResolveService, 'listTeam' | 'listProject'> = {
			listTeam: service.listTeam,
			listProject: service.listProject,
		};
		await expect(resolveCycleId(minimal, UUID_TEAM_1, '12')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.InvalidRequest,
		});
		await expect(resolveMilestoneId(minimal, UUID_PROJECT_1, 'GA Release')).rejects.toMatchObject({
			code: LinearServiceErrorCodes.InvalidRequest,
		});
	});

	test('flows modules remain strictly browser-safe (zero node: or cli/ imports)', () => {
		for (const file of ['pages.ts', 'resolve.ts', 'issue.ts']) {
			const abs = fileURLToPath(new URL(`./${file}`, import.meta.url));
			const source = readFileSync(abs, 'utf8');
			expect(source, file).not.toMatch(/from\s+['"]node:/u);
			expect(source, file).not.toMatch(/from\s+['"][^'"]*\/cli(?:\/|['"])/u);
		}
	});
});
