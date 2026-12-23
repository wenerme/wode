import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';

const config = () =>
	createMemoryCliConfigStore({
		services: [{ name: 'work', type: 'feishu', options: { appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' } }],
	});
const io = () => ({ signal: new AbortController().signal, stdout: vi.fn() });

it('refuses two host extensions that provide ports for the same provider', async () => {
	const store = { load: vi.fn(), save: vi.fn(), remove: vi.fn(), withRefreshLock: vi.fn() };
	const fetch = vi.fn();
	const cli = createCli({
		config: config(),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: () => 'fixture',
		hostExtensions: [
			createFeishuHostExtension({ authStore: store }),
			{ name: 'other', providerPorts: () => ({ feishu: { auth: {} } }) },
		],
	});
	await expect(cli.executeLine('feishu chat get oc_1 --json', io())).rejects.toThrow('Conflicting host provider ports');
	expect(fetch).not.toHaveBeenCalled();
	expect(store.load).not.toHaveBeenCalled();
});

it('replaces the builtin Feishu extension by name and merges ports of distinct providers', async () => {
	const ports = vi.fn(() => ({ demo: { value: 1 } }));
	const cli = createCli({
		config: config(),
		getEnv: () => undefined,
		hostExtensions: [createFeishuHostExtension(), { name: 'demo', providerPorts: ports }],
	});
	// The Feishu commands are listed once even though a host extension replaced the builtin one.
	const tree = await cli.describe();
	expect(JSON.stringify(tree).match(/"name":"auth"/gu)?.length).toBe(1);
	await expect(cli.executeLine('feishu chat get oc_1 --json', io())).rejects.toThrow('appId and appSecret');
	expect(ports).toHaveBeenCalled();
});
