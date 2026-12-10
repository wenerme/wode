import { describe, expect, it } from 'vitest';
import { createFeishuServiceToolClient } from './client';
import {
	casesOf,
	command,
	context,
	expectDocumentedRequest,
	expectInvalidArguments,
	expectRawPagination,
	expectRejectedBeforeInput,
	harness,
	yes,
} from './http.fixture';

describe('Feishu message commands over HTTP', () => {
	it.each(casesOf('message'))('%s %s sends the documented request with the selected bearer', expectDocumentedRequest);

	it('message urgent refuses --as user without any request', async () => {
		await expectRejectedBeforeInput(
			'message',
			'urgent',
			['om_1'],
			{ ...yes, user: 'ou_a' },
			'identity is not supported',
			'user',
		);
		// The provider refuses the same request from a tool client that skipped the CLI gate.
		const { runtime, fetch, store } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: false, identity: 'user' });
		await expect(client.sendUrgentApp({ messageId: 'om_1', userIds: ['ou_a'] })).rejects.toThrow(
			'identity is not supported',
		);
		expect(fetch).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
		await runtime.close();
	});

	it('message unpin requires --confirm-high-risk before reading input', async () => {
		await expectRejectedBeforeInput('message', 'unpin', ['om_1'], yes, '--confirm-high-risk');
	});

	it('declares pin, unpin and urgent as writes and refuses them on a read-only service', async () => {
		const mutating = casesOf('message')
			.filter(([group, name]) => command(group, name).mutating)
			.map(([, name]) => name);
		expect(mutating).toEqual(['pin', 'unpin', 'urgent']);
		await expect(
			Promise.resolve().then(() => command('message', 'pin').prepare(context(['om_1'], yes, { readOnly: true }))),
		).rejects.toThrow('read-only');
	});

	it('keeps the raw pagination fields of message pins and adds hasMore and pageToken', async () => {
		await expectRawPagination('message', 'pins', ['oc_1']);
	});

	it('validates message arguments before any request', async () => {
		await expectInvalidArguments('message', 'urgent', ['om_1'], yes, 'Provide at least one non-empty --user');
	});
});
