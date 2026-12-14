import { FeishuApiBase } from './core';
import { FeishuImChatApi } from './im-chat';
import { feishuMultipart } from './body';
import { FeishuOpenApiError } from './errors';
import { feishuRoute } from './path';
import { isFeishuReceiveId, requireFeishuValue } from './values';
import { page, recordPage, withRecords } from './response';
import {
	FEISHU_MAX_FILE_BYTES,
	FEISHU_MAX_IMAGE_BYTES,
	type FeishuCallOptions,
	type FeishuFileType,
	type FeishuPage,
	type FeishuRecord,
	type FeishuResource,
	type FeishuSendMessageParams,
	type FeishuUserIdType,
	isRecord,
	type FeishuUploadContent,
} from './types';

/** Messaging (`client.im`): messages, reactions, pins, urgent, uploads and resources; chats under `chat`. */
export class FeishuImApi extends FeishuApiBase {
	readonly chat = new FeishuImChatApi(this.transport);

	/** Send an IM message; returns the full `{code, msg, data}` envelope. */
	async sendMessage(
		params: FeishuSendMessageParams,
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { code: number }> {
		if (!isFeishuReceiveId(params.receiveIdType, params.receiveId))
			throw new FeishuOpenApiError(`Feishu receive_id is not a valid ${params.receiveIdType}`);
		const envelope = await this.transport.envelope(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages'),
				query: { receive_id_type: params.receiveIdType },
				json: { receive_id: params.receiveId, msg_type: params.msgType, content: params.content, uuid: params.uuid },
			},
			options,
		);
		// The transport only returns envelopes with `code: 0`.
		return { ...envelope, code: 0 };
	}

	async listMessages(
		params: {
			containerId: string;
			containerIdType?: 'chat' | 'thread';
			startTime?: string;
			endTime?: string;
			sortType?: 'ByCreateTimeAsc' | 'ByCreateTimeDesc';
			pageSize?: number;
			pageToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		requireFeishuValue('container_id', params.containerId);
		const { data } = await this.transport.envelope(
			{
				method: 'GET',
				...feishuRoute('im/v1/messages'),
				query: {
					container_id_type: params.containerIdType ?? 'chat',
					container_id: params.containerId,
					start_time: params.startTime,
					end_time: params.endTime,
					sort_type: params.sortType,
					page_size: params.pageSize,
					page_token: params.pageToken,
				},
			},
			options,
		);
		const invalid = () => new FeishuOpenApiError('Feishu message pagination response is invalid');
		if (!isRecord(data) || typeof data.has_more !== 'boolean') throw invalid();
		const thread = params.containerIdType === 'thread';
		const { items, has_more, page_token, next_page_token } = data;
		// Empty terminal pages may omit the item list (or serialize it as null).
		if (!(Array.isArray(items) && items.every(isRecord)) && !(items == null && !has_more)) throw invalid();
		if (
			[page_token, ...(thread ? [next_page_token] : [])].some(
				(value) => value !== undefined && (typeof value !== 'string' || value.length > 2048),
			)
		)
			throw invalid();
		if (has_more && !(page_token || (thread && next_page_token))) throw invalid();
		return page(data);
	}

	/**
	 * `POST im/v1/messages/search`: one page of hits. The filters follow lark-cli `+messages-search`: chats, senders
	 * (`from_ids`) and sender kinds, chat kind, messages that mention the caller or given users, attachment kinds and a
	 * time range. The query may be empty when a filter narrows the search.
	 */
	async searchMessages(
		p: {
			query: string;
			chatIds?: readonly string[];
			fromIds?: readonly string[];
			fromTypes?: readonly ('user' | 'bot')[];
			excludeFromTypes?: readonly ('user' | 'bot')[];
			chatType?: 'group' | 'p2p';
			isAtMe?: boolean;
			atChatterIds?: readonly string[];
			includeAttachmentTypes?: readonly ('file' | 'image' | 'video' | 'link')[];
			startTime?: string;
			endTime?: string;
			pageSize?: number;
			pageToken?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { items: FeishuRecord[]; hasMore: boolean; pageToken?: string }> {
		const filter = {
			...(p.chatIds && { chat_ids: p.chatIds }),
			...(p.fromIds && { from_ids: p.fromIds }),
			...(p.includeAttachmentTypes && { include_attachment_types: p.includeAttachmentTypes }),
			...(p.fromTypes && { from_types: p.fromTypes }),
			...(p.excludeFromTypes && { exclude_from_types: p.excludeFromTypes }),
			...(p.chatType && { chat_type: p.chatType }),
			...(p.isAtMe && { is_at_me: true }),
			...(p.atChatterIds && { at_chatter_ids: p.atChatterIds }),
			...((p.startTime || p.endTime) && { time_range: { start_time: p.startTime, end_time: p.endTime } }),
		};
		const size = p.pageSize ?? 20;
		if (!Number.isInteger(size) || size < 1 || size > 50) throw new RangeError('pageSize must be 1..50');
		const data = await this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/search'),
				query: { page_size: size, page_token: p.pageToken },
				json: { query: p.query, ...(Object.keys(filter).length > 0 && { filter }) },
			},
			options,
		);
		// A search with no hits omits `items` (as lark-cli `im_messages_search.go` also handles); treat it as empty. The
		// convenience `hasMore`/`pageToken` let a host tell a cut-off page from a complete one.
		return recordPage(data, 'items');
	}

	async mgetMessages(
		p: { messageIds: string[] },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord & { items: FeishuRecord[] }> {
		if (!p.messageIds.length || p.messageIds.length > 50) throw new RangeError('Expected 1..50 message IDs');
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('im/v1/messages/mget'),
				query: { card_msg_content_type: 'raw_card_content', with_sender_name: true, message_ids: p.messageIds },
			},
			options,
		);
		return withRecords(data, 'items');
	}

	/**
	 * `POST im/v1/messages/reactions/batch_query`: the reaction counts and entries of up to 20 messages (Feishu's limit,
	 * as lark-cli `EnrichReactions` batches them). One malformed message ID fails the whole request; messages Feishu
	 * could not read are listed in `fail_msg_reaction_details`.
	 */
	async batchQueryReactions(
		params: {
			messageIds: readonly string[];
			userIdType?: FeishuUserIdType;
			pageSizePerMessage?: number;
			reactionType?: string;
		},
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		if (!params.messageIds.length || params.messageIds.length > 20) throw new RangeError('Expected 1..20 message IDs');
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/reactions/batch_query'),
				query: { user_id_type: params.userIdType },
				json: {
					queries: params.messageIds.map((id) => ({ message_id: id })),
					page_size_per_message: params.pageSizePerMessage,
					reaction_type: params.reactionType,
				},
			},
			options,
		);
	}

	/** `POST im/v1/messages/read_status`: whether the calling user has read each of up to 50 messages (user only). */
	async getReadStatus(
		params: { messageIds: readonly string[] },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		if (!params.messageIds.length || params.messageIds.length > 50) throw new RangeError('Expected 1..50 message IDs');
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/read_status'),
				json: { message_ids: params.messageIds },
			},
			options,
		);
	}

	/**
	 * `PATCH im/v1/messages/{message_id}`: replace the content of an interactive card the caller sent (a shared card
	 * needs `config.update_multi`).
	 */
	async patchMessage(
		params: { messageId: string; content: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('im/v1/messages/{message_id}', { message_id: params.messageId }),
				json: { content: params.content },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** Merge-forwarded messages return several items. */
	async getMessage(
		params: { messageId: string; userIdType?: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord[]> {
		const data = await this.transport.json(
			{
				method: 'GET',
				...feishuRoute('im/v1/messages/{message_id}', { message_id: params.messageId }),
				query: { user_id_type: params.userIdType },
			},
			options,
		);
		return Array.isArray(data.items) ? data.items.filter(isRecord) : [];
	}

	/** `PUT im/v1/messages/{message_id}`: replace a text or post message sent by the bot. */
	async editMessage(
		params: { messageId: string; msgType: 'text' | 'post'; content: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PUT',
				...feishuRoute('im/v1/messages/{message_id}', { message_id: params.messageId }),
				json: { msg_type: params.msgType, content: params.content },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	async replyMessage(
		params: { messageId: string; msgType: string; content: string; replyInThread?: boolean; uuid?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/{message_id}/reply', { message_id: params.messageId }),
				json: {
					msg_type: params.msgType,
					content: params.content,
					reply_in_thread: params.replyInThread,
					uuid: params.uuid,
				},
			},
			options,
		);
	}

	async listMessageReaders(
		params: { messageId: string; userIdType?: FeishuUserIdType; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		return page(
			await this.transport.json(
				{
					method: 'GET',
					...feishuRoute('im/v1/messages/{message_id}/read_users', { message_id: params.messageId }),
					query: {
						user_id_type: params.userIdType ?? 'open_id',
						page_size: params.pageSize,
						page_token: params.pageToken,
					},
				},
				options,
			),
		);
	}

	async listMessageReactions(
		params: { messageId: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		return page(
			await this.transport.json(
				{
					method: 'GET',
					...feishuRoute('im/v1/messages/{message_id}/reactions', { message_id: params.messageId }),
					query: { page_size: params.pageSize, page_token: params.pageToken },
				},
				options,
			),
		);
	}

	async forwardMessage(
		params: { messageId: string; chatId: string; uuid?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/{message_id}/forward', { message_id: params.messageId }),
				query: { receive_id_type: 'chat_id', uuid: params.uuid },
				json: { receive_id: params.chatId },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	async deleteMessage(params: { messageId: string }, options: FeishuCallOptions = {}): Promise<void> {
		await this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('im/v1/messages/{message_id}', { message_id: params.messageId }),
			},
			options,
		);
	}

	async addMessageReaction(
		params: { messageId: string; emojiType: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/messages/{message_id}/reactions', { message_id: params.messageId }),
				json: { reaction_type: { emoji_type: params.emojiType } },
			},
			options,
		);
	}

	async deleteMessageReaction(
		params: { messageId: string; reactionId: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('im/v1/messages/{message_id}/reactions/{reaction_id}', {
					message_id: params.messageId,
					reaction_id: params.reactionId,
				}),
			},
			options,
		);
	}

	async uploadImage(
		params: { image: FeishuUploadContent; imageType?: 'message' | 'avatar'; filename?: string },
		options: FeishuCallOptions = {},
	): Promise<{ imageKey: string }> {
		const body = feishuMultipart([
			['image_type', params.imageType ?? 'message'],
			[
				'image',
				{
					content: params.image,
					label: 'image',
					maxBytes: FEISHU_MAX_IMAGE_BYTES,
					filename: params.filename || 'image',
				},
			],
		]);
		const data = await this.transport.json({ method: 'POST', ...feishuRoute('im/v1/images'), ...body }, options);
		if (typeof data.image_key !== 'string' || !data.image_key)
			throw new FeishuOpenApiError('Feishu image upload response is invalid');
		return { imageKey: data.image_key };
	}

	async uploadFile(
		params: { file: FeishuUploadContent; fileType: FeishuFileType; fileName: string; duration?: number },
		options: FeishuCallOptions = {},
	): Promise<{ fileKey: string }> {
		if (!params.fileName?.trim()) throw new FeishuOpenApiError('Feishu file_name is required');
		const body = feishuMultipart([
			['file_type', params.fileType],
			['file_name', params.fileName],
			...(params.duration !== undefined ? [['duration', String(params.duration)] as const] : []),
			['file', { content: params.file, label: 'file', maxBytes: FEISHU_MAX_FILE_BYTES, filename: params.fileName }],
		]);
		const data = await this.transport.json({ method: 'POST', ...feishuRoute('im/v1/files'), ...body }, options);
		if (typeof data.file_key !== 'string' || !data.file_key)
			throw new FeishuOpenApiError('Feishu file upload response is invalid');
		return { fileKey: data.file_key };
	}

	/** Bounded download of an image or file attached to a message. */
	async getMessageResource(
		params: { messageId: string; fileKey: string; type: 'image' | 'file'; maxBytes?: number },
		options: FeishuCallOptions = {},
	): Promise<FeishuResource> {
		return this.transport.download(
			{
				method: 'GET',
				...feishuRoute('im/v1/messages/{message_id}/resources/{file_key}', {
					message_id: params.messageId,
					file_key: params.fileKey,
				}),
				query: { type: params.type },
			},
			params.maxBytes,
			options,
		);
	}

	/** `GET im/v1/pins`: pinned messages of a chat. */
	async listPins(
		params: { chatId: string; startTime?: string; endTime?: string; pageSize?: number; pageToken?: string },
		options: FeishuCallOptions = {},
	): Promise<FeishuPage> {
		requireFeishuValue('chat_id', params.chatId);
		return page(
			await this.transport.json(
				{
					method: 'GET',
					...feishuRoute('im/v1/pins'),
					query: {
						chat_id: params.chatId,
						start_time: params.startTime,
						end_time: params.endTime,
						page_size: params.pageSize,
						page_token: params.pageToken,
					},
				},
				options,
			),
		);
	}

	/** `POST im/v1/pins`. */
	async pinMessage(params: { messageId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		requireFeishuValue('message_id', params.messageId);
		return this.transport.json(
			{
				method: 'POST',
				...feishuRoute('im/v1/pins'),
				json: { message_id: params.messageId },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `DELETE im/v1/pins/{message_id}`. */
	async unpinMessage(params: { messageId: string }, options: FeishuCallOptions = {}): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'DELETE',
				...feishuRoute('im/v1/pins/{message_id}', { message_id: params.messageId }),
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}

	/** `PATCH im/v1/messages/{message_id}/urgent_app`: an in-app urgent notice to the listed users. */
	async sendUrgentApp(
		params: { messageId: string; userIds: readonly string[]; userIdType: FeishuUserIdType },
		options: FeishuCallOptions = {},
	): Promise<FeishuRecord> {
		return this.transport.json(
			{
				method: 'PATCH',
				...feishuRoute('im/v1/messages/{message_id}/urgent_app', { message_id: params.messageId }),
				query: { user_id_type: params.userIdType },
				json: { user_id_list: params.userIds },
			},
			{ ...options, retryOnInvalidToken: false },
		);
	}
}
