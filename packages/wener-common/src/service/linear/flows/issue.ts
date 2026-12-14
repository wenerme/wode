import {
	type LinearCreateIssueInput,
	LinearCreateIssueInputSchema,
	type LinearDryRunPreview,
	type LinearIssue,
	LinearServiceError,
	LinearServiceErrorCodes,
	type LinearUpdateIssueInput,
	LinearUpdateIssueInputSchema,
} from '@wener/client/linear';
import type { ILinearServiceContract, LinearServiceCallOptions } from '../LinearServiceContract';
import {
	createLinearResolveContext,
	isLinearUuid,
	type LinearLabelLike,
	type LinearResolveContext,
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

/**
 * Minimal service surface needed by `flows/issue.ts`.
 * Browser-safe and CLI-independent; accepts `ILinearService` or `LinearServiceClient`.
 */
export interface LinearIssueFlowService
	extends LinearResolveService,
		Pick<ILinearServiceContract, 'createIssue' | 'updateIssue'> {
	readonly readOnly?: boolean;
}

export interface LinearIssueFlowOptions extends LinearServiceCallOptions {
	cache?: LinearResolveContext;
	maxPages?: number;
	/** Optional preloaded labels passed through to `resolveLabelIds`. */
	labels?: readonly LinearLabelLike[];
}

/** Dry-run preview extended with field names that would require remote name/identifier resolution on live run. */
export interface LinearFriendlyDryRunPreview extends LinearDryRunPreview {
	pendingResolution?: string[];
}

export interface LinearCreateIssueFriendlyInput {
	title: string;
	description?: string;
	/** Team UUID, key (e.g. `WEN`), or name. Alias: `teamId`. */
	team?: string;
	teamId?: string;
	/** Workflow state UUID or name. Alias: `stateId`. */
	state?: string;
	stateId?: string;
	/** Assignee UUID, `@me`, email, or displayName. Alias: `assigneeId`. */
	assignee?: string;
	assigneeId?: string;
	/** Project UUID, slugId, or name. Alias: `projectId`. */
	project?: string;
	projectId?: string;
	/** Label UUIDs or names (array or comma-separated). Alias: `labelIds`. */
	labels?: string | readonly string[];
	labelIds?: readonly string[];
	/** Parent issue UUID, identifier (`WEN-123`), or Linear URL. Alias: `parentId`. */
	parent?: string;
	parentId?: string;
	/** Cycle UUID (or number/name when listCycle is available). Alias: `cycleId`. */
	cycle?: string;
	cycleId?: string;
	/** Project milestone UUID (or name when listMilestone is available). Alias: `projectMilestoneId`. */
	milestone?: string;
	projectMilestoneId?: string;
	priority?: number;
	estimate?: number;
	dueDate?: string;
	dryRun?: boolean;
}

export interface LinearUpdateIssueFriendlyInput {
	/** Target issue UUID, identifier (`WEN-123`), or Linear URL. */
	id: string;
	title?: string;
	description?: string;
	/** Workflow state UUID or name. Alias: `stateId`. */
	state?: string;
	stateId?: string;
	/** Assignee UUID, `@me`, email, displayName, or `null` to clear. Alias: `assigneeId`. */
	assignee?: string | null;
	assigneeId?: string | null;
	/** Project UUID, slugId, name, or `null` to clear. Alias: `projectId`. */
	project?: string | null;
	projectId?: string | null;
	/** Label UUIDs or names (array or comma-separated). Alias: `labelIds`. */
	labels?: string | readonly string[];
	labelIds?: readonly string[];
	/** Parent issue UUID, identifier, Linear URL, or `null` to clear. Alias: `parentId`. */
	parent?: string | null;
	parentId?: string | null;
	/** Cycle UUID or `null` to clear. Alias: `cycleId`. */
	cycle?: string | null;
	cycleId?: string | null;
	/** Project milestone UUID or `null` to clear. Alias: `projectMilestoneId`. */
	milestone?: string | null;
	projectMilestoneId?: string | null;
	priority?: number;
	estimate?: number | null;
	dueDate?: string | null;
	dryRun?: boolean;
}

function pickField<T>(primary: T | undefined, alias: T | undefined): T | undefined {
	return primary !== undefined ? primary : alias;
}

function collectPendingFields(entries: Array<[string, string | readonly string[] | null | undefined]>): string[] {
	const pending: string[] = [];
	for (const [field, value] of entries) {
		if (value === undefined || value === null) continue;
		if (typeof value === 'string') {
			if (!isLinearUuid(value)) pending.push(field);
		} else if (value.some((item) => !isLinearUuid(item))) {
			pending.push(field);
		}
	}
	return pending;
}

function isDryRunPreview(value: unknown): value is LinearDryRunPreview {
	return value !== null && typeof value === 'object' && (value as { dryRun?: unknown }).dryRun === true;
}

function isServiceReadOnly(service: LinearIssueFlowService): boolean {
	return 'readOnly' in service && service.readOnly === true;
}

/**
 * Create a Linear issue accepting human-friendly references (team key/name, state name, `@me`/email/name,
 * project slug/name, label names, parent identifier/Linear URL, cycle, milestone).
 *
 * When `dryRun: true`, performs zero network lookups, validates local fields, redacts user content,
 * and annotates `pendingResolution` with fields that would be resolved on live execution.
 */
export async function createIssueFriendly(
	service: LinearIssueFlowService,
	input: LinearCreateIssueFriendlyInput,
	options: LinearIssueFlowOptions = {},
): Promise<LinearIssue | LinearFriendlyDryRunPreview> {
	if (input.dryRun !== true && isServiceReadOnly(service)) {
		throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
	}
	const teamRaw = pickField(input.team, input.teamId)?.trim();
	if (!teamRaw) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear issue create requires a team');
	}
	const stateRaw = pickField(input.state, input.stateId);
	const assigneeRaw = pickField(input.assignee, input.assigneeId);
	const projectRaw = pickField(input.project, input.projectId);
	const labelsRaw = pickField(input.labels, input.labelIds);
	const labelTokens = labelsRaw !== undefined ? splitLinearLabelInputs(labelsRaw) : undefined;
	const parentRaw = pickField(input.parent, input.parentId);
	const cycleRaw = pickField(input.cycle, input.cycleId);
	const milestoneRaw = pickField(input.milestone, input.projectMilestoneId);

	// Validate parent issue reference format and local fields before any network or dry-run call.
	const parentRef = parentRaw !== undefined ? parseLinearIssueRef(parentRaw) : undefined;
	const localCandidate: LinearCreateIssueInput = {
		...(input.dryRun === true ? { dryRun: true } : {}),
		teamId: teamRaw,
		title: input.title,
		...(input.description !== undefined ? { description: input.description } : {}),
		...(stateRaw !== undefined ? { stateId: stateRaw } : {}),
		...(assigneeRaw !== undefined ? { assigneeId: assigneeRaw } : {}),
		...(projectRaw !== undefined ? { projectId: projectRaw } : {}),
		...(parentRef !== undefined ? { parentId: parentRef.value } : {}),
		...(cycleRaw !== undefined ? { cycleId: cycleRaw } : {}),
		...(milestoneRaw !== undefined ? { projectMilestoneId: milestoneRaw } : {}),
		...(input.priority !== undefined ? { priority: input.priority } : {}),
		...(input.estimate !== undefined ? { estimate: input.estimate } : {}),
		...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
		...(labelTokens?.length ? { labelIds: labelTokens } : {}),
	};
	const preflight = LinearCreateIssueInputSchema.safeParse(localCandidate);
	if (!preflight.success) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			preflight.error.issues[0]?.message ?? 'Invalid Linear issue create input',
		);
	}

	if (input.dryRun === true) {
		const pendingResolution = collectPendingFields([
			['teamId', teamRaw],
			['stateId', stateRaw],
			['assigneeId', assigneeRaw],
			['projectId', projectRaw],
			['labelIds', labelTokens],
			['parentId', parentRef?.value],
			['cycleId', cycleRaw],
			['projectMilestoneId', milestoneRaw],
		]);
		const result = await service.createIssue(preflight.data, { signal: options.signal });
		if (isDryRunPreview(result) && pendingResolution.length > 0) {
			return { ...result, pendingResolution };
		}
		return result;
	}

	const cache = options.cache ?? createLinearResolveContext();
	const resolveOpts = { signal: options.signal, cache, maxPages: options.maxPages };

	const teamId = await resolveTeamId(service, teamRaw, resolveOpts);
	const [stateId, assigneeId, projectId, labelIds, parentId, cycleId] = await Promise.all([
		stateRaw !== undefined ? resolveStateId(service, teamId, stateRaw, resolveOpts) : undefined,
		assigneeRaw !== undefined ? resolveUserId(service, assigneeRaw, resolveOpts) : undefined,
		projectRaw !== undefined ? resolveProjectId(service, projectRaw, resolveOpts) : undefined,
		labelTokens !== undefined
			? resolveLabelIds(service, labelTokens, { ...resolveOpts, teamId, labels: options.labels })
			: undefined,
		parentRaw !== undefined ? resolveIssueId(service, parentRaw, resolveOpts) : undefined,
		cycleRaw !== undefined ? resolveCycleId(service, teamId, cycleRaw, resolveOpts) : undefined,
	]);
	const projectMilestoneId =
		milestoneRaw !== undefined ? await resolveMilestoneId(service, projectId, milestoneRaw, resolveOpts) : undefined;

	const payload: LinearCreateIssueInput = {
		teamId,
		title: input.title,
		...(input.description !== undefined ? { description: input.description } : {}),
		...(stateId !== undefined ? { stateId } : {}),
		...(assigneeId !== undefined ? { assigneeId } : {}),
		...(projectId !== undefined ? { projectId } : {}),
		...(parentId !== undefined ? { parentId } : {}),
		...(cycleId !== undefined ? { cycleId } : {}),
		...(projectMilestoneId !== undefined ? { projectMilestoneId } : {}),
		...(input.priority !== undefined ? { priority: input.priority } : {}),
		...(input.estimate !== undefined ? { estimate: input.estimate } : {}),
		...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
		...(labelIds !== undefined ? { labelIds } : {}),
	};
	return service.createIssue(payload, { signal: options.signal });
}

/**
 * Update a Linear issue accepting human-friendly references (issue UUID/identifier/Linear URL,
 * state name, `@me`/email/name, project slug/name, label names, parent/cycle/milestone, plus explicit `null` clears).
 *
 * When `dryRun: true`, performs zero network lookups, validates local fields, redacts user content,
 * and annotates `pendingResolution` with fields that would be resolved on live execution.
 */
export async function updateIssueFriendly(
	service: LinearIssueFlowService,
	input: LinearUpdateIssueFriendlyInput,
	options: LinearIssueFlowOptions = {},
): Promise<LinearIssue | LinearFriendlyDryRunPreview> {
	if (input.dryRun !== true && isServiceReadOnly(service)) {
		throw new LinearServiceError(LinearServiceErrorCodes.ReadOnly, 'Linear service is read-only');
	}
	const idRef = parseLinearIssueRef(input.id);
	const stateRaw = pickField(input.state, input.stateId);
	const assigneeRaw = pickField(input.assignee, input.assigneeId);
	const projectRaw = pickField(input.project, input.projectId);
	const labelsRaw = pickField(input.labels, input.labelIds);
	const labelTokens = labelsRaw !== undefined ? splitLinearLabelInputs(labelsRaw) : undefined;
	const parentRaw = pickField(input.parent, input.parentId);
	const cycleRaw = pickField(input.cycle, input.cycleId);
	const milestoneRaw = pickField(input.milestone, input.projectMilestoneId);

	const parentRef = typeof parentRaw === 'string' ? parseLinearIssueRef(parentRaw) : undefined;

	const hasAnyChange =
		input.title !== undefined ||
		input.description !== undefined ||
		stateRaw !== undefined ||
		assigneeRaw !== undefined ||
		projectRaw !== undefined ||
		labelTokens !== undefined ||
		parentRaw !== undefined ||
		cycleRaw !== undefined ||
		milestoneRaw !== undefined ||
		input.priority !== undefined ||
		input.estimate !== undefined ||
		input.dueDate !== undefined;
	if (!hasAnyChange) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear issue update requires at least one change',
		);
	}

	const localCandidate: LinearUpdateIssueInput = {
		...(input.dryRun === true ? { dryRun: true } : {}),
		id: idRef.value,
		...(input.title !== undefined ? { title: input.title } : {}),
		...(input.description !== undefined ? { description: input.description } : {}),
		...(stateRaw !== undefined ? { stateId: stateRaw } : {}),
		...(assigneeRaw !== undefined ? { assigneeId: assigneeRaw } : {}),
		...(projectRaw !== undefined ? { projectId: projectRaw } : {}),
		...(parentRaw !== undefined ? { parentId: parentRaw === null ? null : parentRef!.value } : {}),
		...(cycleRaw !== undefined ? { cycleId: cycleRaw } : {}),
		...(milestoneRaw !== undefined ? { projectMilestoneId: milestoneRaw } : {}),
		...(input.priority !== undefined ? { priority: input.priority } : {}),
		...(input.estimate !== undefined ? { estimate: input.estimate } : {}),
		...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
		...(labelTokens !== undefined ? { labelIds: labelTokens } : {}),
	};
	const preflight = LinearUpdateIssueInputSchema.safeParse(localCandidate);
	if (!preflight.success) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			preflight.error.issues[0]?.message ?? 'Invalid Linear issue update input',
		);
	}

	if (input.dryRun === true) {
		const pendingResolution = collectPendingFields([
			['id', idRef.value],
			['stateId', stateRaw],
			['assigneeId', assigneeRaw],
			['projectId', projectRaw],
			['labelIds', labelTokens],
			['parentId', parentRef?.value],
			['cycleId', cycleRaw],
			['projectMilestoneId', milestoneRaw],
		]);
		const result = await service.updateIssue(preflight.data, { signal: options.signal });
		if (isDryRunPreview(result) && pendingResolution.length > 0) {
			return { ...result, pendingResolution };
		}
		return result;
	}

	const cache = options.cache ?? createLinearResolveContext();
	const resolveOpts = { signal: options.signal, cache, maxPages: options.maxPages };

	const id = await resolveIssueId(service, input.id, resolveOpts);

	const needsTeam =
		(stateRaw !== undefined && !isLinearUuid(stateRaw)) ||
		(typeof cycleRaw === 'string' && !isLinearUuid(cycleRaw)) ||
		(labelTokens !== undefined && labelTokens.some((t) => !isLinearUuid(t)));
	const needsCurrentProject =
		typeof milestoneRaw === 'string' && !isLinearUuid(milestoneRaw) && projectRaw === undefined;

	let teamId = cache.issueTeamIds.get(id);
	let currentProjectId = cache.issueProjectIds.get(id);
	if ((needsTeam && !teamId) || (needsCurrentProject && currentProjectId === undefined)) {
		const existing = await service.getIssue({ id }, { signal: options.signal });
		teamId = existing.team?.id;
		if (teamId) cache.issueTeamIds.set(id, teamId);
		currentProjectId = existing.project?.id ?? null;
		cache.issueProjectIds.set(id, currentProjectId);
	}

	if (stateRaw !== undefined && !isLinearUuid(stateRaw) && !teamId) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Cannot resolve workflow state "${stateRaw}": issue ${id} has no team`,
		);
	}

	const [stateId, assigneeId, projectId, labelIds, parentId, cycleId] = await Promise.all([
		stateRaw !== undefined
			? isLinearUuid(stateRaw)
				? stateRaw
				: resolveStateId(service, teamId!, stateRaw, resolveOpts)
			: undefined,
		assigneeRaw === undefined || assigneeRaw === null ? assigneeRaw : resolveUserId(service, assigneeRaw, resolveOpts),
		projectRaw === undefined || projectRaw === null ? projectRaw : resolveProjectId(service, projectRaw, resolveOpts),
		labelTokens !== undefined
			? resolveLabelIds(service, labelTokens, { ...resolveOpts, teamId, labels: options.labels })
			: undefined,
		parentRaw === undefined || parentRaw === null ? parentRaw : resolveIssueId(service, parentRaw, resolveOpts),
		cycleRaw === undefined || cycleRaw === null ? cycleRaw : resolveCycleId(service, teamId, cycleRaw, resolveOpts),
	]);

	const milestoneProject = typeof projectId === 'string' ? projectId : currentProjectId ? currentProjectId : undefined;
	const projectMilestoneId =
		milestoneRaw === undefined || milestoneRaw === null
			? milestoneRaw
			: await resolveMilestoneId(service, milestoneProject, milestoneRaw, resolveOpts);

	const payload: LinearUpdateIssueInput = {
		id,
		...(input.title !== undefined ? { title: input.title } : {}),
		...(input.description !== undefined ? { description: input.description } : {}),
		...(stateId !== undefined ? { stateId } : {}),
		...(assigneeId !== undefined ? { assigneeId } : {}),
		...(projectId !== undefined ? { projectId } : {}),
		...(parentId !== undefined ? { parentId } : {}),
		...(cycleId !== undefined ? { cycleId } : {}),
		...(projectMilestoneId !== undefined ? { projectMilestoneId } : {}),
		...(input.priority !== undefined ? { priority: input.priority } : {}),
		...(input.estimate !== undefined ? { estimate: input.estimate } : {}),
		...(input.dueDate !== undefined ? { dueDate: input.dueDate } : {}),
		...(labelIds !== undefined ? { labelIds } : {}),
	};
	return service.updateIssue(payload, { signal: options.signal });
}
