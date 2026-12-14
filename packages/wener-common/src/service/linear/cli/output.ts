import type { CliTable } from '../../../cli/render/CliTable';

export type LinearCliOutputKind =
	| 'viewer'
	| 'teams'
	| 'team'
	| 'states'
	| 'state'
	| 'users'
	| 'user'
	| 'projects'
	| 'project'
	| 'labels'
	| 'issues'
	| 'issue'
	| 'relations'
	| 'attachments'
	| 'comments'
	| 'comment'
	| 'archiveResult'
	| 'deleteResult'
	| 'entityArchiveResult'
	| 'projectStatuses'
	| 'projectLabels'
	| 'projectUpdates'
	| 'projectUpdate'
	| 'milestones'
	| 'milestone'
	| 'cycles'
	| 'cycle'
	| 'label'
	| 'attachment'
	| 'relation'
	| 'documents'
	| 'document'
	| 'initiatives'
	| 'initiative'
	| 'initiativeProject'
	| 'initiativeUpdates'
	| 'initiativeUpdate'
	| 'releases'
	| 'release'
	| 'releasePipelines'
	| 'releasePipeline'
	| 'organization'
	| 'rateLimit'
	| 'notifications'
	| 'notification'
	| 'unreadNotificationCount'
	| 'templates'
	| 'template'
	| 'customViews'
	| 'webhooks'
	| 'webhook'
	| 'issueHistory'
	| 'issueByBranch'
	| 'agentSessions'
	| 'agentSession'
	| 'batchResult';

export const LinearCliOutputColumns: Record<LinearCliOutputKind, string[]> = {
	viewer: ['id', 'name', 'displayName', 'email', 'active'],
	teams: ['key', 'name', 'description', 'id'],
	team: ['key', 'name', 'description', 'id'],
	states: ['name', 'type', 'position', 'color', 'id'],
	state: ['name', 'type', 'position', 'color', 'team', 'id'],
	users: ['name', 'displayName', 'email', 'active', 'id'],
	user: ['name', 'displayName', 'email', 'active', 'id'],
	projects: ['name', 'status.name', 'priority', 'health', 'startDate', 'targetDate', 'updatedAt', 'id'],
	project: ['name', 'status.name', 'priority', 'health', 'startDate', 'targetDate', 'updatedAt', 'id'],
	projectStatuses: ['name', 'type', 'position', 'color', 'indefinite', 'id'],
	projectLabels: ['name', 'color', 'isGroup', 'parent', 'description', 'id'],
	projectUpdates: ['health', 'project', 'user', 'body', 'updatedAt', 'id'],
	projectUpdate: ['health', 'project', 'user', 'body', 'updatedAt', 'url'],
	milestones: ['name', 'status', 'progress', 'targetDate', 'project', 'id'],
	milestone: ['name', 'status', 'progress', 'targetDate', 'project', 'description', 'id'],
	cycles: ['number', 'name', 'team', 'startsAt', 'endsAt', 'progress', 'isActive', 'id'],
	cycle: ['number', 'name', 'team', 'startsAt', 'endsAt', 'completedAt', 'progress', 'id'],
	labels: ['name', 'color', 'team', 'isGroup', 'description', 'id'],
	label: ['name', 'color', 'team', 'isGroup', 'description', 'id'],
	issues: ['identifier', 'title', 'state', 'priority', 'assignee', 'project', 'updatedAt', 'id'],
	issue: ['identifier', 'title', 'state', 'priority', 'assignee', 'project', 'updatedAt', 'url'],
	relations: ['direction', 'type', 'issue', 'relatedIssue', 'id'],
	attachments: ['title', 'url', 'sourceType', 'creator', 'updatedAt', 'id'],
	comments: ['createdAt', 'user', 'body', 'id'],
	comment: ['createdAt', 'user', 'body', 'id'],
	archiveResult: ['success', 'identifier', 'title', 'id'],
	deleteResult: ['success', 'entityId'],
	entityArchiveResult: ['success', 'id', 'name'],
	attachment: ['title', 'subtitle', 'url', 'sourceType', 'id'],
	relation: ['type', 'issue', 'relatedIssue', 'id'],
	documents: ['title', 'project', 'initiative', 'creator', 'updatedAt', 'id'],
	document: ['title', 'project', 'initiative', 'creator', 'updatedAt', 'url', 'id'],
	initiatives: ['name', 'status', 'health', 'owner', 'targetDate', 'updatedAt', 'id'],
	initiative: ['name', 'status', 'health', 'owner', 'targetDate', 'updatedAt', 'url', 'id'],
	initiativeProject: ['initiative', 'project', 'sortOrder', 'id'],
	initiativeUpdates: ['createdAt', 'health', 'user', 'body', 'id'],
	initiativeUpdate: ['createdAt', 'health', 'user', 'body', 'url', 'id'],
	releases: ['name', 'version', 'pipeline', 'stage', 'commitSha', 'updatedAt', 'id'],
	release: ['name', 'version', 'pipeline', 'stage', 'commitSha', 'updatedAt', 'id'],
	releasePipelines: ['name', 'slugId', 'stages', 'updatedAt', 'id'],
	releasePipeline: ['name', 'slugId', 'stages', 'updatedAt', 'id'],
	organization: ['name', 'urlKey', 'userCount', 'createdIssueCount', 'releaseChannel', 'id'],
	rateLimit: ['kind', 'type', 'remainingAmount', 'allowedAmount', 'requestedAmount', 'period', 'reset'],
	notifications: ['type', 'category', 'title', 'readAt', 'createdAt', 'id'],
	notification: ['type', 'category', 'title', 'subtitle', 'readAt', 'createdAt', 'id'],
	unreadNotificationCount: ['notificationsUnreadCount'],
	templates: ['name', 'type', 'team', 'description', 'updatedAt', 'id'],
	template: ['name', 'type', 'team', 'description', 'updatedAt', 'id'],
	customViews: ['name', 'modelName', 'shared', 'team', 'owner', 'updatedAt', 'id'],
	webhooks: ['label', 'url', 'enabled', 'resourceTypes', 'team', 'updatedAt', 'id'],
	webhook: ['label', 'url', 'enabled', 'resourceTypes', 'team', 'updatedAt', 'id'],
	issueHistory: ['createdAt', 'actor', 'change', 'id'],
	issueByBranch: ['identifier', 'title', 'state', 'priority', 'assignee', 'project', 'updatedAt', 'url'],
	agentSessions: ['status', 'type', 'issue', 'summary', 'updatedAt', 'id'],
	agentSession: ['status', 'type', 'issue', 'summary', 'startedAt', 'endedAt', 'id'],
	batchResult: ['status', 'id', 'detail'],
};

const outputKinds: Record<string, LinearCliOutputKind> = {
	whoami: 'viewer',
	status: 'viewer',
	'team list': 'teams',
	'team get': 'team',
	'team members': 'users',
	'state list': 'states',
	'user list': 'users',
	'user get': 'user',
	'project list': 'projects',
	'project get': 'project',
	'project search': 'projects',
	'project create': 'project',
	'project update': 'project',
	'project archive': 'entityArchiveResult',
	'project unarchive': 'entityArchiveResult',
	'project delete': 'entityArchiveResult',
	'project status list': 'projectStatuses',
	'project label list': 'projectLabels',
	'project-update list': 'projectUpdates',
	'project-update get': 'projectUpdate',
	'project-update create': 'projectUpdate',
	'project-update update': 'projectUpdate',
	'project-update archive': 'entityArchiveResult',
	'milestone list': 'milestones',
	'milestone get': 'milestone',
	'milestone create': 'milestone',
	'milestone update': 'milestone',
	'milestone delete': 'deleteResult',
	'cycle list': 'cycles',
	'cycle get': 'cycle',
	'cycle create': 'cycle',
	'cycle update': 'cycle',
	'cycle archive': 'entityArchiveResult',
	'label list': 'labels',
	'label get': 'label',
	'label create': 'label',
	'label update': 'label',
	'label delete': 'deleteResult',
	'issue list': 'issues',
	'issue mine': 'issues',
	'issue search': 'issues',
	'issue children': 'issues',
	'issue get': 'issue',
	'issue create': 'issue',
	'issue update': 'issue',
	'issue archive': 'archiveResult',
	'issue unarchive': 'archiveResult',
	'issue delete': 'archiveResult',
	'issue add-label': 'issue',
	'issue remove-label': 'issue',
	'issue link': 'attachment',
	'issue relation list': 'relations',
	'issue relation add': 'relation',
	'issue relation delete': 'deleteResult',
	'attachment list': 'attachments',
	'comment list': 'comments',
	'comment create': 'comment',
	'comment update': 'comment',
	'comment resolve': 'comment',
	'comment unresolve': 'comment',
	'comment delete': 'deleteResult',
	'attachment update': 'attachment',
	'attachment delete': 'deleteResult',
	'document list': 'documents',
	'document search': 'documents',
	'document get': 'document',
	'document create': 'document',
	'document update': 'document',
	'document delete': 'archiveResult',
	'initiative list': 'initiatives',
	'initiative get': 'initiative',
	'initiative create': 'initiative',
	'initiative update': 'initiative',
	'initiative archive': 'archiveResult',
	'initiative unarchive': 'archiveResult',
	'initiative delete': 'deleteResult',
	'initiative add-project': 'initiativeProject',
	'initiative remove-project': 'deleteResult',
	'initiative-update list': 'initiativeUpdates',
	'initiative-update create': 'initiativeUpdate',
	'release list': 'releases',
	'release get': 'release',
	'release create': 'release',
	'release update': 'release',
	'release archive': 'archiveResult',
	'release-pipeline list': 'releasePipelines',
	'release-pipeline get': 'releasePipeline',
	'org get': 'organization',
	'rate-limit': 'rateLimit',
	'issue attach': 'attachment',
	'issue batch-update': 'batchResult',
	'issue batch-archive': 'batchResult',
	'issue history': 'issueHistory',
	'issue branch': 'issueByBranch',
	'notification list': 'notifications',
	'notification unread-count': 'unreadNotificationCount',
	'notification mark-read': 'notification',
	'notification archive': 'archiveResult',
	'template list': 'templates',
	'template get': 'template',
	'view list': 'customViews',
	'webhook list': 'webhooks',
	'webhook create': 'webhook',
	'webhook update': 'webhook',
	'webhook delete': 'deleteResult',
	'agent-session list': 'agentSessions',
	'agent-session get': 'agentSession',
	'team create': 'team',
	'team update': 'team',
	'team delete': 'deleteResult',
	'state create': 'state',
	'state update': 'state',
	'state archive': 'archiveResult',
};

export function linearCliOutputKind(operation: string): LinearCliOutputKind {
	const kind = Object.hasOwn(outputKinds, operation) ? outputKinds[operation] : undefined;
	if (!kind) throw new Error(`Unknown Linear CLI operation: ${operation}`);
	return kind;
}

export function linearCliOutputRows(kind: LinearCliOutputKind, value: unknown): Record<string, unknown>[] {
	if (kind === 'attachment' && isRecord(value) && isRecord(value.attachment)) {
		return [value.attachment];
	}
	if (kind === 'batchResult' && isRecord(value)) {
		const succeeded = Array.isArray(value.succeeded) ? value.succeeded.filter(isRecord) : [];
		const failed = Array.isArray(value.failed) ? value.failed.filter(isRecord) : [];
		return [
			...succeeded.map((entry) => ({
				status: 'ok',
				id: entry.identifier ?? entry.id,
				detail: field(entry.issue, 'title') ?? (entry.success === true ? 'archived' : 'updated'),
			})),
			...failed.map((entry) => ({
				status: 'failed',
				id: entry.id,
				detail: entry.message ?? entry.code ?? 'failed',
			})),
		];
	}
	if (kind === 'templates' && isRecord(value) && Array.isArray(value.templates)) {
		return value.templates.filter(isRecord).map((item) => ({
			...item,
			team: field(item.team, 'key') ?? field(item.team, 'name'),
		}));
	}
	if (kind === 'issueByBranch' && isRecord(value)) {
		const found = value.issueVcsBranchSearch;
		if (!isRecord(found)) return [];
		return [
			{
				...found,
				state: field(found.state, 'name'),
				assignee: field(found.assignee, 'displayName') ?? field(found.assignee, 'name'),
				project: field(found.project, 'name'),
			},
		];
	}
	if (kind === 'rateLimit' && isRecord(value)) {
		const limits = Array.isArray(value.limits) ? value.limits.filter(isRecord) : [];
		if (limits.length) {
			return limits.map((entry) => ({
				...entry,
				kind: value.kind,
				identifier: value.identifier,
			}));
		}
		return [value];
	}
	if (kind === 'relations' && isRecord(value)) {
		const mapRelation = (direction: 'outgoing' | 'inverse', list: unknown) =>
			(Array.isArray(list) ? list : []).filter(isRecord).map((item) => ({
				...item,
				direction,
				issue: field(item.issue, 'identifier') ?? field(item.issue, 'id'),
				relatedIssue: field(item.relatedIssue, 'identifier') ?? field(item.relatedIssue, 'id'),
			}));
		const outgoing = isRecord(value.relations) ? value.relations.nodes : undefined;
		const inverse = isRecord(value.inverseRelations) ? value.inverseRelations.nodes : undefined;
		if (outgoing !== undefined || inverse !== undefined) {
			return [...mapRelation('outgoing', outgoing), ...mapRelation('inverse', inverse)];
		}
	}
	const source = isRecord(value) && Array.isArray(value.nodes) ? value.nodes : [value];
	return source.filter(isRecord).map((item) => {
		if (kind === 'issue' || kind === 'issues')
			return {
				...item,
				state: field(item.state, 'name'),
				assignee: field(item.assignee, 'displayName') ?? field(item.assignee, 'name'),
				project: field(item.project, 'name'),
			};
		if (kind === 'labels' || kind === 'label')
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
			};
		if (kind === 'cycles' || kind === 'cycle')
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
			};
		if (kind === 'attachments')
			return {
				...item,
				creator: field(item.creator, 'displayName') ?? field(item.creator, 'name'),
			};
		if (kind === 'comment' || kind === 'comments')
			return {
				...item,
				user: field(item.user, 'displayName') ?? field(item.user, 'name'),
			};
		if (kind === 'archiveResult')
			return {
				...item,
				identifier: field(item.entity, 'identifier'),
				title: field(item.entity, 'title') ?? field(item.entity, 'name'),
				id: field(item.entity, 'id'),
			};
		if (kind === 'relation')
			return {
				...item,
				issue: field(item.issue, 'identifier') ?? field(item.issue, 'id'),
				relatedIssue: field(item.relatedIssue, 'identifier') ?? field(item.relatedIssue, 'id'),
			};
		if (kind === 'document' || kind === 'documents')
			return {
				...item,
				creator: field(item.creator, 'displayName') ?? field(item.creator, 'name'),
				project: field(item.project, 'name'),
				initiative: field(item.initiative, 'name'),
			};
		if (kind === 'initiative' || kind === 'initiatives')
			return {
				...item,
				owner: field(item.owner, 'displayName') ?? field(item.owner, 'name'),
			};
		if (kind === 'initiativeProject')
			return {
				...item,
				initiative: field(item.initiative, 'name') ?? field(item.initiative, 'id'),
				project: field(item.project, 'name') ?? field(item.project, 'id'),
			};
		if (kind === 'initiativeUpdate' || kind === 'initiativeUpdates')
			return {
				...item,
				user: field(item.user, 'displayName') ?? field(item.user, 'name'),
			};
		if (kind === 'release' || kind === 'releases')
			return {
				...item,
				pipeline: field(item.pipeline, 'name') ?? field(item.pipeline, 'id'),
				stage: field(item.stage, 'name') ?? field(item.stage, 'id'),
			};
		if (kind === 'releasePipeline' || kind === 'releasePipelines') {
			const stageNodes = isRecord(item.stages) && Array.isArray(item.stages.nodes) ? item.stages.nodes : [];
			return {
				...item,
				stages: stageNodes
					.filter(isRecord)
					.map((stage) => stage.name)
					.filter((name): name is string => typeof name === 'string')
					.join(', '),
			};
		}
		if (kind === 'projectLabels')
			return {
				...item,
				parent: field(item.parent, 'name'),
			};
		if (kind === 'projectUpdate' || kind === 'projectUpdates')
			return {
				...item,
				project: field(item.project, 'name'),
				user: field(item.user, 'displayName') ?? field(item.user, 'name'),
			};
		if (kind === 'milestone' || kind === 'milestones')
			return {
				...item,
				project: field(item.project, 'name'),
			};
		if (kind === 'entityArchiveResult')
			return {
				...item,
				id: field(item.entity, 'id'),
				name: field(item.entity, 'name'),
			};
		if (kind === 'state') {
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
			};
		}
		if (kind === 'template') {
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
			};
		}
		if (kind === 'customViews') {
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
				owner: field(item.owner, 'displayName') ?? field(item.owner, 'name'),
			};
		}
		if (kind === 'webhook' || kind === 'webhooks') {
			return {
				...item,
				team: field(item.team, 'key') ?? field(item.team, 'name'),
				resourceTypes: Array.isArray(item.resourceTypes) ? item.resourceTypes.join(', ') : '',
			};
		}
		if (kind === 'issueHistory') {
			const parts: string[] = [];
			if (item.fromState || item.toState) {
				parts.push(
					`state: ${String(field(item.fromState, 'name') ?? '-')} -> ${String(field(item.toState, 'name') ?? '-')}`,
				);
			}
			if (item.fromAssignee || item.toAssignee) {
				parts.push(
					`assignee: ${String(field(item.fromAssignee, 'name') ?? '-')} -> ${String(field(item.toAssignee, 'name') ?? '-')}`,
				);
			}
			if (item.fromTitle !== undefined || item.toTitle !== undefined) {
				parts.push('title changed');
			}
			if (item.updatedDescription) parts.push('description updated');
			if (item.fromPriority !== undefined || item.toPriority !== undefined) {
				parts.push(`priority: ${String(item.fromPriority ?? '-')} -> ${String(item.toPriority ?? '-')}`);
			}
			if (item.archived) parts.push('archived');
			if (item.trashed) parts.push('trashed');
			return {
				...item,
				actor: field(item.actor, 'displayName') ?? field(item.actor, 'name') ?? item.actorId,
				change: parts.length ? parts.join('; ') : 'updated',
			};
		}
		if (kind === 'agentSession' || kind === 'agentSessions') {
			return {
				...item,
				issue: field(item.issue, 'identifier') ?? field(item.issue, 'id'),
			};
		}
		return item;
	});
}

export function linearCliTable(kind: LinearCliOutputKind): (value: unknown) => CliTable {
	return (value) => {
		const rows = linearCliOutputRows(kind, value);
		const columns = LinearCliOutputColumns[kind];
		const pageInfo = field(value, 'pageInfo');
		let footer: string | undefined;
		if (pageInfo) {
			const next = field(pageInfo, 'hasNextPage') ? `, next ${String(field(pageInfo, 'endCursor') ?? '')}` : '';
			footer = `${rows.length} item(s)${next}`;
		} else if (kind === 'relations' && isRecord(value)) {
			const relInfo = field(field(value, 'relations'), 'pageInfo');
			const invInfo = field(field(value, 'inverseRelations'), 'pageInfo');
			if (relInfo || invInfo) {
				const cursor =
					(field(relInfo, 'hasNextPage') ? field(relInfo, 'endCursor') : undefined) ??
					(field(invInfo, 'hasNextPage') ? field(invInfo, 'endCursor') : undefined);
				const hasNext = Boolean(field(relInfo, 'hasNextPage') || field(invInfo, 'hasNextPage'));
				const next = hasNext ? `, next ${String(cursor ?? '')}` : '';
				footer = `${rows.length} item(s)${next}`;
			}
		}
		return {
			headers: columns,
			rows: rows.map((row) =>
				columns.map((column) => (column === 'status.name' ? field(row.status, 'name') : row[column])),
			),
			emptyMessage: 'No items.',
			footer,
		};
	};
}

function field(value: unknown, key: string): unknown {
	return isRecord(value) ? value[key] : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}
