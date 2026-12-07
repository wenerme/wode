import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import type { IFeishuService } from '../IFeishuService';
import { FeishuCliDefinition } from './commands';

/** The host invokes prepare inside an async closure; a synchronous throw is a rejection. */
const command = (group: string | undefined, name: string) => {
	const operation = FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;
	return { ...operation, prepare: async (ctx: ServiceCliInputContext) => operation.prepare(ctx) };
};

function context(
	args: string[] = [],
	options: ServiceCliInputContext['options'] = {},
	ports: Partial<ServiceCliInputContext> = {},
) {
	return {
		args,
		options,
		readText: vi.fn(async (value: string) => value),
		...ports,
	} satisfies ServiceCliInputContext;
}

describe('Feishu CLI chat and contact commands', () => {
	it('prepares read commands without confirmation and maps options to contract input', async () => {
		const client = {
			listChat: vi.fn(async () => ({ items: [], hasMore: false })),
			listMessage: vi.fn(async () => ({ items: [], hasMore: false })),
			listChatMember: vi.fn(async () => ({ items: [], hasMore: false })),
			getUser: vi.fn(async () => ({ open_id: 'ou_1' })),
		} as unknown as IFeishuService;
		const signal = new AbortController().signal;
		await (
			await command('chat', 'list').prepare(context([], { sort: 'active', 'page-size': '20', 'page-token': 'p2' }))
		)(client, { signal });
		expect(client.listChat).toHaveBeenCalledWith(
			{ sortType: 'ByActiveTimeDesc', pageSize: 20, pageToken: 'p2' },
			{ signal },
		);
		await (
			await command('message', 'list').prepare(context([], { chat: 'oc_1', sort: 'desc', 'start-time': '1700000000' }))
		)(client, { signal });
		expect(client.listMessage).toHaveBeenCalledWith(
			{ chatId: 'oc_1', sortType: 'ByCreateTimeDesc', startTime: '1700000000' },
			{ signal },
		);
		await (await command('chat', 'members').prepare(context(['oc_1'], { 'member-id-type': 'user_id' })))(client, {
			signal,
		});
		expect(client.listChatMember).toHaveBeenCalledWith({ chatId: 'oc_1', memberIdType: 'user_id' }, { signal });
		await (await command('user', 'get').prepare(context([], { email: 'a@example.test' })))(client, { signal });
		expect(client.getUser).toHaveBeenCalledWith({ email: 'a@example.test' }, { signal });
	});

	it('validates read command arguments before any client exists', async () => {
		await expect(command('message', 'list').prepare(context())).rejects.toThrow(
			'Provide exactly one of --chat, --thread or --user',
		);
		await expect(command('message', 'list').prepare(context([], { chat: 'oc_1', 'page-size': '51' }))).rejects.toThrow(
			'between 1 and 50',
		);
		await expect(command('chat', 'list').prepare(context([], { sort: 'newest' }))).rejects.toThrow(
			'--sort must be one of',
		);
		await expect(command('user', 'get').prepare(context())).rejects.toThrow('Provide a user id or --email');
		await expect(command('user', 'get').prepare(context(['ou_1'], { email: 'a@example.test' }))).rejects.toThrow(
			'Provide a user id or --email',
		);
		await expect(command('chat', 'get').prepare(context())).rejects.toThrow('Chat id is required');
		// Listing returns users only; app_id is accepted only when adding or removing members.
		await expect(command('chat', 'members').prepare(context(['oc_1'], { 'member-id-type': 'app_id' }))).rejects.toThrow(
			'--member-id-type must be one of open_id, union_id, user_id',
		);
	});
});
