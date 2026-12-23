import { expect, vi } from 'vitest';
import type { ServiceCliInputContext } from '../../cli/ServiceCliDefinition';
import { normalizeCliServices } from '../../config';
import { createServiceProviderAdapter } from '../../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../../runtime/ServiceProviderRegistry';
import { FeishuServiceProvider } from '../index';
import { createFeishuServiceToolClient } from './client';
import { FeishuCliDefinition } from './commands';

/**
 * Shared harness for the domain `*.http.test.ts` files: each case drives a CLI command through the
 * tool client, runtime and provider down to a fake fetch that records requests and bearers.
 */
export const env: Record<string, string> = { APP: 'cli_fixture', SECRET: 'fixture-app-secret-value' };
export const command = (group: string, name: string) =>
	FeishuCliDefinition.commands.find((entry) => entry.group === group && entry.name === name)!;

export type Seen = { method: string; path: string; query: Record<string, string>; body: unknown };
export const TENANT_TOKEN = 't-fixture-tenant';
export const USER_TOKEN = 'u-fixture-user';
export const grant = {
	accessToken: USER_TOKEN,
	refreshToken: 'r-fixture',
	expiresAt: Date.now() + 3_600_000,
	scopes: [],
	openId: 'ou_fixture',
};

export function harness(readOnly = false) {
	const seen: Seen[] = [];
	const bearers: string[] = [];
	const fetch = vi.fn(async (input: unknown, init: RequestInit = {}) => {
		const url = new URL(String(input));
		if (url.pathname.endsWith('/auth/v3/tenant_access_token/internal'))
			return Response.json({ code: 0, tenant_access_token: TENANT_TOKEN, expire: 7200 });
		bearers.push(new Headers(init.headers).get('authorization') ?? '');
		seen.push({
			method: init.method ?? 'GET',
			path: url.pathname.replace('/open-apis/', ''),
			query: Object.fromEntries(url.searchParams),
			body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
		});
		return Response.json({ code: 0, msg: 'success', data: { items: [], has_more: false } });
	});
	const store = {
		load: vi.fn(async () => grant),
		save: vi.fn(),
		remove: vi.fn(),
		withRefreshLock: (_connection: unknown, _signal: unknown, run: () => Promise<unknown>) => run(),
	};
	const services = normalizeCliServices([
		{ name: 'im', type: 'feishu', readOnly, options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } },
	]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (name) => env[name],
		providerPorts: { feishu: { auth: { store } } },
	});
	return { runtime, fetch, seen, bearers, store };
}

export const context = (
	args: string[],
	options: ServiceCliInputContext['options'],
	extra: Partial<ServiceCliInputContext> = {},
) =>
	({
		args,
		options,
		readText: vi.fn(async (value: string) => (value === '@chat.json' ? '{"description":"changed"}' : value)),
		...extra,
	}) satisfies ServiceCliInputContext;

export const yes = { yes: true };
export const tenantOnly = new Set(['message urgent', 'chat create']);
export const highRisk = { yes: true, 'confirm-high-risk': true };
export const cases: Array<
	[string, string, string[], ServiceCliInputContext['options'], Omit<Seen, 'body'> & { body?: unknown }]
> = [
	[
		'message',
		'pins',
		['oc_1'],
		{ 'page-size': '5', 'page-token': 'p+1' },
		{
			method: 'GET',
			path: 'im/v1/pins',
			query: { chat_id: 'oc_1', page_size: '5', page_token: 'p+1' },
		},
	],
	['message', 'pin', ['om_1'], yes, { method: 'POST', path: 'im/v1/pins', query: {}, body: { message_id: 'om_1' } }],
	['message', 'unpin', ['om_1'], highRisk, { method: 'DELETE', path: 'im/v1/pins/om_1', query: {} }],
	[
		'message',
		'urgent',
		['om_1'],
		{ ...yes, user: ['ou_a', 'ou_b'] },
		{
			method: 'PATCH',
			path: 'im/v1/messages/om_1/urgent_app',
			query: { user_id_type: 'open_id' },
			body: { user_id_list: ['ou_a', 'ou_b'] },
		},
	],
	[
		'chat',
		'create',
		[],
		{ ...yes, name: 'Example', 'user-id-type': 'union_id', uuid: 'u-1' },
		{
			method: 'POST',
			path: 'im/v1/chats',
			query: { user_id_type: 'union_id', uuid: 'u-1' },
			body: { name: 'Example' },
		},
	],
	[
		'chat',
		'update',
		['oc_1'],
		{ ...highRisk, data: '@chat.json' },
		{
			method: 'PUT',
			path: 'im/v1/chats/oc_1',
			query: {},
			body: { description: 'changed' },
		},
	],
	[
		'chat',
		'add-members',
		['oc_1'],
		{ ...yes, member: ['cli_a', 'cli_b'], 'member-id-type': 'app_id' },
		{
			method: 'POST',
			path: 'im/v1/chats/oc_1/members',
			query: { member_id_type: 'app_id' },
			body: { id_list: ['cli_a', 'cli_b'] },
		},
	],
	[
		'chat',
		'remove-members',
		['oc_1'],
		{ ...highRisk, member: 'ou_a' },
		{
			method: 'DELETE',
			path: 'im/v1/chats/oc_1/members',
			query: {},
			body: { id_list: ['ou_a'] },
		},
	],
	['chat', 'delete', ['oc_1'], highRisk, { method: 'DELETE', path: 'im/v1/chats/oc_1', query: {} }],
	[
		'chat',
		'add-managers',
		['oc_1'],
		{ ...yes, manager: ['ou_a', 'ou_b'] },
		{
			method: 'POST',
			path: 'im/v1/chats/oc_1/managers/add_managers',
			query: {},
			body: { manager_ids: ['ou_a', 'ou_b'] },
		},
	],
	[
		'chat',
		'remove-managers',
		['oc_1'],
		{ ...highRisk, manager: 'cli_a', 'member-id-type': 'app_id' },
		{
			method: 'POST',
			path: 'im/v1/chats/oc_1/managers/delete_managers',
			query: { member_id_type: 'app_id' },
			body: { manager_ids: ['cli_a'] },
		},
	],
	[
		'chat',
		'get-announcement',
		['oc_1'],
		{ 'user-id-type': 'union_id' },
		{ method: 'GET', path: 'docx/v1/chats/oc_1/announcement', query: { user_id_type: 'union_id' } },
	],
	[
		'sheets',
		'find',
		['sht_1', 'sh_1', ' word '],
		{ range: 'sh_1!A1:B2', 'match-case': true },
		{
			method: 'POST',
			path: 'sheets/v3/spreadsheets/sht_1/sheets/sh_1/find',
			query: {},
			body: { find: ' word ', find_condition: { range: 'sh_1!A1:B2', match_case: true } },
		},
	],
];

/** The documented request cases of one command group. */
export const casesOf = (group: string) => cases.filter(([entry]) => entry === group);

/** Run one case under every identity it supports and check the request and the bearer. */
export async function expectDocumentedRequest(
	group: string,
	name: string,
	args: string[],
	options: ServiceCliInputContext['options'],
	expected: Omit<Seen, 'body'> & { body?: unknown },
) {
	const tool = command(group, name);
	const identities = tenantOnly.has(`${group} ${name}`) ? (['tenant'] as const) : (['tenant', 'user'] as const);
	for (const identity of identities) {
		const { runtime, seen, bearers } = harness();
		const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: false, identity });
		const run = await tool.prepare(context(args, options, { identity }));
		await run(client, {});
		expect(seen).toEqual([{ body: undefined, ...expected }]);
		expect(bearers).toEqual([`Bearer ${identity === 'user' ? USER_TOKEN : TENANT_TOKEN}`]);
		await runtime.close();
	}
}

/** A command must fail with `message` before it reads any input. */
export async function expectRejectedBeforeInput(
	group: string,
	name: string,
	args: readonly string[],
	options: ServiceCliInputContext['options'],
	message: string,
	identity?: string,
) {
	const ctx = context([...args], options, { identity });
	await expect(Promise.resolve().then(() => command(group, name).prepare(ctx))).rejects.toThrow(message);
	expect(ctx.readText).not.toHaveBeenCalled();
}

/** Run a list command twice through a two-page fixture and check the raw and convenience fields. */
export async function expectRawPagination(group: string, name: string, args: readonly string[]) {
	const pages = [
		{ items: [{ message_id: 'om_1' }], has_more: true, page_token: 'p2', extra: 1 },
		{ items: [{ message_id: 'om_2' }], has_more: false },
	];
	let index = 0;
	const fetch = vi.fn(async (input: unknown) =>
		String(input).includes('tenant_access_token')
			? Response.json({ code: 0, tenant_access_token: TENANT_TOKEN, expire: 7200 })
			: Response.json({ code: 0, data: pages[index++] }),
	);
	const services = normalizeCliServices([
		{ name: 'im', type: 'feishu', options: { appId: '${env.APP}', appSecret: '${env.SECRET}' } },
	]);
	const runtime = createServiceRuntime({
		context: { services },
		providers: new ServiceProviderRegistry([createServiceProviderAdapter(FeishuServiceProvider)]),
		fetch: fetch as unknown as typeof globalThis.fetch,
		getEnv: (key) => env[key],
	});
	const client = await createFeishuServiceToolClient(runtime, 'im', { readOnly: true });
	const first = await (await command(group, name).prepare(context([...args], {})))(client, {});
	expect(first).toEqual({ ...pages[0], hasMore: true, pageToken: 'p2' });
	const second = await (await command(group, name).prepare(context([...args], { 'page-token': 'p2' })))(client, {});
	expect(second).toEqual({ ...pages[1], hasMore: false });
	expect(second).not.toHaveProperty('page_token');
	await runtime.close();
}

/** Argument validation fails with `message` before any request. */
export function expectInvalidArguments(
	group: string,
	name: string,
	args: string[],
	options: ServiceCliInputContext['options'],
	message: string,
) {
	return expect(Promise.resolve().then(() => command(group, name).prepare(context(args, options)))).rejects.toThrow(
		message,
	);
}
