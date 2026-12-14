import { LinearServiceError, LinearServiceErrorCodes } from '@wener/client/linear';
import type { ILinearService } from '../ILinearService';
import type { LinearOperationName, LinearServiceCallOptions, LinearServiceInputs } from '../LinearServiceContract';

export const LINEAR_PAGE_LIMIT_DEFAULT = 10;
export const LINEAR_PAGE_LIMIT_MAX = 100;

export interface LinearPageInfoLike {
	hasNextPage: boolean;
	endCursor?: string | null;
}

export interface LinearCollected {
	nodes: unknown[];
	pageInfo: {
		hasNextPage: boolean;
		endCursor: string | null;
	};
	pages: number;
	hasMore: boolean;
	endCursor?: string;
}

export type LinearPageReader = (after: string | undefined) => Promise<Record<string, unknown>>;

export interface LinearFollowPagesRequest {
	limit: number;
	label: string;
	startCursor?: string;
}

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function readPageInfo(output: Record<string, unknown>): LinearPageInfoLike {
	const info = asRecord(output.pageInfo);
	return {
		hasNextPage: info.hasNextPage === true,
		endCursor: typeof info.endCursor === 'string' && info.endCursor.length > 0 ? info.endCursor : null,
	};
}

function clampBudget(maxPages: number | undefined): number {
	return Math.min(Math.max(1, maxPages ?? LINEAR_PAGE_LIMIT_DEFAULT), LINEAR_PAGE_LIMIT_MAX);
}

/**
 * Follow Relay cursor pages (`nodes` + `pageInfo`) until the end or `limit` pages are read.
 * Refuses missing or repeated cursors and fails the whole read on any mid-stream error.
 */
export async function linearFollowPages(
	readPage: LinearPageReader,
	request: LinearFollowPagesRequest,
	signal?: AbortSignal,
): Promise<LinearCollected> {
	const { limit, label } = request;
	const nodes: unknown[] = [];
	let cursor = request.startCursor;
	const seen = new Set<string>(cursor ? [cursor] : []);
	let pages = 0;
	for (;;) {
		signal?.throwIfAborted();
		let output: Record<string, unknown>;
		try {
			output = asRecord(await readPage(cursor));
		} catch (error) {
			signal?.throwIfAborted();
			if (!pages) throw error;
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} failed on page ${pages + 1} after ${pages} page(s)`,
			);
		}
		pages += 1;
		const list = output.nodes;
		if (Array.isArray(list)) {
			for (const item of list) nodes.push(item);
		}
		const info = readPageInfo(output);
		if (!info.hasNextPage) {
			return {
				nodes,
				pageInfo: { hasNextPage: false, endCursor: info.endCursor ?? null },
				pages,
				hasMore: false,
			};
		}
		const next = info.endCursor;
		if (!next) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${pages} reported more results without an endCursor`,
			);
		}
		if (seen.has(next)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${pages} returned a cursor seen before`,
			);
		}
		seen.add(next);
		cursor = next;
		if (pages >= limit) {
			return {
				nodes,
				pageInfo: { hasNextPage: true, endCursor: next },
				pages,
				hasMore: true,
				endCursor: next,
			};
		}
	}
}

export interface LinearPagesRequest<T extends LinearOperationName> {
	tool: T;
	input: LinearServiceInputs[T];
	maxPages?: number;
	label?: string;
}

export interface LinearPage {
	page: number;
	output: Record<string, unknown>;
	nodes: unknown[];
	hasMore: boolean;
	endCursor?: string;
}

/** Collect Relay pages from a list operation up to `maxPages`. */
export async function linearCollect<T extends LinearOperationName>(
	service: Pick<ILinearService, T>,
	request: LinearPagesRequest<T>,
	options: LinearServiceCallOptions = {},
): Promise<LinearCollected> {
	const { tool, input } = request;
	const method = service[tool] as (arg: unknown, callOptions?: LinearServiceCallOptions) => Promise<unknown>;
	const base = (input ?? {}) as Record<string, unknown>;
	return linearFollowPages(
		(after) =>
			method({ ...base, ...(after === undefined ? {} : { after }) }, options) as Promise<Record<string, unknown>>,
		{
			limit: clampBudget(request.maxPages),
			label: request.label ?? tool,
			startCursor: typeof base.after === 'string' && base.after.length > 0 ? base.after : undefined,
		},
		options.signal,
	);
}

/** Stream Relay pages one at a time up to `maxPages`, with cursor cycle protection. */
export async function* linearPages<T extends LinearOperationName>(
	service: Pick<ILinearService, T>,
	request: LinearPagesRequest<T>,
	options: LinearServiceCallOptions = {},
): AsyncGenerator<LinearPage, void, undefined> {
	const { tool, input } = request;
	const method = service[tool] as (arg: unknown, callOptions?: LinearServiceCallOptions) => Promise<unknown>;
	const base = (input ?? {}) as Record<string, unknown>;
	const limit = clampBudget(request.maxPages);
	const label = request.label ?? tool;
	let cursor = typeof base.after === 'string' && base.after.length > 0 ? base.after : undefined;
	const seen = new Set<string>(cursor ? [cursor] : []);
	for (let page = 1; ; page += 1) {
		options.signal?.throwIfAborted();
		let output: Record<string, unknown>;
		try {
			output = asRecord(await method({ ...base, ...(cursor === undefined ? {} : { after: cursor }) }, options));
		} catch (error) {
			options.signal?.throwIfAborted();
			if (page === 1) throw error;
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} failed on page ${page} after ${page - 1} page(s)`,
			);
		}
		const list = output.nodes;
		const nodes = Array.isArray(list) ? [...list] : [];
		const info = readPageInfo(output);
		if (!info.hasNextPage) {
			yield { page, output, nodes, hasMore: false };
			return;
		}
		const next = info.endCursor;
		if (!next) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${page} reported more results without an endCursor`,
			);
		}
		if (seen.has(next)) {
			throw new LinearServiceError(
				LinearServiceErrorCodes.OperationFailed,
				`Linear ${label} page ${page} returned a cursor seen before`,
			);
		}
		seen.add(next);
		cursor = next;
		yield { page, output, nodes, hasMore: true, endCursor: next };
		if (page >= limit) return;
	}
}
