import { describe, expect, it } from 'vitest';
import { ok, local } from '../provider.fixture';

describe('Feishu chat handlers (local service)', () => {
	it('paginates chats and messages through pageToken and maps chatId to the chat container', async () => {
		const { feishu, tokens } = local({
			'GET im/v1/chats': (url) =>
				ok(
					url.searchParams.get('page_token') === 'p2'
						? { items: [{ chat_id: 'oc_2' }], has_more: false }
						: { items: [{ chat_id: 'oc_1' }], has_more: true, page_token: 'p2' },
				),
			'GET im/v1/messages': (url) => {
				expect(Object.fromEntries(url.searchParams)).toEqual({
					container_id_type: 'chat',
					container_id: 'oc_1',
					sort_type: 'ByCreateTimeDesc',
					page_size: '10',
				});
				return ok({ items: [{ message_id: 'om_1', body: { content: '{"text":"x"}' } }], has_more: false });
			},
		});
		const first = await feishu.listChat();
		expect(first).toEqual({
			items: [{ chat_id: 'oc_1' }],
			has_more: true,
			page_token: 'p2',
			hasMore: true,
			pageToken: 'p2',
		});
		await expect(feishu.listChat({ pageToken: first.pageToken })).resolves.toEqual({
			items: [{ chat_id: 'oc_2' }],
			has_more: false,
			hasMore: false,
		});
		await expect(
			feishu.listMessage({ chatId: 'oc_1', sortType: 'ByCreateTimeDesc', pageSize: 10 }),
		).resolves.toMatchObject({ hasMore: false });
		expect(tokens()).toBe(1);
	});
});

describe('Feishu chat management handlers (local service)', () => {
	it('disbands, changes managers and reads the announcement with the contract shapes', async () => {
		const { feishu } = local({
			'DELETE im/v1/chats/oc_1': () => ok({}),
			'POST im/v1/chats/oc_1/managers/add_managers': () => ok({ chat_managers: ['ou_a'], extra: 1 }),
			'POST im/v1/chats/oc_1/managers/delete_managers': () => ok({ chat_managers: [] }),
			'GET docx/v1/chats/oc_1/announcement': () => ok({ revision_id: 3, announcement_type: 'docx', future: true }),
		});
		await expect(feishu.deleteChat({ chatId: 'oc_1' })).resolves.toEqual({});
		await expect(feishu.addChatManagers({ chatId: 'oc_1', ids: ['ou_a'] })).resolves.toEqual({
			chat_managers: ['ou_a'],
			extra: 1,
		});
		await expect(feishu.removeChatManagers({ chatId: 'oc_1', ids: ['ou_a'] })).resolves.toEqual({ chat_managers: [] });
		await expect(feishu.getChatAnnouncement({ chatId: 'oc_1' })).resolves.toEqual({
			revision_id: 3,
			announcement_type: 'docx',
			future: true,
		});
	});

	it('reads the announcement as Feishu returns it: times are Unix-second numbers, with string _v2 twins', async () => {
		// The shape of a real response (2026-11-28), IDs and times replaced.
		const live = {
			announcement_type: 'docx',
			create_time: 1764000000,
			create_time_v2: '1764000000',
			modifier_id: 'ou_00000000000000000000000000000001',
			modifier_id_type: 'open_id',
			owner_id: 'ou_00000000000000000000000000000001',
			owner_id_type: 'open_id',
			revision_id: 1,
			update_time: 1764000001,
			update_time_v2: '1764000001',
		};
		const { feishu } = local({ 'GET docx/v1/chats/oc_1/announcement': () => ok(live) });
		await expect(feishu.getChatAnnouncement({ chatId: 'oc_1' })).resolves.toEqual(live);
	});

	it('refuses more than 20 managers or an empty list before any request', async () => {
		const { feishu, fetch } = local({});
		await expect(feishu.addChatManagers({ chatId: 'oc_1', ids: Array(21).fill('ou_a') })).rejects.toThrow(
			'Invalid Feishu service input',
		);
		await expect(feishu.removeChatManagers({ chatId: 'oc_1', ids: [] })).rejects.toThrow(
			'Invalid Feishu service input',
		);
		expect(fetch).not.toHaveBeenCalled();
	});
});
