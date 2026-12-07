import { z } from 'zod';
import { FeishuServiceError, FeishuServiceErrorCodes } from '../errors';
import type { FeishuOperationName, FeishuServiceInputs } from '../FeishuServiceContract';
import type { IFeishuService } from '../IFeishuService';
import { type FeishuBoundCall, type FeishuFlowOptions, feishuAsRecord, feishuBindFlow, feishuCallTool } from './bind';
import { FEISHU_PAGE_LIMIT_MAX, feishuFollowPages } from './pages';
import { feishuParseToolInput } from './plan';
import { FeishuFlowInputError, feishuServiceCause } from './report';

/**
 * Message and chat reads that take more than one call, as lark-cli `+chat-messages-list`, `+threads-messages-list`,
 * `+messages-mget`, `+messages-search` and `+chat-list` do: the single chat with a user or the thread of a message is
 * found first, the list is read (one page, or up to `maxPages`), and the messages may get their reactions
 * (`im.reactions.batch_query`, 20 messages a request) or the chats lose those the user muted. Every call is bound to
 * one caller; a list read alone is one call, as before. A reaction read that fails leaves the list as read: the
 * messages it covered are marked `reactions_error: true` and `reactionsFailed` names them.
 */

const REACTIONS_PER_REQUEST = 20;
const SETTINGS_PER_REQUEST = 10;
const CHAT_ID = z.string().regex(/^oc_[A-Za-z0-9_-]{1,252}$/u);
const THREAD_ID = z.string().regex(/^omt_[A-Za-z0-9_-]{1,252}$/u);

type Fields = Record<string, unknown>;

/** The call options of a flow: bound to one caller when it makes more than one call (or a principal is given). */
async function flowCall(service: IFeishuService, options: FeishuFlowOptions, calls: number): Promise<FeishuBoundCall> {
	const { signal, identity } = options;
	if (calls <= 1 && options.principal === undefined) return { signal, ...(identity === undefined ? {} : { identity }) };
	return feishuBindFlow(service, options);
}

const budget = (maxPages: number) => Math.min(Math.max(1, maxPages), FEISHU_PAGE_LIMIT_MAX);

/**
 * One page of a list tool, or up to `maxPages` merged (`{ items, pages, hasMore, pageToken? }`, the shape the CLI's
 * `--page-all` prints), as the bound caller.
 */
async function readList<T extends FeishuOperationName>(
	service: IFeishuService,
	tool: T,
	input: FeishuServiceInputs[T],
	call: FeishuBoundCall,
	maxPages: number | undefined,
	label: string,
): Promise<Fields> {
	if (maxPages === undefined) return feishuAsRecord(await feishuCallTool(service, tool, input, call));
	const { items, ...rest } = await feishuFollowPages(
		(pageToken) => feishuCallTool(service, tool, { ...(input as object), pageToken }, call) as Promise<Fields>,
		{ limit: budget(maxPages), itemsKey: 'items', label, startToken: (input as { pageToken?: string }).pageToken },
		call.signal,
	);
	return { items, ...rest };
}

/** Reactions read for a set of messages: the block of each message that has any, and the messages not read. */
export interface FeishuMessageReactions {
	/** `counts` (`reaction_type`, `count`) and `details` (the entries) per message ID; messages without any are absent. */
	byMessage: Map<string, { counts?: unknown[]; details?: unknown[] }>;
	/** Messages whose reactions could not be read. */
	failed: string[];
	/** Why, in fixed words (a service error's message), when some failed. */
	reason?: string;
}

/**
 * The reactions of `messageIds` (each once), 20 messages a request, as the bound caller. A request that fails marks
 * its messages failed and the rest go on; only a cancellation stops it.
 */
export async function feishuReadMessageReactions(
	service: IFeishuService,
	messageIds: readonly string[],
	call: FeishuBoundCall,
): Promise<FeishuMessageReactions> {
	const ids = [...new Set(messageIds.filter(Boolean))];
	const result: FeishuMessageReactions = { byMessage: new Map(), failed: [] };
	for (let at = 0; at < ids.length; at += REACTIONS_PER_REQUEST) {
		const batch = ids.slice(at, at + REACTIONS_PER_REQUEST);
		let output: Fields;
		try {
			output = feishuAsRecord(await feishuCallTool(service, 'batchGetMessageReactions', { messageIds: batch }, call));
		} catch (error) {
			call.signal?.throwIfAborted();
			result.failed.push(...batch);
			result.reason ??= feishuServiceCause(error)?.message ?? 'the reaction read failed';
			continue;
		}
		const entries = (key: string, list: string) => {
			const found = new Map<string, unknown[]>();
			for (const row of Array.isArray(output[key]) ? (output[key] as unknown[]) : []) {
				const { message_id: id, [list]: values } = feishuAsRecord(row);
				if (typeof id === 'string' && Array.isArray(values) && values.length)
					found.set(id, [...(found.get(id) ?? []), ...values]);
			}
			return found;
		};
		const counts = entries('success_msg_reaction_counts', 'reaction_count');
		const details = entries('success_msg_reaction_details', 'message_reaction_items');
		for (const id of batch) {
			const block = {
				...(counts.has(id) ? { counts: counts.get(id) } : {}),
				...(details.has(id) ? { details: details.get(id) } : {}),
			};
			if (Object.keys(block).length) result.byMessage.set(id, block);
		}
		const failed = (Array.isArray(output.fail_msg_reaction_details) ? output.fail_msg_reaction_details : [])
			.map((row) => feishuAsRecord(row).message_id)
			.filter((id): id is string => typeof id === 'string' && batch.includes(id));
		if (failed.length) {
			result.failed.push(...failed);
			result.reason ??= 'Feishu could not read the reactions of some messages';
		}
	}
	return result;
}

/** A list result with each item's `reactions` (or `reactions_error`), and `reactionsFailed` when some were not read. */
async function withReactions(
	service: IFeishuService,
	output: Fields,
	call: FeishuBoundCall,
	idOf: (item: Fields) => unknown,
	ports?: FeishuFlowOptions['ports'],
	label = 'message list',
): Promise<Fields> {
	const items = Array.isArray(output.items) ? (output.items as unknown[]) : [];
	const ids = items.map((item) => idOf(feishuAsRecord(item))).filter((id): id is string => typeof id === 'string');
	if (!ids.length) return output;
	const { byMessage, failed, reason } = await feishuReadMessageReactions(service, ids, call);
	const missed = new Set(failed);
	const enriched = items.map((item) => {
		const id = idOf(feishuAsRecord(item));
		if (typeof id !== 'string') return item;
		if (missed.has(id)) return { ...feishuAsRecord(item), reactions_error: true };
		const block = byMessage.get(id);
		return block ? { ...feishuAsRecord(item), reactions: block } : item;
	});
	if (failed.length)
		ports?.progress?.({ message: `Feishu ${label}: the reactions of ${failed.length} message(s) could not be read` });
	return {
		...output,
		items: enriched,
		...(failed.length ? { reactionsFailed: { messageIds: failed, reason: reason! } } : {}),
	};
}

/** Where messages are listed from: a chat, a thread, the single chat with a user, or the thread of a message. */
export type FeishuMessageContainer =
	| { chatId: string }
	| { threadId: string }
	/** The caller's single chat with this user (a bot's with a user, a user's with a user or a bot). */
	| { userId: string; userIdType?: 'open_id' | 'union_id' | 'user_id' }
	/** The thread the message (`om_…`) belongs to. */
	| { threadOf: string };

export interface FeishuListMessagesInput {
	container: FeishuMessageContainer;
	startTime?: string;
	endTime?: string;
	sortType?: 'ByCreateTimeAsc' | 'ByCreateTimeDesc';
	pageSize?: number;
	pageToken?: string;
	/** Read up to this many pages, merged; one page when omitted. */
	maxPages?: number;
	/** Add each message's reactions. */
	reactions?: boolean;
}

/**
 * Check a {@link feishuListMessages} input as its calls will (a stand-in for a container found later), before any call;
 * a host checks it before reading credentials. Throws a {@link FeishuFlowInputError}.
 */
export function feishuCheckListMessages(input: FeishuListMessagesInput): { page: Fields; direct: boolean } {
	const { container, maxPages: _pages, reactions: _reactions, ...fields } = input;
	const page = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
	const direct = 'chatId' in container || 'threadId' in container;
	feishuParseToolInput('listMessage', direct ? { ...page, ...container } : { ...page, chatId: 'oc_pending' });
	if ('userId' in container)
		feishuParseToolInput('getP2pChats', {
			userIds: [container.userId],
			...(container.userIdType ? { userIdType: container.userIdType } : {}),
		});
	if ('threadOf' in container) feishuParseToolInput('getMessage', { messageId: container.threadOf });
	return { page, direct };
}

/**
 * List the messages of a chat or thread, after finding the single chat with a user or the thread of a message, as one
 * caller. The result is the page as returned (or the merged pages); a container found first is named as `chatId` or
 * `threadId`.
 */
export async function feishuListMessages(
	service: IFeishuService,
	input: FeishuListMessagesInput,
	options: FeishuFlowOptions = {},
): Promise<Fields> {
	const { container, maxPages, reactions } = input;
	const { page, direct } = feishuCheckListMessages(input);
	const call = await flowCall(service, options, (direct ? 1 : 2) + (maxPages !== undefined || reactions ? 2 : 0));
	let target: { chatId: string } | { threadId: string };
	let found: Fields = {};
	if ('userId' in container) {
		const output = feishuAsRecord(
			await feishuCallTool(
				service,
				'getP2pChats',
				{ userIds: [container.userId], ...(container.userIdType ? { userIdType: container.userIdType } : {}) },
				call,
			),
		);
		const chats = Array.isArray(output.p2p_chats) ? output.p2p_chats : [];
		const chatId = chats.map((chat) => feishuAsRecord(chat).chat_id).find((id) => CHAT_ID.safeParse(id).success);
		if (typeof chatId !== 'string')
			throw new FeishuServiceError(
				FeishuServiceErrorCodes.OperationFailed,
				'Feishu message list found no single chat with this user',
			);
		target = { chatId };
		found = { chatId };
	} else if ('threadOf' in container) {
		const output = feishuAsRecord(await feishuCallTool(service, 'getMessage', { messageId: container.threadOf }, call));
		const items = Array.isArray(output.items) ? output.items : [];
		const threadId = items.map((item) => feishuAsRecord(item).thread_id).find((id) => THREAD_ID.safeParse(id).success);
		if (typeof threadId !== 'string')
			throw new FeishuServiceError(
				FeishuServiceErrorCodes.OperationFailed,
				'Feishu message list: the message is not in a thread',
			);
		target = { threadId };
		found = { threadId };
	} else target = container;
	const listed = await readList(
		service,
		'listMessage',
		feishuParseToolInput('listMessage', { ...page, ...target }),
		call,
		maxPages,
		'message list',
	);
	const output = { ...listed, ...found };
	return reactions ? withReactions(service, output, call, (item) => item.message_id, options.ports) : output;
}

/** Read up to 50 messages by ID, with their reactions when asked. */
export async function feishuMgetMessages(
	service: IFeishuService,
	input: { messageIds: readonly string[]; reactions?: boolean },
	options: FeishuFlowOptions = {},
): Promise<Fields> {
	const parsed = feishuParseToolInput('mgetMessages', { messageIds: input.messageIds });
	const call = await flowCall(service, options, input.reactions ? 2 : 1);
	const output = feishuAsRecord(await feishuCallTool(service, 'mgetMessages', parsed, call));
	return input.reactions
		? withReactions(service, output, call, (item) => item.message_id, options.ports, 'message mget')
		: output;
}

/** Search messages (one page, or up to `maxPages`), with the reactions of each hit when asked. */
export async function feishuSearchMessages(
	service: IFeishuService,
	input: FeishuServiceInputs['searchMessages'] & { maxPages?: number; reactions?: boolean },
	options: FeishuFlowOptions = {},
): Promise<Fields> {
	const { maxPages, reactions, ...search } = input;
	const parsed = feishuParseToolInput('searchMessages', search);
	const call = await flowCall(service, options, maxPages !== undefined || reactions ? 2 : 1);
	const output = await readList(service, 'searchMessages', parsed, call, maxPages, 'message search');
	// A hit names its message in `meta_data.message_id` (and `id`).
	const idOf = (item: Fields) => feishuAsRecord(item.meta_data).message_id ?? item.id;
	return reactions ? withReactions(service, output, call, idOf, options.ports, 'message search') : output;
}

const isTenant = (identity: string | undefined) => identity === 'tenant' || identity === 'bot';

export type FeishuListChatsInput = FeishuServiceInputs['listChat'] & { maxPages?: number; excludeMuted?: boolean };

/**
 * Check a {@link feishuListChats} input before any call (a host checks it before reading credentials): single chats and
 * the mute filter need the user, so a tenant identity is refused. Throws a {@link FeishuFlowInputError}.
 */
export function feishuCheckListChats(input: FeishuListChatsInput, identity?: string) {
	const { maxPages: _pages, excludeMuted, ...list } = input;
	const parsed = feishuParseToolInput('listChat', list) ?? {};
	const single = parsed.types?.includes('p2p') === true;
	if (single && isTenant(identity)) throw new FeishuFlowInputError('Only a user can list single chats (types p2p)');
	if (excludeMuted && isTenant(identity))
		throw new FeishuFlowInputError("Leaving out muted chats reads the user's own settings; it needs the user identity");
	return { parsed, asUser: excludeMuted === true || single };
}

/**
 * List the caller's chats (one page, or up to `maxPages`), leaving out those the user muted when asked
 * (`im.chat.user_setting.batch_query`, 10 chats a request). Muting is the user's own setting and only a user lists
 * single chats, so either runs the whole flow as the user unless an identity is given; a bot is refused. The result
 * keeps the list fields and adds `filter` (`fetched`, `returned`, `filtered`, and `unknown`: chats whose setting was
 * not returned, which stay).
 */
export async function feishuListChats(
	service: IFeishuService,
	input: FeishuListChatsInput,
	options: FeishuFlowOptions = {},
): Promise<Fields> {
	const { maxPages, excludeMuted } = input;
	const { parsed, asUser } = feishuCheckListChats(input, options.identity);
	const identity =
		asUser && (options.identity === undefined || options.identity === 'auto') ? 'user' : options.identity;
	const flow = { ...options, ...(identity === undefined ? {} : { identity }) };
	const call = await flowCall(service, flow, maxPages !== undefined || excludeMuted ? 2 : 1);
	const output = await readList(service, 'listChat', parsed, call, maxPages, 'chat list');
	if (!excludeMuted) return output;
	const items = Array.isArray(output.items) ? (output.items as unknown[]) : [];
	const ids = [
		...new Set(items.map((item) => feishuAsRecord(item).chat_id).filter((id): id is string => typeof id === 'string')),
	];
	const muted = new Set<string>();
	const known = new Set<string>();
	for (let at = 0; at < ids.length; at += SETTINGS_PER_REQUEST) {
		const settings = feishuAsRecord(
			await feishuCallTool(service, 'getChatUserSettings', { chatIds: ids.slice(at, at + SETTINGS_PER_REQUEST) }, call),
		);
		for (const row of Array.isArray(settings.items) ? settings.items : []) {
			const { chat_id: id, is_muted: isMuted } = feishuAsRecord(row);
			if (typeof id !== 'string') continue;
			known.add(id);
			if (isMuted === true) muted.add(id);
		}
	}
	const kept = items.filter((item) => !muted.has(feishuAsRecord(item).chat_id as string));
	return {
		...output,
		items: kept,
		filter: {
			applied: 'exclude_muted',
			fetched: items.length,
			returned: kept.length,
			filtered: items.length - kept.length,
			unknown: ids.filter((id) => !known.has(id)).length,
		},
	};
}
