import {
	type LinearIssueState,
	type LinearProject,
	LinearServiceError,
	LinearServiceErrorCodes,
	type LinearTeam,
	type LinearUser,
	type LinearViewer,
} from '@wener/client/linear';
import type { ILinearServiceContract, LinearServiceCallOptions } from '../LinearServiceContract';
import { linearFollowPages } from './pages';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const ISSUE_IDENTIFIER_PATTERN = /^[a-z][a-z0-9]*-\d+$/iu;

export interface LinearLabelLike {
	id: string;
	name: string;
	team?: { id: string } | null;
}

export interface LinearCycleLike {
	id: string;
	number?: number | null;
	name?: string | null;
}

export interface LinearMilestoneLike {
	id: string;
	name: string;
}

/**
 * Minimal service surface needed by `flows/resolve.ts`.
 * Both `ILinearService` and `LinearServiceClient` satisfy this interface; optional list hooks
 * (`listLabel`, `listCycle`, `listMilestone`) are used automatically when available.
 */
export interface LinearResolveService
	extends Pick<
		ILinearServiceContract,
		| 'whoami'
		| 'listTeam'
		| 'listIssueState'
		| 'listUser'
		| 'listProject'
		| 'listLabels'
		| 'listMilestones'
		| 'listCycles'
		| 'getIssue'
	> {
	/** Optional legacy singular alias for `listLabels` when called with custom mocks. */
	listLabel?: (
		input?: { first?: number; after?: string; teamId?: string; includeArchived?: boolean },
		options?: LinearServiceCallOptions,
	) => Promise<{ nodes: LinearLabelLike[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }>;
	listCycle?: (
		input?: { first?: number; after?: string; teamId?: string },
		options?: LinearServiceCallOptions,
	) => Promise<{ nodes: LinearCycleLike[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }>;
	listMilestone?: (
		input?: { first?: number; after?: string; projectId?: string },
		options?: LinearServiceCallOptions,
	) => Promise<{ nodes: LinearMilestoneLike[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }>;
}

/** Lightweight per-call cache shared across multiple `resolve*` lookups in one flow. */
export interface LinearResolveContext {
	viewer?: LinearViewer;
	teams?: LinearTeam[];
	statesByTeam: Map<string, LinearIssueState[]>;
	users?: LinearUser[];
	projects?: LinearProject[];
	labelsByScope: Map<string, LinearLabelLike[]>;
	issueIds: Map<string, string>;
	issueTeamIds: Map<string, string>;
	issueProjectIds: Map<string, string | null>;
}

export function createLinearResolveContext(): LinearResolveContext {
	return {
		statesByTeam: new Map(),
		labelsByScope: new Map(),
		issueIds: new Map(),
		issueTeamIds: new Map(),
		issueProjectIds: new Map(),
	};
}

export interface LinearResolveOptions {
	signal?: AbortSignal;
	cache?: LinearResolveContext;
	/** Maximum Relay pages to scan when resolving names; defaults to 10. */
	maxPages?: number;
}

export interface LinearResolveProjectOptions extends LinearResolveOptions {
	/** Optional team UUID to narrow project lookups. */
	teamId?: string;
}

export interface LinearResolveLabelOptions extends LinearResolveOptions {
	/** Optional team UUID to scope label lookups and break workspace/team ties. */
	teamId?: string;
	/** Optional preloaded labels (avoids network lookup and works before `listLabel` is present). */
	labels?: readonly LinearLabelLike[];
}

export type LinearParsedIssueRef = { kind: 'uuid'; value: string } | { kind: 'identifier'; value: string };

/** Return true when `value` is a canonical RFC 4122 UUID. */
export function isLinearUuid(value: string): boolean {
	return UUID_PATTERN.test(value.trim());
}

/**
 * Pure local parser for issue references:
 * - UUID (`550e8400-e29b-41d4-a716-446655440000`)
 * - Identifier (`WEN-123`, normalized uppercase)
 * - Linear issue URL (`https://linear.app/<workspace>/issue/WEN-123/...`)
 * Rejects non-`linear.app` URLs or malformed inputs.
 */
export function parseLinearIssueRef(raw: string): LinearParsedIssueRef {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear issue reference must not be empty');
	}
	if (UUID_PATTERN.test(value)) {
		return { kind: 'uuid', value };
	}
	if (ISSUE_IDENTIFIER_PATTERN.test(value)) {
		return { kind: 'identifier', value: value.toUpperCase() };
	}
	if (/^https?:\/\//iu.test(value)) {
		let parsed: URL;
		try {
			parsed = new URL(value);
		} catch {
			throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, `Invalid Linear issue URL: ${value}`);
		}
		if (parsed.hostname.toLowerCase() !== 'linear.app') {
			throw new LinearServiceError(
				LinearServiceErrorCodes.ValidationFailed,
				`Expected a linear.app issue URL, got host "${parsed.hostname}"`,
			);
		}
		const segments = parsed.pathname.split('/').filter(Boolean);
		// Supported forms: /<workspace>/issue/<IDENTIFIER>[/<slug>] or /issue/<IDENTIFIER>[/<slug>]
		const issueIndex = segments.findIndex((seg) => seg.toLowerCase() === 'issue');
		const candidate = issueIndex >= 0 ? segments[issueIndex + 1] : undefined;
		if (candidate && ISSUE_IDENTIFIER_PATTERN.test(candidate)) {
			return { kind: 'identifier', value: candidate.toUpperCase() };
		}
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Linear URL does not contain a valid issue identifier: ${value}`,
		);
	}
	throw new LinearServiceError(
		LinearServiceErrorCodes.ValidationFailed,
		`Invalid Linear issue reference "${value}": expected UUID, identifier (e.g. WEN-123), or linear.app issue URL`,
	);
}

/** Split comma-separated and repeated label inputs, trim, drop empties, and preserve unique order. */
export function splitLinearLabelInputs(inputs: string | readonly string[]): string[] {
	const list = typeof inputs === 'string' ? [inputs] : inputs;
	const out: string[] = [];
	const seen = new Set<string>();
	for (const entry of list) {
		for (const part of entry.split(',')) {
			const trimmed = part.trim();
			if (!trimmed) continue;
			const key = trimmed.toLowerCase();
			if (!seen.has(key)) {
				seen.add(key);
				out.push(trimmed);
			}
		}
	}
	return out;
}

function normalize(value: string): string {
	return value.trim().toLowerCase();
}

function pickUnique<T extends { id: string }>(
	kind: string,
	query: string,
	matches: readonly T[],
	describe: (item: T) => string,
): T | undefined {
	if (matches.length === 0) return undefined;
	const unique = new Map<string, T>();
	for (const item of matches) unique.set(item.id, item);
	if (unique.size === 1) return unique.values().next().value;
	const summary = [...unique.values()].slice(0, 5).map(describe).join(', ');
	throw new LinearServiceError(
		LinearServiceErrorCodes.ValidationFailed,
		`Ambiguous Linear ${kind} "${query}": matched ${unique.size} candidates (${summary}); pass an explicit UUID`,
	);
}

async function collectAll<T>(
	readPage: (
		after: string | undefined,
	) => Promise<{ nodes: T[]; pageInfo: { hasNextPage: boolean; endCursor?: string | null } }>,
	label: string,
	options: LinearResolveOptions,
): Promise<T[]> {
	const result = await linearFollowPages(
		(after) => readPage(after) as Promise<Record<string, unknown>>,
		{ limit: options.maxPages ?? 10, label },
		options.signal,
	);
	if (result.hasMore) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.OperationFailed,
			`Linear ${label} exceeded ${result.pages} page(s) and results were truncated; pass an explicit UUID or increase maxPages`,
		);
	}
	return result.nodes as T[];
}

/**
 * Resolve a team reference (UUID, team key such as `WEN`/`ENG`, or team name) to a canonical UUID.
 * Rejects ambiguous matches without guessing.
 */
export async function resolveTeamId(
	service: Pick<LinearResolveService, 'listTeam'>,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear team reference must not be empty');
	}
	if (UUID_PATTERN.test(value)) return value;

	const cache = options.cache;
	let teams = cache?.teams;
	if (!teams) {
		teams = await collectAll(
			(after) => service.listTeam({ first: 100, ...(after ? { after } : {}) }, { signal: options.signal }),
			'team list',
			options,
		);
		if (cache) cache.teams = teams;
	}

	const lower = normalize(value);
	const byId = pickUnique(
		'team',
		value,
		teams.filter((t) => t.id === value),
		(t) => `${t.key}:${t.id}`,
	);
	if (byId) return byId.id;
	const byKey = pickUnique(
		'team',
		value,
		teams.filter((t) => normalize(t.key) === lower),
		(t) => `${t.key} (${t.name})`,
	);
	if (byKey) return byKey.id;
	const byName = pickUnique(
		'team',
		value,
		teams.filter((t) => normalize(t.name) === lower),
		(t) => `${t.key} (${t.name})`,
	);
	if (byName) return byName.id;

	throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear team not found: "${value}"`);
}

/**
 * Resolve a workflow state reference (UUID, state name, or unique state type) scoped to a team.
 * Rejects ambiguous matches without guessing.
 */
export async function resolveStateId(
	service: Pick<LinearResolveService, 'listTeam' | 'listIssueState'>,
	teamIdOrKey: string,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear workflow state reference must not be empty',
		);
	}
	if (UUID_PATTERN.test(value)) return value;

	const teamId = await resolveTeamId(service, teamIdOrKey, options);
	const cache = options.cache;
	let states = cache?.statesByTeam.get(teamId);
	if (!states) {
		states = await collectAll(
			(after) =>
				service.listIssueState({ teamId, first: 100, ...(after ? { after } : {}) }, { signal: options.signal }),
			'state list',
			options,
		);
		cache?.statesByTeam.set(teamId, states);
	}

	const lower = normalize(value);
	const byId = pickUnique(
		'workflow state',
		value,
		states.filter((s) => s.id === value),
		(s) => `${s.name}:${s.id}`,
	);
	if (byId) return byId.id;
	const byName = pickUnique(
		'workflow state',
		value,
		states.filter((s) => normalize(s.name) === lower),
		(s) => `${s.name} [${s.type}]`,
	);
	if (byName) return byName.id;
	const byType = pickUnique(
		'workflow state',
		value,
		states.filter((s) => normalize(s.type) === lower),
		(s) => `${s.name} [${s.type}]`,
	);
	if (byType) return byType.id;

	throw new LinearServiceError(
		LinearServiceErrorCodes.NotFound,
		`Linear workflow state "${value}" not found for team ${teamId}`,
	);
}

/**
 * Resolve a user reference (UUID, `@me`/`self` via `whoami`, email, displayName, or name) to a canonical UUID.
 * Rejects ambiguous matches without guessing.
 */
export async function resolveUserId(
	service: Pick<LinearResolveService, 'whoami' | 'listUser'>,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear user reference must not be empty');
	}
	if (UUID_PATTERN.test(value)) return value;

	const lower = normalize(value);
	const cache = options.cache;
	if (lower === '@me' || lower === 'self') {
		let viewer = cache?.viewer;
		if (!viewer) {
			viewer = await service.whoami({}, { signal: options.signal });
			if (cache) cache.viewer = viewer;
		}
		if (typeof viewer?.id !== 'string' || viewer.id.length === 0) {
			throw new LinearServiceError(LinearServiceErrorCodes.NotFound, 'Authenticated Linear viewer ID is unavailable');
		}
		return viewer.id;
	}

	const matchUsers = (users: readonly LinearUser[]): LinearUser | undefined => {
		const byId = pickUnique(
			'user',
			value,
			users.filter((u) => u.id === value),
			(u) => u.id,
		);
		if (byId) return byId;
		const byEmail = pickUnique(
			'user',
			value,
			users.filter((u) => typeof u.email === 'string' && normalize(u.email) === lower),
			(u) => u.email ?? u.name,
		);
		if (byEmail) return byEmail;
		const byDisplayOrName = pickUnique(
			'user',
			value,
			users.filter(
				(u) => (typeof u.displayName === 'string' && normalize(u.displayName) === lower) || normalize(u.name) === lower,
			),
			(u) => `${u.displayName ?? u.name}${u.email ? ` <${u.email}>` : ''}`,
		);
		return byDisplayOrName;
	};

	if (cache?.users) {
		const cached = matchUsers(cache.users);
		if (cached) return cached.id;
		throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear user not found: "${value}"`);
	}

	// Only use the narrowed server-side query shortcut for email inputs (matches exact email safely).
	// Name/displayName lookups must inspect the complete untruncated user list so another user's displayName is never hidden.
	if (value.includes('@')) {
		const queried = await collectAll(
			(after) =>
				service.listUser({ first: 100, query: value, ...(after ? { after } : {}) }, { signal: options.signal }),
			'user list',
			options,
		);
		const byEmail = pickUnique(
			'user',
			value,
			queried.filter((u) => typeof u.email === 'string' && normalize(u.email) === lower),
			(u) => u.email ?? u.name,
		);
		if (byEmail) return byEmail.id;
	}

	const allUsers = await collectAll(
		(after) => service.listUser({ first: 100, ...(after ? { after } : {}) }, { signal: options.signal }),
		'user list',
		options,
	);
	if (cache) cache.users = allUsers;
	const fromAll = matchUsers(allUsers);
	if (fromAll) return fromAll.id;

	throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear user not found: "${value}"`);
}

function projectSlugId(project: LinearProject): string | undefined {
	if (typeof project.slugId === 'string' && project.slugId.trim().length > 0) return project.slugId.trim();
	// Fallback: Linear project URLs end with `/project/<slug>-<slugId>` or `/project/<slugId>`.
	if (typeof project.url === 'string' && project.url.includes('/project/')) {
		const afterProject = project.url.split('/project/')[1]?.split(/[/?#]/u)[0];
		if (afterProject) {
			const tail = afterProject.split('-').at(-1);
			if (tail) return tail;
		}
	}
	return undefined;
}

/**
 * Resolve a project reference (UUID, `slugId`, or exact project name) to a canonical UUID.
 * Rejects ambiguous matches without guessing.
 */
export async function resolveProjectId(
	service: Pick<LinearResolveService, 'listProject'>,
	raw: string,
	options: LinearResolveProjectOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear project reference must not be empty',
		);
	}
	if (UUID_PATTERN.test(value)) return value;

	const cache = options.cache;
	let projects = cache?.projects;
	if (!projects) {
		projects = await collectAll(
			(after) =>
				service.listProject(
					{
						first: 100,
						...(options.teamId ? { teamId: options.teamId } : {}),
						...(after ? { after } : {}),
					},
					{ signal: options.signal },
				),
			'project list',
			options,
		);
		if (cache && !options.teamId) cache.projects = projects;
	}

	const lower = normalize(value);
	const byId = pickUnique(
		'project',
		value,
		projects.filter((p) => p.id === value),
		(p) => `${p.name}:${p.id}`,
	);
	if (byId) return byId.id;
	const bySlug = pickUnique(
		'project',
		value,
		projects.filter((p) => {
			const slug = projectSlugId(p);
			return slug !== undefined && normalize(slug) === lower;
		}),
		(p) => `${p.name} (${p.id})`,
	);
	if (bySlug) return bySlug.id;
	const byName = pickUnique(
		'project',
		value,
		projects.filter((p) => normalize(p.name) === lower),
		(p) => `${p.name} (${p.id})`,
	);
	if (byName) return byName.id;

	throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear project not found: "${value}"`);
}

/**
 * Resolve label references (UUIDs or names; supports comma-separated and repeated values) to canonical UUIDs.
 * All-UUID inputs perform zero network calls; truncated pagination or ambiguous names are rejected without guessing.
 */
export async function resolveLabelIds(
	service: Partial<Pick<LinearResolveService, 'listLabels' | 'listLabel'>>,
	inputs: string | readonly string[],
	options: LinearResolveLabelOptions = {},
): Promise<string[]> {
	const tokens = splitLinearLabelInputs(inputs);
	if (tokens.length === 0) return [];
	if (tokens.every((token) => UUID_PATTERN.test(token))) {
		return [...new Set(tokens)];
	}

	// Fetch the complete untruncated workspace + team label list so workspace-level (`team: null`)
	// labels remain visible when resolving for a specific team, and ambiguity is never hidden.
	let labels: readonly LinearLabelLike[] | undefined = options.labels ?? options.cache?.labelsByScope.get('*');
	if (!labels) {
		const listFn =
			'listLabels' in service && typeof service.listLabels === 'function'
				? service.listLabels.bind(service)
				: 'listLabel' in service && typeof service.listLabel === 'function'
					? service.listLabel.bind(service)
					: undefined;
		if (!listFn) {
			const unresolved = tokens.find((token) => !UUID_PATTERN.test(token));
			throw new LinearServiceError(
				LinearServiceErrorCodes.InvalidRequest,
				`Cannot resolve label name "${unresolved}": pass label UUIDs or a service with listLabels support`,
			);
		}
		const fetched = await collectAll(
			(after) => listFn({ first: 100, ...(after ? { after } : {}) }, { signal: options.signal }),
			'label list',
			options,
		);
		options.cache?.labelsByScope.set('*', fetched);
		labels = fetched;
	}

	const eligible = options.teamId ? labels.filter((l) => l.team == null || l.team.id === options.teamId) : labels;

	const resolved: string[] = [];
	const seen = new Set<string>();
	for (const token of tokens) {
		if (UUID_PATTERN.test(token)) {
			if (!seen.has(token)) {
				seen.add(token);
				resolved.push(token);
			}
			continue;
		}
		const lower = normalize(token);
		const byId = eligible.filter((l) => l.id === token);
		let matched = pickUnique('label', token, byId, (l) => `${l.name}:${l.id}`);
		if (!matched) {
			const byName = eligible.filter((l) => normalize(l.name) === lower);
			if (byName.length > 1 && options.teamId) {
				// Prefer exact team-scoped label when both a team label and a workspace label share a name.
				const teamScoped = byName.filter((l) => l.team?.id === options.teamId);
				if (teamScoped.length === 1) {
					matched = teamScoped[0];
				}
			}
			if (!matched) {
				matched = pickUnique('label', token, byName, (l) => `${l.name} (${l.id})`);
			}
		}
		if (!matched) {
			throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear label not found: "${token}"`);
		}
		if (!seen.has(matched.id)) {
			seen.add(matched.id);
			resolved.push(matched.id);
		}
	}
	return resolved;
}

/**
 * Resolve an issue reference (UUID, identifier such as `WEN-123`, or Linear issue URL) to a canonical UUID.
 * Also caches the resolved issue's `team.id` and `project.id` for downstream state/milestone resolution.
 */
export async function resolveIssueId(
	service: Pick<LinearResolveService, 'getIssue'>,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const parsed = parseLinearIssueRef(raw);
	if (parsed.kind === 'uuid') return parsed.value;

	const cache = options.cache;
	const cached = cache?.issueIds.get(parsed.value);
	if (cached) return cached;

	const issue = await service.getIssue({ id: parsed.value }, { signal: options.signal });
	if (typeof issue?.id !== 'string' || issue.id.length === 0) {
		throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear issue not found: "${parsed.value}"`);
	}
	cache?.issueIds.set(parsed.value, issue.id);
	if (issue.team?.id) {
		cache?.issueTeamIds.set(issue.id, issue.team.id);
		cache?.issueTeamIds.set(parsed.value, issue.team.id);
	}
	cache?.issueProjectIds.set(issue.id, issue.project?.id ?? null);
	cache?.issueProjectIds.set(parsed.value, issue.project?.id ?? null);
	return issue.id;
}

/** Resolve a cycle reference (UUID, or cycle number/name via `service.listCycles` / legacy `listCycle`). */
export async function resolveCycleId(
	service: Pick<LinearResolveService, 'listTeam'> & Partial<Pick<LinearResolveService, 'listCycles' | 'listCycle'>>,
	teamIdOrKey: string | undefined,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear cycle reference must not be empty');
	}
	if (UUID_PATTERN.test(value)) return value;
	const listFn =
		'listCycles' in service && typeof service.listCycles === 'function'
			? service.listCycles.bind(service)
			: 'listCycle' in service && typeof service.listCycle === 'function'
				? service.listCycle.bind(service)
				: undefined;
	if (!listFn) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidRequest,
			`Cannot resolve cycle "${value}": pass a cycle UUID or a service with listCycles support`,
		);
	}
	const teamId = teamIdOrKey ? await resolveTeamId(service, teamIdOrKey, options) : undefined;
	const cycles = await collectAll(
		(after) =>
			listFn({ first: 100, ...(teamId ? { teamId } : {}), ...(after ? { after } : {}) }, { signal: options.signal }),
		'cycle list',
		options,
	);
	const lower = normalize(value);
	const num = /^\d+$/u.test(value) ? Number(value) : undefined;
	const byId = pickUnique(
		'cycle',
		value,
		cycles.filter((c) => c.id === value),
		(c) => c.id,
	);
	if (byId) return byId.id;
	if (num !== undefined) {
		const byNumber = pickUnique(
			'cycle',
			value,
			cycles.filter((c) => c.number === num),
			(c) => `#${c.number} (${c.id})`,
		);
		if (byNumber) return byNumber.id;
	}
	const byName = pickUnique(
		'cycle',
		value,
		cycles.filter((c) => typeof c.name === 'string' && normalize(c.name) === lower),
		(c) => `${c.name ?? c.number} (${c.id})`,
	);
	if (byName) return byName.id;
	throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear cycle not found: "${value}"`);
}

/** Resolve a project milestone reference (UUID, or name via `service.listMilestones` / legacy `listMilestone`). */
export async function resolveMilestoneId(
	service: Pick<LinearResolveService, 'listProject'> &
		Partial<Pick<LinearResolveService, 'listMilestones' | 'listMilestone'>>,
	projectIdOrName: string | undefined,
	raw: string,
	options: LinearResolveOptions = {},
): Promise<string> {
	const value = raw.trim();
	if (!value) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			'Linear milestone reference must not be empty',
		);
	}
	if (UUID_PATTERN.test(value)) return value;
	const hasCanonical = 'listMilestones' in service && typeof service.listMilestones === 'function';
	const hasLegacy = 'listMilestone' in service && typeof service.listMilestone === 'function';
	if (!hasCanonical && !hasLegacy) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.InvalidRequest,
			`Cannot resolve milestone "${value}": pass a milestone UUID or a service with listMilestones support`,
		);
	}
	const projectId = projectIdOrName ? await resolveProjectId(service, projectIdOrName, options) : undefined;
	if (!projectId && !hasLegacy) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Cannot resolve milestone "${value}" without a project context`,
		);
	}
	const milestones = await collectAll(
		(after) =>
			projectId && hasCanonical
				? service.listMilestones!({ first: 100, projectId, ...(after ? { after } : {}) }, { signal: options.signal })
				: service.listMilestone!(
						{ first: 100, ...(projectId ? { projectId } : {}), ...(after ? { after } : {}) },
						{ signal: options.signal },
					),
		'milestone list',
		options,
	);
	const lower = normalize(value);
	const byId = pickUnique(
		'milestone',
		value,
		milestones.filter((m) => m.id === value),
		(m) => m.id,
	);
	if (byId) return byId.id;
	const byName = pickUnique(
		'milestone',
		value,
		milestones.filter((m) => normalize(m.name) === lower),
		(m) => `${m.name} (${m.id})`,
	);
	if (byName) return byName.id;
	throw new LinearServiceError(LinearServiceErrorCodes.NotFound, `Linear milestone not found: "${value}"`);
}
