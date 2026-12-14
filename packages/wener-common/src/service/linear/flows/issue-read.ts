import {
	type LinearAttachmentConnection,
	type LinearCommentConnection,
	type LinearIssue,
	type LinearIssueConnection,
	type LinearIssueRelationConnection,
	type LinearIssueStateConnection,
	LinearServiceError,
	LinearServiceErrorCodes,
} from '@wener/client/linear';
import type { ILinearService } from '../ILinearService';
import type { LinearServiceCallOptions } from '../LinearServiceContract';
import { linearFollowPages } from './pages';

/**
 * Browser-safe read composition flows over `ILinearService`.
 * Zero `node:*` or `cli/` dependencies; reusable across server, web, and CLI hosts.
 */

const TEAM_KEY_CANDIDATE = /^[A-Z][A-Z0-9_]{1,15}$/u;
const TEAM_RESOLVE_MAX_PAGES = 10;

/** True when a team reference looks like an uppercase Linear team key (e.g. `ENG`, `OPS`) rather than a UUID/opaque ID. */
export function isLinearTeamKeyCandidate(value: string): boolean {
	return TEAM_KEY_CANDIDATE.test(value.trim());
}

/**
 * Resolve a team key (e.g. `ENG`) to its team UUID via `listTeam`, returning UUIDs and non-key IDs untouched
 * with zero extra network calls. Rejects unknown keys, ambiguous matches, and truncated team lists instead of
 * silently forwarding an unresolved key as a team ID.
 */
export async function resolveLinearTeamIdReadOnly(
	service: Pick<ILinearService, 'listTeam'>,
	teamRef: string,
	options: LinearServiceCallOptions = {},
): Promise<string> {
	const trimmed = teamRef.trim();
	if (!trimmed || !isLinearTeamKeyCandidate(trimmed)) return trimmed;
	const target = trimmed.toUpperCase();
	const collected = await linearFollowPages(
		(after) =>
			service.listTeam({ first: 100, after, includeArchived: false }, options) as Promise<Record<string, unknown>>,
		{ limit: TEAM_RESOLVE_MAX_PAGES, label: 'team list' },
		options.signal,
	);
	const matchedIds = new Set<string>();
	for (const node of collected.nodes) {
		if (node !== null && typeof node === 'object') {
			const record = node as { id?: unknown; key?: unknown };
			if (typeof record.key === 'string' && typeof record.id === 'string' && record.key.toUpperCase() === target) {
				matchedIds.add(record.id);
			}
		}
	}
	if (matchedIds.size > 1) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.ValidationFailed,
			`Linear team key "${target}" matched multiple teams; pass an explicit team ID`,
		);
	}
	if (collected.hasMore) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.OperationFailed,
			`Linear team list was truncated after ${collected.pages} page(s) while resolving team key "${target}"; pass an explicit team ID`,
		);
	}
	if (matchedIds.size === 0) {
		throw new LinearServiceError(
			LinearServiceErrorCodes.NotFound,
			`Linear team key "${target}" was not found; pass an explicit team ID`,
		);
	}
	return [...matchedIds][0]!;
}

export interface ListLinearStatesRequest {
	team?: string;
	first?: number;
	after?: string;
}

/**
 * List workflow states either globally across all teams (`listWorkflowStates`) or for one team
 * (`listIssueState`, accepting either a team ID or uppercase team key).
 */
export async function listLinearStatesReadOnly(
	service: Pick<ILinearService, 'listTeam' | 'listIssueState' | 'listWorkflowStates'>,
	request: ListLinearStatesRequest = {},
	options: LinearServiceCallOptions = {},
): Promise<LinearIssueStateConnection> {
	const team = request.team?.trim();
	const first = request.first ?? 50;
	const after = request.after;
	if (!team) {
		return service.listWorkflowStates({ first, after, includeArchived: false }, options);
	}
	const teamId = await resolveLinearTeamIdReadOnly(service, team, options);
	return service.listIssueState({ teamId, first, after }, options);
}

export interface LinearIssueDetailRequest {
	id: string;
	withComments?: boolean;
	withRelations?: boolean;
	withAttachments?: boolean;
	withChildren?: boolean;
	limit?: number;
}

export interface LinearIssueDetail extends LinearIssue {
	comments?: LinearCommentConnection;
	relations?: LinearIssueRelationConnection;
	inverseRelations?: LinearIssueRelationConnection;
	attachments?: LinearAttachmentConnection;
	children?: LinearIssueConnection;
}

/**
 * Fetch an issue with optional parallel expansion of comments, relations, attachments, and sub-issues.
 * When no `with*` flag is set, performs a single `getIssue` request with zero extra round-trips.
 */
export async function getLinearIssueDetail(
	service: Pick<
		ILinearService,
		'getIssue' | 'listComment' | 'listIssueRelations' | 'listIssueAttachments' | 'listIssueChildren'
	>,
	request: LinearIssueDetailRequest,
	options: LinearServiceCallOptions = {},
): Promise<LinearIssueDetail> {
	const {
		id,
		withComments = false,
		withRelations = false,
		withAttachments = false,
		withChildren = false,
		limit = 50,
	} = request;

	if (!withComments && !withRelations && !withAttachments && !withChildren) {
		return service.getIssue({ id }, options);
	}

	const [issue, comments, relationResult, attachments, children] = await Promise.all([
		service.getIssue({ id }, options),
		withComments ? service.listComment({ issueId: id, first: limit }, options) : undefined,
		withRelations ? service.listIssueRelations({ issueId: id, first: limit }, options) : undefined,
		withAttachments ? service.listIssueAttachments({ issueId: id, first: limit }, options) : undefined,
		withChildren
			? service.listIssueChildren({ issueId: id, first: limit, includeArchived: false }, options)
			: undefined,
	]);

	return {
		...issue,
		...(comments ? { comments } : {}),
		...(relationResult
			? { relations: relationResult.relations, inverseRelations: relationResult.inverseRelations }
			: {}),
		...(attachments ? { attachments } : {}),
		...(children ? { children } : {}),
	};
}
