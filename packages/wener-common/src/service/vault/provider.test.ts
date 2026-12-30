import { expect, it, vi } from 'vitest';
import { CliConfigError, type CliServiceConfig, type ConfigSecretLookup, normalizeCliServices } from '../config';
import { createServiceProviderAdapter } from '../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../runtime/ServiceProviderRegistry';
import {
	createVaultService, getVaultWriteRisk, parseVaultServiceOptions, preflightVaultDatabaseRole, preflightVaultOperation,
	vaultAuthorizationError, type VaultOperation, VaultServiceContract, type VaultServiceHostPort, VaultServiceProvider,
} from './index';

const origin = 'https://vault.example.test';
const params = { service: 'team' };
const key = { mount: 'apps', path: 'billing/db' };
const legacy = { ...key, mount: 'legacy' };
const metadata = ['status', 'whoami', 'kvList', 'kvMetadata'];

function fixture(readOnly = false, token = '${env.TOKEN}') {
	const services = normalizeCliServices([{
		name: params.service, type: 'openbao', baseUrl: token === reference ? origin : '${env.ADDRESS}', readOnly,
		options: {
			namespace: 'org/team', auth: { method: 'token', token },
			mounts: {
				apps: { path: 'org/apps', engine: 'kv', version: 2 },
				legacy: { path: 'old-store', engine: 'kv', version: 1 },
				db: { path: 'org/database', engine: 'database', roles: {
					reader: { name: 'mysql-reader', kind: 'dynamic' }, reporting: { name: 'mysql-reporting', kind: 'static' },
				} },
			},
		},
	}]);
	const config = services.team;
	const lookup = vi.fn((name: string) => name === 'ADDRESS' ? `${origin}/` : name === 'TOKEN' ? 'fixture-token' : undefined);
	const authorizeOrigin = vi.fn((url: string, namespace?: string) => url === origin && namespace === 'org/team');
	const authorize = vi.fn<VaultServiceHostPort['authorize']>(async () => ({ getEnv: lookup, authorizeOrigin }));
	const host = { authorize };
	const getEnv = vi.fn(() => { throw new Error('Generic environment is not trusted'); });
	const fetch = vi.fn<typeof globalThis.fetch>(async () => { throw new Error('Unexpected request'); });
	const create = () => createVaultService({ name: params.service, config, host, fetch });
	const context = { services };
	return { config, create, authorize, authorizeOrigin, lookup, fetch, getEnv, host, context };
}

const reference = '${secrets.VAULT_TOKEN}';

it('allows only whole secret references in the token field', () => {
	const { config } = fixture();
	expect(VaultServiceProvider.secretFields).toEqual([['options', 'auth', 'token']]);
	const invalid: Partial<CliServiceConfig>[] = [
		{ baseUrl: reference },
		{ options: { namespace: reference } },
		{ options: { mounts: { apps: { path: reference, engine: 'kv', version: 2 } } } },
		{ options: { auth: { method: 'token', token: `prefix${reference}` } } },
		{ baseUrl: '${env.ADDRESS}', options: { auth: { method: 'token', token: reference } } },
	];
	for (const item of invalid) expect(() => parseVaultServiceOptions({ ...config, ...item })).toThrow('Invalid Vault');
});

it('looks up a token only for authorized valid requests and sends the result verbatim', async () => {
	const f = fixture(true, reference);
	const getSecret = vi.fn<ConfigSecretLookup>(async () => '${env.TOKEN}');
	f.authorize.mockResolvedValue({ getEnv: f.lookup, authorizeOrigin: f.authorizeOrigin, getSecret });
	f.authorizeOrigin.mockReturnValueOnce(false);
	await expect(f.create()).rejects.toThrow('not authorized');
	const service = await f.create();
	await expect(service.kvCreate({ ...key, data: {} })).rejects.toThrow('read-only');
	await expect(service.kvMetadata(legacy)).rejects.toThrow();
	f.fetch.mockResolvedValueOnce(Response.json({ initialized: true, sealed: false, standby: false }));
	await expect(service.status({})).resolves.toMatchObject({ httpStatus: 200 });
	expect(getSecret).not.toHaveBeenCalled();
	expect(new Headers(f.fetch.mock.calls[0][1]?.headers).has('X-Vault-Token')).toBe(false);
	f.fetch.mockResolvedValueOnce(Response.json({ data: { keys: [] } }));
	await service.kvList({ mount: 'apps' });
	expect(getSecret).toHaveBeenCalledTimes(1);
	expect(getSecret).toHaveBeenCalledWith('VAULT_TOKEN', { signal: f.fetch.mock.calls[1][1]?.signal });
	expect(new Headers(f.fetch.mock.calls[1][1]?.headers).get('X-Vault-Token')).toBe('${env.TOKEN}');
	expect(f.lookup).not.toHaveBeenCalled();
});

it('never dispatches for missing or unresponsive local credentials', async () => {
	const f = fixture(false, reference);
	await expect((await f.create()).whoami({})).rejects.toMatchObject({ kind: 'auth' });
	const getSecret = vi.fn<ConfigSecretLookup>(async () => null);
	f.authorize.mockResolvedValue({ getEnv: f.lookup, authorizeOrigin: f.authorizeOrigin, getSecret });
	const service = await f.create();
	await expect(service.whoami({})).rejects.toMatchObject({ kind: 'auth' });
	let resume!: (value: string) => void;
	getSecret.mockImplementationOnce(() => new Promise<string>((resolve) => { resume = resolve; }));
	await expect(service.whoami({}, { context: { timeoutMs: 10 } })).rejects.toMatchObject({ kind: 'timeout', outcome: 'not-sent' });
	expect(getSecret.mock.calls[1][1]?.signal?.aborted).toBe(true);
	resume('late');
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(f.fetch).not.toHaveBeenCalled();
});

it('rebuilds only fixed diagnostics without forwarding host messages or causes', async () => {
	const f = fixture();
	const denied = 'Vault connection not authorized';
	for (const [error, message] of [
		[new CliConfigError(`${denied}: fixture-token`), denied],
		[vaultAuthorizationError('runtime'), `${denied}: untrusted credential runtime`],
	] as const) {
		f.authorize.mockRejectedValueOnce(Object.assign(error, { message: `${denied}: fixture-token`, cause: origin }));
		const failure = await f.create().catch((cause: unknown) => cause);
		expect(failure).toBeInstanceOf(CliConfigError);
		expect(failure).toMatchObject({ message });
		expect(failure).not.toHaveProperty('cause');
	}
	expect(f.lookup).not.toHaveBeenCalled();
	expect(f.fetch).not.toHaveBeenCalled();
});

it('authorizes the source before resolving the origin, then checks namespace before token lookup', async () => {
	const f = fixture();
	f.authorize.mockImplementationOnce(async () => { throw new Error('Untrusted source'); });
	await expect(f.create()).rejects.toThrow();
	expect(f.lookup).not.toHaveBeenCalled();
	expect(f.authorizeOrigin).not.toHaveBeenCalled();
	f.authorizeOrigin.mockReturnValueOnce(false);
	await expect(f.create()).rejects.toMatchObject({ message: 'Vault connection not authorized: origin or namespace mismatch' });
	expect(f.authorizeOrigin).toHaveBeenCalledWith(origin, 'org/team');
	expect(f.lookup.mock.calls).toEqual([['ADDRESS']]);
	expect(f.fetch).not.toHaveBeenCalled();
});

it('maps aliases to physical mounts and preserves unprojected values even on read-only services', async () => {
	const f = fixture(true);
	const service = await f.create();
	const data = { password: 'fixture-token', nested: { token: null }, list: [false, 0] };
	f.fetch.mockResolvedValueOnce(Response.json({ data: { data, metadata: { version: 3 } } }))
		.mockResolvedValueOnce(Response.json({ data }));
	await expect(service.kvRead({ ...key, version: 3 })).resolves.toEqual({ data, version: { number: 3 } });
	await expect(service.kvRead(legacy)).resolves.toEqual({ data });
	expect(f.fetch.mock.calls.map(([url]) => url)).toEqual([
		`${origin}/v1/org/apps/data/billing/db?version=3`, `${origin}/v1/old-store/billing/db`,
	]);
});

it('rejects all writes on a read-only SDK instance before accessing credentials', async () => {
	const f = fixture(true);
	const service = await f.create();
	const history = { ...key, versions: [1] };
	for (const run of [
		() => service.kvCreate({ ...key, data: {} }), () => service.kvPut({ ...key, data: {}, cas: 1 }),
		() => service.kvPatch({ ...key, patch: {}, cas: 1 }), () => service.kvDeleteLatest(key),
		() => service.kvDeleteVersions(history), () => service.kvUndeleteVersions(history),
		() => service.kvDestroyVersions(history), () => service.kvPurgeMetadata(key), () => service.kvDeleteV1(legacy),
	]) await expect(run()).rejects.toThrow('read-only');
	expect(f.lookup.mock.calls).toEqual([['ADDRESS']]);
	expect(f.fetch).not.toHaveBeenCalled();
});

it('checks mount, engine and CAS before sending requests; only v2 puts carry CAS', async () => {
	const f = fixture();
	const service = await f.create();
	const data = { count: 1 };
	for (const run of [
		() => service.kvList({ mount: 'constructor' }), () => service.kvMetadata(legacy),
		() => service.kvRead({ ...legacy, version: 1 }), () => service.kvDeleteV1(key),
		() => service.kvCreate({ ...legacy, data }), () => service.kvDeleteLatest(legacy),
		() => service.kvPut({ ...legacy, data, cas: 1 }), () => service.kvPut({ ...key, data }),
		() => service.kvPut({ ...key, data, cas: 0 }), () => service.kvPatch({ ...legacy, patch: data, cas: 1 }),
		() => service.kvDestroyVersions({ ...legacy, versions: [1] }),
	]) await expect(run()).rejects.toThrow();
	expect(f.lookup.mock.calls).toEqual([['ADDRESS']]);
	expect(f.fetch).not.toHaveBeenCalled();
	f.fetch.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(Response.json({ data: { version: 3 } }));
	await service.kvPut({ ...legacy, data });
	await service.kvPut({ ...key, data, cas: 2 });
	expect(f.fetch.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body))])).toEqual([
		[`${origin}/v1/old-store/billing/db`, data],
		[`${origin}/v1/org/apps/data/billing/db`, { data, options: { cas: 2 } }],
	]);
});

it('selects an explicitly declared database role and keeps both database writes out of read-only services', async () => {
	const f = fixture(true);
	const service = await f.create();
	const dynamic = { mount: 'db', role: 'reader' };
	await expect(service.databaseIssue(dynamic)).rejects.toThrow('read-only');
	await expect(service.databaseRevoke({ ...dynamic, leaseId: 'org/database/creds/mysql-reader/Fixture' })).rejects.toThrow('read-only');
	await expect(service.databaseStaticCredentials(dynamic)).rejects.toThrow('static');
	await expect(service.databaseStaticCredentials({ mount: 'apps', role: 'reporting' })).rejects.toThrow('Database mount');
	await expect(service.kvRead({ mount: 'db', path: 'fixture' })).rejects.toThrow('KV mount');
	await expect(service.databaseStaticCredentials({ mount: 'db', role: 'constructor' })).rejects.toThrow('not configured');
	expect(f.lookup.mock.calls).toEqual([['ADDRESS']]);
	expect(f.fetch).not.toHaveBeenCalled();
	const credentials = { username: 'fixture-user', password: 'fixture-password' };
	f.fetch.mockResolvedValueOnce(Response.json({ data: { ...credentials, ttl: 4 } }));
	await expect(service.databaseStaticCredentials({ mount: 'db', role: 'reporting' })).resolves.toEqual({ credentials, ttlSeconds: 4 });
	expect(f.fetch.mock.lastCall?.[0]).toBe(`${origin}/v1/org/database/static-creds/mysql-reporting`);
});

it('rejects environment-derived role names, overlapping engines, and unconfigured or wrong-kind issue roles offline', () => {
	const { config, lookup, authorize, fetch } = fixture();
	const db = { path: 'shared', engine: 'database', roles: { ro: { name: 'mysql-reader', kind: 'dynamic' } } };
	const invalid: NonNullable<CliServiceConfig['options']>[] = [
		{ mounts: { db, alias: { path: db.path, engine: 'kv', version: 1 } } },
		{ mounts: { db, alias: { path: `${db.path}/nested/dir`, engine: 'kv', version: 2 } } },
		{ mounts: { alias: { path: db.path, engine: 'kv', version: 1 }, db: { ...db, path: `${db.path}/nested/dir` } } },
		{ mounts: { db: { ...db, roles: { ro: { name: '${env.ROLE}', kind: 'dynamic' } } } } },
		{ mounts: { db: { ...db, roles: { ro: { name: 'two/segments', kind: 'dynamic' } } } } },
	];
	for (const options of invalid) expect(() => parseVaultServiceOptions({ ...config, options })).toThrow('Invalid Vault');
	expect(() => parseVaultServiceOptions({ ...config, options: { mounts: { db, alias: { path: `${db.path}-sibling`, engine: 'kv', version: 1 } } } })).not.toThrow();
	expect(() => preflightVaultOperation(config, 'databaseIssue', { mount: 'db', role: 'mysql-reader' })).toThrow('not configured');
	expect(() => preflightVaultDatabaseRole(config, 'databaseRevoke', { mount: 'db', role: 'reporting' })).toThrow('dynamic');
	preflightVaultDatabaseRole(config, 'databaseRevoke', { mount: 'db', role: 'reader' });
	expect(getVaultWriteRisk('databaseStaticCredentials')).toBeUndefined();
	expect(getVaultWriteRisk('databaseIssue')).toBe('write');
	expect(getVaultWriteRisk('databaseRevoke')).toBe('high-risk-write');
	expect(lookup).not.toHaveBeenCalled();
	expect(authorize).not.toHaveBeenCalled();
	expect(fetch).not.toHaveBeenCalled();
});

it('rejects conflicting KV versions on the same or nested mount paths before preflight or authorization', async () => {
	const f = fixture();
	const v1 = { engine: 'kv', path: 'shared', version: 1 };
	const v2 = { engine: 'kv', path: 'shared', version: 2 };
	for (const [legacyPath, currentPath] of [['shared', 'shared'], ['shared/nested', 'shared'], ['shared', 'shared/nested']]) {
		const config = { ...f.config, options: { ...f.config.options, mounts: {
			legacy: { ...v1, path: legacyPath }, current: { ...v2, path: currentPath },
		} } };
		expect(() => preflightVaultOperation(config, 'kvDeleteLatest', { mount: 'current', path: 'fixture' })).toThrow('Invalid Vault');
		await expect(createVaultService({ name: params.service, config, host: f.host, fetch: f.fetch })).rejects.toThrow('Invalid Vault');
	}
	expect(() => parseVaultServiceOptions({ ...f.config, options: { mounts: { current: v2, alias: v2 } } })).not.toThrow();
	expect(() => parseVaultServiceOptions({ ...f.config, options: { mounts: { current: v2, legacy: { ...v1, path: 'shared-other' } } } })).not.toThrow();
	expect(f.authorize).not.toHaveBeenCalled();
	expect(f.lookup).not.toHaveBeenCalled();
	expect(f.fetch).not.toHaveBeenCalled();
});

it('preflights strict static settings, paths, history and write risk offline', () => {
	const { config } = fixture();
	const invalidOptions: Array<typeof config.options> = [
		{ headers: {} }, { namespace: '${env.NS}' }, { auth: { method: 'token', token: 'fixture', extra: true } },
		{ mounts: { apps: { path: '${env.PATH}', engine: 'kv', version: 2 } } },
	];
	for (const options of invalidOptions) expect(() => parseVaultServiceOptions({ ...config, options })).toThrow();
	expect(() => parseVaultServiceOptions({ ...config, headers: {} })).toThrow();
	for (const path of ['../key', '/key', 'a//b', 'a%2fb']) {
		expect(() => preflightVaultOperation(config, 'kvRead', { ...key, path })).toThrow();
	}
	for (const versions of [[], [0], [1, 1], Array.from({ length: 101 }, (_, i) => i + 1)]) {
		expect(() => preflightVaultOperation(config, 'kvDestroyVersions', { ...key, versions })).toThrow();
	}
	expect(() => preflightVaultOperation(config, 'kvPatch', { ...key, patch: {} })).toThrow();
	expect(() => preflightVaultOperation(config, 'kvPut', { ...key, data: {} })).toThrow();
	preflightVaultOperation(config, 'kvPut', { ...key, data: {}, cas: 1 });
	expect(getVaultWriteRisk('kvRead')).toBeUndefined();
	expect(getVaultWriteRisk('kvPatch')).toBe('write');
	expect(getVaultWriteRisk('kvPut')).toBe('high-risk-write');
});

it('publishes only metadata and blocks private operations at both runtime and direct adapter boundaries', async () => {
	const { context, config, fetch, host, getEnv, lookup } = fixture();
	const adapter = createServiceProviderAdapter(VaultServiceProvider);
	const runtime = createServiceRuntime({ context, fetch, getEnv, providerPorts: { vault: host }, providers: new ServiceProviderRegistry([adapter]) });
	const direct = await adapter.create({ name: params.service, config, context, fetch, getEnv, hostPorts: host });
	try {
		expect(Object.keys(adapter.contract!.methods)).toEqual(metadata);
		expect(Object.keys((await direct.getSchema()).tools)).toEqual(metadata);
		expect(Object.keys((await runtime.getSchema({ params })).tools)).toEqual(metadata);
		for (const toolName of Object.keys(VaultServiceContract).filter((name) => !metadata.includes(name))) {
			await expect(direct.call(toolName, key)).rejects.toThrow('Unknown service operation');
			await expect(runtime.call({ params, body: { toolName, input: key } })).rejects.toThrow('Unknown service operation');
		}
		expect(host.authorize).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
		expect(lookup).not.toHaveBeenCalled();
		expect(getEnv).not.toHaveBeenCalled();
	} finally {
		await direct.close?.();
		await runtime.close();
	}
});

it('uses only the authorized resolver, skips token on status and allowlists whoami fields', async () => {
	const { context, config, fetch, host, getEnv, lookup } = fixture();
	const providers = new ServiceProviderRegistry([createServiceProviderAdapter(VaultServiceProvider)]);
	const runtime = createServiceRuntime({ context, fetch, getEnv, providerPorts: { vault: host }, providers });
	const call = (toolName: VaultOperation, input: unknown = {}) => runtime.call({ params, body: { toolName, input } });
	try {
		fetch.mockResolvedValueOnce(Response.json({ initialized: true, sealed: false, standby: false }))
			.mockResolvedValueOnce(Response.json({ auth: { client_token: 'hidden' }, data: {
				policies: ['default'], renewable: false, ttl: 120, id: 'hidden', accessor: 'hidden', meta: { token: 'hidden' },
			} }))
			.mockResolvedValueOnce(Response.json({ data: { keys: ['billing/'] } }))
			.mockResolvedValueOnce(Response.json({ data: { current_version: 1, oldest_version: 1, versions: { 1: {} }, custom_metadata: { token: 'hidden' } } }));
		await expect(call('status')).resolves.toMatchObject({ httpStatus: 200, sealed: false });
		expect(host.authorize).toHaveBeenCalledWith({ name: params.service, config });
		expect(lookup.mock.calls).toEqual([['ADDRESS']]);
		expect(new Headers(fetch.mock.calls[0][1]?.headers).has('X-Vault-Token')).toBe(false);
		await expect(call('whoami')).resolves.toEqual({ policies: ['default'], ttlSeconds: 120, renewable: false });
		expect(lookup.mock.calls).toEqual([['ADDRESS'], ['TOKEN']]);
		const headers = new Headers(fetch.mock.calls[1][1]?.headers);
		expect(headers.get('X-Vault-Token')).toBe('fixture-token');
		expect(headers.get('X-Vault-Namespace')).toBe('org/team');
		await expect(call('kvList', { mount: 'apps' })).resolves.toEqual({ keys: ['billing/'] });
		await expect(call('kvMetadata', key)).resolves.toEqual({ currentVersion: 1, oldestVersion: 1, versions: { 1: { number: 1 } } });
		expect(getEnv).not.toHaveBeenCalled();
	} finally {
		await runtime.close();
	}
});

it('cannot use the common resolver as a fallback without a Vault host port', async () => {
	const { context, fetch, getEnv } = fixture();
	const providers = new ServiceProviderRegistry([createServiceProviderAdapter(VaultServiceProvider)]);
	const runtime = createServiceRuntime({ context, fetch, getEnv, providers });
	try {
		await expect(runtime.call({ params, body: { toolName: 'whoami', input: {} } })).rejects.toThrow();
		expect(getEnv).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	} finally {
		await runtime.close();
	}
});
