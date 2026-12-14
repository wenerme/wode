import { describe, expect, it } from 'vitest';
import { fixture, ok } from './client.fixture';

describe('FeishuOpenApiClient', () => {
	it('rejects empty path identifiers before any request', async () => {
		const { client, fetch } = fixture({});
		await expect(client.im.chat.get({ chatId: ' ' })).rejects.toThrow('chat_id is required');
		await expect(client.im.listMessages({ containerId: '' })).rejects.toThrow('container_id is required');
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each([
		'.',
		'..',
		'a/b',
		'a\\b',
		'a%2Fb',
		'a%2fb',
		'a%5Cb',
		'%2E%2E',
		'%2e',
		'.%2e',
		'om%00x',
		'a%252Fb',
		'%25252e%25252e',
		'%E0%A4%A',
		'om%',
	])('refuses path ID %j, including percent-encoded forms, on every typed write with a path segment', async (bad) => {
		const { client, fetch } = fixture({});
		const writes = [
			() => client.im.forwardMessage({ messageId: bad, chatId: 'oc_1' }),
			() => client.im.replyMessage({ messageId: bad, msgType: 'text', content: '{}' }),
			() => client.im.editMessage({ messageId: bad, msgType: 'text', content: '{}' }),
			() => client.im.deleteMessage({ messageId: bad }),
			() => client.im.addMessageReaction({ messageId: bad, emojiType: 'OK' }),
			() => client.im.deleteMessageReaction({ messageId: 'om_1', reactionId: bad }),
			() => client.im.unpinMessage({ messageId: bad }),
			() => client.im.sendUrgentApp({ messageId: bad, userIds: ['ou_1'], userIdType: 'open_id' }),
			() => client.im.chat.update({ chatId: bad, chat: { name: 'x' } }),
			() => client.im.chat.addMembers({ chatId: bad, ids: ['ou_1'] }),
			() => client.im.chat.removeMembers({ chatId: bad, ids: ['ou_1'] }),
		];
		for (const write of writes) await expect(write()).rejects.toThrow('is invalid');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('keeps literal IDs that only look unusual', async () => {
		const { client } = fixture({ 'DELETE im/v1/pins/om_a.b-c_%2B': () => ok({}) });
		await expect(client.im.unpinMessage({ messageId: 'om_a.b-c_+' })).resolves.toEqual({});
	});
});
