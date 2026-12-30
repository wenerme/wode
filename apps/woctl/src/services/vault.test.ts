import type { CliContext } from '@wener/common/cli';
import type { ServiceRuntimeClient } from '@wener/common/service/runtime';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { type CliHost, createCli } from '../createCli';
import type { CliVaultHost } from './vault';

const token = 'fixture-token-only-in-headers';
const secret = 'fixture-secret-value';
const dbCreds = { username: 'fixture-user', password: secret };
const leaseId = 'team/db/creds/mysql-reader/FixtureLease123';

function fixture({ readOnly = true, runtime, reveal = false, failOutput = false }: {
	readOnly?: boolean; runtime?: ServiceRuntimeClient; reveal?: boolean; failOutput?: boolean;
} = {}) {
	const getEnv = vi.fn((name: string) => (name === 'TEST_VAULT_TOKEN' ? token : undefined));
	const authorizeOrigin = vi.fn((origin: string) => origin === 'https://vault.example.test');
	const authorize = vi.fn(() => ({ getEnv, authorizeOrigin }));
	const write = vi.fn(async (_content: Uint8Array) => {});
	const prepareSecretFile = vi.fn(async (_path: string) => ({ write }));
	const byteOutput = vi.fn<(bytes: Uint8Array) => void>();
	const readBytes = vi.fn(async () => new TextEncoder().encode('{"password":"fixture-new-value"}'));
	const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => {
		const path = new URL(String(url));
		if (path.pathname === '/v1/sys/health')
			return Response.json({ initialized: true, sealed: false, standby: true }, { status: 429 });
		if (path.pathname === '/v1/auth/token/lookup-self')
			return Response.json({ data: { id: token, accessor: secret, policies: ['apps'], ttl: 60, renewable: true } });
		if (path.pathname === '/v1/team/db/static-creds/mysql-reporting') return Response.json({ data: { ...dbCreds, ttl: 6 } });
		if (path.pathname === '/v1/team/db/creds/mysql-reader') return Response.json({ data: dbCreds, lease_id: leaseId, lease_duration: 60, renewable: true });
		if (path.pathname === `/v1/sys/leases/revoke/${leaseId}`) return new Response(null, { status: 204 });
		if (path.searchParams.get('list')) return Response.json({ data: { keys: ['db', 'archive/'] } });
		if (init?.method === 'GET')
			return Response.json({ data: { data: { password: secret, terminal: '\x1b[31m' }, metadata: { version: 7 } } });
		return Response.json({ data: { version: 8 } });
	});
	const vault: CliVaultHost = {
		connection: () => ({ authorize }), prepareSecretFile,
		prepareSecretStdout: () => reveal ? { write: async (bytes) => { if (failOutput) throw new Error(secret); byteOutput(bytes); } } : undefined,
	};
	const host: CliHost = {
		config: createMemoryCliConfigStore({ services: [{ name: 'secrets', type: 'openbao', readOnly,
			baseUrl: 'https://vault.example.test', options: {
				auth: { method: 'token', token: '${env.TEST_VAULT_TOKEN}' },
				mounts: {
					apps: { path: 'team/apps', engine: 'kv', version: 2 }, legacy: { path: 'legacy', engine: 'kv', version: 1 },
					db: { path: 'team/db', engine: 'database', roles: {
						reader: { name: 'mysql-reader', kind: 'dynamic' }, reporting: { name: 'mysql-reporting', kind: 'static' },
					} },
				},
			},
		}] }),
		vault, fetch, runtime, readBytes,
		hostExtensions: [{ name: 'test-vault', providerPorts: () => ({ vault: { authorize } }) }],
		getEnv: () => { throw new Error('The general environment must not resolve Vault configuration'); },
	};
	const cli = createCli(host);
	const stdout = vi.fn<(text: string) => void>();
	const stderr = vi.fn<(text: string) => void>();
	const io: CliContext = { stdout, stderr, signal: new AbortController().signal,
		stdoutStream: new WritableStream({
			async write(bytes) {
				if (failOutput) throw new Error(secret);
				byteOutput(bytes);
			},
		}), outputDefaults: { format: 'json', compact: true } };
	return { cli, run: (...args: string[]) => cli.execute(args, io), stdout, stderr, byteOutput, fetch, getEnv, authorize, readBytes, prepareSecretFile, write };
}

describe('Vault CLI', () => {
	it('discovers only metadata tools and reads local mounts without a transport or token', async () => {
		const { cli, run, fetch, stdout, getEnv, authorize } = fixture();
		await run('vault', '--list-services', '--json');
		expect(JSON.parse(stdout.mock.lastCall![0])).toEqual([expect.objectContaining({ name: 'secrets', provider: 'vault' })]);
		await run('vault', 'mounts', '--json', '--service', 'secrets');
		expect(JSON.parse(stdout.mock.lastCall![0])).toContainEqual({ alias: 'apps', path: 'team/apps', engine: 'kv', version: 2 });
		await run('svc', 'schema', 'secrets', '--json');
		const provider = cli.catalog().providers.find((item) => item.name === 'vault');
		expect(Object.keys(provider?.contract?.methods ?? {}).sort()).toEqual(['kvList', 'kvMetadata', 'status', 'whoami']);
		expect(JSON.stringify(provider)).not.toContain('kvRead');
		expect(fetch).not.toHaveBeenCalled();
		expect(authorize).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	});

	it('reports an unauthenticated standby; generic whoami strips credentials', async () => {
		const { run, fetch, stdout, getEnv } = fixture();
		await run('vault', 'status', '--json');
		expect(JSON.parse(stdout.mock.lastCall![0])).toMatchObject({ httpStatus: 429, standby: true });
		expect(new Headers(fetch.mock.lastCall?.[1]?.headers).has('X-Vault-Token')).toBe(false);
		expect(getEnv).not.toHaveBeenCalled();
		await run('svc', 'call', 'secrets', 'whoami', '--json');
		expect(JSON.parse(stdout.mock.lastCall![0])).toEqual({ policies: ['apps'], ttlSeconds: 60, renewable: true });
		expect(stdout.mock.lastCall![0]).not.toContain(token);
		expect(stdout.mock.lastCall![0]).not.toContain(secret);
	});

	it('does not treat JSON output, an ordinary host, or an unknown tool as permission to read values', async () => {
		const { run, fetch, getEnv, authorize } = fixture();
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--json')).rejects.toThrow(/--secret-out FILE/u);
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--reveal')).rejects.toThrow(/does not allow/u);
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--stdout')).rejects.toThrow(/Unknown option: --stdout/u);
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--mask')).rejects.toThrow(/Unknown option: --mask/u);
		await expect(run('svc', 'call', 'secrets', 'kvRead', '--input', '{"mount":"apps","path":"db"}')).rejects.toThrow();
		expect(authorize).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	});

	it('writes a named field verbatim to the protected file port without normal stdout', async () => {
		const { run, fetch, stdout, stderr, write, prepareSecretFile } = fixture();
		await run('vault', 'kv', 'get', 'apps', 'db', '--version', '7', '--field', 'password', '--secret-out', './fixture-output');
		expect(prepareSecretFile).toHaveBeenCalledWith('./fixture-output', expect.anything());
		expect(fetch.mock.lastCall?.[0]).toBe('https://vault.example.test/v1/team/apps/data/db?version=7');
		expect(new TextDecoder().decode(write.mock.lastCall![0])).toBe(secret);
		expect(stdout).not.toHaveBeenCalled();
		expect(stderr).not.toHaveBeenCalled();
	});

	it('prints only explicitly authorized secret JSON and escapes terminal controls', async () => {
		const { run, byteOutput, stdout, fetch } = fixture({ reveal: true });
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--reveal', '--json')).rejects.toThrow(/presentation flags/u);
		expect(fetch).not.toHaveBeenCalled();
		await run('vault', 'kv', 'get', 'apps', 'db', '--field', 'terminal', '--reveal');
		const output = new TextDecoder().decode(byteOutput.mock.lastCall![0]);
		expect(output).not.toContain('\x1b');
		expect(JSON.parse(output)).toBe('\x1b[31m');
		expect(stdout).not.toHaveBeenCalled();
	});

	it('checks risk, data source and CAS before opening input or resolving credentials', async () => {
		const f = fixture({ readOnly: false });
		const put = ['vault', 'kv', 'put', 'apps', 'db'];
		await expect(f.run(...put, '--cas', '7', '--input', '@fixture', '--yes')).rejects.toThrow(/confirm-high-risk/u);
		await expect(f.run(...put, '--input', '@fixture', '--yes', '--confirm-high-risk')).rejects.toThrow(/CAS/u);
		await expect(f.run(...put, '--cas', '7', '--input', '{}', '--yes', '--confirm-high-risk')).rejects.toThrow(/--input @file/u);
		await expect(f.run('vault', 'kv', 'patch', 'legacy', 'db', '--cas', '7', '--input', '@fixture', '--yes')).rejects.toThrow(/KV v2/u);
		expect(f.readBytes).not.toHaveBeenCalled();
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		await f.run(...put, '--cas', '7', '--input', '@fixture', '--yes', '--confirm-high-risk', '--json');
		expect(f.readBytes).toHaveBeenCalledOnce();
		expect(f.fetch.mock.lastCall?.[1]).toMatchObject({ method: 'POST' });
		expect(JSON.parse(String(f.fetch.mock.lastCall?.[1]?.body))).toMatchObject({ data: { password: 'fixture-new-value' }, options: { cas: 7 } });
		expect(JSON.parse(new TextDecoder().decode(f.byteOutput.mock.lastCall![0]))).toEqual({ version: 8 });
		const readOnly = fixture();
		await expect(readOnly.run('vault', 'kv', 'delete', 'apps', 'db', '--yes')).rejects.toThrow(/read-only/u);
		expect(readOnly.authorize).not.toHaveBeenCalled();
	});

	it('reports delivery failure separately from an accepted write and does not replay it', async () => {
		const { run, fetch, stdout } = fixture({ readOnly: false, failOutput: true });
		const result = await run('vault', 'kv', 'delete', 'apps', 'db', '--yes').catch((error) => error);
		expect(String(result)).toContain('Vault applied the change, but its summary was not delivered');
		expect(String(result)).not.toContain(secret);
		expect(fetch).toHaveBeenCalledOnce();
		expect(stdout).not.toHaveBeenCalled();
	});

	it('refuses an independent remote schema or a remote-to-local fallback', async () => {
		const runtime = { getSchema: vi.fn(async () => ({ tools: { kvRead: { inputSchema: {} } } })), call: vi.fn() };
		const { run, fetch, getEnv } = fixture({ runtime });
		await expect(run('svc', 'schema', 'secrets', '--json')).rejects.toThrow(/authorized local runtime/u);
		await expect(run('vault', 'kv', 'get', 'apps', 'db', '--secret-out', './fixture-output')).rejects.toThrow(/authorized local host/u);
		expect(runtime.getSchema).not.toHaveBeenCalled();
		expect(runtime.call).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	});

	it('reads a static database role on a read-only service into a prepared private file only', async () => {
		const f = fixture({ reveal: true });
		const args = ['vault', 'database', 'static-creds', 'db', 'reporting'];
		await expect(f.run(...args)).rejects.toThrow(/--secret-out FILE/u);
		await expect(f.run(...args, '--secret-out', './fixture', '--json')).rejects.toThrow(/presentation flags/u);
		await expect(f.run('svc', 'call', 'secrets', 'databaseStaticCredentials', '--input', '{"mount":"db","role":"reporting"}')).rejects.toThrow();
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		await f.run(...args, '--secret-out', './fixture');
		expect(f.prepareSecretFile.mock.invocationCallOrder[0]).toBeLessThan(f.getEnv.mock.invocationCallOrder[0]);
		expect(f.fetch.mock.lastCall?.[0]).toBe('https://vault.example.test/v1/team/db/static-creds/mysql-reporting');
		expect(JSON.parse(new TextDecoder().decode(f.write.mock.lastCall![0]))).toEqual({ credentials: dbCreds, ttlSeconds: 6 });
		expect(f.stdout).not.toHaveBeenCalled();
		expect(f.stderr).not.toHaveBeenCalled();
		expect(f.byteOutput).not.toHaveBeenCalled();
	});

	it('requires a writable service, confirmation and a usable protected destination before issuing a GET lease', async () => {
		const readOnly = fixture();
		const issue = ['vault', 'database', 'issue', 'db', 'reader'];
		await expect(readOnly.run(...issue, '--yes', '--secret-out', './fixture')).rejects.toThrow(/read-only/u);
		expect(readOnly.getEnv).not.toHaveBeenCalled();
		const f = fixture({ readOnly: false });
		await expect(f.run(...issue, '--secret-out', './fixture')).rejects.toThrow(/--yes/u);
		await expect(f.run(...issue, '--yes')).rejects.toThrow(/--secret-out FILE/u);
		f.prepareSecretFile.mockRejectedValueOnce(new Error('fixture output unavailable'));
		await expect(f.run(...issue, '--yes', '--secret-out', './fixture')).rejects.toThrow('fixture output unavailable');
		expect(f.authorize).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		await f.run(...issue, '--yes', '--secret-out', './fixture');
		expect(f.fetch.mock.lastCall).toEqual(['https://vault.example.test/v1/team/db/creds/mysql-reader', expect.objectContaining({ method: 'GET', redirect: 'error' })]);
		expect(JSON.parse(new TextDecoder().decode(f.write.mock.lastCall![0]))).toEqual({ credentials: dbCreds, lease: { id: leaseId, ttlSeconds: 60, renewable: true } });
		expect(f.stdout).not.toHaveBeenCalled();
		expect(f.byteOutput).not.toHaveBeenCalled();
	});

	it('reports an issued lease with failed delivery without leaking values, replaying or revoking', async () => {
		const f = fixture({ readOnly: false });
		f.write.mockRejectedValueOnce(new Error(`${secret} ${leaseId}`));
		const error = await f.run('vault', 'database', 'issue', 'db', 'reader', '--yes', '--secret-out', './fixture').catch((err) => err);
		expect(String(error)).toContain('issued a database lease, but the credentials were not delivered');
		expect(String(error)).not.toContain(secret);
		expect(String(error)).not.toContain(leaseId);
		expect(f.fetch).toHaveBeenCalledOnce();
		expect(f.byteOutput).not.toHaveBeenCalled();
	});

	it('revokes only the receipt lease for the selected dynamic role with double confirmation', async () => {
		const f = fixture({ readOnly: false });
		const revoke = ['vault', 'database', 'revoke', 'db', 'reader', '--input', '@fixture', '--yes'];
		await expect(f.run(...revoke)).rejects.toThrow(/confirm-high-risk/u);
		await expect(f.run('vault', 'database', 'revoke', 'db', 'reporting', '--input', '@fixture', '--yes', '--confirm-high-risk')).rejects.toThrow('dynamic');
		expect(f.readBytes).not.toHaveBeenCalled();
		await expect(f.run(...revoke, '--confirm-high-risk')).rejects.toThrow('requires a database issue receipt');
		f.readBytes.mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify({ lease: { id: 'team/db/creds/some-other-role/Fixture' } })));
		await expect(f.run(...revoke, '--confirm-high-risk')).rejects.toMatchObject({ kind: 'invalid-input', outcome: 'not-sent' });
		expect(f.getEnv).not.toHaveBeenCalled();
		expect(f.fetch).not.toHaveBeenCalled();
		f.readBytes.mockResolvedValueOnce(new TextEncoder().encode(JSON.stringify({ credentials: dbCreds, lease: { id: leaseId } })));
		await f.run(...revoke, '--confirm-high-risk', '--json');
		expect(f.fetch.mock.lastCall).toEqual([
			`https://vault.example.test/v1/sys/leases/revoke/${leaseId}`, expect.objectContaining({ method: 'PUT', body: '{"sync":true}' }),
		]);
		expect(JSON.parse(new TextDecoder().decode(f.byteOutput.mock.lastCall![0]))).toEqual({});
	});

	it('does not read a database lease receipt if its local host or configuration is not authorized', async () => {
		const args = ['vault', 'database', 'revoke', 'db', 'reader', '--input', '@fixture', '--yes', '--confirm-high-risk'];
		const runtime = { getSchema: vi.fn(), call: vi.fn() };
		const remote = fixture({ readOnly: false, runtime });
		await expect(remote.run(...args)).rejects.toThrow(/authorized local host/u);
		expect(runtime.call).not.toHaveBeenCalled();
		const untrusted = fixture({ readOnly: false });
		untrusted.authorize.mockImplementationOnce(() => { throw new Error('Not authorized'); });
		await expect(untrusted.run(...args)).rejects.toThrow(/not authorized/u);
		for (const f of [remote, untrusted]) {
			expect(f.readBytes).not.toHaveBeenCalled();
			expect(f.getEnv).not.toHaveBeenCalled();
			expect(f.fetch).not.toHaveBeenCalled();
		}
	});
});
