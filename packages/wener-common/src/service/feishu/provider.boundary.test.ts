import { describe, expect, it, vi } from 'vitest';
import { TOKEN, ok, local, remote } from './provider.fixture';

describe('Feishu provider boundaries (local service)', () => {
	it('allows reads on a read-only service and rejects every write before HTTP', async () => {
		const { feishu, fetch } = local({ 'GET im/v1/chats/oc_1': () => ok({ name: 'n' }) }, true);
		await expect(feishu.getChat({ chatId: 'oc_1' })).resolves.toEqual({ chat_id: 'oc_1', name: 'n' });
		const calls = fetch.mock.calls.length;
		for (const run of [
			() => feishu.replyMessage({ messageId: 'om_1', msgType: 'text', content: '{"text":"hi"}' }),
			() => feishu.deleteMessage({ messageId: 'om_1' }),
			() => feishu.addMessageReaction({ messageId: 'om_1', emojiType: 'OK' }),
			() => feishu.deleteMessageReaction({ messageId: 'om_1', reactionId: 'r' }),
			() => feishu.uploadImage({ image: new Uint8Array([1]) }),
			() => feishu.uploadFile({ file: new Uint8Array([1]), fileType: 'stream', fileName: 'a' }),
		])
			await expect(run()).rejects.toMatchObject({ code: 'READ_ONLY' });
		expect(fetch.mock.calls.length).toBe(calls);
	});

	it('bounds token exchange and API with one deadline and physically aborts the token fetch', async () => {
		vi.useFakeTimers();
		let tokenSignal: AbortSignal | undefined;
		const { feishu, fetch } = local({
			token: (_url, init) =>
				new Promise<Response>((_resolve, reject) => {
					tokenSignal = init.signal!;
					tokenSignal.addEventListener('abort', () => reject(tokenSignal!.reason), { once: true });
				}),
		});
		const pending = feishu.listChat({}, { context: { timeoutMs: 20 } });
		const rejected = expect(pending).rejects.toMatchObject({
			code: 'OPERATION_FAILED',
			message: 'Feishu request timed out',
		});
		await vi.advanceTimersByTimeAsync(20);
		await rejected;
		expect(tokenSignal?.aborted).toBe(true);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(vi.getTimerCount()).toBe(0);
		await feishu.close();
	});

	it('surfaces scrubbed API errors and requires app credentials and an open service', async () => {
		const { feishu } = local({
			'GET im/v1/chats/oc_1': () => Response.json({ code: 232011, msg: `no permission ${TOKEN}` }, { status: 400 }),
		});
		const error = await feishu.getChat({ chatId: 'oc_1' }).catch((e: unknown) => e as Error);
		expect(error).toMatchObject({ name: 'FeishuServiceError', code: 'OPERATION_FAILED' });
		expect(error.message).toContain('code=232011');
		expect(error.message).not.toContain(TOKEN);
		await feishu.close();
		await expect(feishu.listChat()).rejects.toMatchObject({ code: 'CLOSED' });

		const webhookOnly = local({}, false, { webhookUrl: '${env.URL}' });
		await expect(webhookOnly.feishu.listChat()).rejects.toMatchObject({ code: 'MISSING_APP_CREDENTIAL' });
		// Input validation precedes credential resolution, so invalid input is reported as such.
		await expect(webhookOnly.feishu.getChat({ chatId: '' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		expect(webhookOnly.fetch).not.toHaveBeenCalled();
	});

	it('rejects invalid input before any request', async () => {
		const { feishu, fetch } = local({});
		await expect(feishu.getUser({} as never)).rejects.toMatchObject({ message: 'Invalid Feishu service input' });
		// The failing contract field is named; its value is not echoed.
		await expect(feishu.listMessage({ chatId: 'oc', pageSize: 51 })).rejects.toMatchObject({
			message: 'Invalid Feishu service input: check pageSize',
		});
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('Feishu provider boundaries (runtime wire)', () => {
	it('serves reads on a read-only configured service and blocks writes', async () => {
		const { call, fetch, runtime } = remote({ 'GET im/v1/chats': () => ok({ items: [], has_more: false }) });
		await expect(call('listChat', undefined)).resolves.toEqual({ items: [], has_more: false, hasMore: false });
		await expect(call('deleteMessage', { messageId: 'om_1' })).rejects.toThrow('read-only');
		expect(fetch.mock.calls.some(([url]) => String(url).includes('im/v1/messages'))).toBe(false);
		await runtime.close();
	});
});
