import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

describe('FeishuOpenApiClient', () => {
	it('keeps chat id on detail, member total and message items', async () => {
		const { client } = fixture({
			'GET im/v1/chats/oc_1': () => ok({ name: 'Fixture chat', future: { x: 1 } }),
			'GET im/v1/chats/oc_1/members': () => ok({ items: [{ member_id: 'ou_1' }], has_more: false, member_total: 1 }),
			'GET im/v1/messages/om_1': () => ok({ items: [{ message_id: 'om_1' }, { message_id: 'om_2' }] }),
		});
		await expect(client.im.chat.get({ chatId: 'oc_1' })).resolves.toEqual({
			chat_id: 'oc_1',
			name: 'Fixture chat',
			future: { x: 1 },
		});
		await expect(client.im.chat.listMembers({ chatId: 'oc_1' })).resolves.toEqual({
			items: [{ member_id: 'ou_1' }],
			has_more: false,
			member_total: 1,
			hasMore: false,
			memberTotal: 1,
		});
		await expect(client.im.getMessage({ messageId: 'om_1' })).resolves.toHaveLength(2);
	});
});

describe('FeishuImChatApi management', () => {
	it('disbands, changes managers and reads the announcement with the documented requests', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname,
				Object.fromEntries(url.searchParams),
				init.body ? JSON.parse(String(init.body)) : undefined,
			]);
			return ok(data);
		};
		const { client } = fixture({
			'DELETE im/v1/chats/oc_1': record({}),
			'POST im/v1/chats/oc_1/managers/add_managers': record({ chat_managers: ['ou_a'] }),
			'POST im/v1/chats/oc_1/managers/delete_managers': record({ chat_managers: [] }),
			'GET docx/v1/chats/oc_1/announcement': record({ revision_id: 3, announcement_type: 'docx' }),
		});
		await expect(client.im.chat.delete({ chatId: 'oc_1' })).resolves.toEqual({});
		await expect(client.im.chat.addManagers({ chatId: 'oc_1', ids: ['ou_a'] })).resolves.toEqual({
			chat_managers: ['ou_a'],
		});
		await client.im.chat.removeManagers({ chatId: 'oc_1', ids: ['cli_a'], memberIdType: 'app_id' });
		await expect(client.im.chat.getAnnouncement({ chatId: 'oc_1' })).resolves.toEqual({
			revision_id: 3,
			announcement_type: 'docx',
		});
		expect(seen).toEqual([
			['DELETE', '/open-apis/im/v1/chats/oc_1', {}, undefined],
			['POST', '/open-apis/im/v1/chats/oc_1/managers/add_managers', {}, { manager_ids: ['ou_a'] }],
			[
				'POST',
				'/open-apis/im/v1/chats/oc_1/managers/delete_managers',
				{ member_id_type: 'app_id' },
				{ manager_ids: ['cli_a'] },
			],
			['GET', '/open-apis/docx/v1/chats/oc_1/announcement', {}, undefined],
		]);
	});

	it('refuses an unsafe chat ID before any request', async () => {
		const { client, fetch } = fixture({});
		await expect(client.im.chat.delete({ chatId: '../oc_1' })).rejects.toThrow();
		await expect(client.im.chat.addManagers({ chatId: 'oc%2F1', ids: ['ou_a'] })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('FeishuImChatApi upgraded announcement blocks', () => {
	it('lists, creates and deletes blocks with the documented routes and requires the new revision', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname,
				Object.fromEntries(url.searchParams),
				init.body ? JSON.parse(String(init.body)) : undefined,
			]);
			return ok(data);
		};
		const { client } = fixture({
			'GET docx/v1/chats/oc_1/announcement/blocks': record({
				items: [{ block_id: 'p', block_type: 1 }],
				has_more: false,
			}),
			'POST docx/v1/chats/oc_1/announcement/blocks/p/children': record({
				revision_id: 5,
				children: [{ block_id: 'n1' }],
			}),
			'DELETE docx/v1/chats/oc_1/announcement/blocks/p/children/batch_delete': record({ revision_id: 6 }),
		});
		await expect(
			client.im.chat.listAnnouncementBlocks({ chatId: 'oc_1', pageSize: 500, revisionId: 4 }),
		).resolves.toMatchObject({
			items: [{ block_id: 'p' }],
			hasMore: false,
		});
		await client.im.chat.createAnnouncementBlocks({
			chatId: 'oc_1',
			blockId: 'p',
			children: [{ block_type: 2 }],
			index: 2,
			revisionId: 4,
			clientToken: 't',
		});
		await client.im.chat.deleteAnnouncementBlocks({
			chatId: 'oc_1',
			blockId: 'p',
			startIndex: 0,
			endIndex: 2,
			revisionId: 5,
		});
		expect(seen).toEqual([
			['GET', '/open-apis/docx/v1/chats/oc_1/announcement/blocks', { page_size: '500', revision_id: '4' }, undefined],
			[
				'POST',
				'/open-apis/docx/v1/chats/oc_1/announcement/blocks/p/children',
				{ revision_id: '4', client_token: 't' },
				{ children: [{ block_type: 2 }], index: 2 },
			],
			[
				'DELETE',
				'/open-apis/docx/v1/chats/oc_1/announcement/blocks/p/children/batch_delete',
				{ revision_id: '5' },
				{ start_index: 0, end_index: 2 },
			],
		]);
		const { client: broken } = fixture({
			'POST docx/v1/chats/oc_1/announcement/blocks/p/children': () => ok({ children: [] }),
		});
		await expect(
			broken.im.chat.createAnnouncementBlocks({ chatId: 'oc_1', blockId: 'p', children: [{ block_type: 2 }] }),
		).rejects.toThrow('response is invalid');
	});
});

describe('FeishuImApi P0-1 additions', () => {
	it('sends the documented requests for single chats, links, bots, settings, moderation, nicknames and join requests', async () => {
		const seen: unknown[] = [];
		const record = (data: unknown) => (url: URL, init: RequestInit) => {
			seen.push([
				init.method,
				url.pathname.replace('/open-apis/', ''),
				Object.fromEntries(url.searchParams),
				init.body ? JSON.parse(String(init.body)) : undefined,
			]);
			return ok(data);
		};
		const { client } = fixture({
			'POST im/v1/chat_p2p/batch_query': record({ p2p_chats: [{ chat_id: 'oc_p' }] }),
			'POST im/v1/chats/oc_1/link': record({ share_link: 'https://x' }),
			'GET im/v1/chats/oc_1/members/bots': record({}),
			'POST im/v1/chat_user_setting/batch_query': record({ items: [] }),
			'POST im/v1/chat_user_setting/batch_update': record({ invalid_ids: [] }),
			'GET im/v1/chats/oc_1/moderation': record({ items: [], has_more: false, page_token: '' }),
			'PUT im/v1/chats/oc_1/moderation': record({}),
			'GET im/v1/chats/oc_1/nickname': record({ nickname: 'n' }),
			'PUT im/v1/chats/oc_1/nickname': record({}),
			'DELETE im/v1/chats/oc_1/nickname': record({}),
			'GET im/v1/chats/oc_1/membership_applications': record({ items: [], has_more: false }),
			'POST im/v1/chats/oc_1/membership_applications/handle': record({ results: [] }),
			'GET im/v1/chats': record({ items: [], has_more: false }),
			'POST im/v1/chats': record({ chat_id: 'oc_2' }),
			'POST im/v1/messages/reactions/batch_query': record({ success_msg_reaction_counts: [] }),
			'POST im/v1/messages/read_status': record({ items: [] }),
			'PATCH im/v1/messages/om_1': record({}),
			'POST im/v1/messages/search': record({ items: [], has_more: false }),
		});
		await client.im.chat.p2pChats({ chatterIds: ['ou_a'] });
		await client.im.chat.createLink({ chatId: 'oc_1', validityPeriod: 'year' });
		await expect(client.im.chat.listBots({ chatId: 'oc_1' })).resolves.toEqual({ items: [] });
		await client.im.chat.getUserSettings({ chatIds: ['oc_1'] });
		await client.im.chat.updateUserSettings({ settings: [{ chatId: 'oc_1', isMuted: true }] });
		await expect(client.im.chat.getModeration({ chatId: 'oc_1' })).resolves.toMatchObject({ hasMore: false });
		await client.im.chat.updateModeration({ chatId: 'oc_1', moderationSetting: 'only_owner' });
		await client.im.chat.getNickname({ chatId: 'oc_1' });
		await client.im.chat.setNickname({ chatId: 'oc_1', nickname: 'Ops' });
		await client.im.chat.clearNickname({ chatId: 'oc_1' });
		await client.im.chat.listJoinRequests({ chatId: 'oc_1', pageSize: 10 });
		await client.im.chat.handleJoinRequests({ chatId: 'oc_1', items: [{ memberId: 'ou_a', action: 'reject' }] });
		await client.im.chat.list({ types: ['p2p', 'group'] });
		await client.im.chat.create({ chat: { name: 'x' }, setBotManager: true });
		await client.im.batchQueryReactions({ messageIds: ['om_1'] });
		await client.im.getReadStatus({ messageIds: ['om_1'] });
		await client.im.patchMessage({ messageId: 'om_1', content: '{}' });
		await client.im.searchMessages({ query: '', isAtMe: true, fromTypes: ['bot'], chatType: 'p2p' });
		expect(seen).toEqual([
			['POST', 'im/v1/chat_p2p/batch_query', { chatter_id_type: 'open_id' }, { chatter_ids: ['ou_a'] }],
			['POST', 'im/v1/chats/oc_1/link', {}, { validity_period: 'year' }],
			['GET', 'im/v1/chats/oc_1/members/bots', {}, undefined],
			['POST', 'im/v1/chat_user_setting/batch_query', {}, { chat_ids: ['oc_1'] }],
			['POST', 'im/v1/chat_user_setting/batch_update', {}, { chat_settings: [{ chat_id: 'oc_1', is_muted: true }] }],
			['GET', 'im/v1/chats/oc_1/moderation', {}, undefined],
			['PUT', 'im/v1/chats/oc_1/moderation', {}, { moderation_setting: 'only_owner' }],
			['GET', 'im/v1/chats/oc_1/nickname', {}, undefined],
			['PUT', 'im/v1/chats/oc_1/nickname', {}, { nickname: 'Ops' }],
			['DELETE', 'im/v1/chats/oc_1/nickname', {}, undefined],
			['GET', 'im/v1/chats/oc_1/membership_applications', { page_size: '10' }, undefined],
			[
				'POST',
				'im/v1/chats/oc_1/membership_applications/handle',
				{},
				{ items: [{ member_id: 'ou_a', action: 'reject' }] },
			],
			['GET', 'im/v1/chats', { types: 'p2p,group' }, undefined],
			['POST', 'im/v1/chats', { set_bot_manager: 'true' }, { name: 'x' }],
			['POST', 'im/v1/messages/reactions/batch_query', {}, { queries: [{ message_id: 'om_1' }] }],
			['POST', 'im/v1/messages/read_status', {}, { message_ids: ['om_1'] }],
			['PATCH', 'im/v1/messages/om_1', {}, { content: '{}' }],
			[
				'POST',
				'im/v1/messages/search',
				{ page_size: '20' },
				{ query: '', filter: { from_types: ['bot'], chat_type: 'p2p', is_at_me: true } },
			],
		]);
	});

	it('bounds the batch requests before sending', async () => {
		const { client, fetch } = fixture({});
		const ids = (n: number, prefix: string) => Array.from({ length: n }, (_, index) => `${prefix}_${index}`);
		await expect(client.im.batchQueryReactions({ messageIds: ids(21, 'om') })).rejects.toThrow('1..20');
		await expect(client.im.getReadStatus({ messageIds: ids(51, 'om') })).rejects.toThrow('1..50');
		await expect(client.im.chat.getUserSettings({ chatIds: ids(11, 'oc') })).rejects.toThrow('1..10');
		await expect(client.im.chat.updateUserSettings({ settings: [] })).rejects.toThrow('1..10');
		expect(fetch).not.toHaveBeenCalled();
	});
});
