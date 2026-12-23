import type { FeishuAuthStore } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createFeishuHostExtension } from '../commands/feishu-host';

const hits = { items: [{ meta_data: { message_id: 'om_a' }, future: true }], has_more: true, page_token: 'next+/=' };
const messages = { items: [{ message_id: 'om_a', body: { app_secret: 'business value' } }], missing: ['om_b'] };

function fixture(granted = true) {
	const config = createMemoryCliConfigStore({ services: [{ name: 'chat', type: 'feishu', readOnly: true, options: { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' } }] });
	const store: FeishuAuthStore = { load: async () => granted ? { accessToken: 'fixture-user', expiresAt: Date.now() + 60000, scopes: [] } : undefined,
		save: vi.fn(), remove: vi.fn(), async withRefreshLock(_, __, run) { return run(); } };
	const calls = vi.fn<typeof fetch>(async (input, init) => {
		const url = new URL(String(input));
		expect(new Headers(init?.headers).get('authorization')).toBe('Bearer fixture-user');
		switch (url.pathname) {
			case '/open-apis/im/v1/messages/search':
				expect(init?.method).toBe('POST');
				expect(Object.fromEntries(url.searchParams)).toEqual({ page_size: '3', page_token: 'in+/=' });
				expect(JSON.parse(String(init?.body))).toEqual({ query: 'needle', filter: { chat_ids: ['oc_a'], time_range: { start_time: '2026-01-01T00:00:00+08:00', end_time: '2026-01-02T00:00:00Z' } } });
				return Response.json({ code: 0, data: hits });
			case '/open-apis/im/v1/messages/mget':
				expect(init?.method).toBe('GET');
				expect(url.searchParams.getAll('message_ids')).toEqual(['om_a', 'om_b']);
				return Response.json({ code: 0, data: messages });
			default: throw Error('Unexpected request');
		}
	});
	const cli = createCli({ config, fetch: calls, hostExtensions: [createFeishuHostExtension({ authStore: store })], getEnv: name => name === 'APP_ID' ? 'cli_fixture' : 'fixture-secret' });
	const run = async (command: string) => {
		const out: string[] = [];
		await cli.executeLine(`feishu --as user message ${command} --json`, { signal: new AbortController().signal, stdout: s => out.push(s) });
		return JSON.parse(out.at(-1)!);
	};
	return { calls, run };
}

it('reads one search page and exact messages on a read-only service', async () => {
	const f = fixture();
	expect(await f.run('search --query needle --chat oc_a --start-time 2026-01-01T00:00:00+08:00 --end-time 2026-01-02T00:00:00Z --page-size 3 --page-token in+/=')).toEqual({ ...hits, hasMore: true, pageToken: 'next+/=' });
	expect(f.calls).toHaveBeenCalledTimes(1);
	const cmd = 'mget --message-id om_a --message-id om_b';
	expect((await f.run(`${cmd} --redact`)).items[0].body.app_secret).not.toBe('business value');
	expect(await f.run(cmd)).toEqual(messages);
});

it('rejects invalid batches before fetch and never downgrades explicit user identity', async () => {
	const f = fixture(false);
	for (const cmd of ['mget', `mget ${'--message-id om_a '.repeat(51)}`, 'search --query needle --page-size 51']) await expect(f.run(cmd)).rejects.toThrow();
	for (const cmd of ['search --query needle', 'mget --message-id om_a']) await expect(f.run(cmd)).rejects.toThrow('user grant is missing or expired');
	expect(f.calls).not.toHaveBeenCalled();
});

it.each(['search --query needle', 'mget --message-id om_a'])('propagates a supplier denial: %s', async cmd => {
	const f = fixture();
	f.calls.mockResolvedValueOnce(Response.json({ code: 99991672, msg: 'denied' }, { status: 403 }));
	await expect(f.run(cmd)).rejects.toThrow('code=99991672');
	expect(f.calls).toHaveBeenCalledTimes(1);
});
