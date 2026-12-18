import type { ISecretService } from '@wener/common/secret';
import { expect, it, vi } from 'vitest';
import { createSecretCommand } from '../commands/secret';
import { createCli } from '../createCli';
import { createNativeConfigSecretLookup } from './config-secrets';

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
