import { FeishuApiBase } from './core';
import { invalidResponse } from './errors';
import { feishuRoute } from './path';
import { page, withRecords } from './response';
import { type FeishuCallOptions, type FeishuPage, type FeishuRecord, type FeishuUserIdType } from './types';

export type FeishuChatMemberIdType = FeishuUserIdType | 'app_id';

/** Chat (group) operations under `im/v1/chats` and `im/v2/chats` (`client.im.chat`). */
export class FeishuImChatApi extends FeishuApiBase {
	/**
	 * `GET im/v1/chats`: the chats the caller belongs to. `types` (`group`, `p2p`; groups only when omitted) is the
	 * undocumented filter lark-cli `+chat-list --types` sends; only a user may list single chats (a tenant token with
	 * `p2p` is refused, 232001).
	 */
	async list(
		params: {
			userIdType?: FeishuUserIdType;
			sortType?: 'ByCreateTimeAsc' | 'ByActiveTimeDesc';
			types?: readonly ('group' | 'p2p')[];
			pageSize?: number;
			pageToken?: string;
		} = {},
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		return this.transport
			.json(
				{
					method: 'GET',
					...feishuRoute('im/v1/chats'),
					query: {
						user_id_type: params.userIdType,
						sort_type: params.sortType,
						types: params.types?.length ? params.types.join(',') : undefined,
						page_size: params.pageSize,
						page_token: params.pageToken,
					},
				},
				options,
			)
			.then((data) => page(data));
	}

	async get(
		params: { chatId: string; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('im/v1/chats/{chat_id}', { chat_id: params.chatId }),
				query: { user_id_type: params.userIdType },
			},
			options,
		);
		// The detail payload omits its own identifier; keep the requested one alongside it.
		return { chat_id: params.chatId, ...data };
	}

	async search(
		params: { query: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		return page(
			await this.transport.json(
				{
					method: 'POST',
					...feishuRoute('im/v2/chats/search'),
					query: { page_size: params.pageSize, page_token: params.pageToken },
					// The search API treats hyphens specially; keep already-quoted phrases intact.
					json: {
						query:
							params.query.includes('-') && !/^"(?:[^"\\]|\\.)*"$/su.test(params.query)
								? JSON.stringify(params.query)
								: params.query,
					},
				},
				options,
			),
		);
	}

	async listMembers(
		params: { chatId: string; memberIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage & { memberTotal?: number }> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('im/v1/chats/{chat_id}/members', { chat_id: params.chatId }),
				query: { member_id_type: params.memberIdType, page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return { ...page(data), ...(typeof data.member_total === 'number' ? { memberTotal: data.member_total } : {}) };
	}

	/**
	 * `POST im/v1/chats`; `chat` is the request body (name, description, owner_id, user_id_list, …). `setBotManager`
	 * makes the creating bot a manager when a user is the owner.
	 */
	async create(
		params: { chat: FeishuRecord; userIdType?: FeishuUserIdType; uuid?: string; setBotManager?: boolean },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chats'),
				query: {
					user_id_type: params.userIdType,
					uuid: params.uuid,
					set_bot_manager: params.setBotManager ? true : undefined,
				},
				json: params.chat,
				callerKeys: { json: true },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `PUT im/v1/chats/{chat_id}`; only the given fields change. */
	async update(
		params: { chatId: string; chat: FeishuRecord; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('im/v1/chats/{chat_id}', { chat_id: params.chatId }),
				query: { user_id_type: params.userIdType },
				json: params.chat,
				callerKeys: { json: true },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `POST im/v1/chats/{chat_id}/members`. */
	async addMembers(
		params: { chatId: string; ids: readonly string[]; memberIdType?: FeishuChatMemberIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chats/{chat_id}/members', { chat_id: params.chatId }),
				query: { member_id_type: params.memberIdType },
				json: { id_list: params.ids },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `DELETE im/v1/chats/{chat_id}/members` with the member IDs in the body. */
	async removeMembers(
		params: { chatId: string; ids: readonly string[]; memberIdType?: FeishuChatMemberIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('im/v1/chats/{chat_id}/members', { chat_id: params.chatId }),
				query: { member_id_type: params.memberIdType },
				json: { id_list: params.ids },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `DELETE im/v1/chats/{chat_id}`: disband a group; its history is not kept. */
	async delete(params: { chatId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'DELETE', ...feishuRoute('im/v1/chats/{chat_id}', { chat_id: params.chatId }) },
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `POST im/v1/chats/{chat_id}/managers/add_managers`: make members managers. */
	async addManagers(
		params: { chatId: string; ids: readonly string[]; memberIdType?: FeishuChatMemberIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#managers('add_managers', params, options);
	}

	/** `POST im/v1/chats/{chat_id}/managers/delete_managers`: remove managers (they stay members). */
	async removeManagers(
		params: { chatId: string; ids: readonly string[]; memberIdType?: FeishuChatMemberIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.#managers('delete_managers', params, options);
	}

	#managers(
		action: 'add_managers' | 'delete_managers',
		params: { chatId: string; ids: readonly string[]; memberIdType?: FeishuChatMemberIdType },
		options: FeishuCallOptions,
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute(`im/v1/chats/{chat_id}/managers/${action}`, { chat_id: params.chatId }),
				query: { member_id_type: params.memberIdType },
				json: { manager_ids: params.ids },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/**
	 * `POST im/v1/chat_p2p/batch_query`: the single chats between the caller and each of `chatterIds` (`p2p_chats`, each
	 * with `chat_id`, `chatter_id1`, `chatter_id2`). A user finds their chat with another user or a bot, a bot its chat
	 * with a user; a chat that does not exist is left out (live 2026-11-28).
	 */
	async p2pChats(
		params: { chatterIds: readonly string[]; chatterIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chat_p2p/batch_query'),
				query: { chatter_id_type: params.chatterIdType ?? 'open_id' },
				json: { chatter_ids: params.chatterIds },
			},
			options,
		);
	}

	/** `POST im/v1/chats/{chat_id}/link`: a share link of the group (`share_link`, `expire_time`, `is_permanent`). */
	async createLink(
		params: { chatId: string; validityPeriod?: 'week' | 'year' | 'permanently' },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chats/{chat_id}/link', { chat_id: params.chatId }),
				json: params.validityPeriod ? { validity_period: params.validityPeriod } : {},
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `GET im/v1/chats/{chat_id}/members/bots`: the bots in a chat (`items` of `bot_id`, `bot_name`), not paged. */
	async listBots(
		params: { chatId: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { items: FeishuRecord[] }> {
		const data = await this.transport.json(
			{ method: 'GET', ...feishuRoute('im/v1/chats/{chat_id}/members/bots', { chat_id: params.chatId }) },
			options,
		);
		// A chat without bots may omit the list.
		return withRecords(data.items == null ? { ...data, items: [] } : data, 'items');
	}

	/**
	 * `POST im/v1/chat_user_setting/batch_query`: the calling user's own settings in up to 10 chats (`items` with
	 * `is_muted`, `is_mute_at_all`; chats the user is not in come back in `invalid_ids`). User only; 11 IDs are refused
	 * (99992402, live 2026-11-28).
	 */
	async getUserSettings(
		params: { chatIds: readonly string[] },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		if (!params.chatIds.length || params.chatIds.length > 10) throw new RangeError('Expected 1..10 chat IDs');
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chat_user_setting/batch_query'),
				json: { chat_ids: params.chatIds },
			},
			options,
		);
	}

	/**
	 * `POST im/v1/chat_user_setting/batch_update`: change the calling user's own settings (`isMuted`, `isMuteAtAll`) in up
	 * to 10 chats; chats that could not change come back in `invalid_ids`. User only.
	 */
	async updateUserSettings(
		params: { settings: readonly { chatId: string; isMuted?: boolean; isMuteAtAll?: boolean }[] },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		if (!params.settings.length || params.settings.length > 10) throw new RangeError('Expected 1..10 chat settings');
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chat_user_setting/batch_update'),
				json: {
					chat_settings: params.settings.map((setting) => ({
						chat_id: setting.chatId,
						is_muted: setting.isMuted,
						is_mute_at_all: setting.isMuteAtAll,
					})),
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `GET im/v1/chats/{chat_id}/moderation`: who may speak (`moderation_setting`, and the speakers in `items`), paged. */
	async getModeration(
		params: { chatId: string; userIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('im/v1/chats/{chat_id}/moderation', { chat_id: params.chatId }),
				query: { user_id_type: params.userIdType, page_size: params.pageSize, page_token: params.pageToken },
			},
			options,
		);
		return page(data);
	}

	/**
	 * `PUT im/v1/chats/{chat_id}/moderation`: who may speak (`all_members`, `only_owner`, `moderator_list`), and with
	 * `moderator_list` the users added to or removed from the speakers.
	 */
	async updateModeration(
		params: {
			chatId: string;
			moderationSetting?: string;
			addIds?: readonly string[];
			removeIds?: readonly string[];
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('im/v1/chats/{chat_id}/moderation', { chat_id: params.chatId }),
				query: { user_id_type: params.userIdType },
				json: {
					moderation_setting: params.moderationSetting,
					moderator_added_list: params.addIds,
					moderator_removed_list: params.removeIds,
				},
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `GET im/v1/chats/{chat_id}/nickname`: the calling user's own nickname in the chat (user only). */
	async getNickname(params: { chatId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'GET', ...feishuRoute('im/v1/chats/{chat_id}/nickname', { chat_id: params.chatId }) },
			options,
		);
	}

	/** `PUT im/v1/chats/{chat_id}/nickname`: set the calling user's own nickname in the chat (user only). */
	async setNickname(
		params: { chatId: string; nickname: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('im/v1/chats/{chat_id}/nickname', { chat_id: params.chatId }),
				json: { nickname: params.nickname },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `DELETE im/v1/chats/{chat_id}/nickname`: clear the calling user's own nickname in the chat (user only). */
	async clearNickname(params: { chatId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{ method: 'DELETE', ...feishuRoute('im/v1/chats/{chat_id}/nickname', { chat_id: params.chatId }) },
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `GET im/v1/chats/{chat_id}/membership_applications`: pending join requests (owner or manager, user only), paged. */
	async listJoinRequests(
		params: { chatId: string; memberIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		return page(
			await this.transport.json(
				{
					method: 'GET',
					...feishuRoute('im/v1/chats/{chat_id}/membership_applications', { chat_id: params.chatId }),
					query: { member_id_type: params.memberIdType, page_size: params.pageSize, page_token: params.pageToken },
				},
				options,
			),
		);
	}

	/**
	 * `POST im/v1/chats/{chat_id}/membership_applications/handle`: approve or reject up to 50 join requests (owner or
	 * manager, user only); `results` answers each in order.
	 */
	async handleJoinRequests(
		params: {
			chatId: string;
			items: readonly { memberId: string; action: 'approve' | 'reject' }[];
			memberIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/chats/{chat_id}/membership_applications/handle', { chat_id: params.chatId }),
				query: { member_id_type: params.memberIdType },
				json: { items: params.items.map((item) => ({ member_id: item.memberId, action: item.action })) },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/**
	 * `GET docx/v1/chats/{chat_id}/announcement`: basic information of the (upgraded) group announcement, such as
	 * `revision_id` and `announcement_type`.
	 */
	async getAnnouncement(
		params: { chatId: string; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/chats/{chat_id}/announcement', { chat_id: params.chatId }),
				query: { user_id_type: params.userIdType },
			},
			options,
		);
	}

	/**
	 * `GET docx/v1/chats/{chat_id}/announcement/blocks`: the announcement's blocks, paged (`items`, `has_more`,
	 * `page_token`); the page block (`block_type` 1) lists the top-level blocks in `children`.
	 */
	async listAnnouncementBlocks(
		params: {
			chatId: string;
			pageSize?: number;
			pageToken?: string;
			revisionId?: number;
			userIdType?: FeishuUserIdType;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('docx/v1/chats/{chat_id}/announcement/blocks', { chat_id: params.chatId }),
				query: {
					page_size: params.pageSize,
					page_token: params.pageToken,
					revision_id: params.revisionId,
					user_id_type: params.userIdType,
				},
			},
			options,
		);
		return page(data);
	}

	/**
	 * `POST docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children`: create `children` (flat blocks, at most
	 * 50) under the block at `index`. The announcement has no descendant API, so nested blocks are not written here.
	 * Returns the created `children` with their IDs and the new `revision_id`.
	 */
	async createAnnouncementBlocks(
		params: {
			chatId: string;
			blockId: string;
			children: readonly FeishuRecord[];
			index?: number;
			revisionId?: number;
			clientToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { revision_id: number }> {
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children', {
					chat_id: params.chatId,
					block_id: params.blockId,
				}),
				query: { revision_id: params.revisionId, client_token: params.clientToken },
				json: { children: params.children, index: params.index },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withAnnouncementRevision(data);
	}

	/**
	 * `DELETE docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children/batch_delete`: remove the children in
	 * `[startIndex, endIndex)`. Returns the new `revision_id`.
	 */
	async deleteAnnouncementBlocks(
		params: {
			chatId: string;
			blockId: string;
			startIndex: number;
			endIndex: number;
			revisionId?: number;
			clientToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { revision_id: number }> {
		const data = await this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('docx/v1/chats/{chat_id}/announcement/blocks/{block_id}/children/batch_delete', {
					chat_id: params.chatId,
					block_id: params.blockId,
				}),
				query: { revision_id: params.revisionId, client_token: params.clientToken },
				json: { start_index: params.startIndex, end_index: params.endIndex },
			},
			{ ...options, retryOnInvalidToken: false },
		);
		return withAnnouncementRevision(data);
	}
}

/** An announcement write answers with the new `revision_id`; without it the next write could not chain. */
function withAnnouncementRevision(data: FeishuRecord): FeishuRecord & { revision_id: number } {
	const revision = data.revision_id;
	if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) throw invalidResponse();
	return data as FeishuRecord & { revision_id: number };
}
