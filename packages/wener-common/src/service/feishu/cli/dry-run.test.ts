import { describe, expect, it, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { FeishuServiceProvider } from '../index';
import { createFeishuServiceToolClient } from './client';
import { FeishuCliDefinition } from './commands';

/** Typed write previews: no credential, no HTTP, no confirmation, and no user values in the result. */
const command = (group: string | undefined, name: string) =>
	FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;

function harness(readOnly = true) {
	const fetch = vi.fn(async () => Response.json({ code: 0, data: {} }));
	const getEnv = vi.fn(
		(name: string) => ({ APP: 'cli_fixture', SECRET: 'fixture-secret', HOOK: 'https://example.test/hook' })[name],
	);
	const store = { load: vi.fn(), save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() };
	const options = { appId: '${env.APP}', appSecret: '${env.SECRET}', webhookUrl: '${env.HOOK}' };
	const services = normalizeCliServices([{ name: 'im', type: 'feishu', readOnly, options }]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
		providerPorts: { feishu: { auth: { store } } },
	});
	return { runtime, fetch, getEnv, store };
}

const context = (
	args: string[],
	options: ServiceCliInputContext['options'],
	extra: Partial<ServiceCliInputContext> = {},
) =>
	({
		args,
		options: { 'dry-run': true, ...options },
		readText: vi.fn(async () => '{"description":"private-value"}'),
		readBytes: vi.fn(async () => new Uint8Array([1, 2, 3, 4])),
		// A Drive upload preview measures its file and never reads it.
		openBytes: vi.fn(async () => ({
			size: 4,
			read: vi.fn(async (): Promise<Uint8Array> => {
				throw new Error('a preview must not read file content');
			}),
			stat: vi.fn(async () => ({ size: 4 })),
			close: vi.fn(async () => undefined),
		})),
		readOnly: true,
		...extra,
	}) satisfies ServiceCliInputContext;

const R = '<redacted>';
const cases: Array<[string | undefined, string, string[], ServiceCliInputContext['options'], unknown]> = [
	[
		undefined,
		'send',
		[],
		{ user: 'ou_private', text: 'private-text' },
		{
			method: 'POST',
			path: '/open-apis/im/v1/messages',
			query: { receive_id_type: 'open_id' },
			body: { receive_id: R, msg_type: 'text', content: R },
		},
	],
	[
		undefined,
		'webhook',
		[],
		{ text: 'private-text' },
		{ method: 'POST', path: '<webhook>', query: {}, body: { text: R } },
	],
	[
		'message',
		'delete',
		['om_private'],
		{},
		{ method: 'DELETE', path: '/open-apis/im/v1/messages/{message_id}', query: {} },
	],
	['message', 'unpin', ['om_private'], {}, { method: 'DELETE', path: '/open-apis/im/v1/pins/{message_id}', query: {} }],
	[
		'chat',
		'update',
		['oc_private'],
		{ data: '@chat.json' },
		{
			method: 'PUT',
			path: '/open-apis/im/v1/chats/{chat_id}',
			query: {},
			body: { description: R },
		},
	],
	[
		'chat',
		'remove-members',
		['oc_private'],
		{ member: 'ou_private' },
		{
			method: 'DELETE',
			path: '/open-apis/im/v1/chats/{chat_id}/members',
			query: {},
			body: { id_list: R },
		},
	],
	[
		'file',
		'upload',
		[],
		{ type: 'pdf', file: 'private.pdf' },
		{
			method: 'POST',
			path: '/open-apis/im/v1/files',
			query: {},
			body: { file_type: 'pdf', file_name: R, file: '<4 bytes>' },
		},
	],
	[
		'drive',
		'upload',
		['private.bin'],
		{ folder: 'fld_private' },
		{
			method: 'POST',
			path: '/open-apis/drive/v1/files/upload_all',
			query: {},
			body: { file_name: R, parent_type: R, parent_node: R, size: R, file: '<4 bytes>' },
		},
	],
	[
		'api',
		'request',
		['POST', 'im/v1/pins'],
		{ data: '@pin.json' },
		{ method: 'POST', path: R, query: {}, body: { '<field>': 1 } },
	],
];

describe('Feishu typed write --dry-run', () => {
	it('injects --dry-run into every write command and previews it in this process', () => {
		for (const entry of FeishuCliDefinition.commands.filter((item) => item.mutating)) {
			const names = (entry.options ?? []).map((option) => option.name);
			expect(names, entry.name).toContain('dry-run');
			expect(entry.supportsDryRun, entry.name).toBe(true);
			expect(entry.localOptions, entry.name).toEqual(['dry-run']);
			expect(entry.dryRunTools, entry.name).toBeUndefined();
		}
		expect(command('message', 'list').options?.some((option) => option.name === 'dry-run')).toBe(false);
	});

	it.each(cases)(
		'%s %s previews on a read-only service without credentials, HTTP or confirmation',
		async (group, name, args, options, request) => {
			const { runtime, fetch, getEnv, store } = harness();
			const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
			const run = await command(group, name).prepare(context(args, options));
			const result = await run(client, {});
			expect(result).toEqual({ dryRun: true, requests: [request] });
			expect(JSON.stringify(result)).not.toContain('private');
			expect(fetch).not.toHaveBeenCalled();
			expect(getEnv).not.toHaveBeenCalled();
			expect(store.load).not.toHaveBeenCalled();
			await runtime.close();
		},
	);

	it('never echoes caller-chosen keys: chat settings show catalog fields only, raw requests none', async () => {
		const { runtime, fetch } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
		const settings = '{"description":"x","private_extension":1,"private_other":{"a":1}}';
		const update = await command('chat', 'update').prepare(
			context(['oc_1'], { data: '@chat.json' }, { readText: vi.fn(async () => settings) }),
		);
		const preview = await update(client, {});
		expect(preview).toEqual({
			dryRun: true,
			requests: [
				{
					method: 'PUT',
					path: '/open-apis/im/v1/chats/{chat_id}',
					query: {},
					body: { description: R, '<field>': 2 },
				},
			],
		});
		const raw = await command('api', 'request').prepare(
			context(['GET', 'im/v1/chats'], { query: ['private_q=1', 'private_r=2'] }),
		);
		const rawPreview = await raw(client, {});
		expect(rawPreview).toEqual({ dryRun: true, requests: [{ method: 'GET', path: R, query: { '<field>': 2 } }] });
		expect(JSON.stringify([preview, rawPreview])).not.toContain('private');
		expect(fetch).not.toHaveBeenCalled();
		await runtime.close();
	});

	it('previews as user without reading the grant, and still refuses an unsupported identity', async () => {
		const { runtime, fetch, store } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true, identity: 'user' });
		const run = await command('message', 'pin').prepare(context(['om_1'], {}, { identity: 'user' }));
		await expect(run(client, {})).resolves.toMatchObject({
			dryRun: true,
			requests: [{ path: '/open-apis/im/v1/pins' }],
		});
		await expect(
			Promise.resolve().then(() => command('chat', 'create').prepare(context([], { name: 'x' }, { identity: 'user' }))),
		).rejects.toThrow('identity is not supported');
		expect(fetch).not.toHaveBeenCalled();
		expect(store.load).not.toHaveBeenCalled();
		await runtime.close();
	});

	it('still requires --yes and --confirm-high-risk for the real write', async () => {
		const ctx = (options: ServiceCliInputContext['options']) => ({
			...context(['om_1'], options, { readOnly: false }),
			options,
		});
		await expect(Promise.resolve().then(() => command('message', 'delete').prepare(ctx({})))).rejects.toThrow(
			'requires --yes',
		);
		await expect(
			Promise.resolve().then(() => command('message', 'delete').prepare(ctx({ yes: true }))),
		).rejects.toThrow('--confirm-high-risk');
		await expect(
			Promise.resolve().then(() => command('message', 'delete').prepare(ctx({ yes: true }))),
		).rejects.not.toThrow('read-only');
	});

	it('rejects an invalid path identifier in a preview as it would in the real call', async () => {
		const { runtime, fetch } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
		const run = await command('message', 'delete').prepare(context(['..'], {}));
		await expect(run(client, {})).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
		await runtime.close();
	});
});
