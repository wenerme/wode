import type { z } from 'zod/v4';
import { type LinearConnectionConfig, LinearConnectionConfigSchema } from './config';
import { LinearServiceError, LinearServiceErrorCodes } from './errors';
import type { LinearCallOptions } from './interface';

export type LinearFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface LinearHttpAdapterOptions {
	fetch?: LinearFetch;
	sleep?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
	/** Resolve authorization just in time for a request to the validated configured URL. */
	getAuthorization?(options: { signal: AbortSignal }): Promise<string>;
}

export interface LinearRequestOptions extends LinearCallOptions {
	retry?: boolean;
	operationName?: string;
}

/** Pure browser-safe GraphQL HTTP transport with bounded reads, read-only retries, and cancellation. */
export interface LinearGraphqlTransport extends AsyncDisposable {
	request(
		query: string,
		variables: Record<string, unknown>,
		options?: LinearRequestOptions,
	): Promise<Record<string, unknown>>;
	close(): Promise<void>;
}

export function createLinearTransport(
	config: LinearConnectionConfig,
	options: LinearHttpAdapterOptions = {},
): LinearGraphqlTransport {
	const parsed = LinearConnectionConfigSchema.safeParse(config);
	if (!parsed.success) {
		throw new LinearServiceError(LinearServiceErrorCodes.InvalidConfig, 'Linear service configuration is invalid');
	}
	const resolved = parsed.data;
	const fetch = options.fetch ?? globalThis.fetch;
	const sleep = options.sleep ?? sleepWithSignal;
	const authorization = resolved.accessToken ? `Bearer ${resolved.accessToken}` : resolved.apiKey!;
	const controllers = new Set<AbortController>();
	const active = new Set<Promise<unknown>>();
	let closed = false;
	let closePromise: Promise<void> | undefined;

	const waitForRetry = async (milliseconds: number, signal?: AbortSignal): Promise<void> => {
		if (closed) throw closedError();
		signal?.throwIfAborted();
		const controller = new AbortController();
		const unlink = linkSignal(signal, controller);
		controllers.add(controller);
		try {
			await sleep(milliseconds, controller.signal);
			if (closed) throw closedError();
			signal?.throwIfAborted();
		} finally {
			unlink();
			controllers.delete(controller);
		}
	};

	const performRequest = async (
		query: string,
		variables: Record<string, unknown>,
		requestOptions: LinearRequestOptions,
	): Promise<Record<string, unknown>> => {
		const { signal } = requestOptions;
		// Never replay mutations automatically, even if the caller did not pass `retry: false`.
		const canRetry = requestOptions.retry !== false && !isMutationDocument(query);
		const maxAttempts = canRetry ? resolved.maxRetries : 0;
		for (let attempt = 0; attempt <= maxAttempts; attempt += 1) {
			if (closed) throw closedError();
			signal?.throwIfAborted();
			const controller = new AbortController();
			const unlink = linkSignal(signal, controller);
			controllers.add(controller);
			let timedOut = false;
			const timer = setTimeout(() => {
				timedOut = true;
				controller.abort();
			}, resolved.requestTimeoutMs);
			let response: Response;
			const payloadBody = requestOptions.operationName
				? { query, variables, operationName: requestOptions.operationName }
				: { query, variables };
			try {
				const auth = options.getAuthorization ? await options.getAuthorization({ signal: controller.signal }) : authorization;
				controller.signal.throwIfAborted();
				response = await fetch(resolved.baseUrl, {
					method: 'POST',
					headers: { accept: 'application/json', 'content-type': 'application/json', authorization: auth },
					body: JSON.stringify(payloadBody),
					redirect: 'manual',
					...(options.getAuthorization ? { credentials: 'omit', referrerPolicy: 'no-referrer' } : {}),
					signal: controller.signal,
				});
			} catch (error) {
				clearTimeout(timer);
				unlink();
				controllers.delete(controller);
				if (closed) throw closedError();
				signal?.throwIfAborted();
				if (timedOut) throw linearOperationFailed();
				if (error instanceof LinearServiceError) throw error;
				if (canRetry && attempt < maxAttempts) {
					await waitForRetry(Math.min(resolved.maxRetryDelayMs, 250 * 2 ** attempt), signal);
					continue;
				}
				throw networkError();
			}
			try {
				if (closed || controller.signal.aborted) {
					await response.body?.cancel().catch(() => undefined);
					if (closed) throw closedError();
					signal?.throwIfAborted();
					throw linearOperationFailed();
				}
				if (response.ok || response.status === 400) {
					const payload = await readBoundedJson(response, resolved.maxResponseBytes, controller.signal);
					if (isRateLimited(payload)) {
						if (canRetry && attempt < maxAttempts) {
							await waitForRetry(rateLimitDelay(response.headers, attempt, resolved.maxRetryDelayMs), signal);
							continue;
						}
						throw rateLimitedError();
					}
					const graphqlError = classifyGraphqlErrors(payload);
					if (graphqlError) throw graphqlError;
					if (!response.ok) throw linearOperationFailed();
					const data = requireGraphqlData(payload);
					if (closed) throw closedError();
					signal?.throwIfAborted();
					return data;
				}
				const retryable = response.status === 429 || response.status >= 500;
				await response.body?.cancel().catch(() => undefined);
				if (retryable && canRetry && attempt < maxAttempts) {
					await waitForRetry(rateLimitDelay(response.headers, attempt, resolved.maxRetryDelayMs), signal);
					continue;
				}
				throw classifyHttpStatus(response.status);
			} catch (error) {
				if (closed) throw closedError();
				signal?.throwIfAborted();
				if (error instanceof LinearServiceError) throw error;
				throw linearOperationFailed();
			} finally {
				clearTimeout(timer);
				unlink();
				controllers.delete(controller);
			}
		}
		throw linearOperationFailed();
	};

	return {
		request(query, variables, requestOptions = {}) {
			if (closed) return Promise.reject(closedError());
			const operation = performRequest(query, variables, requestOptions);
			active.add(operation);
			const cleanup = () => {
				active.delete(operation);
			};
			void operation.then(cleanup, cleanup);
			return operation;
		},
		close() {
			if (closePromise) return closePromise;
			closed = true;
			for (const controller of controllers) controller.abort();
			closePromise = Promise.allSettled([...active]).then(() => undefined);
			return closePromise;
		},
		[Symbol.asyncDispose]() {
			return this.close();
		},
	};
}

/** Shared variables builders used by both client transport operations and service dry-run previews. */
export const LinearVariableBuilders = {
	empty: (): Record<string, unknown> => ({}),
	plain: (input: Record<string, unknown>): Record<string, unknown> => {
		const { dryRun: _dryRun, ...rest } = input;
		return rest;
	},
	mutationInput: (input: Record<string, unknown>): Record<string, unknown> => {
		const { dryRun: _dryRun, ...fields } = input;
		return { input: fields };
	},
	updateById: (input: Record<string, unknown>): Record<string, unknown> => {
		const { dryRun: _dryRun, id, ...changes } = input;
		return { id, input: changes };
	},
	attachmentCreate: (input: Record<string, unknown>): Record<string, unknown> => {
		const { dryRun: _dryRun, ...fields } = input;
		const title = typeof fields.title === 'string' && fields.title.length > 0 ? fields.title : fields.url;
		return { input: { ...fields, title } };
	},
	userList: (input: Record<string, unknown>): Record<string, unknown> => {
		const query = typeof input.query === 'string' ? input.query : undefined;
		const filter = query
			? { or: [{ name: { containsIgnoreCase: query } }, { email: { containsIgnoreCase: query } }] }
			: undefined;
		return { ...input, filter, query: undefined };
	},
	projectList: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const query = typeof input.query === 'string' ? input.query : undefined;
		const filter = compactLinearRecord({
			accessibleTeams: teamId ? { some: { id: { eq: teamId } } } : undefined,
			name: query ? { containsIgnoreCase: query } : undefined,
		});
		return { ...input, filter, teamId: undefined, query: undefined };
	},
	issueList: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const assigneeId = typeof input.assigneeId === 'string' ? input.assigneeId : undefined;
		const projectId = typeof input.projectId === 'string' ? input.projectId : undefined;
		const stateId = typeof input.stateId === 'string' ? input.stateId : undefined;
		const labelId = typeof input.labelId === 'string' ? input.labelId : undefined;
		const cycleId = typeof input.cycleId === 'string' ? input.cycleId : undefined;
		const priority = typeof input.priority === 'number' ? input.priority : undefined;
		const updatedAfter = typeof input.updatedAfter === 'string' ? input.updatedAfter : undefined;
		const query = typeof input.query === 'string' ? input.query : undefined;
		const simpleFilter = compactLinearRecord({
			team: teamId ? { id: { eq: teamId } } : undefined,
			assignee: assigneeId ? { id: { eq: assigneeId } } : undefined,
			project: projectId ? { id: { eq: projectId } } : undefined,
			state: stateId ? { id: { eq: stateId } } : undefined,
			labels: labelId ? { some: { id: { eq: labelId } } } : undefined,
			cycle: cycleId ? { id: { eq: cycleId } } : undefined,
			priority: priority !== undefined ? { eq: priority } : undefined,
			updatedAt: updatedAfter ? { gte: updatedAfter } : undefined,
			or: query
				? [{ title: { containsIgnoreCase: query } }, { description: { containsIgnoreCase: query } }]
				: undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	searchIssues: (input: Record<string, unknown>): Record<string, unknown> => {
		return {
			term: input.term,
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			includeComments: input.includeComments,
			teamId: input.teamId,
			filter: isLinearRecord(input.filter) ? input.filter : undefined,
		};
	},
	myIssues: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const projectId = typeof input.projectId === 'string' ? input.projectId : undefined;
		const stateId = typeof input.stateId === 'string' ? input.stateId : undefined;
		const labelId = typeof input.labelId === 'string' ? input.labelId : undefined;
		const cycleId = typeof input.cycleId === 'string' ? input.cycleId : undefined;
		const priority = typeof input.priority === 'number' ? input.priority : undefined;
		const includeCompleted = input.includeCompleted === true;
		const simpleFilter = compactLinearRecord({
			assignee: { isMe: { eq: true } },
			team: teamId ? { id: { eq: teamId } } : undefined,
			project: projectId ? { id: { eq: projectId } } : undefined,
			state: stateId
				? { id: { eq: stateId } }
				: includeCompleted
					? undefined
					: { type: { nin: ['completed', 'canceled'] } },
			labels: labelId ? { some: { id: { eq: labelId } } } : undefined,
			cycle: cycleId ? { id: { eq: cycleId } } : undefined,
			priority: priority !== undefined ? { eq: priority } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	teamMembers: (input: Record<string, unknown>): Record<string, unknown> => {
		const query = typeof input.query === 'string' ? input.query : undefined;
		const filter = query
			? { or: [{ name: { containsIgnoreCase: query } }, { email: { containsIgnoreCase: query } }] }
			: undefined;
		return {
			teamId: input.teamId,
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	labelList: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const teamKey = typeof input.teamKey === 'string' ? input.teamKey : undefined;
		const query = typeof input.query === 'string' ? input.query : undefined;
		const filter = compactLinearRecord({
			team: teamId ? { id: { eq: teamId } } : teamKey ? { key: { eqIgnoreCase: teamKey } } : undefined,
			name: query ? { containsIgnoreCase: query } : undefined,
		});
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	workflowStateList: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const teamKey = typeof input.teamKey === 'string' ? input.teamKey : undefined;
		const filter = compactLinearRecord({
			team: teamId ? { id: { eq: teamId } } : teamKey ? { key: { eqIgnoreCase: teamKey } } : undefined,
		});
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	documentList: (input: Record<string, unknown>): Record<string, unknown> => {
		const projectId = typeof input.projectId === 'string' ? input.projectId : undefined;
		const initiativeId = typeof input.initiativeId === 'string' ? input.initiativeId : undefined;
		const issueId = typeof input.issueId === 'string' ? input.issueId : undefined;
		const creatorId = typeof input.creatorId === 'string' ? input.creatorId : undefined;
		const query = typeof input.query === 'string' ? input.query : undefined;
		const simpleFilter = compactLinearRecord({
			project: projectId ? { id: { eq: projectId } } : undefined,
			initiative: initiativeId ? { id: { eq: initiativeId } } : undefined,
			issue: issueId ? { id: { eq: issueId } } : undefined,
			creator: creatorId ? { id: { eq: creatorId } } : undefined,
			title: query ? { containsIgnoreCase: query } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	initiativeList: (input: Record<string, unknown>): Record<string, unknown> => {
		const status = typeof input.status === 'string' ? input.status : undefined;
		const ownerId = typeof input.ownerId === 'string' ? input.ownerId : undefined;
		const query = typeof input.query === 'string' ? input.query : undefined;
		const simpleFilter = compactLinearRecord({
			status: status ? { eqIgnoreCase: status } : undefined,
			owner: ownerId ? { id: { eq: ownerId } } : undefined,
			name: query ? { containsIgnoreCase: query } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	projectLabelList: (input: Record<string, unknown>): Record<string, unknown> => {
		const query = typeof input.query === 'string' ? input.query : undefined;
		const filter = compactLinearRecord({
			name: query ? { containsIgnoreCase: query } : undefined,
		});
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	projectUpdateList: (input: Record<string, unknown>): Record<string, unknown> => {
		const projectId = typeof input.projectId === 'string' ? input.projectId : undefined;
		const simpleFilter = compactLinearRecord({
			project: projectId ? { id: { eq: projectId } } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	cycleList: (input: Record<string, unknown>): Record<string, unknown> => {
		const teamId = typeof input.teamId === 'string' ? input.teamId : undefined;
		const teamKey = typeof input.teamKey === 'string' ? input.teamKey : undefined;
		const state = typeof input.state === 'string' ? input.state : undefined;
		const stateFilter =
			state === 'active'
				? { isActive: { eq: true } }
				: state === 'next'
					? { isNext: { eq: true } }
					: state === 'previous'
						? { isPrevious: { eq: true } }
						: state === 'future'
							? { isFuture: { eq: true } }
							: state === 'past'
								? { isPast: { eq: true } }
								: undefined;
		const simpleFilter = compactLinearRecord({
			team: teamId ? { id: { eq: teamId } } : teamKey ? { key: { eqIgnoreCase: teamKey } } : undefined,
			...stateFilter,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	notificationList: (input: Record<string, unknown>): Record<string, unknown> => {
		const type = typeof input.type === 'string' ? input.type : undefined;
		const simpleFilter = compactLinearRecord({
			type: type ? { eq: type } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	notificationMarkRead: (input: Record<string, unknown>): Record<string, unknown> => {
		const readAt =
			typeof input.readAt === 'string' && input.readAt.length > 0 ? input.readAt : new Date().toISOString();
		return { id: input.id, input: { readAt } };
	},
	customViewList: (input: Record<string, unknown>): Record<string, unknown> => {
		const query = typeof input.query === 'string' ? input.query : undefined;
		const modelName = typeof input.modelName === 'string' ? input.modelName : undefined;
		const shared = typeof input.shared === 'boolean' ? input.shared : undefined;
		const simpleFilter = compactLinearRecord({
			name: query ? { containsIgnoreCase: query } : undefined,
			modelName: modelName ? { eq: modelName } : undefined,
			shared: shared !== undefined ? { eq: shared } : undefined,
		});
		const custom = isLinearRecord(input.filter) ? input.filter : undefined;
		const filter = custom ? (simpleFilter ? { and: [simpleFilter, custom] } : custom) : simpleFilter;
		return {
			first: input.first,
			after: input.after,
			includeArchived: input.includeArchived,
			filter,
		};
	},
	teamCreate: (input: Record<string, unknown>): Record<string, unknown> => {
		const { dryRun: _dryRun, copySettingsFromTeamId, ...fields } = input;
		return {
			input: fields,
			...(copySettingsFromTeamId !== undefined ? { copySettingsFromTeamId } : {}),
		};
	},
} as const;

export type LinearVariableBuilderName = keyof typeof LinearVariableBuilders;

export function parseLinearDto<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
	const parsed = schema.safeParse(value);
	if (!parsed.success) throw linearOperationFailed();
	return parsed.data;
}

/** Traverse a dot-separated response path (e.g. `issueCreate.issue`), checking `success === true` on mutations. */
export function unwrapLinearData(data: Record<string, unknown>, path: string, requireSuccess = false): unknown {
	if (path === '.') return data;
	const segments = path.split('.');
	let current: unknown = data;
	for (let i = 0; i < segments.length; i++) {
		if (!isLinearRecord(current)) throw linearOperationFailed();
		current = current[segments[i]!];
		if (requireSuccess && i === 0) {
			if (!isLinearRecord(current) || current.success !== true) throw linearOperationFailed();
		}
	}
	return current;
}

export function compactLinearRecord(value: Record<string, unknown>): Record<string, unknown> | undefined {
	const output = Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined));
	return Object.keys(output).length ? output : undefined;
}

export function isLinearRecord(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function linearOperationFailed(): LinearServiceError {
	return new LinearServiceError(LinearServiceErrorCodes.OperationFailed, 'Linear service operation failed');
}

/**
 * Lexical fail-closed guard so a GraphQL mutation/subscription (or malformed document) can never be
 * automatically retried even if the caller omitted `retry: false` or placed comments/fragments first.
 */
function isMutationDocument(query: string): boolean {
	let depth = 0;
	let i = 0;
	const len = query.length;
	while (i < len) {
		const ch = query[i]!;
		if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === ',' || ch === '\uFEFF') {
			i += 1;
			continue;
		}
		if (ch === '#') {
			while (i < len && query[i] !== '\n' && query[i] !== '\r') i += 1;
			continue;
		}
		if (query.startsWith('"""', i)) {
			i += 3;
			let closed = false;
			while (i < len) {
				if (query.startsWith('\\"""', i)) {
					i += 4;
					continue;
				}
				if (query.startsWith('"""', i)) {
					i += 3;
					closed = true;
					break;
				}
				i += 1;
			}
			if (!closed) return true;
			continue;
		}
		if (ch === '"') {
			i += 1;
			let closed = false;
			while (i < len) {
				const inner = query[i]!;
				if (inner === '\n' || inner === '\r') return true;
				if (inner === '\\') {
					if (i + 1 >= len) return true;
					i += 2;
					continue;
				}
				if (inner === '"') {
					i += 1;
					closed = true;
					break;
				}
				i += 1;
			}
			if (!closed) return true;
			continue;
		}
		if (ch === '{' || ch === '(' || ch === '[') {
			depth += 1;
			i += 1;
			continue;
		}
		if (ch === '}' || ch === ')' || ch === ']') {
			depth -= 1;
			if (depth < 0) return true;
			i += 1;
			continue;
		}
		if ((ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_') {
			const start = i;
			i += 1;
			while (i < len) {
				const c = query[i]!;
				if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '_') i += 1;
				else break;
			}
			if (depth === 0) {
				const word = query.slice(start, i);
				if (word === 'mutation' || word === 'subscription') return true;
			}
			continue;
		}
		i += 1;
	}
	return depth !== 0;
}

function classifyHttpStatus(status: number): LinearServiceError {
	if (status === 401)
		return new LinearServiceError(LinearServiceErrorCodes.Unauthorized, 'Linear authentication failed');
	if (status === 403) return new LinearServiceError(LinearServiceErrorCodes.Forbidden, 'Linear access forbidden');
	if (status === 404) return new LinearServiceError(LinearServiceErrorCodes.NotFound, 'Linear resource not found');
	if (status === 429) return rateLimitedError();
	return linearOperationFailed();
}

function classifyGraphqlErrors(payload: unknown): LinearServiceError | undefined {
	if (!isLinearRecord(payload) || !Array.isArray(payload.errors) || payload.errors.length === 0) return undefined;
	for (const item of payload.errors) {
		const code = isLinearRecord(item) && isLinearRecord(item.extensions) ? item.extensions.code : undefined;
		if (code === 'RATELIMITED') return rateLimitedError();
		if (code === 'AUTHENTICATION_ERROR' || code === 'UNAUTHENTICATED')
			return new LinearServiceError(LinearServiceErrorCodes.Unauthorized, 'Linear authentication failed');
		if (code === 'FORBIDDEN')
			return new LinearServiceError(LinearServiceErrorCodes.Forbidden, 'Linear access forbidden');
		if (code === 'ENTITY_NOT_FOUND' || code === 'NOT_FOUND')
			return new LinearServiceError(LinearServiceErrorCodes.NotFound, 'Linear resource not found');
		if (
			code === 'INPUT_ERROR' ||
			code === 'INVALID_INPUT' ||
			code === 'BAD_USER_INPUT' ||
			code === 'GRAPHQL_VALIDATION_FAILED'
		)
			return new LinearServiceError(LinearServiceErrorCodes.ValidationFailed, 'Linear request validation failed');
	}
	return undefined;
}

function requireGraphqlData(payload: unknown): Record<string, unknown> {
	if (!isLinearRecord(payload) || !isLinearRecord(payload.data)) throw linearOperationFailed();
	if (payload.errors !== undefined && (!Array.isArray(payload.errors) || payload.errors.length > 0))
		throw linearOperationFailed();
	return payload.data;
}

function isRateLimited(payload: unknown): boolean {
	return (
		isLinearRecord(payload) &&
		Array.isArray(payload.errors) &&
		payload.errors.some(
			(error) => isLinearRecord(error) && isLinearRecord(error.extensions) && error.extensions.code === 'RATELIMITED',
		)
	);
}

function rateLimitDelay(headers: Headers, attempt: number, maximum: number): number {
	const resetTimes = [
		'x-ratelimit-endpoint-requests-reset',
		'x-ratelimit-requests-reset',
		'x-ratelimit-complexity-reset',
	]
		.map((name) => Number(headers.get(name)))
		.filter((value) => Number.isFinite(value) && value > 0)
		.map((value) => Math.max(0, value - Date.now()));
	const retryAfter = headers.get('retry-after');
	if (retryAfter !== null) {
		const seconds = Number(retryAfter);
		const delay = Number.isFinite(seconds)
			? Math.max(0, seconds * 1_000)
			: Math.max(0, Date.parse(retryAfter) - Date.now());
		if (Number.isFinite(delay)) resetTimes.push(delay);
	}
	return Math.min(maximum, resetTimes.length ? Math.max(...resetTimes) : 250 * 2 ** attempt);
}

async function readBoundedJson(response: Response, maximum: number, signal: AbortSignal): Promise<unknown> {
	const contentLength = Number(response.headers.get('content-length'));
	if (Number.isFinite(contentLength) && contentLength > maximum) {
		await response.body?.cancel().catch(() => undefined);
		throw linearOperationFailed();
	}
	const reader = response.body?.getReader();
	if (!reader) throw linearOperationFailed();
	const chunks: Uint8Array[] = [];
	let total = 0;
	let cancelPromise: Promise<void> | undefined;
	const cancel = () => {
		cancelPromise ??= reader.cancel().catch(() => undefined);
	};
	signal.addEventListener('abort', cancel, { once: true });
	try {
		while (true) {
			if (signal.aborted) throw linearOperationFailed();
			const { done, value } = await reader.read();
			if (signal.aborted) throw linearOperationFailed();
			if (done) break;
			total += value.byteLength;
			if (total > maximum) {
				await reader.cancel().catch(() => undefined);
				throw linearOperationFailed();
			}
			chunks.push(value);
		}
	} catch (error) {
		if (error instanceof LinearServiceError) throw error;
		throw linearOperationFailed();
	} finally {
		signal.removeEventListener('abort', cancel);
		await cancelPromise;
		reader.releaseLock();
	}
	const bytes = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	try {
		return JSON.parse(new TextDecoder().decode(bytes));
	} catch {
		throw linearOperationFailed();
	}
}

function linkSignal(signal: AbortSignal | undefined, controller: AbortController): () => void {
	const abort = () => controller.abort(signal?.reason);
	if (signal?.aborted) abort();
	else signal?.addEventListener('abort', abort, { once: true });
	return () => signal?.removeEventListener('abort', abort);
}

function sleepWithSignal(milliseconds: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve, reject) => {
		if (signal.aborted) {
			reject(closedError());
			return;
		}
		const abort = () => {
			clearTimeout(timer);
			reject(closedError());
		};
		const timer = setTimeout(() => {
			signal.removeEventListener('abort', abort);
			resolve();
		}, milliseconds);
		signal.addEventListener('abort', abort, { once: true });
	});
}

function rateLimitedError(): LinearServiceError {
	return new LinearServiceError(LinearServiceErrorCodes.RateLimited, 'Linear API rate limit exceeded');
}
function closedError(): LinearServiceError {
	return new LinearServiceError(LinearServiceErrorCodes.Closed, 'Linear service is closed');
}
function networkError(): LinearServiceError {
	return new LinearServiceError(LinearServiceErrorCodes.NetworkError, 'Linear network request failed');
}
