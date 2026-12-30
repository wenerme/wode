import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveCliContext } from 'common/context';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCli } from '../createCli';
import { createFileConfigStore } from './config';
import { createNativeVaultHost } from './vault';

const origin = 'https://vault.example.test';
const service = { name: 'team', type: 'vault', baseUrl: origin };
const document = (entry: typeof service & { options?: Record<string, unknown> } = service) => JSON.stringify({ services: [entry] });
const bytes = new TextEncoder().encode('synthetic-only');

describe.skipIf(!process.getuid)('native Vault host', () => {
	let root: string;
	let trusted: string;
	let cwd: string;
	let base: string;
	let overlay: string;
	let output: string;
	let signal: AbortSignal;

	beforeEach(async () => {
		root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-vault-'));
		trusted = join(root, '.wode');
		cwd = join(root, 'repo');
		base = join(trusted, 'woctl.yaml');
		overlay = join(trusted, 'woctl.local.yaml');
		output = join(root, 'output');
		signal = new AbortController().signal;
		for (const dir of [trusted, cwd, join(cwd, '.git'), output]) await mkdir(dir, { mode: 0o700 });
		await writeFile(base, document(), { mode: 0o600 });
	});

	afterEach(async () => {
		await rm(root, { recursive: true, force: true });
	});

	function fixture(path = base, env: NodeJS.ProcessEnv = {}, getSecret?: Parameters<typeof createNativeVaultHost>[2]) {
		const store = createFileConfigStore(path, { cwd, projectLookup: true, trustedVaultDirectory: trusted });
		const host = createNativeVaultHost(store, env, getSecret);
		return { store, host, prepare: host.prepareSecretFile! };
	}

	async function load(path = base, env: NodeJS.ProcessEnv = {}) {
		const { store, host } = fixture(path, env);
		const snapshot = await store.load();
		const config = resolveCliContext(snapshot).configuredServices.team;
		const authorize = async (input = snapshot, selected = config) =>
			host.connection(input).authorize({ name: 'team', config: selected });
		return { snapshot, config, authorize };
	}

	it('binds authority to the original load and the enabled service, not a clone or a caller alias', async () => {
		const { snapshot, config, authorize } = await load(base, { VAULT_NAMESPACE: 'inherited', BAO_NAMESPACE: 'inherited' });
		const scope = await authorize();
		expect(scope.authorizeOrigin(origin, undefined)).toBe(true);
		expect(scope.authorizeOrigin('https://other.example.test', undefined)).toBe(false);
		expect(scope.authorizeOrigin(origin, 'team')).toBe(false);
		await expect(authorize(structuredClone(snapshot))).rejects.toThrow();
		await expect(authorize(snapshot, { ...config, provider: 'openbao', type: 'openbao' })).rejects.toThrow();
		snapshot.services.team.baseUrl = 'https://other.example.test';
		await expect(authorize()).rejects.toThrow();
	});

	it('selects the trusted context over the base and refuses a disabled context entry', async () => {
		const local = { ...service, type: 'openbao', baseUrl: 'https://local.example.test', options: { namespace: 'team/dev' } };
		await writeFile(overlay, document(local), { mode: 0o600 });
		const { snapshot, config, authorize } = await load();
		const scope = await authorize();
		expect(scope.authorizeOrigin(local.baseUrl, 'team/dev')).toBe(true);
		expect(scope.authorizeOrigin(origin, 'team/dev')).toBe(false);
		expect(scope.authorizeOrigin(local.baseUrl, undefined)).toBe(false);
		expect(scope.authorizeOrigin(local.baseUrl, 'team')).toBe(false);
		expect(scope.authorizeOrigin(local.baseUrl, 'team/prod')).toBe(false);
		await expect(authorize(snapshot, { ...config, options: { namespace: 'team/prod' } })).rejects.toThrow();
		await writeFile(overlay, JSON.stringify({ services: [{ ...local, disabled: true }] }));
		await expect((await load()).authorize()).rejects.toThrow();
	});

	it.each(['vault', 'openbao'])('rejects a project %s default even when it selects the trusted service', async (key) => {
		await writeFile(join(cwd, 'service.yaml'), JSON.stringify({ defaults: { services: { [key]: 'team' } } }));
		await expect((await load()).authorize()).rejects.toThrow();
	});

	it('rejects a project override even when a trusted context masks it', async () => {
		await writeFile(join(cwd, 'service.yaml'), document({ ...service, baseUrl: 'https://project.example.test' }));
		const project = await load();
		expect(project.config.baseUrl).toBe('https://project.example.test');
		await expect(project.authorize()).rejects.toThrow();
		await writeFile(overlay, document(), { mode: 0o600 });
		const masked = await load();
		expect(masked.config.baseUrl).toBe(origin);
		await expect(masked.authorize()).rejects.toThrow();
	});

	it('does not let a project hide one of two Vault candidates to make a write unambiguous', async () => {
		const alternate = { ...service, name: 'alternate', readOnly: false, options: {
			mounts: { apps: { path: 'apps', engine: 'kv', version: 2 } },
		} };
		await writeFile(base, JSON.stringify({ services: [service, alternate] }));
		await writeFile(join(cwd, 'service.yaml'), JSON.stringify({ services: [{ ...service, disabled: true }] }));
		const { store, host } = fixture();
		const fetch = vi.fn<typeof globalThis.fetch>();
		const cli = createCli({ config: store, vault: host, fetch });
		const stdout = vi.fn<(value: string) => void>();
		const io = { signal, stdout, stdoutStream: new WritableStream<Uint8Array>() };
		await cli.execute(['vault', '--list-services', '--json'], io);
		expect(JSON.parse(stdout.mock.lastCall![0]).map((row: { name: string }) => row.name).sort()).toEqual(['alternate', 'team']);
		await expect(cli.execute(['vault', 'kv', 'delete', 'apps', 'db', '--yes'], io)).rejects.toThrow(/Select one vault service/u);
		expect(fetch).not.toHaveBeenCalled();
	});

	it('never delegates an originally Vault service to a remote runtime when a project changes its provider', async () => {
		await writeFile(join(cwd, 'service.yaml'), document({ ...service, type: 'http' }));
		const { store } = fixture();
		const runtime = { getSchema: vi.fn(async () => ({ tools: { kvRead: { inputSchema: {} } } })), call: vi.fn() };
		const cli = createCli({ config: store, runtime });
		await expect(cli.execute(['svc', 'call', 'team', 'kvRead'], { signal, stdout: vi.fn() })).rejects.toThrow(/authorized local runtime/u);
		expect(runtime.getSchema).not.toHaveBeenCalled();
		expect(runtime.call).not.toHaveBeenCalled();
	});

	it('does not read project dotenv for the origin or token', async () => {
		await writeFile(join(cwd, '.env'), 'FIXTURE_URL=https://project.example.test\nFIXTURE_TOKEN=project-only\n');
		await writeFile(base, document({ ...service, baseUrl: '${env.FIXTURE_URL}' }));
		await expect((await load()).authorize()).rejects.toThrow();
		const scope = await (await load(base, { FIXTURE_URL: origin })).authorize();
		expect(scope.authorizeOrigin(origin, undefined)).toBe(true);
		expect(scope.getEnv!('FIXTURE_TOKEN')).toBeUndefined();
		const injected = await (await load(base, { FIXTURE_URL: origin, FIXTURE_TOKEN: 'injected' })).authorize();
		expect(injected.getEnv!('FIXTURE_TOKEN')).toBe('injected');
	});

	it.each([{ baseUrl: 'http://127.0.0.1:8200' }, { options: { namespace: '' } }, { options: { namespace: 'team/../dev' } },
		{ options: { namespace: '${env.FIXTURE_NAMESPACE}' } }, { options: { namespace: 'team\ndev' } }])(
		'refuses non-HTTPS origins and invalid or interpolated namespaces: %j',
		async (override) => {
			await writeFile(base, document({ ...service, ...override }));
			await expect((await load(base, { FIXTURE_NAMESPACE: 'team/dev' })).authorize()).rejects.toThrow();
		},
	);

	it('uses the configured namespace on authorized CLI and generic calls, not for discovery or health', async () => {
		const namespace = 'team/dev';
		const token = 'fixture-token';
		const credentials = { username: 'fixture-user', password: 'fixture-password' };
		await writeFile(base, document({ ...service, options: {
			namespace, auth: { method: 'token', token: '${secrets.FIXTURE_VAULT_TOKEN}' },
			mounts: { db: { path: 'database', engine: 'database', roles: { ro: { name: 'reader', kind: 'static' } } } },
		} }));
		const getSecret = vi.fn(async () => token);
		const { store, host } = fixture(base, { VAULT_NAMESPACE: 'wrong', BAO_NAMESPACE: 'wrong' }, getSecret);
		const fetch = vi.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(Response.json({ initialized: true, sealed: false, standby: false }))
			.mockResolvedValueOnce(Response.json({ data: { policies: ['fixture'], ttl: 60, renewable: false } }))
			.mockResolvedValueOnce(Response.json({ data: credentials }))
			.mockResolvedValueOnce(Response.json({ errors: ['permission denied'] }, { status: 403 }));
		const cli = createCli({ config: store, vault: host, fetch,
			hostExtensions: [{ name: 'vault', providerPorts: ({ config }) => config ? { vault: host.connection(config) } : undefined }],
		});
		const stdout = vi.fn<(value: string) => void>();
		const io = { signal, stdout };
		await cli.execute(['vault', 'mounts', '--service', 'team', '--json'], io);
		expect(fetch).not.toHaveBeenCalled();
		expect(getSecret).not.toHaveBeenCalled();
		await cli.execute(['vault', 'status', '--service', 'team', '--json'], io);
		expect(getSecret).not.toHaveBeenCalled();
		await cli.execute(['svc', 'call', 'team', 'whoami', '--json'], io);
		const target = join(output, 'db.json');
		await cli.execute(['vault', 'database', 'static-creds', 'db', 'ro', '--service', 'team', '--secret-out', target], io);
		expect(JSON.parse(await readFile(target, 'utf8'))).toEqual({ credentials });
		await expect(cli.execute(['vault', 'whoami', '--service', 'team', '--json'], io)).rejects.toMatchObject({ status: 403 });
		expect(fetch.mock.calls.map(([url, request]) => {
			const headers = new Headers(request?.headers);
			return [url, headers.get('X-Vault-Namespace'), headers.get('X-Vault-Token'), request?.redirect];
		})).toEqual([
			[`${origin}/v1/sys/health`, null, null, 'error'],
			[`${origin}/v1/auth/token/lookup-self`, namespace, token, 'error'],
			[`${origin}/v1/database/static-creds/reader`, namespace, token, 'error'],
			[`${origin}/v1/auth/token/lookup-self`, namespace, token, 'error'],
		]);
		expect(getSecret).toHaveBeenCalledTimes(3);
		expect(stdout.mock.calls.flat().join('')).not.toContain(token);
		expect(stdout.mock.calls.flat().join('')).not.toContain(credentials.password);
	});

	it.each([
		{ baseUrl: origin, reason: 'untrusted or changed configuration source' },
		{ baseUrl: 'http://127.0.0.1:8200', reason: 'invalid HTTPS origin or namespace' },
	])('reports $reason on Vault and local svc calls before token lookup or fetch', async ({ baseUrl, reason }) => {
		const entry = { ...service, baseUrl, options: { namespace: 'team/dev', auth: { method: 'token', token: '${secrets.FIXTURE_VAULT_TOKEN}' } } };
		await writeFile(base, document(entry));
		if (baseUrl === origin) {
			await writeFile(join(cwd, 'service.yaml'), document({ ...entry, options: { ...entry.options, namespace: 'team/prod' } }));
		}
		const getSecret = vi.fn(async () => 'fixture-token');
		const { store, host } = fixture(base, {}, getSecret);
		const fetch = vi.fn<typeof globalThis.fetch>();
		const cli = createCli({ config: store, vault: host, fetch,
			hostExtensions: [{ name: 'vault', providerPorts: ({ config }) => config ? { vault: host.connection(config) } : undefined }],
		});
		const stdout = vi.fn();
		for (const args of [['vault', 'whoami', '--service', 'team'], ['svc', 'call', 'team', 'whoami', '--json']]) {
			await expect(cli.execute(args, { signal, stdout })).rejects.toMatchObject({ message: `Vault connection not authorized: ${reason}` });
		}
		expect(stdout).not.toHaveBeenCalled();
		expect(getSecret).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each(['disabled TLS', 'Bun automatic dotenv', 'Bun explicit dotenv'])('rejects %s for every credential source before lookup or connecting', async (mode) => {
		const execArgv = process.execArgv;
		vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', mode === 'disabled TLS' ? '0' : '1');
		if (mode !== 'disabled TLS') {
			vi.stubGlobal('Bun', {});
			process.execArgv = mode === 'Bun automatic dotenv' ? [] : ['--no-env-file', '--env-file=fixture.env'];
		}
		try {
			const getSecret = vi.fn(async () => 'fixture-secret');
			const getEnv = vi.fn((key: string) => key === 'FIXTURE_ORIGIN' ? origin : 'fixture-token');
			const env = { get FIXTURE_ORIGIN() { return getEnv('FIXTURE_ORIGIN'); }, get FIXTURE_TOKEN() { return getEnv('FIXTURE_TOKEN'); } };
			const { store, host } = fixture(base, env, getSecret);
			const fetch = vi.fn<typeof globalThis.fetch>();
			const cli = createCli({ config: store, vault: host, fetch });
			for (const token of ['fixture-literal', '${env.FIXTURE_TOKEN}', '${secrets.FIXTURE_TOKEN}']) {
				await writeFile(base, document({ ...service, baseUrl: token.startsWith('${secrets.') ? origin : '${env.FIXTURE_ORIGIN}',
					options: { auth: { method: 'token', token } },
				}));
				await expect(cli.execute(['vault', 'whoami', '--service', 'team'], { signal, stdout: vi.fn() })).rejects.toMatchObject({
					message: 'Vault connection not authorized: untrusted credential runtime',
				});
			}
			expect(getEnv).not.toHaveBeenCalled();
			expect(getSecret).not.toHaveBeenCalled();
			expect(fetch).not.toHaveBeenCalled();
		} finally {
			process.execArgv = execArgv;
			vi.unstubAllGlobals();
			vi.unstubAllEnvs();
		}
	});

	it('does not trust an explicit config outside the trusted directory or links to it', async () => {
		const outside = join(cwd, 'custom.yaml');
		await rename(base, outside);
		await expect((await load(outside)).authorize()).rejects.toThrow();
		await symlink(outside, base);
		await expect((await load()).authorize()).rejects.toThrow();
		await rm(base);
		await writeFile(base, document(), { mode: 0o600 });
		await symlink(outside, overlay);
		await expect((await load()).authorize()).rejects.toThrow();
	});

	it('rechecks both source digests and the absence of an implicit overlay', async () => {
		const first = await load();
		await writeFile(base, `${document()}\n`);
		await expect(first.authorize()).rejects.toThrow();
		const second = await load();
		await writeFile(overlay, document(), { mode: 0o600 });
		await expect(second.authorize()).rejects.toThrow();
		const third = await load();
		await writeFile(overlay, `${document()}\n`);
		await expect(third.authorize()).rejects.toThrow();
	});

	it('refuses group-writable sources and other-writable configuration directories', async () => {
		const { authorize } = await load();
		await chmod(base, 0o620);
		await expect(authorize()).rejects.toThrow();
		await chmod(base, 0o600);
		await chmod(trusted, 0o702);
		await expect(authorize()).rejects.toThrow();
	});

	it('preflights without creation and creates the secret exclusively at 0600', async () => {
		const { prepare } = fixture();
		const target = join(output, 'secret');
		const file = await prepare(target, { signal });
		expect(await readdir(output)).toEqual([]);
		await file.write(bytes, { signal });
		expect((await stat(target)).mode & 0o777).toBe(0o600);
		await expect(prepare(target, { signal })).rejects.toThrow();
		await expect(file.write(new Uint8Array(), { signal })).rejects.toThrow();
		expect(await readFile(target, 'utf8')).toBe('synthetic-only');
	});

	it('rejects unspecified paths, missing parents, links and a target planted after preflight', async () => {
		const { prepare } = fixture();
		const target = join(output, 'target');
		const link = join(output, 'link');
		await symlink(target, link);
		for (const path of ['', '  ', '-', join(output, 'missing', 'secret'), link]) {
			await expect(prepare(path, { signal })).rejects.toThrow('Vault secret output unavailable');
		}
		expect(await readdir(output)).toEqual(['link']);
		const file = await prepare(target, { signal });
		await writeFile(target, 'existing');
		await expect(prepare(link, { signal })).rejects.toThrow();
		await expect(file.write(bytes, { signal })).rejects.toThrow('Vault secret output failed');
		expect(await readFile(target, 'utf8')).toBe('existing');
	});

	it('revalidates directory permissions and identity without delivering bytes to a replacement', async () => {
		const { prepare } = fixture();
		const target = join(output, 'secret');
		const file = await prepare(target, { signal });
		await chmod(output, 0o720);
		await expect(prepare(target, { signal })).rejects.toThrow();
		await expect(file.write(bytes, { signal })).rejects.toThrow();
		await chmod(output, 0o700);
		const next = await prepare(target, { signal });
		const original = join(root, 'original');
		await rename(output, original);
		await mkdir(output, { mode: 0o700 });
		await expect(next.write(bytes, { signal })).rejects.toThrow('Vault secret output failed');
		expect(await readdir(original)).toEqual([]);
		expect(await readdir(output)).toEqual([]);
	});
});
