import { describe, expect, it } from 'vitest';
import { FEISHU_MAX_IMAGE_BYTES } from './types';
import { fixture, ok, type Route } from './client.fixture';

describe('FeishuOpenApiClient', () => {
	it('paginates with page_token and reports has_more', async () => {
		const pages: Record<string, unknown> = {
			'': { items: [{ chat_id: 'oc_1' }], has_more: true, page_token: 'next-1' },
			'next-1': { items: [{ chat_id: 'oc_2' }], has_more: false, page_token: '' },
		};
		const { client } = fixture({
			'GET im/v1/chats': (url) => ok(pages[url.searchParams.get('page_token') ?? '']),
			'GET im/v1/messages': (url) => {
				expect(url.searchParams.get('container_id_type')).toBe('chat');
				expect(url.searchParams.get('container_id')).toBe('oc_1');
				expect(url.searchParams.get('page_size')).toBe('20');
				return ok({ items: [{ message_id: 'om_1' }], has_more: false });
			},
		});
		const first = await client.im.chat.list({ pageSize: 1 });
		expect(first).toEqual({
			items: [{ chat_id: 'oc_1' }],
			has_more: true,
			page_token: 'next-1',
			hasMore: true,
			pageToken: 'next-1',
		});
		const second = await client.im.chat.list({ pageSize: 1, pageToken: first.pageToken });
		// Raw fields keep their upstream values; an empty token adds no convenience pageToken.
		expect(second).toEqual({ items: [{ chat_id: 'oc_2' }], has_more: false, page_token: '', hasMore: false });
		await expect(client.im.listMessages({ containerId: 'oc_1', pageSize: 20 })).resolves.toEqual({
			items: [{ message_id: 'om_1' }],
			has_more: false,
			hasMore: false,
		});
	});

	it.each([
		null,
		{},
		{ items: [] },
		{ items: [], has_more: 'false' },
		{ items: [null], has_more: false },
		{ items: [], has_more: false, page_token: 3 },
		{ items: [], has_more: true, page_token: '' },
		{ has_more: true, page_token: 'next' },
	])('rejects malformed message page %j before normalization', async (data) => {
		const { client } = fixture({ 'GET im/v1/messages': () => ok(data) });
		await expect(client.im.listMessages({ containerId: 'oc_1' })).rejects.toThrow(
			'message pagination response is invalid',
		);
	});

	it('allows terminal empty message pages and preserves thread and chat-search pagination', async () => {
		const { client } = fixture({
			'GET im/v1/messages': (url) =>
				url.searchParams.get('container_id_type') === 'thread'
					? ok({ items: [], has_more: true, next_page_token: 'thread-next', total: 1 })
					: ok({ items: null, has_more: false, page_token: '' }),
			'POST im/v2/chats/search': () => ok({ items: [], next_page_token: 'search-next' }),
		});
		await expect(client.im.listMessages({ containerId: 'oc_1' })).resolves.toEqual({
			items: [],
			has_more: false,
			page_token: '',
			hasMore: false,
		});
		await expect(client.im.listMessages({ containerId: 'omt_1', containerIdType: 'thread' })).resolves.toEqual({
			items: [],
			has_more: true,
			next_page_token: 'thread-next',
			hasMore: true,
			pageToken: 'thread-next',
			total: 1,
		});
		await expect(client.im.chat.search({ query: 'fixture' })).resolves.toMatchObject({ pageToken: 'search-next' });
	});

	it('sends write requests with the documented paths and bodies', async () => {
		const seen: Array<{ key: string; body: unknown }> = [];
		const record =
			(key: string, data: unknown): Route =>
			(_url, init) => {
				seen.push({ key, body: init.body ? JSON.parse(String(init.body)) : undefined });
				return ok(data);
			};
		const { client } = fixture({
			'POST im/v1/messages/om_1/reply': record('reply', { message_id: 'om_2' }),
			'DELETE im/v1/messages/om_1': record('delete', {}),
			'POST im/v1/messages/om_1/reactions': record('react', { reaction_id: 'r_1' }),
			'DELETE im/v1/messages/om_1/reactions/r_1': record('unreact', { reaction_id: 'r_1' }),
		});
		await client.im.replyMessage({ messageId: 'om_1', msgType: 'text', content: '{"text":"hi"}', replyInThread: true });
		await client.im.deleteMessage({ messageId: 'om_1' });
		await client.im.addMessageReaction({ messageId: 'om_1', emojiType: 'THUMBSUP' });
		await client.im.deleteMessageReaction({ messageId: 'om_1', reactionId: 'r_1' });
		expect(seen).toEqual([
			{ key: 'reply', body: { msg_type: 'text', content: '{"text":"hi"}', reply_in_thread: true } },
			{ key: 'delete', body: undefined },
			{ key: 'react', body: { reaction_type: { emoji_type: 'THUMBSUP' } } },
			{ key: 'unreact', body: undefined },
		]);
	});

	it('uploads images and files as multipart without a manual content type', async () => {
		const forms: FormData[] = [];
		const { client, fetch } = fixture({
			'POST im/v1/images': (_url, init) => {
				forms.push(init.body as FormData);
				return ok({ image_key: 'img_1' });
			},
			'POST im/v1/files': (_url, init) => {
				forms.push(init.body as FormData);
				return ok({ file_key: 'file_1' });
			},
		});
		await expect(client.im.uploadImage({ image: new Uint8Array([1, 2, 3]), filename: 'a.png' })).resolves.toEqual({
			imageKey: 'img_1',
		});
		await expect(
			client.im.uploadFile({ file: new Uint8Array([4, 5]), fileType: 'pdf', fileName: 'a.pdf', duration: 10 }),
		).resolves.toEqual({ fileKey: 'file_1' });
		expect(forms[0].get('image_type')).toBe('message');
		expect(new Uint8Array(await (forms[0].get('image') as Blob).arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
		expect(forms[1].get('file_type')).toBe('pdf');
		expect(forms[1].get('file_name')).toBe('a.pdf');
		expect(forms[1].get('duration')).toBe('10');
		expect(new Headers(fetch.mock.calls[1][1]!.headers).get('content-type')).toBeNull();
	});

	it('rejects empty and oversized uploads before any request', async () => {
		const { client, fetch } = fixture({});
		await expect(client.im.uploadImage({ image: new Uint8Array() })).rejects.toThrow('must not be empty');
		await expect(client.im.uploadImage({ image: new Uint8Array(FEISHU_MAX_IMAGE_BYTES + 1) })).rejects.toThrow(
			'exceeds size limit',
		);
		await expect(
			client.im.uploadFile({ file: new Uint8Array([1]), fileType: 'stream', fileName: ' ' }),
		).rejects.toThrow('file_name');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('downloads message resources with metadata and a byte bound', async () => {
		const { client } = fixture({
			'GET im/v1/messages/om_1/resources/file_1': (url) => {
				expect(url.searchParams.get('type')).toBe('file');
				return new Response(new Uint8Array([9, 8, 7]), {
					headers: {
						'content-type': 'application/pdf',
						'content-disposition': 'attachment; filename="../x/report.pdf"',
					},
				});
			},
			'GET im/v1/messages/om_1/resources/big': () => new Response(new Uint8Array(10)),
			'GET im/v1/messages/om_1/resources/declared': () =>
				new Response(new Uint8Array(4), { headers: { 'content-length': '999999999' } }),
		});
		await expect(client.im.getMessageResource({ messageId: 'om_1', fileKey: 'file_1', type: 'file' })).resolves.toEqual(
			{
				data: new Uint8Array([9, 8, 7]),
				contentType: 'application/pdf',
				filename: 'report.pdf',
			},
		);
		await expect(
			client.im.getMessageResource({ messageId: 'om_1', fileKey: 'big', type: 'file', maxBytes: 4 }),
		).rejects.toThrow('size limit');
		await expect(
			client.im.getMessageResource({ messageId: 'om_1', fileKey: 'declared', type: 'file' }),
		).rejects.toThrow('size limit');
	});

	it('turns JSON error bodies on resource downloads into API errors', async () => {
		const { client } = fixture({
			'GET im/v1/messages/om_1/resources/file_1': () =>
				Response.json({ code: 234003, msg: 'File not in msg.' }, { status: 400 }),
		});
		await expect(
			client.im.getMessageResource({ messageId: 'om_1', fileKey: 'file_1', type: 'image' }),
		).rejects.toMatchObject({ name: 'FeishuOpenApiError', status: 400, code: 234003 });
	});

	it('returns a successful application/json resource as bytes unless it is a Feishu error envelope', async () => {
		const payload = JSON.stringify({ hello: 'world', code: 0 });
		const { client } = fixture({
			'GET im/v1/messages/om_1/resources/file_json': () =>
				new Response(payload, { headers: { 'content-type': 'application/json' } }),
			'GET im/v1/messages/om_1/resources/file_err': () => Response.json({ code: 234003, msg: 'File not in msg.' }),
		});
		const resource = await client.im.getMessageResource({ messageId: 'om_1', fileKey: 'file_json', type: 'file' });
		expect(new TextDecoder().decode(resource.data)).toBe(payload);
		expect(resource.contentType).toBe('application/json');
		await expect(
			client.im.getMessageResource({ messageId: 'om_1', fileKey: 'file_err', type: 'file' }),
		).rejects.toMatchObject({ code: 234003 });
	});

	it('sends a text message and returns the full envelope', async () => {
		const { client, fetch } = fixture({
			'POST im/v1/messages': () => Response.json({ code: 0, msg: 'success', data: { message_id: 'om_1' } }),
		});
		await expect(
			client.im.sendMessage({ receiveId: 'oc_1', receiveIdType: 'chat_id', msgType: 'text', content: '{"text":"hi"}' }),
		).resolves.toEqual({ code: 0, msg: 'success', data: { message_id: 'om_1' } });
		const [url, init] = fetch.mock.calls[1]!;
		expect(new URL(String(url)).searchParams.get('receive_id_type')).toBe('chat_id');
		expect(JSON.parse(String(init?.body))).toEqual({ receive_id: 'oc_1', msg_type: 'text', content: '{"text":"hi"}' });
	});

	it('checks the receiver by its kind, not as a path segment', async () => {
		const { client, fetch } = fixture({ 'POST im/v1/messages': () => ok({ message_id: 'om_1' }) });
		const send = (receiveIdType: 'email' | 'chat_id' | 'open_id' | 'user_id', receiveId: string) =>
			client.im.sendMessage({ receiveId, receiveIdType, msgType: 'text', content: '{"text":"hi"}' });
		// Percent signs, dots and plus signs are ordinary in mailbox names.
		for (const email of ['team%ops@example.test', 'first.last+tag@example.test']) await send('email', email);
		await send('user_id', 'a1.b2');
		const sent = fetch.mock.calls.filter(([url]) => String(url).includes('/im/v1/messages'));
		expect(sent.map(([, init]) => JSON.parse(String(init?.body)).receive_id)).toEqual([
			'team%ops@example.test',
			'first.last+tag@example.test',
			'a1.b2',
		]);
		for (const [type, value] of [
			['email', 'no-at.example.test'],
			['email', 'a b@example.test'],
			['chat_id', 'ou_1'],
			['open_id', 'oc_1'],
			['user_id', 'a b'],
		] as const) {
			await expect(send(type, value)).rejects.toThrow(`receive_id is not a valid ${type}`);
		}
		expect(fetch.mock.calls.filter(([url]) => String(url).includes('/im/v1/messages'))).toHaveLength(3);
	});

	it('treats a search without hits as an empty page and keeps its raw fields', async () => {
		const { client } = fixture({ 'POST im/v1/messages/search': () => ok({ has_more: false }) });
		await expect(client.im.searchMessages({ query: 'none' })).resolves.toEqual({
			has_more: false,
			items: [],
			hasMore: false,
		});
	});
});
