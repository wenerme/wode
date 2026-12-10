import { vi } from 'vitest';
import { Cli, type CliContext } from '../../../cli/Cli';
import { createServiceCliCommand } from '../../cli/createServiceCliCommand';
import type { ServiceCliOperation, ServiceCliOptions } from '../../cli/ServiceCliDefinition';
import type { LinearServiceClient } from '../client';
import { LinearCliDefinition } from './commands';

export const linearToolNames = [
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

export function createLinearClientFixture() {
	const method = () => vi.fn(async () => ({}) as never);
	return {
		whoami: method(),
		getViewer: method(),
		listTeam: method(),
		listIssueState: method(),
		listUser: method(),
		listProject: method(),
		listIssue: method(),
		getIssue: method(),
		createIssue: method(),
		updateIssue: method(),
		archiveIssue: method(),
		unarchiveIssue: method(),
		deleteIssue: method(),
		addIssueLabel: method(),
		removeIssueLabel: method(),
		listComment: method(),
		createComment: method(),
		updateComment: method(),
		resolveComment: method(),
		unresolveComment: method(),
		deleteComment: method(),
		createAttachment: method(),
		updateAttachment: method(),
		deleteAttachment: method(),
		createIssueRelation: method(),
		deleteIssueRelation: method(),
		executeReadGraphql: method(),
		executeWriteGraphql: method(),
		introspectSchema: method(),
		searchIssues: method(),
		listMyIssues: method(),
		getTeam: method(),
		listTeamMembers: method(),
		getUser: method(),
		getProject: method(),
		listLabels: method(),
		listWorkflowStates: method(),
		listIssueRelations: method(),
		listIssueAttachments: method(),
		listIssueChildren: method(),
		listDocuments: method(),
		searchDocuments: method(),
		getDocument: method(),
		createDocument: method(),
		updateDocument: method(),
		deleteDocument: method(),
		listInitiatives: method(),
		getInitiative: method(),
		createInitiative: method(),
		updateInitiative: method(),
		archiveInitiative: method(),
		unarchiveInitiative: method(),
		deleteInitiative: method(),
		addInitiativeProject: method(),
		removeInitiativeProject: method(),
		listInitiativeUpdates: method(),
		createInitiativeUpdate: method(),
		listReleases: method(),
		getRelease: method(),
		createRelease: method(),
		updateRelease: method(),
		archiveRelease: method(),
		listReleasePipelines: method(),
		getReleasePipeline: method(),
		getOrganization: method(),
		getRateLimitStatus: method(),
		createProject: method(),
		updateProject: method(),
		archiveProject: method(),
		unarchiveProject: method(),
		deleteProject: method(),
		searchProjects: method(),
		listProjectStatuses: method(),
		listProjectLabels: method(),
		listProjectUpdates: method(),
		getProjectUpdate: method(),
		createProjectUpdate: method(),
		updateProjectUpdate: method(),
		archiveProjectUpdate: method(),
		listMilestones: method(),
		getMilestone: method(),
		createMilestone: method(),
		updateMilestone: method(),
		deleteMilestone: method(),
		listCycles: method(),
		getCycle: method(),
		createCycle: method(),
		updateCycle: method(),
		archiveCycle: method(),
		getLabel: method(),
		createLabel: method(),
		updateLabel: method(),
		deleteLabel: method(),
		requestFileUpload: method(),
		listNotifications: method(),
		getUnreadNotificationCount: method(),
		markNotificationRead: method(),
		archiveNotification: method(),
		listTemplates: method(),
		getTemplate: method(),
		listCustomViews: method(),
		listWebhooks: method(),
		createWebhook: method(),
		updateWebhook: method(),
		deleteWebhook: method(),
		listIssueHistory: method(),
		getIssueByBranch: method(),
		listAgentSessions: method(),
		getAgentSession: method(),
		createTeam: method(),
		updateTeam: method(),
		deleteTeam: method(),
		createWorkflowState: method(),
		updateWorkflowState: method(),
		archiveWorkflowState: method(),
	} satisfies LinearServiceClient;
}

export function linearOperation(name: string): ServiceCliOperation<LinearServiceClient> {
	const found = LinearCliDefinition.commands.find(
		(item) => `${'group' in item ? `${item.group} ` : ''}${item.name}` === name,
	);
	if (!found) throw new Error(`Missing operation: ${name}`);
	return found;
}

/** A virtual host: no config, filesystem, environment, or backend access. */
export function createLinearCliFixture(
	options: { readOnly?: boolean; files?: Record<string, string | Uint8Array>; defaultTeam?: string } = {},
) {
	const readOnly = options.readOnly === true;
	const serviceConfig = options.defaultTeam ? Object.freeze({ defaultTeam: options.defaultTeam }) : undefined;
	const client = createLinearClientFixture();
	const createClient = vi.fn(() => client);
	const readText = vi.fn(
		async (value: string, _context: CliContext, limits?: { label?: string; maxBytes?: number }) => {
			const content = value.startsWith('@') ? options.files?.[value.slice(1)] : value;
			if (content === undefined) throw new Error('Fixture file unavailable');
			const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
			if (limits?.maxBytes !== undefined && bytes.byteLength > limits.maxBytes) {
				throw new Error(`${limits.label} exceeds ${limits.maxBytes} bytes`);
			}
			try {
				return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
			} catch {
				throw new Error('Fixture input must contain valid UTF-8');
			}
		},
	);
	const readBytes = vi.fn(
		async (value: string, _context: CliContext, limits?: { label?: string; maxBytes?: number }) => {
			if (!value.startsWith('@')) throw new Error('Binary input must be @file');
			const content = options.files?.[value.slice(1)];
			if (content === undefined) throw new Error('Fixture file unavailable');
			const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
			if (limits?.maxBytes !== undefined && bytes.byteLength > limits.maxBytes) {
				throw new Error(`${limits.label} exceeds ${limits.maxBytes} bytes`);
			}
			return bytes;
		},
	);
	const openBytes = vi.fn(async (value: string) => {
		if (!value.startsWith('@')) throw new Error('Ranged binary input must be @file');
		const content = options.files?.[value.slice(1)];
		if (content === undefined) throw new Error('Fixture file unavailable');
		const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
		return {
			size: bytes.byteLength,
			read: vi.fn(async (offset: number, length: number) => bytes.subarray(offset, offset + length)),
			stat: vi.fn(async () => ({ size: bytes.byteLength })),
			close: vi.fn(async () => undefined),
		};
	});
	const emit =
		vi.fn<(result: unknown, options: ServiceCliOptions, operation: ServiceCliOperation<LinearServiceClient>) => void>();
	const root = vi.fn(async (_options: ServiceCliOptions, context: CliContext, help: string) => {
		context.stdout(help);
	});
	const cli = new Cli('test');
	cli.add(
		createServiceCliCommand(LinearCliDefinition, {
			options: [
				{ name: 'context', description: 'Fixture context' },
				{ name: 'service', description: 'Fixture service' },
				{ name: 'list-services', description: 'Fixture candidates', type: 'boolean' },
			],
			readText,
			readBytes,
			openBytes,
			root,
			async run(operation, runOptions, context: CliContext, prepare) {
				const isLocal = operation.localOptions?.some((name) => runOptions[name] === true) === true;
				if (isLocal) {
					const invoke = await prepare({ readOnly, config: serviceConfig });
					if (!invoke.local) throw new Error('Local preview entry is missing');
					emit(await invoke.local({ signal: context.signal }), runOptions, operation);
					return;
				}
				if (operation.mutating && runOptions.yes !== true) {
					// Confirmation also remains enforced by the definition when used directly.
					throw new Error('Linear mutation requires --yes');
				}
				if (operation.mutating && readOnly) throw new Error('Linear service is read-only');
				const invoke = await prepare({ readOnly, config: serviceConfig });
				emit(await invoke(createClient(), { signal: context.signal }), runOptions, operation);
			},
		}),
	);
	const context: CliContext = { stdout: vi.fn(), stderr: vi.fn(), signal: new AbortController().signal };
	return { cli, client, context, readText, readBytes, openBytes, createClient, emit, root };
}
