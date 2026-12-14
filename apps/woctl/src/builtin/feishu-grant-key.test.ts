import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMemoryCliConfigStore } from 'common/context';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { FeishuAuthorizationHost } from '../commands/feishu-auth';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';
import { createNativeFeishuAuthStore } from '../native/feishu-auth-store';

/**
 * A saved user grant is keyed by the context, the service, the app and the brand only: unrelated configuration
 * edits keep it, another app or brand never sees it.
 */
let directory: string;
beforeEach(async () => {
	directory = join(await mkdtemp(join(tmpdir(), 'woctl-feishu-key-')), 'auth');
});
afterEach(async () => {
	await rm(join(directory, '..'), { recursive: true, force: true });
});

type Service = { name: string; type: string; readOnly?: boolean; options: Record<string, unknown> };
const work = (options: Record<string, unknown> = {}, extra: Partial<Service> = {}): Service => ({
	name: 'work',
	type: 'feishu',
	options: { appIdEnv: 'APP_ID', appSecretEnv: 'APP_SECRET', ...options },
	...extra,
});

function cli(services: Service[], env: Record<string, string> = {}) {
	const values: Record<string, string> = { APP_ID: 'cli_fixture', APP_SECRET: 'fixture-secret', ...env };
	const authorize = vi.fn<FeishuAuthorizationHost>(async ({ redirectUri }) => ({
		code: 'fixture-code',
		redirectUri,
		codeVerifier: 'fixture-verifier',
	}));
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		if (String(input).endsWith('/oauth/token'))
			return Response.json({ code: '0', access_token: 'fixture-access', expires_in: 600, scope: 'user_profile' });
		return Response.json({ code: 0, data: { open_id: 'ou_fixture_user' } });
	});
	const instance = createCli({
		config: createMemoryCliConfigStore({ services }),
		getEnv: (name) => values[name],
		fetch,
		hostExtensions: [
			createFeishuHostExtension({ authStore: createNativeFeishuAuthStore(directory), authorization: authorize }),
		],
	});
	const stdout: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (text: string) => stdout.push(text), stderr: () => {} };
	const run = async (line: string) => {
		stdout.length = 0;
		await instance.executeLine(`${line} --json`, io);
		return JSON.parse(stdout.join(''));
	};
	return { run, fetch };
}

const saved = async (services: Service[], env?: Record<string, string>, service = 'work') =>
	(await cli(services, env).run(`feishu --service ${service} auth status`)).saved as boolean;

it('keeps the grant through unrelated edits, readOnly and timeout changes, and a renamed secret variable', async () => {
	await cli([work()]).run('feishu --service work auth login --no-browser --port 49153');
	expect(await saved([work()])).toBe(true);
	expect(await saved([work({}, { readOnly: false })])).toBe(true);
	expect(await saved([work({ timeoutMs: 5_000 })])).toBe(true);
	// The callback is how a sign-in reaches the browser, not which grant it is.
	expect(await saved([work({ redirectUri: 'http://localhost:9999/callback' })])).toBe(true);
	expect(await saved([work({ appSecretEnv: 'ROTATED_SECRET' })], { ROTATED_SECRET: 'fixture-secret-2' })).toBe(true);
	expect(await saved([work(), { name: 'other', type: 'system', options: {} }])).toBe(true);
	// The runtime path (provider connection) finds the same grant after the edits.
	const edited = cli([work({ timeoutMs: 5_000 }, { readOnly: false })]);
	expect(await edited.run('feishu --service work --as user whoami')).toMatchObject({
		identity: 'user',
		principalId: 'ou_fixture_user',
	});
});

it('never hands a grant to another app, brand or service', async () => {
	await cli([work()]).run('feishu --service work auth login --no-browser --port 49154');
	expect(await saved([work()], { APP_ID: 'cli_other_app' })).toBe(false);
	expect(await saved([work({ domain: 'lark' })])).toBe(false);
	// Two services pointing at different apps keep their own grants.
	const pair = [work(), { ...work({ appIdEnv: 'SECOND_APP' }), name: 'second' }];
	expect(await saved(pair, { SECOND_APP: 'cli_second_app' }, 'second')).toBe(false);
	expect(await saved(pair, { SECOND_APP: 'cli_second_app' }, 'work')).toBe(true);
});

it('refuses a stored record whose app or brand does not match, without falling back', async () => {
	await cli([work()]).run('feishu --service work auth login --no-browser --port 49155');
	const [file] = (await readdir(directory)).filter((name) => name.endsWith('.json'));
	const path = join(directory, file!);
	const record = JSON.parse(await readFile(path, 'utf8'));
	expect(record).toMatchObject({ version: 2, appId: 'cli_fixture', domain: 'feishu' });
	expect(JSON.stringify(record)).not.toContain('fixture-secret');
	await writeFile(path, JSON.stringify({ ...record, appId: 'cli_someone_else' }));
	expect(await saved([work()])).toBe(false);
	await writeFile(path, JSON.stringify({ ...record, domain: 'lark' }));
	expect(await saved([work()])).toBe(false);
});
