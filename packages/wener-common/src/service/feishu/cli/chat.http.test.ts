import { describe, expect, it, vi } from 'vitest';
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
	highRisk,
	yes,
} from './http.fixture';

describe('Feishu chat commands over HTTP', () => {
	it.each(casesOf('chat'))('%s %s sends the documented request with the selected bearer', expectDocumentedRequest);

	it('chat create refuses --as user without any request', async () => {
		await expectRejectedBeforeInput(
			'chat',
			'create',
			[],
			{ ...yes, data: '@chat.json' },
			'identity is not supported',
			'user',
		);
		// The provider refuses the same request from a tool client that skipped the CLI gate.
		const { runtime, fetch, store } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: false, identity: 'user' });
		await expect(client.createChat({ chat: { name: 'x' } })).rejects.toThrow('identity is not supported');
		expect(fetch).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
		await runtime.close();
	});

	it.each([
		['update', ['oc_1'], { ...yes, data: '@private.json' }, '--confirm-high-risk'],
		['remove-members', ['oc_1'], { member: 'ou_a' }, '--yes'],
		['delete', ['oc_1'], yes, '--confirm-high-risk'],
		['remove-managers', ['oc_1'], { ...yes, manager: 'ou_a' }, '--confirm-high-risk'],
		['add-managers', ['oc_1'], { manager: 'ou_a' }, '--yes'],
	] as const)('chat %s rejects before reading input (%s)', async (name, args, options, message) => {
		await expectRejectedBeforeInput('chat', name, args, options, message);
	});

	it('declares chat management as writes', () => {
		const mutating = casesOf('chat')
			.filter(([group, name]) => command(group, name).mutating)
			.map(([, name]) => name);
		expect(mutating).toEqual([
			'create',
			'update',
			'add-members',
			'remove-members',
			'delete',
			'add-managers',
			'remove-managers',
		]);
	});

	it('rejects chat settings outside the catalog body schema before dispatch', async () => {
		const { runtime, fetch } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: false });
		const ctx = context(
			['oc_1'],
			{ ...highRisk, data: '-' },
			{ readText: vi.fn(async () => '{"group_message_type":"typo"}') },
		);
		await expect(Promise.resolve().then(() => command('chat', 'update').prepare(ctx))).rejects.toThrow(
			'group_message_type',
		);
		await expect(client.createChat({ chat: { group_message_type: 'typo' } } as never)).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
		await runtime.close();
	});

	it('keeps the raw pagination fields of chat list and adds hasMore and pageToken', async () => {
		await expectRawPagination('chat', 'list', []);
	});

	it('validates chat arguments before any request', async () => {
		await expectInvalidArguments('chat', 'create', [], { ...yes, name: 'a', data: '@chat.json' }, 'use --data alone');
		await expectInvalidArguments(
			'chat',
			'add-members',
			['oc_1'],
			{ ...yes, member: 'a', 'member-id-type': 'email' },
			'--member-id-type must be one of',
		);
	});

	it('previews chat disband and manager changes from route templates on a read-only service', async () => {
		const { runtime, fetch, store } = harness(true);
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
		const preview = async (name: string, args: string[], options: Record<string, unknown>) =>
			(await command('chat', name).prepare(context(args, { ...options, 'dry-run': true }, { readOnly: true })))(
				client,
				{},
			);
		await expect(preview('delete', ['oc_private'], {})).resolves.toEqual({
			dryRun: true,
			requests: [{ method: 'DELETE', path: '/open-apis/im/v1/chats/{chat_id}', query: {} }],
		});
		await expect(
			preview('remove-managers', ['oc_private'], { manager: 'ou_private', 'member-id-type': 'app_id' }),
		).resolves.toEqual({
			dryRun: true,
			requests: [
				{
					method: 'POST',
					path: '/open-apis/im/v1/chats/{chat_id}/managers/delete_managers',
					query: { member_id_type: '<redacted>' },
					body: { manager_ids: '<redacted>' },
				},
			],
		});
		expect(fetch).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
		await runtime.close();
	});

	it('keeps the announcement a read and checks its arguments before any request', async () => {
		expect(command('chat', 'get-announcement').mutating).toBeFalsy();
		await expectInvalidArguments('chat', 'get-announcement', [], {}, 'Chat id is required');
		// Adding takes 20 users and removing 50; either takes 5 bots.
		for (const [name, ids, type, ok] of [
			['add-managers', 21, undefined, false],
			['add-managers', 20, undefined, true],
			['remove-managers', 50, undefined, true],
			['remove-managers', 51, undefined, false],
			['add-managers', 6, 'app_id', false],
			['remove-managers', 5, 'app_id', true],
		] as const) {
			const options = {
				...highRisk,
				manager: Array.from({ length: ids }, (_, i) => `id_${i}`),
				'member-id-type': type,
			};
			const prepared = Promise.resolve().then(() => command('chat', name).prepare(context(['oc_1'], options)));
			if (ok) await expect(prepared).resolves.toBeTypeOf('function');
			else await expect(prepared).rejects.toThrow('Invalid');
		}
	});
});
