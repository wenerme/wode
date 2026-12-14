import { describe, expect, it } from 'vitest';
import { decodeFeishuResource, encodeFeishuUploadImage } from '../transport';
import { ok, local, remote } from '../provider.fixture';

describe('Feishu message handlers (local service)', () => {
	it('edits bot text as JSON and does not replay a rejected edit', async () => {
		let count = 0;
		const data = { future: { token: 'business' } };
		const { feishu, fetch } = local({
			'PUT im/v1/messages/om_test': (url, init) => {
				expect(url.search).toBe('');
				expect(JSON.parse(String(init.body))).toEqual({
					msg_type: 'text',
					content: JSON.stringify({ text: 'quoted "text"\n' }),
				});
				return ++count === 1 ? ok(data) : Response.json({ code: 99991663 });
			},
		});
		const input = {
			messageId: 'om_test',
			msgType: 'text' as const,
			content: JSON.stringify({ text: 'quoted "text"\n' }),
		};
		await expect(feishu.editMessage(input, { context: { identity: 'me' } })).rejects.toThrow(
			'identity is not supported',
		);
		expect(fetch).not.toHaveBeenCalled();
		expect(await feishu.editMessage(input)).toEqual(data);
		await expect(feishu.editMessage(input)).rejects.toThrow('99991663');
		expect(count).toBe(2);
		const ro = local({}, true);
		await expect(ro.feishu.editMessage(input)).rejects.toThrow(/read.only/i);
		await expect(
			ro.feishu.uploadDriveFile({ folderToken: 'fld', fileName: 'x', file: new Uint8Array([1]) }),
		).rejects.toThrow(/read.only/i);
		expect(ro.fetch).not.toHaveBeenCalled();
	});

	it('sends reply content exactly as given for each message type', async () => {
		const bodies: unknown[] = [];
		const { feishu } = local({
			'POST im/v1/messages/om_1/reply': (_url, init) => {
				bodies.push(JSON.parse(String(init.body)));
				return ok({ message_id: 'om_2' });
			},
		});
		await expect(
			feishu.replyMessage({
				messageId: 'om_1',
				msgType: 'text',
				content: JSON.stringify({ text: 'hi "there"' }),
				replyInThread: true,
			}),
		).resolves.toEqual({
			message_id: 'om_2',
		});
		await feishu.replyMessage({ messageId: 'om_1', msgType: 'post', content: '{"zh_cn":{}}' });
		expect(bodies).toEqual([
			{ msg_type: 'text', content: JSON.stringify({ text: 'hi "there"' }), reply_in_thread: true },
			{ msg_type: 'post', content: '{"zh_cn":{}}' },
		]);
	});

	it('returns a deletion marker for message recall', async () => {
		const { feishu } = local({ 'DELETE im/v1/messages/om_1': () => ok({}) });
		await expect(feishu.deleteMessage({ messageId: 'om_1' })).resolves.toEqual({ messageId: 'om_1', deleted: true });
	});
});

describe('Feishu message handlers (runtime wire)', () => {
	it('decodes a Base64 upload into multipart bytes', async () => {
		let uploaded: Uint8Array | undefined;
		const { call, runtime } = remote(
			{
				'POST im/v1/images': async (_url, init) => {
					uploaded = new Uint8Array(await ((init.body as FormData).get('image') as Blob).arrayBuffer());
					return ok({ image_key: 'img_1' });
				},
			},
			false,
		);
		const bytes = new Uint8Array([0, 255, 7, 8]);
		await expect(call('uploadImage', encodeFeishuUploadImage({ image: bytes }))).resolves.toEqual({
			imageKey: 'img_1',
		});
		expect(uploaded).toEqual(bytes);
		await expect(call('uploadImage', { imageBase64: 'AQID', byteLength: 9 })).rejects.toThrow();
		await runtime.close();
	});

	it('encodes a bounded download as Base64 that round-trips', async () => {
		const bytes = Uint8Array.from({ length: 1000 }, (_, i) => i % 256);
		const { call, runtime } = remote({
			'GET im/v1/messages/om_1/resources/file_1': () =>
				new Response(bytes, {
					headers: { 'content-type': 'image/png', 'content-disposition': 'attachment; filename="a.png"' },
				}),
		});
		const wire = await call('downloadMessageResource', { messageId: 'om_1', fileKey: 'file_1', type: 'image' });
		expect(wire).toMatchObject({ byteLength: 1000, contentType: 'image/png', filename: 'a.png' });
		expect(decodeFeishuResource(wire).data).toEqual(bytes);
		await expect(
			call('downloadMessageResource', { messageId: 'om_1', fileKey: 'file_1', type: 'image', maxBytes: 10 }),
		).rejects.toThrow();
		await runtime.close();
	});
});
