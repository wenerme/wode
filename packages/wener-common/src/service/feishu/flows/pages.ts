import type { FeishuOperationName, FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { type FeishuFlowOptions, feishuAsRecord, feishuBindFlow, feishuCallTool } from './bind';
import { feishuProgressFailure } from './report';

/** As lark-cli `page_all_flags`: 10 pages by default, at most 1000. */
export const FEISHU_PAGE_LIMIT_DEFAULT = 10;
export const FEISHU_PAGE_LIMIT_MAX = 1000;

/** The cursor a page hands on: the convenience `pageToken`, or the raw `page_token`/`next_page_token`. */
export const feishuPageCursor = (output: Record<string, unknown>) =>
	[output.pageToken, output.page_token, output.next_page_token].find(
		(value): value is string => typeof value === 'string' && value.length > 0,
	);

/** Whether a page says more results remain: `hasMore`/`has_more`, or, with neither flag, a cursor it still hands. */
export const feishuPageHasMore = (output: Record<string, unknown>) =>
	output.hasMore === true ||
	output.has_more === true ||
	(output.hasMore === undefined && output.has_more === undefined && feishuPageCursor(output) !== undefined);

/** One page of a list: its output as returned, from the cursor (none for the first page). */
export type FeishuPageReader = (pageToken: string | undefined) => Promise<Record<string, unknown>>;

/** The pages a list read: the merged items, how many pages, and whether (and from where) more remain. */
export interface FeishuCollected {
	items: unknown[];
	pages: number;
	/** More results remain past the page budget: continue from `pageToken`, or refuse a partial list. */
	hasMore: boolean;
	pageToken?: string;
}

/**
 * Follow pages from `startToken` until the list ends or `limit` pages are read, through `readPage` (a client call, or
 * a plan's bound read). Any failure fails the whole read with no partial result: a failing page, `has_more` without a
 * cursor, or a cursor seen before (including the starting one). With pages left at the limit, the next cursor is
 * returned so a caller can continue or refuse.
 */
export async function feishuFollowPages(
	readPage: FeishuPageReader,
	request: { limit: number; itemsKey: string; label: string; startToken?: string },
	signal?: AbortSignal,
): Promise<FeishuCollected> {
	const { limit, itemsKey, label } = request;
	const items: unknown[] = [];
	let token = request.startToken;
	const seen = new Set(token ? [token] : []);
	let pages = 0;
	for (;;) {
		signal?.throwIfAborted();
		let output: Record<string, unknown>;
		try {
			output = feishuAsRecord(await readPage(token));
		} catch (error) {
			signal?.throwIfAborted();
			if (!pages) throw error;
			throw feishuProgressFailure(`Feishu ${label} failed on page ${pages + 1} after ${pages} pages`, error);
		}
		pages++;
		const list = output[itemsKey];
		if (Array.isArray(list)) for (const item of list) items.push(item);
		// The convenience `hasMore` decides; a raw page without either flag that still hands a cursor has more.
		if (!feishuPageHasMore(output)) return { items, pages, hasMore: false };
		const next = feishuPageCursor(output);
		if (!next) throw feishuProgressFailure(`Feishu ${label} page ${pages} reported more results without a page token`);
		if (seen.has(next)) throw feishuProgressFailure(`Feishu ${label} page ${pages} returned a page token seen before`);
		seen.add(next);
		token = next;
		// The budget is spent with pages left: keep the cursor so the next run continues from here.
		if (pages >= limit) return { items, pages, hasMore: true, pageToken: next };
	}
}

/** A list read over a paginated tool: its input (a `pageToken` there starts from that page). */
export interface FeishuPagesRequest<T extends FeishuOperationName> {
	tool: T;
	input: FeishuServiceInputs[T];
	/** Pages read at most (default {@link FEISHU_PAGE_LIMIT_DEFAULT}, at most {@link FEISHU_PAGE_LIMIT_MAX}). */
	maxPages?: number;
	/** The list field of a page (default `items`). */
	itemsKey?: string;
	/** How failures name the read (default the tool). */
	label?: string;
}

const budget = (maxPages: number | undefined) =>
	Math.min(Math.max(1, maxPages ?? FEISHU_PAGE_LIMIT_DEFAULT), FEISHU_PAGE_LIMIT_MAX);

/**
 * Every page of a list tool up to `maxPages`, merged, as one caller (the given `principal`, else the one `whoami`
 * names): `hasMore` with `pageToken` when the budget ran out first, so a caller can continue from there (or, as the
 * CLI does, exit 3 with a hint to read on). A failing page, `has_more` without a cursor, or a repeated cursor fails the
 * whole read.
 */
export async function feishuCollect<T extends FeishuOperationName>(
	service: IFeishuService,
	request: FeishuPagesRequest<T>,
	options: Omit<FeishuFlowOptions, 'dryRun' | 'ports'> = {},
): Promise<FeishuCollected> {
	const { tool, input } = request;
	const call = await feishuBindFlow(service, options);
	return feishuFollowPages(
		(pageToken) =>
			feishuCallTool(service, tool, { ...(input as object), pageToken }, call) as Promise<Record<string, unknown>>,
		{
			limit: budget(request.maxPages),
			itemsKey: request.itemsKey ?? 'items',
			label: request.label ?? tool,
			startToken: (input as { pageToken?: string }).pageToken,
		},
		options.signal,
	);
}

/** One page of {@link feishuPages}: its output, its list, and whether (from which cursor) more remain. */
export interface FeishuPage {
	/** From 1. */
	page: number;
	output: Record<string, unknown>;
	items: unknown[];
	hasMore: boolean;
	/** The cursor of the next page, when more remain. */
	pageToken?: string;
}

/**
 * The pages of a list tool one at a time, up to `maxPages`, as one caller; the same cursor checks as
 * {@link feishuCollect}. The last page yielded says whether more remain past the budget (`hasMore`, `pageToken`).
 */
export async function* feishuPages<T extends FeishuOperationName>(
	service: IFeishuService,
	request: FeishuPagesRequest<T>,
	options: Omit<FeishuFlowOptions, 'dryRun' | 'ports'> = {},
): AsyncGenerator<FeishuPage, void, undefined> {
	const { tool, input, signal } = { ...request, signal: options.signal };
	const limit = budget(request.maxPages);
	const itemsKey = request.itemsKey ?? 'items';
	const label = request.label ?? tool;
	const call = await feishuBindFlow(service, options);
	let token = (input as { pageToken?: string }).pageToken;
	const seen = new Set(token ? [token] : []);
	for (let page = 1; ; page++) {
		signal?.throwIfAborted();
		let output: Record<string, unknown>;
		try {
			output = feishuAsRecord(await feishuCallTool(service, tool, { ...(input as object), pageToken: token }, call));
		} catch (error) {
			signal?.throwIfAborted();
			if (page === 1) throw error;
			throw feishuProgressFailure(`Feishu ${label} failed on page ${page} after ${page - 1} pages`, error);
		}
		const list = output[itemsKey];
		const items = Array.isArray(list) ? [...list] : [];
		if (!feishuPageHasMore(output)) {
			yield { page, output, items, hasMore: false };
			return;
		}
		const next = feishuPageCursor(output);
		if (!next) throw feishuProgressFailure(`Feishu ${label} page ${page} reported more results without a page token`);
		if (seen.has(next)) throw feishuProgressFailure(`Feishu ${label} page ${page} returned a page token seen before`);
		seen.add(next);
		token = next;
		yield { page, output, items, hasMore: true, pageToken: next };
		if (page >= limit) return;
	}
}
