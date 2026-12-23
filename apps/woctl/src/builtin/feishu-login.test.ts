import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FEISHU_RECOMMENDED_USER_SCOPES } from '@wener/common/service/feishu';
import { createMemoryCliConfigStore } from 'common/context';
import { expect, it, vi } from 'vitest';
import type { FeishuAuthorizationHost } from '../commands/feishu-auth';
import { createCli } from '../createCli';
import { createNativeFeishuAuthStore } from '../native/feishu-auth-store';
import { createFeishuHostExtension } from '../commands/feishu-host';

function fixture(
	directory: string,
	options: {
		appId?: string | (() => string | undefined);
		secret?: string;
		verify?: boolean;
		local?: boolean;
		granted?: string;
		service?: Record<string, unknown>;
		answer?: (redirectUri: string) => string;
	} = {},
) {
	const store = createNativeFeishuAuthStore(directory);
	const lock = vi.spyOn(store, 'withRefreshLock');
	const save = vi.spyOn(store, 'save');
	const auth = vi.fn<FeishuAuthorizationHost>(async ({ redirectUri, manualLaunch }) => {
		manualLaunch?.(`${new URL(redirectUri).origin}/start/${'a'.repeat(43)}`);
		return { code: 'fixture-private-code', redirectUri: options.answer?.(redirectUri) ?? redirectUri, codeVerifier: 'fixture-private-verifier' };
	});
	const fetch = vi.fn<typeof globalThis.fetch>(async (input) => {
		if (String(input).endsWith('/oauth/token')) return Response.json({
			code: '0', access_token: 'fixture-private-access', refresh_token: 'fixture-private-refresh',
			expires_in: 120, scope: options.granted ?? 'contact:user.base:readonly offline_access user_profile', token_type: 'Bearer',
		});
		return options.verify === false ? Response.json({ code: 1, message: 'fixture-private-upstream' })
			: Response.json({ code: 0, data: { open_id: 'ou_fixture_private_user' } });
	});
	const getEnv = vi.fn((name: string) => {
		if (name === 'APP_ID') return typeof options.appId === 'function' ? options.appId() : (options.appId ?? 'cli_fixture');
		return options.secret ?? 'fixture-private-secret';
	});
	const cli = createCli({
		config: createMemoryCliConfigStore({ services: [
			{ name: 'work', type: 'feishu', options: { domain: 'lark', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}', ...options.service } },
		] }),
		getEnv,
		fetch,
		hostExtensions: [createFeishuHostExtension({ authStore: store, ...(options.local === false ? {} : { authorization: auth }) })],
	});
	const stdout: string[] = [];
	const stderr: string[] = [];
	const io = { signal: new AbortController().signal, stdout: (value: string) => stdout.push(value), stderr: (value: string) => stderr.push(value) };
	const secretRead = () => getEnv.mock.calls.some(([name]) => name === 'APP_SECRET');
	return { auth, cli, fetch, getEnv, lock, save, store, stdout, stderr, io, secretRead };
}

const exchangeBody = (f: ReturnType<typeof fixture>) => JSON.parse(String(f.fetch.mock.calls[0]?.[1]?.body));

it.each([true, false])('verifies login before an atomic save; persistence enabled: %s', async (saved) => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-login-'));
	const directory = join(root, 'auth');
	try {
		const f = fixture(directory);
		await f.cli.executeLine(`feishu --service work auth login --no-browser --port 49152 --authorization-timeout 30 --scope 'contact:user.base:readonly,offline_access contact:user.base:readonly' --scope user_profile --offline-access --json${saved ? '' : ' --no-save'}`, f.io);
		expect(f.auth).toHaveBeenCalledWith(expect.objectContaining({
			domain: 'lark', redirectUri: 'http://127.0.0.1:49152/callback', timeoutMs: 30_000,
			scopes: ['contact:user.base:readonly', 'offline_access', 'user_profile'], manualLaunch: expect.any(Function),
		}));
		expect(f.stdout.map((text) => JSON.parse(text))).toEqual([{
			identity: 'user', expiresAt: expect.any(Number), scopeCount: 3, requestedScopeCount: 3, notGrantedScopes: [],
			reusedSavedScopes: false, saved, verified: true,
		}]);
		expect(f.stderr).toEqual([`Open http://127.0.0.1:49152/start/${'a'.repeat(43)} to authorize Feishu. Do not share this one-time URL.`]);
		expect([...f.stdout, ...f.stderr].join('\n')).not.toMatch(/fixture-private|state=|code_challenge=/u);
		const [[exchangeUrl, exchange], [verifyUrl, verify]] = f.fetch.mock.calls;
		expect(exchangeUrl).toBe('https://open.larksuite.com/open-apis/authen/v2/oauth/token');
		expect(JSON.parse(String(exchange?.body))).toEqual({
			grant_type: 'authorization_code', client_id: 'cli_fixture', client_secret: 'fixture-private-secret',
			code: 'fixture-private-code', redirect_uri: 'http://127.0.0.1:49152/callback', code_verifier: 'fixture-private-verifier',
		});
		expect(verifyUrl).toBe('https://open.larksuite.com/open-apis/authen/v1/user_info');
		expect(new Headers(verify?.headers).get('authorization')).toBe('Bearer fixture-private-access');
		if (saved) {
			expect(f.lock).toHaveBeenCalledOnce();
			expect(f.save).toHaveBeenCalledAfter(f.fetch);
			const [file, ...extra] = await readdir(directory);
			expect(file).toMatch(/^[a-f0-9]{64}\.json$/u);
			expect(extra).toEqual([]);
			expect((await stat(join(directory, file))).mode & 0o777).toBe(0o600);
			const [connection, , signal] = f.save.mock.calls[0];
			// The verified open_id is stored with the grant so later calls can be bound to it.
			await expect(f.store.load(connection, signal)).resolves.toMatchObject({
				refreshToken: 'fixture-private-refresh', openId: 'ou_fixture_private_user',
			});
		} else {
			expect(f.lock).not.toHaveBeenCalled();
			expect(f.save).not.toHaveBeenCalled();
			expect(await readdir(root)).toEqual([]);
		}
	} finally { await rm(root, { recursive: true, force: true }); }
});

it.each([
	['', {}, 'http://127.0.0.1:53682/callback'],
	['--port 49160', {}, 'http://127.0.0.1:49160/callback'],
	['--redirect-uri http://localhost:9999/callback', {}, 'http://localhost:9999/callback'],
	['--redirect-uri http://localhost:9999/callback --port 9999', {}, 'http://localhost:9999/callback'],
	['--redirect-uri HTTP://[::1]:8080/oauth/feishu', {}, 'http://[::1]:8080/oauth/feishu'],
	['', { redirectUri: 'http://localhost:9999/callback' }, 'http://localhost:9999/callback'],
	['--port 9999', { redirectUri: 'http://localhost:9999/callback' }, 'http://localhost:9999/callback'],
	['--redirect-uri http://127.0.0.1:7000/cb', { redirectUri: 'http://localhost:9999/callback' }, 'http://127.0.0.1:7000/cb'],
] as const)('listens on and exchanges with the callback chosen by %j and service %j', async (flags, service, expected) => {
	const f = fixture('/unused', { service });
	await f.cli.executeLine(`feishu auth login --no-browser --no-save ${flags} --json`, f.io);
	expect(f.auth).toHaveBeenCalledWith(expect.objectContaining({ redirectUri: expected }));
	expect(exchangeBody(f).redirect_uri).toBe(expected);
	expect(f.stderr[0]).toBe(`Open ${new URL(expected).origin}/start/${'a'.repeat(43)} to authorize Feishu. Do not share this one-time URL.`);
});

it('refuses a callback the host cannot listen on before reading the app secret or listening', async () => {
	const invalid = [
		'https://localhost:9999/callback', 'http://example.com:9999/callback', 'http://127.0.0.2:9999/callback',
		'http://0.0.0.0:9999/callback', 'http://[::]:9999/callback', 'http://localhost/callback', 'http://localhost:0/callback',
		'http://localhost:65536/callback', 'http://localhost:09999/callback', 'http://localhost:9999',
		'http://user@localhost:9999/callback', 'http://localhost:9999/callback?x=1', 'http://localhost:9999/callback#x',
		'http://localhost:9999/a/../callback', 'http://localhost:9999/call%62ack', 'http://localhost.:9999/callback',
		'localhost:9999/callback', 'http://localhost:9999/callback ', 'file:///callback',
		// Unicode case folding (U+017F long s, U+212A Kelvin sign) must not pass for ASCII; port 80 never matches the Host.
		'http://localho\u017Ft:9999/callback', 'http://localhost:9999/\u017F', 'http://\u212Aocalhost:9999/callback',
		'http://localhost:80/callback', 'http://127.1:9999/callback', 'http://[::1%25lo0]:9999/callback',
	];
	for (const uri of invalid) {
		const f = fixture('/unused');
		await expect(f.cli.executeLine(`feishu auth login --no-browser --redirect-uri '${uri}'`, f.io)).rejects.toThrow(
			'--redirect-uri must be an http URL on 127.0.0.1, localhost or [::1] with an explicit port and a path',
		);
		expect(f.auth).not.toHaveBeenCalled();
		expect(f.secretRead()).toBe(false);
	}
	const configured = fixture('/unused', { service: { redirectUri: 'https://localhost:9999/callback' } });
	await expect(configured.cli.executeLine('feishu auth login --no-browser', configured.io)).rejects.toThrow(
		'The redirectUri service option must be an http URL on 127.0.0.1, localhost or [::1]',
	);
	expect(configured.secretRead()).toBe(false);
	for (const [flags, service] of [
		['--redirect-uri http://localhost:9999/callback --port 9998', {}],
		['--port 53682', { redirectUri: 'http://localhost:9999/callback' }],
	] as const) {
		const f = fixture('/unused', { service });
		await expect(f.cli.executeLine(`feishu auth login --no-browser ${flags}`, f.io)).rejects.toThrow(
			/^--port \d+ does not match port 9999 of the redirect URI$/u,
		);
		expect(f.auth).not.toHaveBeenCalled();
		expect(f.secretRead()).toBe(false);
	}
});

it('never exchanges a code for another callback than the one it listened on', async () => {
	const f = fixture('/unused', { answer: () => 'http://127.0.0.1:1/callback' });
	await expect(f.cli.executeLine('feishu auth login --no-browser --redirect-uri http://localhost:9999/callback', f.io)).rejects.toThrow(
		'Feishu authorization answered for another redirect URI',
	);
	expect(f.fetch).not.toHaveBeenCalled();
});

it('requests the recommended scopes, leaves out excluded ones and reports those not granted', async () => {
	const f = fixture('/unused', { granted: 'im:message docx:document' });
	await f.cli.executeLine('feishu auth login --no-browser --no-save --recommend --exclude offline_access,okr:okr --exclude im:resource --json', f.io);
	const expected = FEISHU_RECOMMENDED_USER_SCOPES.filter((scope) => !['offline_access', 'okr:okr', 'im:resource'].includes(scope));
	expect(f.auth.mock.calls[0]![0].scopes).toEqual(expected);
	const [output] = f.stdout.map((text) => JSON.parse(text));
	// The refresh token came back, but offline_access was excluded, so it was never requested.
	expect(output).toMatchObject({ scopeCount: 2, requestedScopeCount: expected.length, reusedSavedScopes: false });
	expect(output.notGrantedScopes).toEqual(expected.filter((scope) => scope !== 'im:message' && scope !== 'docx:document'));
	expect(f.stderr[0]).toBe(
		`Requesting ${expected.length} Feishu OAuth scope(s). If Feishu shows error 20027, the app has not enabled one of them: enable it in the developer console or leave it out with --exclude.`,
	);
	// offline_access requested and a refresh token issued count as granted even when the scope string leaves it out.
	const offline = fixture('/unused', { granted: 'im:message' });
	await offline.cli.executeLine('feishu auth login --no-browser --no-save --scope im:message --offline-access --json', offline.io);
	expect(JSON.parse(offline.stdout[0]!)).toMatchObject({ requestedScopeCount: 2, notGrantedScopes: [] });
});

it('requests the saved scopes again by default and with --all, and needs a saved grant for --all', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-login-'));
	try {
		const directory = join(root, 'auth');
		const none = fixture(directory);
		await expect(none.cli.executeLine('feishu auth login --no-browser --all', none.io)).rejects.toThrow(
			'--all requests the scopes of the saved Feishu grant, but this service has none',
		);
		expect(none.auth).not.toHaveBeenCalled();
		expect(none.secretRead()).toBe(false);
		// Without a saved grant and without scope options nothing extra is requested.
		const first = fixture(directory);
		await first.cli.executeLine('feishu auth login --no-browser --json', first.io);
		expect(first.auth.mock.calls[0]![0].scopes).toEqual([]);
		expect(JSON.parse(first.stdout[0]!)).toMatchObject({ requestedScopeCount: 0, reusedSavedScopes: false });
		const saved = ['contact:user.base:readonly', 'offline_access', 'user_profile'];
		const again = fixture(directory);
		await again.cli.executeLine('feishu auth login --no-browser --json', again.io);
		expect(again.auth.mock.calls[0]![0].scopes).toEqual(saved);
		expect(JSON.parse(again.stdout[0]!)).toMatchObject({ requestedScopeCount: 3, reusedSavedScopes: true });
		expect(again.stderr[0]).toBe('Requesting 3 scope(s) again from the saved Feishu grant; pass --scope or --recommend to change them.');
		expect(again.stderr[1]).toContain('error 20027');
		expect(again.stderr.join('\n')).not.toMatch(/fixture-private/u);
		const all = fixture(directory);
		await all.cli.executeLine('feishu auth login --no-browser --all --scope im:message --exclude user_profile --json', all.io);
		expect(all.auth.mock.calls[0]![0].scopes).toEqual(['contact:user.base:readonly', 'offline_access', 'im:message']);
		// An explicit --scope alone replaces the saved scopes rather than adding to them.
		const explicit = fixture(directory);
		await explicit.cli.executeLine('feishu auth login --no-browser --scope im:message --json', explicit.io);
		expect(explicit.auth.mock.calls[0]![0].scopes).toEqual(['im:message']);
	} finally { await rm(root, { recursive: true, force: true }); }
});

it('keeps offline access when signing in again from a grant whose scope list left it out', async () => {
	const root = await mkdtemp(join(tmpdir(), 'woctl-feishu-login-'));
	try {
		const directory = join(root, 'auth');
		// Feishu returned a refresh token but did not list offline_access among the granted scopes.
		const first = fixture(directory, { granted: 'contact:user.base:readonly' });
		await first.cli.executeLine('feishu auth login --no-browser --scope contact:user.base:readonly --offline-access --json', first.io);
		const again = fixture(directory);
		await again.cli.executeLine('feishu auth login --no-browser --json', again.io);
		expect(again.auth.mock.calls[0]![0].scopes).toEqual(['contact:user.base:readonly', 'offline_access']);
	} finally { await rm(root, { recursive: true, force: true }); }
});

it('rejects invalid input and unavailable local hosts before invoking authorization', async () => {
	const f = fixture('/unused', { secret: ' ' });
	await expect(f.cli.executeLine('feishu auth login --no-browser', f.io)).rejects.toThrow('Feishu app secret is unavailable');
	expect(f.auth).not.toHaveBeenCalled();
	const valid = fixture('/unused');
	await expect(valid.cli.executeLine('feishu auth login --port 65536', valid.io)).rejects.toThrow('--port must be an integer');
	await expect(valid.cli.executeLine('feishu auth login --authorization-timeout 0', valid.io)).rejects.toThrow('--authorization-timeout must be an integer');
	await expect(valid.cli.executeLine('feishu auth login --scope invalid', valid.io)).rejects.toThrow('Invalid Feishu OAuth scope');
	await expect(valid.cli.executeLine('feishu auth login --exclude invalid', valid.io)).rejects.toThrow('Invalid Feishu OAuth scope');
	const many = Array.from({ length: 140 }, (_, index) => `fixture:scope${index}`).join(',');
	await expect(valid.cli.executeLine(`feishu auth login --recommend --scope ${many}`, valid.io)).rejects.toThrow(
		new RegExp(`^Feishu takes at most 200 OAuth scopes in one sign-in \\(${FEISHU_RECOMMENDED_USER_SCOPES.length + 140} requested\\); leave some out with --exclude$`, 'u'),
	);
	expect(valid.auth).not.toHaveBeenCalled();
	expect(valid.secretRead()).toBe(false);
	const web = fixture('/unused', { local: false });
	await expect(web.cli.executeLine('feishu auth login', web.io)).rejects.toThrow('requires a native local authorization host');
	expect(web.fetch).not.toHaveBeenCalled();
});

it('never saves an unverified grant or displays an upstream error', async () => {
	const f = fixture('/unused', { verify: false });
	await expect(f.cli.executeLine('feishu auth login --no-browser --json', f.io)).rejects.toThrow(/^Feishu user verification failed$/u);
	expect(f.stdout).toEqual([]);
	expect(f.stderr.join('\n')).not.toContain('fixture-private');
	expect(f.lock).not.toHaveBeenCalled();
	expect(f.save).not.toHaveBeenCalled();
});

it('fails closed on ${secrets.*} references in Feishu host options', async () => {
	for (const service of [{ appSecret: '${secrets.FEISHU_SECRET}' }, { appId: '${secrets.FEISHU_APP_ID}' }]) {
		const f = fixture('/unused', { service });
		await expect(f.cli.executeLine('feishu auth login --no-browser', f.io)).rejects.toThrow(
			/Local secret references must occupy an entire supported credential field/u,
		);
		expect(f.auth).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	}
});

it('trims appId and treats whitespace-only or failing appId lookups as missing', async () => {
	for (const appId of [
		'   ',
		() => undefined,
		() => { throw new Error('fixture-private-env-error'); },
	]) {
		const f = fixture('/unused', { appId });
		const attempt = f.cli.executeLine('feishu auth login --no-browser', f.io);
		await expect(attempt).rejects.toThrow('Feishu auth requires appId and appSecret');
		await expect(attempt).rejects.not.toThrow('fixture-private-env-error');
		expect(f.auth).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		expect(f.secretRead()).toBe(false);
	}
	const padded = fixture('/unused', { appId: '  cli_fixture  ' });
	await padded.cli.executeLine('feishu auth login --no-browser --no-save --json', padded.io);
	expect(padded.auth).toHaveBeenCalledWith(expect.objectContaining({ appId: 'cli_fixture' }));
	expect(exchangeBody(padded).client_id).toBe('cli_fixture');
});
