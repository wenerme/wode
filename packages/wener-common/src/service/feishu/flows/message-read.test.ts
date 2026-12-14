import { describe, expect, it } from 'vitest';
import { fixtureService, lost, PROVIDER_USER, type ProviderRequest, providerService, rejected } from './flows.fixture';
import {
	FeishuFlowError,
	feishuCreateChat,
	feishuListChats,
	feishuListMessages,
	feishuMediaDuration,
	feishuMgetMessages,
	feishuPostAttachments,
	feishuSearchMessages,
	feishuSendMessage,
} from './index';
import { mp4, ogg } from './message.fixture';

const USER = { identity: 'user' } as const;
const asUser = (requests: readonly ProviderRequest[]) => {
	expect(requests.length).toBeGreaterThan(0);
	expect(new Set(requests.map((request) => request.auth))).toEqual(new Set([PROVIDER_USER]));
};

describe('Feishu rich message content', () => {
	it('reads the duration of an mp4 and an Ogg Opus stream, as lark-cli does', () => {
		expect(feishuMediaDuration(mp4(1000, 2500), 'mp4')).toBe(2500);
		expect(feishuMediaDuration(mp4(90_000, 270_000), 'mp4')).toBe(3000);
		// Milliseconds, less the pre-skip of the OpusHead header.
		expect(feishuMediaDuration(ogg(48_000 * 3 + 312, 312), 'opus')).toBe(3000);
		expect(feishuMediaDuration(ogg(48_000 * 2), 'opus')).toBe(2000);
		expect(feishuMediaDuration(new Uint8Array([1, 2, 3]), 'mp4')).toBeUndefined();
		expect(feishuMediaDuration(new Uint8Array(40), 'opus')).toBeUndefined();
	});

	it('sets, replaces and clears the attachment zone of a post', () => {
		expect(JSON.parse(feishuPostAttachments(undefined, ['file_a', 'file_a', 'file_b']))).toEqual({
			zh_cn: { content: [] },
			files: [{ key: 'file_a' }, { key: 'file_b' }],
		});
		expect(JSON.parse(feishuPostAttachments('{"zh_cn":{"content":[[]]}}', []))).toEqual({
			zh_cn: { content: [[]] },
			files: [],
		});
		expect(() => feishuPostAttachments('{"files":[{"key":"file_x"}]}', ['file_a'])).toThrow('already lists files');
		expect(() => feishuPostAttachments(undefined, ['img_a'])).toThrow('file or folder key');
	});

	it('uploads a video and its cover, then sends a media message by both keys as one caller', async () => {
		const { service, calls } = fixtureService({
			uploadFile: () => ({ fileKey: 'file_v3_video' }),
			uploadImage: () => ({ imageKey: 'img_v3_cover' }),
			sendMessage: () => ({ code: 0, data: { message_id: 'om_1' } }),
		});
		const result = await feishuSendMessage(service, {
			target: { chatId: 'oc_1' },
			content: {
				video: { bytes: mp4(1000, 2000), name: 'demo.mov' },
				cover: { bytes: new Uint8Array([1]), name: 'cover.png' },
			},
		});
		expect(result).toMatchObject({ uploaded: { fileKey: 'file_v3_video', imageKey: 'img_v3_cover' } });
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['uploadFile', 'cli_app:ou_owner'],
			['uploadImage', 'cli_app:ou_owner'],
			['sendMessage', 'cli_app:ou_owner'],
		]);
		expect(calls[1]!.input).toMatchObject({ fileType: 'mp4', fileName: 'demo.mov', duration: 2000 });
		expect(calls[3]!.input).toMatchObject({
			msgType: 'media',
			content: '{"file_key":"file_v3_video","image_key":"img_v3_cover"}',
		});
	});

	it('previews the video upload, the cover upload and the send in order', async () => {
		const { service } = fixtureService({});
		expect(
			await feishuSendMessage(
				service,
				{
					target: { replyTo: 'om_1' },
					content: { video: { bytes: mp4(1000, 1000), name: 'a.mp4' }, cover: { bytes: new Uint8Array([1]) } },
				},
				{ dryRun: true },
			),
		).toEqual({
			dryRun: true,
			requests: [
				{ tool: 'uploadFile' },
				{ tool: 'uploadImage' },
				{ tool: 'replyMessage', uses: ['file_key from step 1', 'image_key from step 2'] },
			],
		});
	});

	it('reports the uploaded video key when the cover upload after it fails', async () => {
		const { service } = fixtureService({
			uploadFile: () => ({ fileKey: 'file_v3_video' }),
			uploadImage: () => {
				throw rejected();
			},
		});
		const failure = (await feishuSendMessage(service, {
			target: { chatId: 'oc_1' },
			content: { video: { bytes: mp4(1000, 1000), name: 'a.mp4' }, cover: { bytes: new Uint8Array([1]) } },
		}).catch((error: unknown) => error)) as FeishuFlowError;
		expect(failure).toBeInstanceOf(FeishuFlowError);
		expect(failure.report).toMatchObject({
			status: 'partial',
			detail: { uploaded: { fileKey: 'file_v3_video' } },
			steps: [
				{ tool: 'uploadFile', outcome: 'done' },
				{ tool: 'uploadImage', outcome: 'rejected' },
				{ tool: 'sendMessage', outcome: 'not-sent' },
			],
		});
	});

	it('refuses a voice message that is not Opus and a video without a readable duration, before uploading', async () => {
		const { service, calls } = fixtureService({ uploadFile: () => ({ fileKey: 'file_v3_x' }) });
		// An Ogg page without an OpusHead header, as a Vorbis `.ogg` has.
		const vorbis = ogg(48_000).subarray(19);
		await expect(
			feishuSendMessage(service, { target: { chatId: 'oc_1' }, content: { audio: { bytes: vorbis, name: 'a.ogg' } } }),
		).rejects.toThrow('A voice message needs Opus audio');
		await expect(
			feishuSendMessage(service, {
				target: { chatId: 'oc_1' },
				content: { video: { bytes: new Uint8Array([1, 2]), name: 'a.mp4' }, cover: 'img_v3_c' },
			}),
		).rejects.toThrow('Cannot read the video duration');
		expect(calls.filter((call) => call.tool !== 'whoami')).toEqual([]);
		// A preview reads no content; a given duration needs none.
		expect(
			await feishuSendMessage(
				service,
				{ target: { chatId: 'oc_1' }, content: { audio: { bytes: vorbis, name: 'a.ogg' } } },
				{ dryRun: true },
			),
		).toMatchObject({ dryRun: true });
		const given = fixtureService({ uploadFile: () => ({ fileKey: 'file_v3_x' }), sendMessage: () => ({ code: 0 }) });
		await feishuSendMessage(given.service, {
			target: { chatId: 'oc_1' },
			content: { video: { bytes: new Uint8Array([1, 2]), name: 'a.mp4', duration: 1500 }, cover: 'img_v3_c' },
		});
		expect(given.calls[1]!.input).toMatchObject({ duration: 1500 });
	});

	it('sends an Opus voice message measured from its bytes, and keys as they are', async () => {
		const { service, calls } = fixtureService({
			uploadFile: () => ({ fileKey: 'file_v3_voice' }),
			sendMessage: () => ({ code: 0 }),
		});
		await feishuSendMessage(service, {
			target: { userId: 'ou_1' },
			content: { audio: { bytes: ogg(48_000 * 2), name: 'voice.ogg' } },
		});
		expect(calls[1]!.input).toMatchObject({ fileType: 'opus', fileName: 'voice.ogg', duration: 2000 });
		expect(calls[2]!.input).toMatchObject({ msgType: 'audio', content: '{"file_key":"file_v3_voice"}' });
		const keys = fixtureService({ sendMessage: () => ({ code: 0 }) });
		await feishuSendMessage(keys.service, {
			target: { chatId: 'oc_1' },
			content: { video: 'file_v3_v', cover: 'img_v3_c' },
		});
		expect(keys.calls.map((call) => call.tool)).toEqual(['sendMessage']);
	});
});

describe('Feishu message and chat read flows', () => {
	it('lists the single chat with a user, with reactions, bound to one caller', async () => {
		const { service, calls } = fixtureService({
			getP2pChats: () => ({ p2p_chats: [{ chat_id: 'oc_p2p' }] }),
			listMessage: () => ({ items: [{ message_id: 'om_1' }, { message_id: 'om_2' }], has_more: false, hasMore: false }),
			batchGetMessageReactions: () => ({
				success_msg_reaction_counts: [{ message_id: 'om_1', reaction_count: [{ reaction_type: 'OK', count: '1' }] }],
				success_msg_reaction_details: [{ message_id: 'om_1', message_reaction_items: [{ emoji_type: 'OK' }] }],
				fail_msg_reaction_details: [],
			}),
		});
		const result = await feishuListMessages(service, {
			container: { userId: 'ou_peer' },
			pageSize: 20,
			reactions: true,
		});
		expect(result).toMatchObject({
			chatId: 'oc_p2p',
			items: [
				{
					message_id: 'om_1',
					reactions: { counts: [{ reaction_type: 'OK', count: '1' }], details: [{ emoji_type: 'OK' }] },
				},
				{ message_id: 'om_2' },
			],
		});
		expect(result).not.toHaveProperty('reactionsFailed');
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['getP2pChats', 'cli_app:ou_owner'],
			['listMessage', 'cli_app:ou_owner'],
			['batchGetMessageReactions', 'cli_app:ou_owner'],
		]);
		expect(calls[2]!.input).toEqual({ chatId: 'oc_p2p', pageSize: 20 });
		expect(calls[3]!.input).toEqual({ messageIds: ['om_1', 'om_2'] });
	});

	it('keeps the list when a reaction read fails, marking the messages it covered', async () => {
		const items = Array.from({ length: 25 }, (_, index) => ({ message_id: `om_${index}` }));
		let batch = 0;
		const { service } = fixtureService({
			listMessage: () => ({ items, hasMore: false }),
			batchGetMessageReactions: () => {
				if (++batch === 1) throw lost();
				return { fail_msg_reaction_details: [{ message_id: 'om_24' }] };
			},
		});
		const events: string[] = [];
		const result = await feishuListMessages(
			service,
			{ container: { chatId: 'oc_1' }, reactions: true },
			{ ports: { progress: (event) => events.push(event.message) } },
		);
		const listed = result.items as Record<string, unknown>[];
		expect(listed).toHaveLength(25);
		expect(listed.filter((item) => item.reactions_error === true)).toHaveLength(21);
		expect(result.reactionsFailed).toEqual({
			messageIds: [...items.slice(0, 20).map((item) => item.message_id), 'om_24'],
			reason: 'Feishu request timed out',
		});
		expect(events).toEqual(['Feishu message list: the reactions of 21 message(s) could not be read']);
	});

	it('finds the thread of a message, follows pages, and makes one call for a plain list', async () => {
		const { service, calls } = fixtureService({
			getMessage: () => ({ items: [{ message_id: 'om_root', thread_id: 'omt_thread' }] }),
			listMessage: (input) =>
				input.pageToken
					? { items: [{ message_id: 'om_b' }], hasMore: false }
					: { items: [{ message_id: 'om_a' }], hasMore: true, pageToken: 'p2' },
		});
		expect(await feishuListMessages(service, { container: { threadOf: 'om_root' }, maxPages: 5 })).toEqual({
			items: [{ message_id: 'om_a' }, { message_id: 'om_b' }],
			pages: 2,
			hasMore: false,
			threadId: 'omt_thread',
		});
		expect(calls.map((call) => call.tool)).toEqual(['whoami', 'getMessage', 'listMessage', 'listMessage']);
		const plain = fixtureService({ listMessage: () => ({ items: [], hasMore: false }) });
		await feishuListMessages(plain.service, { container: { threadId: 'omt_1' } });
		expect(plain.calls.map((call) => [call.tool, call.principal])).toEqual([['listMessage', undefined]]);
	});

	it('refuses a user without a single chat, a message outside a thread, and bad options before any call', async () => {
		const none = fixtureService({ getP2pChats: () => ({ p2p_chats: [] }) });
		await expect(feishuListMessages(none.service, { container: { userId: 'ou_1' } })).rejects.toThrow(
			'found no single chat with this user',
		);
		const flat = fixtureService({ getMessage: () => ({ items: [{ message_id: 'om_1' }] }) });
		await expect(feishuListMessages(flat.service, { container: { threadOf: 'om_1' } })).rejects.toThrow(
			'the message is not in a thread',
		);
		const idle = fixtureService({});
		await expect(feishuListMessages(idle.service, { container: { chatId: 'oc_1' }, pageSize: 51 })).rejects.toThrow(
			'Invalid pageSize',
		);
		expect(idle.calls).toEqual([]);
	});

	it('leaves out muted chats as the user, 10 chats a request, and refuses the bot', async () => {
		const items = Array.from({ length: 12 }, (_, index) => ({ chat_id: `oc_${index}` }));
		const { service, calls } = fixtureService({
			listChat: () => ({ items, hasMore: true, pageToken: 'p2' }),
			getChatUserSettings: (input) => ({
				items: (input.chatIds as string[])
					.filter((id) => id !== 'oc_11')
					.map((id) => ({ chat_id: id, is_muted: id === 'oc_3' })),
			}),
		});
		const result = await feishuListChats(service, { excludeMuted: true });
		expect((result.items as unknown[]).length).toBe(11);
		expect(result).toMatchObject({
			hasMore: true,
			filter: { applied: 'exclude_muted', fetched: 12, returned: 11, filtered: 1, unknown: 1 },
		});
		expect(calls.map((call) => [call.tool, call.identity])).toEqual([
			['whoami', 'user'],
			['listChat', 'user'],
			['getChatUserSettings', 'user'],
			['getChatUserSettings', 'user'],
		]);
		await expect(feishuListChats(service, { excludeMuted: true }, { identity: 'tenant' })).rejects.toThrow(
			'needs the user identity',
		);
		await expect(feishuListChats(service, { types: ['p2p'] }, { identity: 'bot' })).rejects.toThrow(
			'Only a user can list single chats',
		);
	});

	it('creates a chat and fetches its share link as one caller, reporting the chat when the link fails', async () => {
		const { service, calls } = fixtureService({
			createChat: () => ({ chat_id: 'oc_new', name: 'Release' }),
			createChatLink: () => ({ share_link: 'https://applink.example/x', is_permanent: false }),
		});
		expect(
			await feishuCreateChat(service, { chat: { chat: { name: 'Release' } }, link: { validityPeriod: 'year' } }),
		).toEqual({
			chat_id: 'oc_new',
			name: 'Release',
			link: { share_link: 'https://applink.example/x', is_permanent: false },
		});
		expect(calls.map((call) => [call.tool, call.principal])).toEqual([
			['whoami', undefined],
			['createChat', 'cli_app:ou_owner'],
			['createChatLink', 'cli_app:ou_owner'],
		]);
		expect(calls[2]!.input).toEqual({ chatId: 'oc_new', validityPeriod: 'year' });
		const broken = fixtureService({
			createChat: () => ({ chat_id: 'oc_new' }),
			createChatLink: () => {
				throw rejected();
			},
		});
		const failure = (await feishuCreateChat(broken.service, { chat: { chat: {} }, link: {} }).catch(
			(error: unknown) => error,
		)) as FeishuFlowError;
		expect(failure.report).toMatchObject({ status: 'partial', detail: { chat_id: 'oc_new' } });
		expect(failure.message).toContain('get its share link with: woctl feishu chat link oc_new');
		const single = fixtureService({ createChat: () => ({ chat_id: 'oc_1' }) });
		expect(await feishuCreateChat(single.service, { chat: { chat: { name: 'x' } } })).toEqual({ chat_id: 'oc_1' });
		expect(single.calls.map((call) => call.tool)).toEqual(['createChat']);
	});

	it('runs every read flow and the chat flow as the user on an in-process provider', async () => {
		const { service, requests } = providerService({
			'POST im/v1/chat_p2p/batch_query': () => ({ p2p_chats: [{ chat_id: 'oc_p2p' }] }),
			'GET im/v1/messages': () => ({ items: [{ message_id: 'om_1' }], has_more: false }),
			'GET im/v1/messages/mget': () => ({ items: [{ message_id: 'om_1' }] }),
			'POST im/v1/messages/search': () => ({ items: [{ meta_data: { message_id: 'om_1' } }], has_more: false }),
			'POST im/v1/messages/reactions/batch_query': () => ({
				success_msg_reaction_counts: [{ message_id: 'om_1', reaction_count: [{ reaction_type: 'OK', count: '1' }] }],
			}),
			'GET im/v1/chats': () => ({ items: [{ chat_id: 'oc_1' }], has_more: false }),
			'POST im/v1/chat_user_setting/batch_query': () => ({ items: [{ chat_id: 'oc_1', is_muted: true }] }),
			'POST im/v1/images': () => ({ image_key: 'img_v3_cover' }),
			'POST im/v1/files': () => ({ file_key: 'file_v3_video' }),
			'POST im/v1/messages': () => ({ message_id: 'om_new' }),
		});
		expect(
			await feishuListMessages(service, { container: { userId: 'ou_peer' }, reactions: true }, USER),
		).toMatchObject({ chatId: 'oc_p2p', items: [{ reactions: { counts: [{ count: '1' }] } }] });
		expect(await feishuMgetMessages(service, { messageIds: ['om_1'], reactions: true }, USER)).toMatchObject({
			items: [{ reactions: {} }],
		});
		expect(
			await feishuSearchMessages(service, { query: '', isAtMe: true, reactions: true, maxPages: 2 }, USER),
		).toMatchObject({ items: [{ meta_data: { message_id: 'om_1' }, reactions: {} }], pages: 1 });
		expect(await feishuListChats(service, { excludeMuted: true }, USER)).toMatchObject({
			items: [],
			filter: { filtered: 1 },
		});
		expect(
			await feishuSendMessage(
				service,
				{
					target: { chatId: 'oc_1' },
					content: { video: { bytes: mp4(1000, 1000), name: 'a.mp4' }, cover: { bytes: new Uint8Array([1]) } },
				},
				USER,
			),
		).toMatchObject({ uploaded: { fileKey: 'file_v3_video', imageKey: 'img_v3_cover' } });
		expect(requests.find((request) => request.route === 'POST im/v1/messages/search')?.body).toEqual({
			query: '',
			filter: { is_at_me: true },
		});
		asUser(requests);
	});

	it('creates a chat with a link as the bot on an in-process provider (the catalog allows the tenant only)', async () => {
		const { service, requests } = providerService({
			'POST im/v1/chats': () => ({ chat_id: 'oc_new' }),
			'POST im/v1/chats/oc_new/link': () => ({ share_link: 'https://applink.example/x' }),
		});
		await expect(feishuCreateChat(service, { chat: { chat: {} }, link: {} }, USER)).rejects.toThrow(
			'identity is not supported',
		);
		expect(requests).toEqual([]);
		expect(
			await feishuCreateChat(service, { chat: { chat: { name: 'x' }, setBotManager: true }, link: {} }),
		).toMatchObject({
			chat_id: 'oc_new',
			link: { share_link: 'https://applink.example/x' },
		});
		expect(requests.map((request) => [request.route, request.query])).toEqual([
			['POST im/v1/chats', { set_bot_manager: 'true' }],
			['POST im/v1/chats/oc_new/link', {}],
		]);
	});
});
