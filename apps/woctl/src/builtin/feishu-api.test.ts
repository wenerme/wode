import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import { createCli } from '../createCli';

const business = { chat_id: 'oc_1', name: 'Team', nested: { secret: 'opaque-business-value', label: 'Keep me' } };

function setup(readOnly = true, runtime?: Parameters<typeof createCli>[0]['runtime']) {
	const fetch = vi.fn(async (input: unknown) => String(input).includes('tenant_access_token')
		? Response.json({ code: 0, tenant_access_token: 'fixture-token', expire: 7200 })
		: Response.json({ code: 0, data: business }));
	const getEnv = vi.fn((name: string) => ({ FEISHU_APP_ID: 'cli_fixture', FEISHU_APP_SECRET: 'fixture-secret' } as Record<string, string>)[name]);
	const readText = vi.fn(async () => '{"message_id":"om_1"}');
	const cli = createCli({
		readText,
		config: createMemoryCliConfigStore({
			services: [{ name: 'chat', type: 'feishu', readOnly, options: { appId: '${env.FEISHU_APP_ID}', appSecret: '${env.FEISHU_APP_SECRET}' } }],
		}),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv,
		runtime,
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text) };
	return { cli, fetch, getEnv, readText, stdout, io };
}

it('lists, dry-runs and reads catalog APIs on a read-only service; real writes stay blocked', async () => {
	const { cli, fetch, stdout, io } = setup();
	await cli.executeLine('feishu api list --api-service im --risk read --json', io);
	expect(JSON.parse(stdout.at(-1)!).items.length).toBeGreaterThan(0);
	await cli.executeLine('feishu api call im.messages.delete --path message_id=om_1 --dry-run --json', io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({
		id: 'im.messages.delete', dryRun: true, request: { method: 'DELETE', path: '/open-apis/im/v1/messages/{message_id}', query: {} },
	});
	// The writable check precedes --yes, so a read-only service rejects before confirmation or --data.
	await expect(cli.executeLine(`feishu api call im.pins.create --data '{"message_id":"om_1"}' --json`, io)).rejects.toThrow('read-only');
	await expect(cli.executeLine(`feishu api call im.pins.create --data '{"message_id":"om_1"}' --yes --json`, io)).rejects.toThrow('read-only');
	await expect(cli.executeLine('feishu api request GET im/v1/chats --yes', io)).rejects.toThrow('read-only');
	expect(fetch).not.toHaveBeenCalled();
	await cli.executeLine('feishu api call im.chats.get --path chat_id=oc_1 --json', io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({ id: 'im.chats.get', data: business });
	expect(String(fetch.mock.calls.at(-1)![0])).toBe('https://open.feishu.cn/open-apis/im/v1/chats/oc_1');
});

it('previews typed writes on a read-only service without confirmation, credentials or HTTP', async () => {
	const { cli, fetch, getEnv, readText, stdout, io } = setup();
	await cli.executeLine('feishu message unpin om_private --dry-run --json', io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({
		dryRun: true,
		requests: [{ method: 'DELETE', path: '/open-apis/im/v1/pins/{message_id}', query: {} }],
	});
	await cli.executeLine('feishu chat update oc_private --data @chat.json --dry-run --json', io);
	expect(JSON.parse(stdout.at(-1)!).requests[0]).toEqual({
		method: 'PUT',
		path: '/open-apis/im/v1/chats/{chat_id}',
		query: {},
		// The fixture's settings key is not a catalog chat field, so it is only counted.
		body: { '<field>': 1 },
	});
	expect(readText).toHaveBeenCalledTimes(1);
	expect(stdout.join('')).not.toContain('private');
	expect(fetch).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
});

it('admits typed shortcut reads but rejects writes before file access on read-only services', async () => {
	const { cli, fetch, readText, io } = setup();
	await expect(cli.executeLine('feishu chat update oc_1 --data @missing-fixture.json --yes --confirm-high-risk', io)).rejects.toThrow('read-only');
	await expect(cli.executeLine('feishu message unpin om_1 --yes --confirm-high-risk --json', io)).rejects.toThrow('read-only');
	expect(readText).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
	await cli.executeLine('feishu sheets find token sheet needle --range A1:B9 --json', io);
	expect(String(fetch.mock.calls.at(-1)![0])).toBe('https://open.feishu.cn/open-apis/sheets/v3/spreadsheets/token/sheets/sheet/find');
});

it('blocks raw credential endpoints from both CLI entry points before environment or HTTP access', async () => {
	const { cli, fetch, getEnv, stdout, io } = setup(false);
	await expect(cli.executeLine(`service call chat request --yes --input '{"path":"auth/v3/tenant_access_token/internal"}' --json`, io))
		.rejects.toThrow('Feishu credential endpoints');
	await expect(cli.executeLine('feishu api request POST /open-apis/authen/v2/oauth/token --yes --confirm-high-risk --json', io))
		.rejects.toThrow('Feishu credential endpoints');
	expect(stdout).toEqual([]);
	expect(getEnv).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
});

it('blocks raw credential routes in the Feishu CLI before invoking an older injected runtime', async () => {
	const call = vi.fn(async () => ({ token: 'should not be returned' }));
	const { cli, io, stdout } = setup(false, {
		getSchema: async () => ({ tools: { request: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false } } } }),
		call,
	});
	const routes = [
		'auth/v3/tenant_access_token/internal',
		'/open-apis/authen/v2/oauth/token',
		'https://open.larksuite.com/open-apis/auth/v3/app_access_token/internal',
		'/open-apis/%2561uthen%2fv2%2foauth%2ftoken',
		'https://open.feishu.cn/open-apis/im/../authen/v2/oauth/token',
	];
	// Both entry points share the provider-declared preflight, so no runtime receives these routes.
	for (const path of routes) {
		await expect(cli.executeLine(`feishu api request POST ${path} --yes --confirm-high-risk`, io))
			.rejects.toThrow('Feishu credential endpoints');
		const input = JSON.stringify({ path, method: 'POST', body: { app_id: 'cli_fixture' } });
		await expect(cli.executeLine(`service call chat request --yes --input '${input}'`, io))
			.rejects.toThrow('Feishu credential endpoints');
	}
	await expect(cli.executeLine(`service call chat request --yes --input '{"path":"/open-apis/im/../../outside"}'`, io))
		.rejects.toThrow('Invalid Feishu OpenAPI path');
	expect(call).not.toHaveBeenCalled();
	expect(stdout).toEqual([]);
});

it.each([
	['feishu chat get oc_1', (data: unknown) => data],
	['feishu api call im.chats.get --path chat_id=oc_1', (data: unknown) => ({ id: 'im.chats.get', data })],
	['feishu api request GET im/v1/chats/oc_1 --yes --confirm-high-risk', (data: unknown) => ({ code: 0, data })],
	[`service call chat request --yes --input '{"path":"im/v1/chats/oc_1"}'`, (data: unknown) => ({ code: 0, data })],
] as const)('preserves business data and redacts only the display copy: %s', async (command, wrap) => {
	const { cli, stdout, io } = setup(false);
	const run = async (flags = '') => {
		await cli.executeLine(`${command} --json ${flags}`, io);
		return JSON.parse(stdout.at(-1)!);
	};
	expect(await run()).toEqual(wrap(business));
	expect(await run('--redact')).toEqual(wrap({ ...business, nested: { ...business.nested, secret: '<redacted>' } }));
	expect(await run()).toEqual(wrap(business));
});

it('generic service call previews declared Feishu writes on a read-only service without exposing body values', async () => {
	const { cli, fetch, getEnv, stdout, io } = setup();
	const input = { id: 'im.pins.create', body: { message_id: 'fixture-private' } };
	await expect(cli.executeLine(`service call chat callWriteApi --input '${JSON.stringify(input)}' --yes`, io)).rejects.toThrow('read-only');
	// The raw request is a previewable write too; a raw path may embed identifiers, so it is not echoed.
	await cli.executeLine(`service call chat request --input '{"path":"im/v1/chats/oc_private","dryRun":true}' --json`, io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({ dryRun: true, requests: [{ method: 'GET', path: '<redacted>', query: {} }] });
	await cli.executeLine(`service call chat callWriteApi --input '${JSON.stringify({ ...input, dryRun: true })}' --json`, io);
	expect(JSON.parse(stdout.at(-1)!)).toEqual({
		id: 'im.pins.create', dryRun: true, request: { method: 'POST', path: '/open-apis/im/v1/pins', query: {}, body: '<redacted>' },
	});
	expect(getEnv).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
});

it('previews typed and catalog commands in process, whatever the runtime declares; service call still needs it', async () => {
	const tools = {
		callReadApi: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: true } },
		callWriteApi: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false, destructiveHint: true } },
		request: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false } },
		updateChat: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false, destructiveHint: true } },
		deleteMessage: { inputSchema: { type: 'object' }, annotations: { readOnlyHint: false, destructiveHint: true } },
	};
	const getSchema = vi.fn(async () => ({ tools }));
	const call = vi.fn(async () => ({ id: 'im.chats.update', data: { updated: true } }));
	const { cli, io, readText, stdout, fetch, getEnv } = setup(false, { getSchema, call });
	// A typed or catalog preview never asks the runtime: it is generated by this process.
	await cli.executeLine('feishu api call im.pins.create --data - --dry-run --json', io);
	expect(JSON.parse(stdout.at(-1)!)).toMatchObject({ id: 'im.pins.create', dryRun: true, request: { body: '<redacted>' } });
	await cli.executeLine('feishu chat update oc_1 --data @chat.json --dry-run --json', io);
	await cli.executeLine('feishu message delete om_1 --dry-run --json', io);
	await cli.executeLine('feishu api request POST im/v1/pins --data - --dry-run --json', io);
	expect(getSchema).not.toHaveBeenCalled();
	expect(call).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
	expect(getEnv).not.toHaveBeenCalled();
	// `service call --dry-run` hands the input to the selected runtime, which must declare preview support.
	const unsupported = 'Selected service operation does not support --dry-run';
	const reads = readText.mock.calls.length;
	const input = { id: 'im.chats.update', path: { chat_id: 'oc_1' }, dryRun: true };
	await expect(cli.executeLine(`service call chat callWriteApi --dry-run --input '${JSON.stringify(input)}'`, io)).rejects.toThrow(unsupported);
	await expect(cli.executeLine('service call chat callWriteApi --dry-run --input -', io)).rejects.toThrow(unsupported);
	expect(call).not.toHaveBeenCalled();
	expect(readText.mock.calls.length).toBe(reads);
});

it.each([1, 2])(
	'refuses a service call preview when the runtime revokes dry-run support after %i schema reads',
	async (declaredReads) => {
		const tool = (supportsDryRun: boolean) => ({
			inputSchema: { type: 'object' },
			annotations: { readOnlyHint: false, destructiveHint: true, ...(supportsDryRun ? { supportsDryRun: true } : {}) },
		});
		let reads = 0;
		const getSchema = vi.fn(async () => {
			const supported = reads++ < declaredReads;
			return { identities: ['tenant', 'user'], tools: { deleteMessage: tool(supported), callWriteApi: tool(supported) } };
		});
		const call = vi.fn(async () => ({ deleted: true }));
		const { cli, io } = setup(false, { getSchema, call });
		const input = JSON.stringify({ id: 'im.messages.delete', path: { message_id: 'om_1' }, dryRun: true });
		const line = `service call chat callWriteApi --dry-run --input '${input}' --json`;
		// The command reads the declaration, then the guarded dispatch reads it again.
		if (declaredReads === 1) await expect(cli.executeLine(line, io)).rejects.toThrow('Selected service operation does not support --dry-run');
		else await cli.executeLine(line, io);
		expect(call).toHaveBeenCalledTimes(declaredReads === 1 ? 0 : 1);
	},
);

it('rejects read-only writes and unsupported identities before reading --data, --text or stdin', async () => {
	const { cli, io, readText, fetch, getEnv } = setup();
	await expect(cli.executeLine('feishu api call im.pins.create --yes --data -', io)).rejects.toThrow('read-only');
	await expect(cli.executeLine('feishu api call im.pins.create --yes --data @pin.json', io)).rejects.toThrow('read-only');
	const writable = setup(false);
	await expect(writable.cli.executeLine('feishu webhook --as user --yes --text -', writable.io)).rejects.toThrow('does not accept --as');
	await expect(writable.cli.executeLine('feishu --as bot webhook --yes --markdown @card.md', writable.io)).rejects.toThrow('does not accept --as');
	// A user-only catalog API rejects an explicit bot identity before its body is read.
	await expect(writable.cli.executeLine('feishu --as tenant api call approval.tasks.query --query topic=1 --data -', writable.io))
		.rejects.toThrow('Requested Feishu identity is not supported by API approval.tasks.query');
	for (const spy of [readText, writable.readText, fetch, writable.fetch, getEnv, writable.getEnv]) expect(spy).not.toHaveBeenCalled();
});
