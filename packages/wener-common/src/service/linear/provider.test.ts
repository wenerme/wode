import { describe, expect, test, vi } from 'vitest';
import { toJsonSchema } from '../../schema';
import { type ServiceProviderDefinition, ServiceRegistry } from '../registry';
import { createServiceProviderAdapter } from '../runtime/createServiceProviderAdapter';
import { getServiceOptionsJsonSchema } from '../runtime/getServiceOptionsJsonSchema';
import { LinearServiceOptionsSchema } from './config';
import type { ILinearService } from './ILinearService';
import {
	LinearMethodInputs,
	LinearMethodOutputs,
	LinearServiceContract,
	LinearStaticServiceContract,
	LinearTools,
} from './LinearServiceContract';
import { LinearServiceProvider } from './LinearServiceProvider';
import { adapter, comment, issue, pageInfo, viewer } from './linear.fixture';
import { LinearOperations } from './operations';

describe('Linear provider contract and operations', () => {
	test('all contracts expose complete input/output JSON schemas and mutation annotations', () => {
		const names = [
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
		];
		const writeNames = new Set([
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
		for (const object of [
			LinearServiceContract,
			LinearOperations,
			LinearTools,
			LinearMethodInputs,
			LinearMethodOutputs,
		])
			expect(Object.keys(object)).toEqual(names);
		for (const name of names as (keyof typeof LinearTools)[]) {
			expect(toJsonSchema(LinearServiceContract[name]['~orpc'].inputSchema!)).toHaveProperty('type', 'object');
			expect(toJsonSchema(LinearServiceContract[name]['~orpc'].outputSchema!)).toHaveProperty('type', 'object');
			const isWrite = writeNames.has(name);
			expect(LinearTools[name].annotations?.readOnlyHint).toBe(!isWrite);
			if (isWrite) expect(LinearTools[name].annotations?.supportsDryRun).toBe(true);
		}
		expect(LinearTools.listIssue.inputSchema.properties).toHaveProperty('filter');
		expect(LinearTools.getIssue.outputSchema?.properties).toHaveProperty('labels');
		expect(LinearTools.listProject.outputSchema?.properties).toHaveProperty('pageInfo');
		expect(LinearTools.updateIssue.annotations?.destructiveHint).toBe(true);
	});
	test('schema discovery remains lazy and publishes sensitive options metadata', async () => {
		const getEnv = vi.fn(() => 'example-secret');
		const fetch = vi.fn<typeof globalThis.fetch>();
		const config = {
			provider: 'linear',
			readOnly: true,
			baseUrl: 'https://example.test/graphql',
			options: { apiKey: '${env.LINEAR_EXAMPLE_KEY}' },
		};
		const definition = createServiceProviderAdapter(LinearServiceProvider);
		const client = await definition.create({
			name: 'issues',
			config,
			context: { services: { issues: config } },
			fetch,
			getEnv,
		});
		expect((await client.getSchema()).tools).toEqual(LinearTools);
		expect(definition.contract).toBe(LinearStaticServiceContract);
		expect(getServiceOptionsJsonSchema(LinearServiceOptionsSchema)?.properties).toMatchObject({
			apiKey: { 'x-sensitive': true },
			accessToken: { 'x-sensitive': true },
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		await client.close?.();
	});
	test.each(['unknown', 'input', 'cancelled', 'readOnly'])(
		'rejects %s before secrets or network access',
		async (kind) => {
			const getEnv = vi.fn(() => 'example-secret');
			const fetch = vi.fn<typeof globalThis.fetch>();
			const config = {
				provider: 'linear',
				readOnly: true,
				baseUrl: 'https://example.test/graphql',
				options: { apiKey: '${env.LINEAR_EXAMPLE_KEY}' },
			};
			const client = await createServiceProviderAdapter(LinearServiceProvider).create({
				name: 'issues',
				config,
				context: { services: { issues: config } },
				fetch,
				getEnv,
			});
			const signal = kind === 'cancelled' ? AbortSignal.abort() : undefined;
			const method = kind === 'unknown' ? 'missing' : kind === 'readOnly' ? 'createIssue' : 'getIssue';
			const input =
				kind === 'input' ? { id: '' } : kind === 'readOnly' ? { teamId: 'team-id', title: 'Title' } : { id: 'DEMO-1' };
			await expect(client.call(method, input, { signal })).rejects.toThrow();
			expect(getEnv).not.toHaveBeenCalled();
			expect(fetch).not.toHaveBeenCalled();
			await client.close?.();
		},
	);
	test('all registered operations invoke the typed capability and forward signal', async () => {
		const transport = adapter();
		const service: ILinearService = {
			...transport,
			whoami: vi.fn(async () => viewer),
			getViewer: vi.fn(async () => viewer),
			executeReadGraphql: vi.fn(async () => ({ data: { viewer } })),
			executeWriteGraphql: vi.fn(async () => ({ data: { issueDelete: { success: true } } })),
			introspectSchema: vi.fn(async () => ({ schema: { queryType: { name: 'Query' }, types: [] } })),
			type: 'linear',
			readOnly: false,
		};
		const definition: ServiceProviderDefinition<ILinearService> = {
			...LinearServiceProvider,
			create: () => ({ linear: service }),
		};
		const registry = new ServiceRegistry({
			context: { services: { issues: { provider: 'linear', readOnly: false } } },
		});
		registry.register(definition);
		const options = { signal: new AbortController().signal };
		await LinearOperations.whoami.execute(registry, 'issues', {}, options);
		expect(service.whoami).toHaveBeenCalledExactlyOnceWith({}, options);
		await LinearOperations.getViewer.execute(registry, 'issues', {}, options);
		expect(service.getViewer).toHaveBeenCalledExactlyOnceWith({}, options);
		for (const entry of [
			{ name: 'listTeam', input: {} },
			{ name: 'listIssueState', input: { teamId: 'team-id' } },
			{ name: 'listUser', input: {} },
			{ name: 'listProject', input: {} },
			{ name: 'listIssue', input: {} },
			{ name: 'getIssue', input: { id: 'DEMO-1' } },
			{ name: 'createIssue', input: { teamId: 'team-id', title: 'Title' } },
			{ name: 'updateIssue', input: { id: 'DEMO-1', title: 'Title' } },
			{ name: 'listComment', input: { issueId: 'DEMO-1' } },
			{ name: 'createComment', input: { issueId: 'DEMO-1', body: 'Body' } },
		] as const) {
			await LinearOperations[entry.name].execute(registry, 'issues', entry.input, options);
			expect(service[entry.name]).toHaveBeenCalledExactlyOnceWith(
				LinearMethodInputs[entry.name].parse(entry.input),
				options,
			);
		}
		await registry.close();
		expect(service.close).toHaveBeenCalledOnce();
	});
	test('full GraphQL provider pipeline supports all eleven operations and lazy env lookup', async () => {
		const getEnv = vi.fn(() => 'example-secret');
		const fetch = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
			expect(url).toBe('https://example.test/graphql');
			expect(new Headers(init?.headers).get('authorization')).toBe('example-secret');
			return new Response(
				JSON.stringify({
					data: {
						viewer,
						teams: { nodes: [], pageInfo },
						team: { states: { nodes: [], pageInfo } },
						users: { nodes: [], pageInfo },
						projects: { nodes: [], pageInfo },
						issues: { nodes: [issue()], pageInfo },
						issue: { ...issue(), comments: { nodes: [comment], pageInfo } },
						issueCreate: { success: true, issue: issue() },
						issueUpdate: { success: true, issue: issue() },
						commentCreate: { success: true, comment },
					},
				}),
			);
		});
		const config = {
			provider: 'linear',
			readOnly: false,
			baseUrl: 'https://example.test/graphql',
			options: { apiKey: '${env.LINEAR_EXAMPLE_KEY}' },
		};
		const client = await createServiceProviderAdapter(LinearServiceProvider).create({
			name: 'issues',
			config,
			context: { services: { issues: config } },
			fetch,
			getEnv,
		});
		expect(getEnv).not.toHaveBeenCalled();
		for (const [name, input] of Object.entries({
			whoami: {},
			getViewer: {},
			listTeam: {},
			listIssueState: { teamId: 'team-id' },
			listUser: {},
			listProject: {},
			listIssue: {},
			getIssue: { id: 'DEMO-1' },
			createIssue: { teamId: 'team-id', title: 'Title' },
			updateIssue: { id: 'DEMO-1', title: 'Title' },
			listComment: { issueId: 'DEMO-1' },
			createComment: { issueId: 'DEMO-1', body: 'Body' },
		})) {
			const result = await client.call(name, input);
			expect(LinearMethodOutputs[name as keyof typeof LinearMethodOutputs].safeParse(result).success).toBe(true);
		}
		expect(fetch).toHaveBeenCalledTimes(12);
		expect(getEnv).toHaveBeenCalledExactlyOnceWith('LINEAR_EXAMPLE_KEY');
		await client.close?.();
	});
	test('dryRun preview never leaks custom private baseUrl', async () => {
		const fetch = vi.fn<typeof globalThis.fetch>();
		const getEnv = vi.fn(() => 'example-secret');
		const privateUrl = 'https://private.internal/secret-linear-gateway/graphql';
		const config = {
			provider: 'linear',
			readOnly: true,
			baseUrl: privateUrl,
			options: { apiKey: '${env.LINEAR_EXAMPLE_KEY}' },
		};
		const client = await createServiceProviderAdapter(LinearServiceProvider).create({
			name: 'issues',
			config,
			context: { services: { issues: config } },
			fetch,
			getEnv,
		});
		const readPreview = await client.call('executeReadGraphql', { query: '{ viewer { id } }', dryRun: true });
		expect(JSON.stringify(readPreview)).not.toContain(privateUrl);
		expect(readPreview).toMatchObject({ dryRun: true, endpoint: 'https://api.linear.app/graphql' });
		const writePreview = await client.call('createIssue', { teamId: 'team-id', title: 'T', dryRun: true });
		expect(JSON.stringify(writePreview)).not.toContain(privateUrl);
		expect(writePreview).toMatchObject({ dryRun: true, endpoint: 'https://api.linear.app/graphql' });
		expect(fetch).not.toHaveBeenCalled();
		await client.close?.();
	});
});
