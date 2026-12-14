import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import type { IFeishuService } from '../IFeishuService';
import { FeishuCliDefinition } from './commands';

const operation = (name: string) => FeishuCliDefinition.commands.find((entry) => entry.name === name)!;
const context = (args: string[] = [], options: ServiceCliInputContext['options'] = {}) => ({
	args,
	options,
	readText: vi.fn(async (value: string) => value),
});

describe('Feishu send and webhook commands', () => {
	it('requires exactly one target and one content for send, before reading input', async () => {
		const send = operation('send');
		const rejects = async (options: ServiceCliInputContext['options'], message: string) => {
			const ctx = context([], { yes: true, ...options });
			await expect(Promise.resolve().then(() => send.prepare(ctx))).rejects.toThrow(message);
			expect(ctx.readText).not.toHaveBeenCalled();
		};
		await rejects({ text: '@hi.txt' }, 'Provide exactly one of --chat, --user or --email');
		await rejects({ chat: 'oc_1', user: 'ou_1', text: '@hi.txt' }, 'Provide exactly one of --chat, --user or --email');
		await rejects(
			{ chat: 'oc_1' },
			'Provide exactly one of --text, --markdown, --content, --image, --file, --video or --audio',
		);
		await rejects({ chat: 'oc_1', text: '@a', markdown: '@b' }, 'Provide exactly one of --text');
		await rejects({ chat: 'oc_1', content: '@c.json' }, '--content requires --msg-type');
		await rejects({ chat: 'oc_1', text: '@a', 'msg-type': 'post' }, '--msg-type applies only to --content');
		await rejects({ chat: 'oc_1', email: 'a@example.test', text: '@a' }, 'exactly one of --chat');
		await rejects(
			{ email: 'a@example.test', 'user-id-type': 'union_id', text: '@a' },
			'--user-id-type applies only to --user',
		);
		await rejects({ chat: 'oc_1', text: '@a', 'file-type': 'pdf' }, '--file-type applies only to --file');
		await rejects(
			{ chat: 'oc_1', text: '@a', duration: '10' },
			'--duration applies only to --file, --video or --audio',
		);
		await rejects({ chat: 'oc_1', file: './a.pdf', duration: '10' }, '--duration applies to an opus or mp4 --file');
	});

	it('rejects send without --yes', async () => {
		await expect(operation('send').prepare(context([], { user: 'ou_1', text: 'hi' }))).rejects.toThrow(
			'requires --yes',
		);
	});

	it('sends a text message to a user through the alias', async () => {
		const client = { sendMessage: vi.fn(async () => ({ code: 0 })) } as unknown as IFeishuService;
		const run = await operation('send').prepare(context([], { user: 'ou_1', text: 'hello', yes: true }));
		const callOptions = { signal: new AbortController().signal };
		await run(client, callOptions);
		expect(client.sendMessage).toHaveBeenCalledWith(
			{ receiveIdType: 'open_id', receiveId: 'ou_1', msgType: 'text', content: '{"text":"hello"}' },
			callOptions,
		);
	});

	it('does not expose --url or --secret options on webhook', () => {
		const names = (operation('webhook').options ?? []).map((option) => option.name);
		expect(names).not.toContain('url');
		expect(names).not.toContain('secret');
	});

	it('requires --text or --markdown for webhook', async () => {
		await expect(operation('webhook').prepare(context([], { yes: true }))).rejects.toThrow(
			'Provide exactly one of --text or --markdown',
		);
	});

	it('rejects combining --text and --markdown', async () => {
		await expect(operation('webhook').prepare(context([], { text: 'a', markdown: 'b', yes: true }))).rejects.toThrow(
			'Provide exactly one of --text or --markdown',
		);
	});

	it('rejects webhook without --yes', async () => {
		await expect(operation('webhook').prepare(context([], { text: 'hi' }))).rejects.toThrow('requires --yes');
	});

	it('sends a webhook text message', async () => {
		const client = { sendWebhook: vi.fn(async () => ({ code: 0 })) } as unknown as IFeishuService;
		const run = await operation('webhook').prepare(context([], { text: 'hi', yes: true }));
		await run(client, {});
		expect(client.sendWebhook).toHaveBeenCalledWith({ text: 'hi' }, {});
	});
});
