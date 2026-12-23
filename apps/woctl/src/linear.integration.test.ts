import type { ServiceRuntimeClient } from '@wener/common/service';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { createCli, type CliHost } from './createCli';

const methods = [
	'whoami',
	'getViewer',
	'listTeam',
	'listIssueState',
	'listUser',
	'listProject',
	'listIssue',
	'getIssue',
	'createIssue',
	'updateIssue',
	'archiveIssue',
	'unarchiveIssue',
	'deleteIssue',
	'addIssueLabel',
	'removeIssueLabel',
	'listComment',
	'createComment',
	'updateComment',
	'resolveComment',
	'unresolveComment',
	'deleteComment',
	'createAttachment',
	'updateAttachment',
	'deleteAttachment',
	'createIssueRelation',
	'deleteIssueRelation',
	'executeReadGraphql',
	'executeWriteGraphql',
	'introspectSchema',
	'searchIssues',
	'listMyIssues',
	'getTeam',
	'listTeamMembers',
	'getUser',
	'getProject',
	'listLabels',
	'listWorkflowStates',
	'listIssueRelations',
	'listIssueAttachments',
	'listIssueChildren',
	'listDocuments',
	'searchDocuments',
	'getDocument',
	'createDocument',
	'updateDocument',
	'deleteDocument',
	'listInitiatives',
	'getInitiative',
	'createInitiative',
	'updateInitiative',
	'archiveInitiative',
	'unarchiveInitiative',
	'deleteInitiative',
	'addInitiativeProject',
	'removeInitiativeProject',
	'listInitiativeUpdates',
	'createInitiativeUpdate',
	'listReleases',
	'getRelease',
	'createRelease',
	'updateRelease',
	'archiveRelease',
	'listReleasePipelines',
	'getReleasePipeline',
	'getOrganization',
	'getRateLimitStatus',
	'createProject',
	'updateProject',
	'archiveProject',
	'unarchiveProject',
	'deleteProject',
	'searchProjects',
	'listProjectStatuses',
	'listProjectLabels',
	'listProjectUpdates',
	'getProjectUpdate',
	'createProjectUpdate',
	'updateProjectUpdate',
	'archiveProjectUpdate',
	'listMilestones',
	'getMilestone',
	'createMilestone',
	'updateMilestone',
	'deleteMilestone',
	'listCycles',
	'getCycle',
	'createCycle',
	'updateCycle',
	'archiveCycle',
	'getLabel',
	'createLabel',
	'updateLabel',
	'deleteLabel',
	'requestFileUpload',
	'listNotifications',
	'getUnreadNotificationCount',
	'markNotificationRead',
	'archiveNotification',
	'listTemplates',
	'getTemplate',
	'listCustomViews',
	'listWebhooks',
	'createWebhook',
	'updateWebhook',
	'deleteWebhook',
	'listIssueHistory',
	'getIssueByBranch',
	'listAgentSessions',
	'getAgentSession',
	'createTeam',
	'updateTeam',
	'deleteTeam',
	'createWorkflowState',
	'updateWorkflowState',
	'archiveWorkflowState',
] as const;
const writes = new Set<string>([
	'createIssue',
	'updateIssue',
	'archiveIssue',
	'unarchiveIssue',
	'deleteIssue',
	'addIssueLabel',
	'removeIssueLabel',
	'createComment',
	'updateComment',
	'resolveComment',
	'unresolveComment',
	'deleteComment',
	'createAttachment',
	'updateAttachment',
	'deleteAttachment',
	'createIssueRelation',
	'deleteIssueRelation',
	'executeWriteGraphql',
	'createDocument',
	'updateDocument',
	'deleteDocument',
	'createInitiative',
	'updateInitiative',
	'archiveInitiative',
	'unarchiveInitiative',
	'deleteInitiative',
	'addInitiativeProject',
	'removeInitiativeProject',
	'createInitiativeUpdate',
	'createRelease',
	'updateRelease',
	'archiveRelease',
	'createProject',
	'updateProject',
	'archiveProject',
	'unarchiveProject',
	'deleteProject',
	'createProjectUpdate',
	'updateProjectUpdate',
	'archiveProjectUpdate',
	'createMilestone',
	'updateMilestone',
	'deleteMilestone',
	'createCycle',
	'updateCycle',
	'archiveCycle',
	'createLabel',
	'updateLabel',
	'deleteLabel',
	'requestFileUpload',
	'markNotificationRead',
	'archiveNotification',
	'createWebhook',
	'updateWebhook',
	'deleteWebhook',
	'createTeam',
	'updateTeam',
	'deleteTeam',
	'createWorkflowState',
	'updateWorkflowState',
	'archiveWorkflowState',
]);

function fixture(readOnly = true, writeText?: CliHost['writeText']) {
	const tools = Object.fromEntries(methods.map((name) => [name, { inputSchema: { type: 'object' }, annotations: { readOnlyHint: !writes.has(name) } }]));
	const getSchema = vi.fn<ServiceRuntimeClient['getSchema']>(async () => ({ tools }));
	const call = vi.fn<ServiceRuntimeClient['call']>(async ({ body }) => ({ operation: body.toolName, input: body.input }));
	const getEnv = vi.fn(() => { throw new Error('Credentials must stay lazy'); });
	const readText = vi.fn(async (value: string) => value.includes('filter.json') ? '{"priority":{"eq":1}}' : 'Example body');
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [{ name: 'work', type: 'linear', readOnly, options: { apiKey: '${env.EXAMPLE_LINEAR_KEY}' } }] }),
		runtime: { getSchema, call }, getEnv, readText, writeText,
	});
	const lines: string[] = [];
	const controller = new AbortController();
	const signal = controller.signal;
	return { cli, getSchema, call, getEnv, readText, lines, signal, controller, io: { signal, stdout: (line: string) => lines.push(line) } };
}

describe('Linear registered service commands', () => {
	it('discovers all eleven operations and commands without resolving credentials or creating clients', async () => {
		const { cli, getSchema, call, getEnv, readText, io } = fixture();
		const provider = cli.catalog().providers.find((provider) => provider.name === 'linear');
		expect(Object.keys(provider?.contract?.methods ?? {}).sort()).toEqual([...methods].sort());
		expect(Object.keys(provider?.tools ?? {}).sort()).toEqual([...methods].sort());
		expect(provider?.optionsSchema).toHaveProperty('properties.apiKey');
		expect((await cli.describe()).some((command) => command.name === 'linear')).toBe(true);
		for (const line of ['linear --help', 'linear issue create --help', 'linear --list-services --json', 'service type linear --typescript'])
			await cli.executeLine(line, io);
		expect(getSchema).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
	});

	it.each([
		['whoami', 'whoami'],
		['status', 'whoami'],
		['team ls --limit 2 --after cursor --include-archived', 'listTeam'],
		['state ls --team team-id --limit 2', 'listIssueState'],
		['user ls --query Ada', 'listUser'],
		['project ls --team team-id --query Launch', 'listProject'],
		['issue ls --team team-id --assignee user-id --state state-id --project project-id --query bug --updated-after 2026-01-01T00:00:00Z --filter @filter.json', 'listIssue'],
		['issue get EX-1', 'getIssue'],
		['issue create "Fix regression" --team 11111111-1111-4111-8111-111111111111 --description @body.md --yes', 'createIssue'],
		['issue update 22222222-2222-4222-8222-222222222222 --clear-assignee --clear-project --clear-due-date --yes', 'updateIssue'],
		['issue archive EX-1 --yes --confirm-high-risk', 'archiveIssue'],
		['issue unarchive EX-1 --yes --confirm-high-risk', 'unarchiveIssue'],
		['issue delete EX-1 --yes --confirm-high-risk', 'deleteIssue'],
		['issue add-label EX-1 33333333-3333-4333-8333-333333333333 --yes', 'addIssueLabel'],
		['issue remove-label EX-1 33333333-3333-4333-8333-333333333333 --yes', 'removeIssueLabel'],
		['issue link EX-1 https://github.com/org/repo/pull/42 --title "PR #42" --yes', 'createAttachment'],
		['issue relation add EX-1 blocks EX-2 --yes', 'createIssueRelation'],
		['issue relation delete rel-1 --yes --confirm-high-risk', 'deleteIssueRelation'],
		['comment ls EX-1 --limit 2 --after cursor', 'listComment'],
		['comment create EX-1 @body.md --parent-id parent-1 --yes', 'createComment'],
		['comment update comment-1 @body.md --yes', 'updateComment'],
		['comment resolve comment-1 --yes', 'resolveComment'],
		['comment unresolve comment-1 --yes', 'unresolveComment'],
		['comment delete comment-1 --yes --confirm-high-risk', 'deleteComment'],
		['attachment update att-1 --title "Updated" --yes', 'updateAttachment'],
		['attachment delete att-1 --yes --confirm-high-risk', 'deleteAttachment'],
	])('routes the complete source command: %s', async (command, method) => {
		const { cli, call, getEnv, lines, io, controller } = fixture(false);
		await cli.executeLine(`linear ${command} --json`, io);
		expect(call).toHaveBeenCalledWith({ params: { service: 'work' }, body: { toolName: method, input: expect.any(Object) } }, { signal: expect.any(AbortSignal) });
		expect(JSON.parse(lines.join(''))).toMatchObject({ operation: method });
		if (method === 'listIssue') expect(call.mock.calls[0]?.[0].body.input).toMatchObject({ filter: { priority: { eq: 1 } } });
		if (method === 'updateIssue') expect(call.mock.calls[0]?.[0].body.input).toMatchObject({ assigneeId: null, projectId: null, dueDate: null });
		expect(getEnv).not.toHaveBeenCalled();
		const cancellation = new Error('Fixture cancelled');
		controller.abort(cancellation);
		expect(call.mock.calls[0]?.[1]?.signal).toMatchObject({ aborted: true, reason: cancellation });
	});

	it.each([
		'issue create "Title" --team team-id --description @body.md',
		'issue update EX-1 --description @body.md',
		'comment create EX-1 @body.md',
	])('rejects mutation before reading files, credentials or tool schema: %s', async (command) => {
		for (const readOnly of [true, false]) {
			const { cli, getSchema, call, getEnv, readText, io } = fixture(readOnly);
			await expect(cli.executeLine(`linear ${command}`, io)).rejects.toThrow();
			expect(getSchema).not.toHaveBeenCalled();
			expect(call).not.toHaveBeenCalled();
			expect(getEnv).not.toHaveBeenCalled();
			expect(readText).not.toHaveBeenCalled();
		}
		const { cli, getSchema, call, readText, io } = fixture();
		await expect(cli.executeLine(`linear ${command} --yes`, io)).rejects.toThrow('read-only');
		expect(getSchema).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalled();
		expect(readText).not.toHaveBeenCalled();
	});

	it('hides unconfigured and disabled Linear commands while keeping static discovery', async () => {
		for (const services of [[], [{ name: 'work', type: 'linear', disabled: true }]]) {
			const cli = createCli({ config: createMemoryCliConfigStore({ services }) });
			expect(cli.catalog().commands.some((command) => command.name === 'linear')).toBe(true);
			expect((await cli.describe()).some((command) => command.name === 'linear')).toBe(false);
			await expect(cli.executeLine('linear status', { signal: new AbortController().signal, stdout: () => undefined })).rejects.toThrow('No enabled linear service is configured');
		}
	});

	it('preserves formatted file output and validates host support before executing a mutation', async () => {
		const unsupported = fixture(false);
		await expect(unsupported.cli.executeLine('linear issue create "Title" --team team-id --description @body.md --yes --output-file result.json', unsupported.io)).rejects.toThrow('Host does not support file output');
		expect(unsupported.readText).not.toHaveBeenCalled();
		expect(unsupported.getSchema).not.toHaveBeenCalled();
		expect(unsupported.call).not.toHaveBeenCalled();
		const writeText = vi.fn<NonNullable<CliHost['writeText']>>(async () => undefined);
		const supported = fixture(true, writeText);
		await supported.cli.executeLine('linear issue get EX-1 --json --output-file result.json', supported.io);
		expect(supported.lines).toEqual([]);
		expect(JSON.parse(writeText.mock.calls[0]![1])).toEqual({ operation: 'getIssue', input: { id: 'EX-1' } });
		expect(writeText).toHaveBeenCalledWith('result.json', expect.any(String), { signal: supported.signal });
		await supported.cli.executeLine('linear status --json --output-file -', supported.io);
		expect(supported.lines).toHaveLength(1);
		expect(writeText).toHaveBeenCalledTimes(1);
	});

	it('runs --dry-run previews locally on read-only services with zero runtime, schema, or env access', async () => {
		const { cli, getSchema, call, getEnv, lines, io } = fixture(true);
		await cli.executeLine('linear issue create "Private bug" --team team-1 --description @body.md --dry-run --json', io);
		expect(getSchema).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		const preview = JSON.parse(lines.join(''));
		expect(preview).toMatchObject({
			dryRun: true,
			operation: 'createIssue',
			kind: 'mutation',
			risk: 'write',
			variables: {
				input: {
					teamId: '<redacted>',
					title: '<redacted>',
					description: '<redacted>',
				},
			},
		});
		expect(JSON.stringify(preview)).not.toContain('Private bug');
		expect(JSON.stringify(preview)).not.toContain('Example body');
	});

	it('returns exit code 3 with a continuation hint when a table list has more pages', async () => {
		const { cli, call, io } = fixture(true);
		call.mockResolvedValueOnce({
			nodes: [{ id: 't1', key: 'ENG', name: 'Engineering', description: null }],
			pageInfo: { hasNextPage: true, endCursor: 'cursor-next' },
		});
		const stderr: string[] = [];
		const ctx = { ...io, stderr: (line: string) => stderr.push(line) };
		const result = await cli.executeLine('linear team list --output table', ctx);
		expect(result.exitCode).toBe(3);
		expect(stderr.join('\n')).toContain('--after cursor-next');
	});

	it('uses compact full JSON with pagination for an agent and honors explicit table and field projections', async () => {
		const { cli, call, io, lines } = fixture(true);
		const page = {
			nodes: [{ id: 't1', key: 'ENG', name: 'Engineering', description: null }],
			pageInfo: { hasNextPage: true, endCursor: 'cursor-next' },
		};
		call.mockResolvedValue(page);
		const stderr: string[] = [];
		const ctx = { ...io, outputDefaults: { format: 'json', compact: true } as const, stderr: (line: string) => stderr.push(line) };
		expect(await cli.executeLine('linear team list', ctx)).toEqual({ exitCode: 0 });
		expect(lines.at(-1)).toBe(`${JSON.stringify(page)}\n`);
		expect(stderr).toEqual([]);
		expect(await cli.executeLine('linear team list --output table', ctx)).toEqual({ exitCode: 3 });
		expect(stderr.at(-1)).toContain('--after cursor-next');
		expect(await cli.executeLine('linear team list --format pageInfo.endCursor', ctx)).toEqual({ exitCode: 3 });
		expect(JSON.parse(lines.at(-1)!)).toEqual({ 'pageInfo.endCursor': 'cursor-next' });
		expect(stderr.at(-1)).toContain('--after cursor-next');
		expect(await cli.executeLine('linear team list --json', ctx)).toEqual({ exitCode: 0 });
		expect(lines.at(-1)).toBe(`${JSON.stringify(page, null, 2)}\n`);
	});

	it('blocks mutation bypass via service call executeReadGraphql preflight and previews linear api --dry-run locally', async () => {
		const { cli, getSchema, call, getEnv, lines, io } = fixture(true);
		await expect(
			cli.executeLine(
				`service call work executeReadGraphql --input '{"query":"mutation { issueDelete(id: \\"1\\") { success } }"}'`,
				io,
			),
		).rejects.toThrow('executeWriteGraphql');
		expect(call).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();

		getSchema.mockClear();
		await cli.executeLine(
			`linear api 'mutation($id: String!) { issueDelete(id: $id) { success } }' -F id=secret-id --dry-run --json`,
			io,
		);
		expect(getSchema).not.toHaveBeenCalled();
		expect(call).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		const preview = JSON.parse(lines.join(''));
		expect(preview).toMatchObject({
			dryRun: true,
			operation: 'executeWriteGraphql',
			kind: 'mutation',
			risk: 'high-risk-write',
			variables: { id: '<redacted>' },
		});
		expect(JSON.stringify(preview)).not.toContain('secret-id');
	});
});
