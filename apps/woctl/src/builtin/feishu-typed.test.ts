import { type FeishuAuthStore, FeishuServiceProvider } from '@wener/common/service/feishu';
import { createServiceProviderAdapter, createServiceRuntime, ServiceProviderRegistry } from '@wener/common/service/runtime';
import { createHttpServiceRuntimeClient } from '@wener/common/service/runtime/client';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createFeishuHostExtension } from '../commands/feishu-host';

const options = { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' };
const hit = { meta_data: { chat_id: 'oc_source', name: 'Release team', app_secret: 'business value' }, future_hit: 1 };
const reader = { user_id: 'u_fixture', user_id_type: 'user_id', timestamp: '1609484183000', future: true };
const reaction = { reaction_id: 'reaction1', reaction_type: { emoji_type: 'LAUGH' }, operator: { operator_id: 'ou_fixture' } };
const contact = { user_id: 'ou_fixture', status: { is_resigned: true }, future: ['payload'] };

function fixture(readOnly = true) {
	const results = new Map<string, unknown>([
		['POST im/v2/chats/search', { items: [hit], has_more: true, next_page_token: 'chat+/=', total: 7, future_page: true }],
		['GET im/v1/messages/om_fixture/read_users', { items: [reader], has_more: true, page_token: 'reader+' }],
		['GET im/v1/messages/om_fixture/reactions', { items: [reaction], has_more: false }],
		['POST im/v1/messages/om_fixture/forward', { message_id: 'om_forwarded', chat_id: 'oc_dest', future: true }],
		['GET im/v1/messages', { items: [{ message_id: 'om_fixture', thread_id: 'omt_fixture' }], has_more: true, page_token: 'thread+', future_page: true }],
		['POST contact/v3/users/batch_get_id', { user_list: [contact] }],
		['POST im/v1/images', { image_key: 'img_fixture' }],
	]);
	const requests = vi.fn<typeof fetch>(async (request, init) => {
		const url = new URL(String(request));
		if (url.pathname.endsWith('/tenant_access_token/internal')) return Response.json({ code: 0, tenant_access_token: 'fixture-tenant' });
		const route = `${init?.method} ${url.pathname.slice('/open-apis/'.length)}`;
		if (!results.has(route)) throw new Error(`Unexpected fixture route: ${route}`);
		return Response.json({ code: 0, data: results.get(route) });
	});
	const store = {
		load: vi.fn(async () => ({ accessToken: 'fixture-user', expiresAt: Date.now() + 60_000, scopes: [] })),
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); },
	} satisfies FeishuAuthStore;
	const getEnv = vi.fn((name: string) => name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret');
	const config = createMemoryCliConfigStore({ services: [{ name: 'work', type: 'feishu', readOnly, options }] });
	const cli = createCli({ config, hostExtensions: [createFeishuHostExtension({ authStore: store })], fetch: requests, getEnv });
	const stdout: string[] = [];
	const readText = vi.fn(async () => { throw new Error('Unexpected input file read'); });
	const io = { signal: new AbortController().signal, stdout: (s: string) => stdout.push(s), readText };
	const run = async (command: string) => {
		await cli.executeLine(`${command} --json`, io);
		return JSON.parse(stdout.at(-1)!);
	};
	const businessRequests = () => requests.mock.calls.filter(([url]) => !String(url).includes('/auth/')).map(([request, init]) => {
		const url = new URL(String(request));
		return { method: init?.method, path: url.pathname, query: Object.fromEntries(url.searchParams),
			body: init?.body === undefined ? undefined : JSON.parse(String(init.body)), auth: new Headers(init?.headers).get('authorization') };
	});
	return { config, io, stdout, run, readText, store, requests, getEnv, businessRequests };
}

it('allows both read POSTs on a read-only service and retains search cursors and business fields', async () => {
	const f = fixture();
	const first = await f.run('feishu chat search --as user --query release-team --page-size 20');
	expect(first).toEqual({
		items: [hit], has_more: true, next_page_token: 'chat+/=', hasMore: true, pageToken: 'chat+/=', total: 7, future_page: true,
	});
	const masked = await f.run(`feishu chat search --as user --query release-team --page-size 20 --page-token ${first.pageToken} --redact`);
	expect(masked.items[0].meta_data.app_secret).not.toEqual(hit.meta_data.app_secret);
	expect(await f.run('feishu chat search --as user --query release-team --page-size 20')).toEqual(first);
	expect(await f.run('feishu contact batch-users --email a@example.test --email b@example.test --user-id-type union_id --include-resigned'))
		.toEqual({ items: [contact] });
	await f.run('feishu contact batch-users --mobile +12025550170 --mobile +12025550171');
	const search = { method: 'POST', path: '/open-apis/im/v2/chats/search', query: { page_size: '20' }, body: { query: '"release-team"' }, auth: 'Bearer fixture-user' };
	expect(f.businessRequests()).toEqual([
		search, { ...search, query: { page_size: '20', page_token: 'chat+/=' } }, search,
		{ method: 'POST', path: '/open-apis/contact/v3/users/batch_get_id', query: { user_id_type: 'union_id' },
			body: { emails: ['a@example.test', 'b@example.test'], include_resigned: true }, auth: 'Bearer fixture-tenant' },
		{ method: 'POST', path: '/open-apis/contact/v3/users/batch_get_id', query: {},
			body: { mobiles: ['+12025550170', '+12025550171'] }, auth: 'Bearer fixture-tenant' },
	]);
});

it('maps typed reader, reaction and thread pagination to the IM queries', async () => {
	const f = fixture();
	expect(await f.run('feishu message readers om_fixture --user-id-type user_id --page-size 100 --page-token prev+')).toEqual({
		items: [reader], has_more: true, page_token: 'reader+', hasMore: true, pageToken: 'reader+',
	});
	expect(await f.run('feishu --as me message reactions om_fixture --page-size 50 --page-token prev/')).toEqual({ items: [reaction], has_more: false, hasMore: false });
	expect(await f.run('feishu message list --thread omt_fixture --start-time 100 --end-time 200 --sort desc --page-size 10 --page-token prev='))
		.toEqual({
			items: [{ message_id: 'om_fixture', thread_id: 'omt_fixture' }], has_more: true, page_token: 'thread+',
			hasMore: true, pageToken: 'thread+', future_page: true,
		});
	expect(f.businessRequests()).toEqual([
		{ method: 'GET', path: '/open-apis/im/v1/messages/om_fixture/read_users', query: { user_id_type: 'user_id', page_size: '100', page_token: 'prev+' }, auth: 'Bearer fixture-tenant' },
		{ method: 'GET', path: '/open-apis/im/v1/messages/om_fixture/reactions', query: { page_size: '50', page_token: 'prev/' }, auth: 'Bearer fixture-user' },
		{ method: 'GET', path: '/open-apis/im/v1/messages', query: { container_id_type: 'thread', container_id: 'omt_fixture', start_time: '100', end_time: '200', sort_type: 'ByCreateTimeDesc', page_size: '10', page_token: 'prev=' }, auth: 'Bearer fixture-tenant' },
	]);
});

it('validates inputs and unsupported identity before file, credential or network work', async () => {
	const f = fixture();
	await expect(f.run('feishu message list --chat oc_source --thread omt_fixture')).rejects.toThrow('exactly one');
	await expect(f.run('feishu message list')).rejects.toThrow('exactly one');
	await expect(f.run('feishu contact batch-users --email a@example.test --mobile +12025550170')).rejects.toThrow('exactly one');
	await expect(f.run('feishu contact batch-users')).rejects.toThrow('exactly one');
	await expect(f.run('feishu --as user contact batch-users --mobile +12025550170')).rejects.toThrow('identity is not supported');
	await expect(f.run(`feishu chat search --query team --page-token ${'x'.repeat(2049)}`)).rejects.toThrow();
	await expect(f.run('feishu message readers om_fixture --page-size 101')).rejects.toThrow();
	await expect(f.run('feishu message reactions om_fixture --page-size 51')).rejects.toThrow();
	await expect(f.run('feishu message forward om_fixture --to oc_dest --yes')).rejects.toThrow(/read.only/i);
	await expect(f.run('service call work forwardMessage --yes --input \'{"messageId":"om_fixture","chatId":"oc_dest"}\'')).rejects.toThrow(/read.only/i);
	expect(f.requests).not.toHaveBeenCalled();
	expect(f.store.load).not.toHaveBeenCalled();
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.readText).not.toHaveBeenCalled();
});

it('requires forward confirmation and forwards the original message instead of constructing new content', async () => {
	const f = fixture(false);
	await expect(f.run('feishu message forward om_fixture --to oc_dest')).rejects.toThrow('requires --yes');
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.readText).not.toHaveBeenCalled();
	expect(await f.run('feishu --as user message forward om_fixture --to oc_dest --uuid dedup --yes'))
		.toEqual({ message_id: 'om_forwarded', chat_id: 'oc_dest', future: true });
	expect(f.businessRequests()).toEqual([{ method: 'POST', path: '/open-apis/im/v1/messages/om_fixture/forward',
		query: { receive_id_type: 'chat_id', uuid: 'dedup' }, body: { receive_id: 'oc_dest' }, auth: 'Bearer fixture-user' }]);
});

it('uploads an IM image as the signed-in user from both CLI entry points', async () => {
	const f = fixture(false);
	expect(await f.run(`service call work uploadImage --as user --yes --input '{"imageBase64":"AQ==","byteLength":1}'`))
		.toEqual({ imageKey: 'img_fixture' });
	expect(await f.run('feishu file upload --type image --as me --base64 AQ== --yes')).toEqual({ imageKey: 'img_fixture' });
	const uploads = f.requests.mock.calls.filter(([url]) => String(url).endsWith('/im/v1/images'));
	expect(uploads.map(([, init]) => new Headers(init?.headers).get('authorization'))).toEqual(['Bearer fixture-user', 'Bearer fixture-user']);
	expect(f.readText).not.toHaveBeenCalled();
});

it('offers the same tools remotely, passes identity over HTTP, and enforces server read-only gates', async () => {
	const f = fixture(true);
	const server = createServiceRuntime({
		context: { services: { work: { provider: 'feishu', readOnly: true, options } } },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		providerPorts: { feishu: { auth: { store: f.store } } }, getEnv: f.getEnv, fetch: f.requests,
	});
	const transport = vi.fn<typeof fetch>(async (input, init) => {
		const params = { service: 'work' };
		return Response.json(String(input).endsWith('/schema') ? await server.getSchema({ params })
			: await server.call({ params, body: JSON.parse(String(init?.body)) }));
	});
	try {
		const cli = createCli({ config: f.config, runtime: createHttpServiceRuntimeClient({ baseUrl: 'https://fixture.test/', fetch: transport }) });
		await cli.executeLine('feishu chat search --query team --as me --json', f.io);
		expect(JSON.parse(f.stdout.at(-1)!)).toMatchObject({ items: [hit], pageToken: 'chat+/=' });
		await cli.executeLine('feishu contact batch-users --email a@example.test --json', f.io);
		expect(JSON.parse(f.stdout.at(-1)!)).toEqual({ items: [contact] });
		expect(transport.mock.calls.filter(([url]) => String(url).endsWith('/call')).map(([, init]) => JSON.parse(String(init?.body))))
			.toEqual([{ toolName: 'searchChat', input: { query: 'team' }, identity: 'user' }, { toolName: 'batchGetUserId', input: { emails: ['a@example.test'] } }]);
		expect(f.businessRequests().map(({ auth }) => auth)).toEqual(['Bearer fixture-user', 'Bearer fixture-tenant']);
		await expect(server.call({ params: { service: 'work' }, body: { toolName: 'forwardMessage', input: { messageId: 'om_fixture', chatId: 'oc_dest' } } }))
			.rejects.toThrow(/read.only/i);
	} finally { await server.close(); }
});

it('refuses a wiki link of the other brand through service call, before credentials or any request', async () => {
	const f = fixture();
	const wiki = 'wikAbCdEfGhIjKlMnOpQrStUv01';
	await expect(f.run(`service call work resolveRef --input '{"ref":"https://acme.larksuite.com/wiki/${wiki}"}'`)).rejects.toThrow(
		'The link is a Lark link, but the selected service uses Feishu; select a Lark service',
	);
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.store.load).not.toHaveBeenCalled();
	// A link on another host is not a wiki node at all: it is answered as unsupported, without a request.
	expect(await f.run(`service call work resolveRef --input '{"ref":"https://example.com/wiki/${wiki}"}'`)).toMatchObject({
		kind: 'unknown', supported: false, resolved: false,
	});
	expect(f.requests).not.toHaveBeenCalled();
});
