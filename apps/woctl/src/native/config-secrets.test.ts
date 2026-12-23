import type { ISecretService } from '@wener/common/secret';
import { expect, it, vi } from 'vitest';
import { createSecretCommand } from '../commands/secret';
import { createCli } from '../createCli';
import { createNativeConfigSecretLookup, hasTrustedNativeCredentialRuntime } from './config-secrets';

const signal = new AbortController().signal;
const privateValue = 'private-fixture-only';

it('uses the woctl namespace in the chosen backend without falling back on a missing item', async () => {
	const store = { get: vi.fn(async () => null), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
	const bun = { get: vi.fn(async () => privateValue) };
	const get = createNativeConfigSecretLookup(store, bun)!;
	await expect(get('VAULT_FIXTURE', { signal })).resolves.toBeNull();
	expect(store.get).toHaveBeenCalledWith({ service: 'woctl', name: 'VAULT_FIXTURE' }, { signal });
	expect(bun.get).not.toHaveBeenCalled();
	await expect(createNativeConfigSecretLookup(undefined, bun)!('VAULT_FIXTURE')).resolves.toBe(privateValue);
	expect(bun.get).toHaveBeenCalledWith({ service: 'woctl', name: 'VAULT_FIXTURE' });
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
		await expect(createNativeConfigSecretLookup()!('VAULT_FIXTURE')).resolves.toBe(privateValue);
	} finally {
		process.execArgv = saved;
		vi.unstubAllGlobals();
	}
});

it('does not open a local credential backend with TLS validation disabled', () => {
	const store = { get: vi.fn(), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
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
	const store = { get: vi.fn(async () => 'from-store'), create: vi.fn(), delete: vi.fn() } satisfies ISecretService;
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

it('creates an exact local value without config, argv plaintext or standard output containing the value', async () => {
	const config = { load: vi.fn(async () => { throw new Error('No config is available'); }), save: vi.fn() };
	const store = { get: vi.fn(), create: vi.fn(async () => {}), delete: vi.fn() } satisfies ISecretService;
	const readBytes = vi.fn(async () => new TextEncoder().encode(`${privateValue}\n`));
	const cli = createCli({ config, commands: [createSecretCommand(store)], readBytes });
	const stdout = vi.fn<(text: string) => void>();
	await expect(cli.execute(['secret', 'create', 'VAULT_FIXTURE', '--input', 'literal'], { signal, stdout })).rejects.toThrow(/--input/u);
	await expect(cli.execute(['secret', 'create', 'VAULT_FIXTURE', '--input', '-'], { signal, stdout, term: { stdinIsTTY: true } }))
		.rejects.toThrow(/Do not type a secret/u);
	expect(readBytes).not.toHaveBeenCalled();
	await cli.execute(['secret', 'create', 'VAULT_FIXTURE', '--input', '-', '--json'], { signal, stdout });
	expect(store.create).toHaveBeenCalledExactlyOnceWith({ service: 'woctl', name: 'VAULT_FIXTURE' }, `${privateValue}\n`, { signal });
	expect(config.load).not.toHaveBeenCalled();
	expect(stdout.mock.lastCall![0]).not.toContain(privateValue);
	store.create.mockRejectedValueOnce(new Error(privateValue));
	await expect(cli.execute(['secret', 'create', 'VAULT_FIXTURE', '--input', '-'], { signal, stdout })).rejects.toThrow('existing secrets are never overwritten');
});
