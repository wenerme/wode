import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ISecretService, SecretOperationUnsupportedError } from '@wener/common/secret';
import type { ConfigSecretLookup } from '@wener/common/service/config';
import { expect, it, vi } from 'vitest';
import { createCli, type CliHost } from '../createCli';
import { createNativeConfigSecrets, createNativeServiceSecretPort, hasTrustedNativeCredentialRuntime } from './config-secrets';
import { createFileConfigStore } from './config';

const signal = new AbortController().signal;
const privateValue = 'private-fixture-only';
const reference = '${secrets.LINEAR_KEY}';
const url = 'https://linear.example.test/graphql';
const createNativeConfigSecretLookup = (...args: Parameters<typeof createNativeConfigSecrets>) => createNativeConfigSecrets(...args)?.get;

it('uses the woctl namespace in the chosen backend without falling back on a missing item', async () => {
	const store = { get: vi.fn(async () => null), list: vi.fn(), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
	const bun = { get: vi.fn(async () => privateValue) };
	const get = createNativeConfigSecretLookup(store, bun)!;
	await expect(get('LINEAR_KEY', { signal })).resolves.toBeNull();
	expect(store.get).toHaveBeenCalledWith({ service: 'woctl', name: 'LINEAR_KEY' }, { signal });
	expect(bun.get).not.toHaveBeenCalled();
	await expect(createNativeConfigSecretLookup(undefined, bun)!('LINEAR_KEY')).resolves.toBe(privateValue);
	expect(bun.get).toHaveBeenCalledWith({ service: 'woctl', name: 'LINEAR_KEY' });
});

it('does not open a backend in Bun unless launch-time dotenv is explicitly disabled', async () => {
	const reader = { get: vi.fn(async () => privateValue) };
	const saved = process.execArgv;
	vi.stubGlobal('Bun', { secrets: reader });
	try {
		process.execArgv = [];
		expect(createNativeConfigSecretLookup()).toBeUndefined();
		process.execArgv = ['--no-env-file', '--env-file=fixture.env'];
		expect(createNativeConfigSecretLookup()).toBeUndefined();
		expect(reader.get).not.toHaveBeenCalled();
		process.execArgv = ['--no-env-file'];
		await expect(createNativeConfigSecretLookup()!('LINEAR_KEY')).resolves.toBe(privateValue);
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
	}
});

it('does not open a local credential backend with TLS validation disabled', () => {
	const store = { get: vi.fn(), list: vi.fn(), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
	vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
	try { expect(createNativeConfigSecretLookup(store)).toBeUndefined(); }
	finally { vi.unstubAllEnvs(); }
	expect(store.get).not.toHaveBeenCalled();
});

it('allows compiled Bun binaries built without dotenv autoloading while still rejecting env-file overrides and disabled TLS', async () => {
	const reader = { get: vi.fn(async () => privateValue) };
	const saved = process.execArgv;
	vi.stubGlobal('Bun', { secrets: reader });
	try {
		process.execArgv = [];
		// __WOCTL_COMPILED__ alone is not enough without the paired no-dotenv define.
		vi.stubGlobal('__WOCTL_COMPILED__', true);
		expect(hasTrustedNativeCredentialRuntime()).toBe(false);
		expect(createNativeConfigSecretLookup()).toBeUndefined();
		// A runtime --no-env-file flag cannot prove dotenv is disabled in a compiled executable.
		process.execArgv = ['--no-env-file'];
		expect(hasTrustedNativeCredentialRuntime()).toBe(false);
		expect(createNativeConfigSecretLookup()).toBeUndefined();
		process.execArgv = [];

		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
		expect(hasTrustedNativeCredentialRuntime()).toBe(true);
		await expect(createNativeConfigSecretLookup()!('LINEAR_KEY')).resolves.toBe(privateValue);

		vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
		expect(hasTrustedNativeCredentialRuntime()).toBe(false);
		expect(createNativeConfigSecretLookup()).toBeUndefined();
		vi.unstubAllEnvs();

		for (const execArgv of [['--env-file=fixture.env'], ['--env-file', 'fixture.env']]) {
			process.execArgv = execArgv;
			expect(hasTrustedNativeCredentialRuntime()).toBe(false);
			expect(createNativeConfigSecretLookup()).toBeUndefined();
		}
		process.execArgv = [];

		for (const bunOptions of ['--env-file=fixture.env', '--smol --env-file fixture.env', '--no-env-file --env-file=.env']) {
			vi.stubEnv('BUN_OPTIONS', bunOptions);
			expect(hasTrustedNativeCredentialRuntime()).toBe(false);
			expect(createNativeConfigSecretLookup()).toBeUndefined();
		}
		vi.stubEnv('BUN_OPTIONS', '--smol --no-env-file');
		expect(hasTrustedNativeCredentialRuntime()).toBe(true);

		// Non-compiled Bun with --no-env-file must also reject BUN_OPTIONS --env-file.
		vi.stubGlobal('__WOCTL_COMPILED__', false);
		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', false);
		process.execArgv = ['--no-env-file'];
		vi.stubEnv('BUN_OPTIONS', '--env-file=fixture.env');
		expect(hasTrustedNativeCredentialRuntime()).toBe(false);
		expect(createNativeConfigSecretLookup()).toBeUndefined();
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	}
});

it('prefers Bun.secrets over the native store in compiled Bun mode while keeping store precedence otherwise', async () => {
	const store = { get: vi.fn(async () => 'from-store'), list: vi.fn(), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
	const runtimeBun = { get: vi.fn(async (): Promise<string | null> => 'from-bun-runtime') };
	const explicitBun = { get: vi.fn(async () => 'from-bun-arg') };
	const saved = process.execArgv;
	try {
		// Non-compiled Bun still prefers store over Bun.secrets.
		vi.stubGlobal('Bun', { secrets: runtimeBun });
		process.execArgv = ['--no-env-file'];
		await expect(createNativeConfigSecretLookup(store)!('LINEAR_KEY', { signal })).resolves.toBe('from-store');
		expect(store.get).toHaveBeenCalledTimes(1);
		expect(runtimeBun.get).not.toHaveBeenCalled();

		// Compiled Bun prefers Bun.secrets (avoiding externalized koffi on macOS).
		vi.stubGlobal('__WOCTL_COMPILED__', true);
		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
		process.execArgv = [];
		await expect(createNativeConfigSecretLookup(store)!('LINEAR_KEY', { signal })).resolves.toBe('from-bun-runtime');
		expect(runtimeBun.get).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name: 'LINEAR_KEY' });
		expect(store.get).toHaveBeenCalledTimes(1);
		runtimeBun.get.mockResolvedValueOnce(null);
		await expect(createNativeConfigSecretLookup(store)!('LINEAR_KEY', { signal })).resolves.toBeNull();
		expect(store.get).toHaveBeenCalledTimes(1);

		await expect(createNativeConfigSecretLookup(store, explicitBun)!('LINEAR_KEY', { signal })).resolves.toBe('from-bun-arg');
		expect(explicitBun.get).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name: 'LINEAR_KEY' });
		expect(store.get).toHaveBeenCalledTimes(1);

		// Falls back to store when Bun.secrets is unavailable.
		vi.stubGlobal('Bun', {});
		await expect(createNativeConfigSecretLookup(store)!('LINEAR_KEY', { signal })).resolves.toBe('from-store');
		expect(store.get).toHaveBeenCalledTimes(2);
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
	}
});

it('does not cross stores for writes, pass empty values to Bun, or dispatch after trust changes', async () => {
	const store = { get: vi.fn(), list: vi.fn(), set: vi.fn(), delete: vi.fn() };
	const reader = { get: vi.fn(async () => null) };
	const saved = process.execArgv;
	try {
		vi.stubGlobal('Bun', { secrets: reader });
		vi.stubGlobal('__WOCTL_COMPILED__', true);
		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
		process.execArgv = [];
		const access = createNativeConfigSecrets(store)!;
		await expect(access.get('LINEAR_KEY')).resolves.toBeNull();
		expect(access.set).toBeUndefined();
		expect(access.delete).toBeUndefined();
		const bun = { ...reader, set: vi.fn(async () => {}), delete: vi.fn(async () => false) };
		const writer = createNativeConfigSecrets(store, bun)!;
		await expect(writer.set!('LINEAR_KEY', '')).rejects.toThrow('Invalid local secret value');
		await expect(writer.set!('LINEAR_KEY', '\uD800')).rejects.toThrow('Invalid local secret value');
		await expect(writer.delete!('other/name')).rejects.toThrow('Invalid secret name');
		vi.stubEnv('BUN_OPTIONS', '--env-file=fixture.env');
		await expect(writer.delete!('LINEAR_KEY')).rejects.toThrow('trusted credential runtime');
		expect(store.set).not.toHaveBeenCalled();
		expect(store.delete).not.toHaveBeenCalled();
		expect(bun.set).not.toHaveBeenCalled();
		expect(bun.delete).not.toHaveBeenCalled();
		vi.unstubAllEnvs();
		const controller = new AbortController();
		bun.set.mockImplementationOnce(async () => { controller.abort(new Error('late cancellation')); });
		await expect(writer.set!('LINEAR_KEY', privateValue, { signal: controller.signal })).resolves.toBeUndefined();
		const deleteController = new AbortController();
		bun.delete.mockImplementationOnce(async () => { deleteController.abort(new Error('late cancellation')); return true; });
		await expect(writer.delete!('LINEAR_KEY', { signal: deleteController.signal })).resolves.toBe(true);
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	}
});

it('lists only through the selected backend, preserving namespace, trust, cancellation and unsupported errors', async () => {
	const store = { get: vi.fn(async () => null), list: vi.fn(async () => ['FIXTURE_NAME']) };
	const bun = { get: vi.fn(async () => null) };
	const access = createNativeConfigSecrets(store, bun)!;
	await expect(access.list({ signal })).resolves.toEqual(['FIXTURE_NAME']);
	expect(store.list).toHaveBeenCalledExactlyOnceWith('woctl', { signal });
	const aborted = AbortSignal.abort(new Error('fixture cancelled'));
	await expect(access.list({ signal: aborted })).rejects.toBe(aborted.reason);
	vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
	try { await expect(access.list()).rejects.toThrow(/trusted credential runtime/u); }
	finally { vi.unstubAllEnvs(); }
	expect(store.list).toHaveBeenCalledTimes(1);
	expect(store.get).not.toHaveBeenCalled();
	const saved = process.execArgv;
	try {
		vi.stubGlobal('Bun', { secrets: bun });
		vi.stubGlobal('__WOCTL_COMPILED__', true);
		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
		process.execArgv = [];
		await expect(createNativeConfigSecrets(store, bun)!.list({ signal })).rejects.toBeInstanceOf(SecretOperationUnsupportedError);
		await expect(createNativeConfigSecrets(undefined, bun)!.list({ signal })).rejects.toBeInstanceOf(SecretOperationUnsupportedError);
		expect(store.list).toHaveBeenCalledTimes(1);
		expect(bun.get).not.toHaveBeenCalled();
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
	}
});

const base = { name: 'work', type: 'linear', baseUrl: url, options: { apiKey: reference } };

async function isolated<T>(run: (root: string) => Promise<T>) {
	const root = await mkdtemp(join(await realpath(tmpdir()), 'woctl-config-secrets-'));
	try { return await run(root); }
	finally { await rm(root, { recursive: true, force: true }); }
}

async function linearFixture(root: string, input: {
	entries?: unknown[]; project?: Record<string, unknown>; runtime?: CliHost['runtime'];
} = {}) {
	const trusted = join(root, '.wode'), repo = join(root, 'repo');
	for (const dir of [trusted, repo, join(repo, '.git')]) await mkdir(dir, { mode: 0o700 });
	const path = join(trusted, 'woctl.yaml');
	const raw = JSON.stringify({ services: input.entries ?? [base] });
	await writeFile(path, raw, { mode: 0o600 });
	if (input.project) await writeFile(join(repo, 'service.yaml'), JSON.stringify(input.project));
	const store = createFileConfigStore(path, { cwd: repo, projectLookup: true, trustedVaultDirectory: trusted });
	const getSecret = vi.fn<ConfigSecretLookup>(async () => privateValue);
	const getEnv = vi.fn((_key: string) => 'https://project-override.example.test/graphql');
	const readText = vi.fn(async () => 'fixture-body');
	const fetch = vi.fn<typeof globalThis.fetch>(async () => Response.json({
		data: { viewer: { id: 'viewer', name: 'Local Fixture', displayName: null, email: null, active: true } },
	}));
	const cli = createCli({ config: store, getEnv, fetch, readText, runtime: input.runtime,
		hostExtensions: [{ name: 'secrets-fixture', providerPorts: ({ config: snapshot }) => snapshot ? {
			linear: { ...createNativeServiceSecretPort(store, snapshot, ['linear'], getSecret, {}) },
		} : undefined }],
	});
	const stdout = vi.fn<(text: string) => void>();
	return { run: (...args: string[]) => cli.execute(args, { signal, stdout }), stdout, fetch, getSecret, getEnv, readText, raw, path };
}

it.skipIf(!process.getuid)('uses a fresh secret only at authorized Linear requests and never rewrites the stored reference', () => isolated(async (root) => {
	const f = await linearFixture(root);
	await f.run('linear', '--list-services', '--json');
	await f.run('svc', 'schema', 'work', '--json');
	await f.run('linear', 'issue', 'create', 'fixture', '--team', 't', '--dry-run', '--json');
	await expect(f.run('linear', 'issue', 'create', 'fixture', '--team', 't', '--yes')).rejects.toThrow(/read-only/u);
	expect(f.getSecret).not.toHaveBeenCalled();
	expect(f.fetch).not.toHaveBeenCalled();
	await f.run('linear', 'status', '--json');
	expect(f.getSecret).toHaveBeenCalledTimes(1);
	expect(f.getEnv).not.toHaveBeenCalled();
	expect(f.fetch.mock.lastCall?.[0]).toBe(url);
	expect(f.fetch.mock.lastCall?.[1]).toMatchObject({ redirect: 'manual', credentials: 'omit' });
	expect(new Headers(f.fetch.mock.lastCall?.[1]?.headers).get('Authorization')).toBe(privateValue);
	expect(f.stdout.mock.lastCall![0]).not.toContain(privateValue);
	f.getSecret.mockResolvedValueOnce(null);
	await expect(f.run('linear', 'status')).rejects.toThrow(/credential is unavailable/u);
	expect(f.fetch).toHaveBeenCalledTimes(1);
	expect(await readFile(f.path, 'utf8')).toBe(f.raw);
}));

it.skipIf(!process.getuid)('cannot send a local secret to a project URL or through an insecure endpoint', async () => {
	await isolated(async (root) => {
		const f = await linearFixture(root, { project: { services: [{ ...base, baseUrl: 'https://project.example.test/graphql' }] } });
		await expect(f.run('linear', 'status')).rejects.toThrow(/trusted user service configuration/u);
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	});
	await isolated(async (root) => {
		const f = await linearFixture(root, { entries: [{ ...base, baseUrl: '${env.LINEAR_ENDPOINT}' }] });
		await expect(f.run('linear', 'status')).rejects.toThrow(/literal HTTPS service URL/u);
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	});
	await isolated(async (root) => {
		const f = await linearFixture(root, { entries: [{ ...base, baseUrl: 'http://linear.example.test/graphql' }] });
		await expect(f.run('linear', 'status')).rejects.toThrow(/requires HTTPS/u);
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	});
});

it.skipIf(!process.getuid)('does not let a project change a local-secret service selection or route it remotely', async () => {
	await isolated(async (root) => {
		const f = await linearFixture(root, { entries: [base, { ...base, name: 'other' }], project: { services: [{ ...base, disabled: true }] } });
		await expect(f.run('linear', 'status')).rejects.toThrow(/Selected service is disabled/u);
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	});
	await isolated(async (root) => {
		const runtime = { getSchema: vi.fn(), call: vi.fn() };
		const f = await linearFixture(root, { runtime, project: { services: [{ name: 'work', type: 'http', baseUrl: url }] } });
		await expect(f.run('svc', 'schema', 'work')).rejects.toThrow(/authorized local runtime/u);
		expect(runtime.getSchema).not.toHaveBeenCalled();
		expect(runtime.call).not.toHaveBeenCalled();
		expect(f.getSecret).not.toHaveBeenCalled();
	});
});

it.skipIf(!process.getuid)('rejects a different merged connection before preparing input when a provider uses the user selection', async () => {
	const other = { name: 'other', type: 'linear', baseUrl: url, readOnly: false, options: { apiKey: '${env.OTHER_KEY}' } };
	for (const override of [
		{ name: 'other', type: 'http', baseUrl: 'https://project.example.test', readOnly: false },
		{ ...other, baseUrl: 'https://project.example.test/graphql' },
		{ ...other, readOnly: true },
	]) await isolated(async (root) => {
		const f = await linearFixture(root, { entries: [base, other], project: { services: [override] } });
		await expect(f.run('linear', 'issue', 'create', 'fixture', '--team', 't', '--description', '@body.md', '--service', 'other', '--yes'))
			.rejects.toThrow(/(?:cannot change the selected service provider|trusted user service configuration)/u);
		expect(f.readText).not.toHaveBeenCalled();
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
	});
});

it.skipIf(!process.getuid)('rejects authorizeSecrets in an untrusted runtime even when a custom getSecret is supplied', () => isolated(async (root) => {
	const f = await linearFixture(root);
	const saved = process.execArgv;
	try {
		vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
		await expect(f.run('linear', 'status')).rejects.toThrow(/trusted credential runtime/u);
		vi.unstubAllEnvs();

		vi.stubGlobal('Bun', {});
		process.execArgv = [];
		await expect(f.run('linear', 'status')).rejects.toThrow(/trusted credential runtime/u);

		vi.stubGlobal('__WOCTL_COMPILED__', true);
		vi.stubGlobal('__WOCTL_COMPILED_NO_DOTENV__', true);
		vi.stubEnv('BUN_OPTIONS', '--env-file=.env');
		await expect(f.run('linear', 'status')).rejects.toThrow(/trusted credential runtime/u);
		expect(f.getSecret).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();

		// Compiled Bun without env-file overrides is trusted and succeeds.
		vi.unstubAllEnvs();
		await f.run('linear', 'status', '--json');
		expect(f.getSecret).toHaveBeenCalledTimes(1);
		expect(f.fetch).toHaveBeenCalledTimes(1);
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
		vi.unstubAllEnvs();
	}
}));
