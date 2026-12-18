import { describe, expect, it, vi } from 'vitest';
import { createVaultClient, parseVaultJson, VAULT_MAX_JSON_BYTES, validateVaultOrigin, type VaultClientOptions, VaultError } from './index';

const baseUrl = 'https://vault.example.test';
const key = { mount: 'org/apps', path: 'a b/#?' };
const secret = 'fixture-private-value';
const info = { version: 3, created_time: '2025-01-01T00:00:00.123456789Z', deletion_time: '', destroyed: false };
const summary = { number: 3, createdAt: info.created_time, destroyed: false };

function fixture(fetch: VaultClientOptions['fetch'], getToken: VaultClientOptions['getToken'] = () => secret) {
	return createVaultClient({ baseUrl, fetch, namespace: 'tenant/dev', getToken });
}

describe('Vault and OpenBao: fixed API subset', () => {
	it.each([
		{ product: 'Vault', status: 473, version: '1.20.0+ent', extra: { performance_standby: true } },
		{ product: 'OpenBao', status: 429, version: '2.3.0', extra: {} },
		{ product: 'OpenBao', status: 503, version: '2.3.0', extra: {} },
	])('$product health $status is anonymous', async ({ status, version, extra }) => {
		const getToken = vi.fn(() => secret);
		const flags = { initialized: true, standby: true, sealed: status === 503, version };
		const client = fixture(async (url, init) => {
			expect(url).toBe(`${baseUrl}/v1/sys/health`);
			expect(new Headers(init.headers).has('X-Vault-Token')).toBe(false);
			expect(init).toMatchObject({ method: 'GET', credentials: 'omit', cache: 'no-store', redirect: 'error' });
			return Response.json({ ...flags, ...extra, cluster_id: secret }, { status });
		}, getToken);
		expect(await client.status()).toEqual({ ...flags, httpStatus: status, ...(status === 473 && { performanceStandby: true }) });
		expect(getToken).not.toHaveBeenCalled();
	});

	it('projects identity and metadata, keeping business data only on reads', async () => {
		const data = { token: secret, nested: [false, null, 1.25] };
		const client = fixture(async (url, init) => {
			const headers = new Headers(init.headers);
			expect(headers.get('X-Vault-Token')).toBe(secret);
			expect(headers.get('X-Vault-Namespace')).toBe('tenant/dev');
			if (url.endsWith('/auth/token/lookup-self')) {
				return Response.json({ data: { policies: ['default'], ttl: 5, renewable: true, id: secret, accessor: secret, meta: data } });
			}
			if (url.endsWith('/metadata/a%20b/%23%3F')) {
				return Response.json({ data: { current_version: 3, oldest_version: 0, versions: { 3: info }, custom_metadata: data } });
			}
			if (url.endsWith('/data/a%20b/%23%3F?version=3')) return Response.json({ data: { data, metadata: info } });
			return Response.json({ data: {} });
		});
		expect(await client.whoami()).toEqual({ policies: ['default'], ttlSeconds: 5, renewable: true });
		expect(await client.kvMetadata(key)).toEqual({ currentVersion: 3, oldestVersion: 0, versions: { 3: summary } });
		expect(await client.kvRead({ ...key, engineVersion: 2, version: 3 })).toEqual({ data, version: summary });
		expect(await client.kvRead({ ...key, engineVersion: 1 })).toEqual({ data: {} });
	});

	it('uses GET list=true and fixed CAS and lifecycle routes', async () => {
		const calls: unknown[] = [];
		const client = fixture(async (url, init) => {
			calls.push([init.method, url.slice(`${baseUrl}/v1/org/apps/`.length), ...(init.body ? [JSON.parse(String(init.body))] : [])]);
			if (init.method === 'GET') return Response.json({ data: { keys: ['dir/'] } });
			if (init.method === 'PATCH') {
				expect(new Headers(init.headers).get('Content-Type')).toBe('application/merge-patch+json');
				return Response.json({ data: info });
			}
			return new Response(null, { status: 204 });
		});
		const data = { a: null };
		const item = { ...key, path: 'x' };
		const history = { ...item, versions: [1, 2] };
		expect(await client.kvList({ mount: key.mount, engineVersion: 1 })).toEqual({ keys: ['dir/'] });
		await client.kvList({ ...item, path: 'x/', engineVersion: 2 });
		expect(await client.kvCreate({ ...item, data })).toEqual({});
		await client.kvPut({ ...item, data, engineVersion: 1 });
		await client.kvPut({ ...item, data, engineVersion: 2, cas: 1 });
		expect(await client.kvPatch({ ...item, patch: data, cas: 2 })).toEqual({ version: 3 });
		await client.kvDeleteLatest(item);
		await client.kvDeleteVersions(history);
		await client.kvUndeleteVersions(history);
		await client.kvDestroyVersions(history);
		await client.kvPurgeMetadata(item);
		await client.kvDeleteV1(item);
		expect(calls).toEqual([
			['GET', '?list=true'], ['GET', 'metadata/x/?list=true'],
			['POST', 'data/x', { data, options: { cas: 0 } }], ['POST', 'x', data],
			['POST', 'data/x', { data, options: { cas: 1 } }], ['PATCH', 'data/x', { data, options: { cas: 2 } }],
			['DELETE', 'data/x'], ['POST', 'delete/x', { versions: [1, 2] }], ['POST', 'undelete/x', { versions: [1, 2] }],
			['PUT', 'destroy/x', { versions: [1, 2] }], ['DELETE', 'metadata/x'], ['DELETE', 'x'],
		]);
	});

	it('fails before credentials for ambiguous paths, invalid CAS, history and numbers', async () => {
		const getToken = vi.fn(() => secret);
		const client = fixture(vi.fn(), getToken);
		for (const path of ['', '../x', '/x', 'a//b', 'a%2fb', 'a\\b', 'x\n', 'x/.']) {
			await expect(client.kvDeleteV1({ ...key, path })).rejects.toMatchObject({ outcome: 'not-sent' });
		}
		for (const mount of ['sys', 'auth/token', 'identity', 'cubbyhole']) {
			await expect(client.kvRead({ mount, path: 'fixture', engineVersion: 1 })).rejects.toMatchObject({ kind: 'invalid-input', outcome: 'not-sent' });
		}
		await expect(client.kvPut({ ...key, data: {}, engineVersion: 2 })).rejects.toThrow(VaultError);
		await expect(client.kvPut({ ...key, data: {}, engineVersion: 1, cas: 1 })).rejects.toThrow(VaultError);
		await expect(client.kvCreate({ ...key, data: { n: 2 ** 53 } })).rejects.toThrow(VaultError);
		await expect(client.kvDestroyVersions({ ...key, versions: [2, 2] })).rejects.toThrow(VaultError);
		expect(getToken).not.toHaveBeenCalled();
	});

	it('rejects ambiguous origins and allows explicitly enabled loopback only', () => {
		for (const url of ['http://localhost', `${baseUrl}/..`, `${baseUrl}?`, `${baseUrl}#`, 'https://a@b', 'https://a\\b']) {
			expect(() => validateVaultOrigin(url)).toThrow(VaultError);
		}
		expect(validateVaultOrigin('HTTPS://VAULT.EXAMPLE.TEST:443/')).toBe(baseUrl);
		expect(validateVaultOrigin('http://[::1]:8200', { allowHttpLoopback: true })).toBe('http://[::1]:8200');
	});

	it('distinguishes 404 tombstones from other missing values', async () => {
		for (const destroyed of [true, false]) {
			const metadata = { ...info, destroyed };
			const client = fixture(async () => Response.json({ data: { data: null, metadata } }, { status: 404 }));
			await expect(client.kvRead({ ...key, engineVersion: 2 })).rejects.toMatchObject({
				status: 404, kind: destroyed ? 'version-unavailable' : 'http', outcome: 'rejected',
			});
		}
	});

	it('does not round JSON numbers or leak invalid text', async () => {
		expect(parseVaultJson('["9007199254740993",1.00e-2,1e-7]')).toEqual(['9007199254740993', 0.01, 1e-7]);
		for (const n of ['9007199254740993', '1.00000000000000001', '1e-400', '1e500', '-0']) {
			const text = `{"data":{"${secret}":${n}}}`;
			expect(() => parseVaultJson(text)).toThrow('Vault: invalid-json');
			await expect(fixture(async () => new Response(text)).kvRead({ ...key, engineVersion: 1 })).rejects.toThrow(VaultError);
		}
	});

	it('keeps transport and server failures opaque without retries', async () => {
		for (const status of [0, 307, 403, 500]) {
			const fetch = vi.fn(async () => {
				if (!status) throw new Error(secret);
				return Response.json({ errors: [secret], request_id: secret }, { status });
			});
			const error = await fixture(fetch).kvDeleteLatest(key).catch((e) => e);
			expect(error).toBeInstanceOf(VaultError);
			expect(error.outcome).toBe(status === 403 ? 'rejected' : 'unknown');
			expect(error.cause).toBeUndefined();
			expect(`${error}${JSON.stringify(error)}`).not.toContain(secret);
			expect(fetch).toHaveBeenCalledTimes(1);
		}
	});

	it('maps only the known CAS conflict to a fixed error', async () => {
		const fetch = vi.fn()
			.mockResolvedValueOnce(Response.json({ errors: ['check-and-set parameter did not match the current version', secret] }, { status: 400 }))
			.mockResolvedValueOnce(Response.json({ errors: [secret] }, { status: 400 }));
		const client = fixture(fetch);
		const input = { ...key, data: {}, engineVersion: 2 as const, cas: 1 };
		const conflict = await client.kvPut(input).catch((error) => error);
		expect(conflict).toMatchObject({ kind: 'cas-conflict', status: 400, outcome: 'rejected' });
		expect(String(conflict)).not.toContain(secret);
		await expect(client.kvPut(input)).rejects.toMatchObject({ kind: 'http', status: 400, outcome: 'rejected' });
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it('bounds response streams and cancels stalled reads', async () => {
		const large = fixture(async () => new Response(new Uint8Array(VAULT_MAX_JSON_BYTES + 1)));
		await expect(large.kvDeleteLatest(key)).rejects.toMatchObject({ kind: 'too-large', outcome: 'unknown' });
		const cancel = vi.fn();
		const client = fixture(async () => new Response(new ReadableStream({ cancel })));
		await expect(client.kvDeleteLatest(key, { timeoutMs: 10 })).rejects.toMatchObject({ kind: 'timeout', outcome: 'unknown' });
		expect(cancel).toHaveBeenCalled();
	});

	it('never sends late after credential timeout or external cancellation', async () => {
		let resume!: (token: string) => void;
		const fetch = vi.fn();
		const getToken = vi.fn(() => new Promise<string>((resolve) => { resume = resolve; }));
		const client = createVaultClient({ baseUrl, fetch, getToken });
		await expect(client.whoami({ signal: AbortSignal.abort(secret) })).rejects.toMatchObject({ kind: 'aborted' });
		expect(getToken).not.toHaveBeenCalled();
		await expect(client.whoami({ timeoutMs: 10 })).rejects.toMatchObject({ kind: 'timeout', outcome: 'not-sent' });
		resume(secret);
		await Promise.resolve();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe('Vault Database password credentials', () => {
	const db = { mount: 'org/database', role: 'mysql-reader' };
	const leaseId = 'org/database/creds/mysql-reader/FixtureLeaseA01234567890.Abc123';
	const credentials = { username: 'fixture-user', password: `${secret}\n` };
	const issued = { data: credentials, lease_id: leaseId, lease_duration: 60, renewable: true };

	it('uses the configured role and projects only password data and the applicable TTL/lease', async () => {
		const fetch = vi.fn<VaultClientOptions['fetch']>()
			.mockResolvedValueOnce(Response.json({ data: { ...credentials, ttl: 0, last_vault_rotation: '2026-01-01' }, lease_id: '' }))
			.mockResolvedValueOnce(Response.json({ ...issued, data: { ...credentials, ignored: 'fixture' } }))
			.mockResolvedValueOnce(new Response(null, { status: 204 }));
		const client = fixture(fetch);
		expect(await client.databaseStaticCredentials(db)).toEqual({ credentials, ttlSeconds: 0 });
		expect(await client.databaseIssue(db)).toEqual({ credentials, lease: { id: leaseId, ttlSeconds: 60, renewable: true } });
		expect(await client.databaseRevoke({ ...db, leaseId })).toEqual({});
		expect(fetch.mock.calls.map(([url, request]) => [url, request.method, request.body, request.redirect])).toEqual([
			[`${baseUrl}/v1/org/database/static-creds/mysql-reader`, 'GET', undefined, 'error'],
			[`${baseUrl}/v1/org/database/creds/mysql-reader`, 'GET', undefined, 'error'],
			[`${baseUrl}/v1/sys/leases/revoke/${leaseId}`, 'PUT', '{"sync":true}', 'error'],
		]);
	});

	it('does not look up credentials for malformed roles or a lease outside the configured role', async () => {
		const fetch = vi.fn();
		const getToken = vi.fn(() => secret);
		const client = fixture(fetch, getToken);
		for (const role of ['', 'two/segments', 'trailing\n', '${env.ROLE}']) {
			await expect(client.databaseIssue({ ...db, role })).rejects.toMatchObject({ kind: 'invalid-input', outcome: 'not-sent' });
		}
		for (const id of ['', `${leaseId}/extra`, `${leaseId}?format=json`, leaseId.replace('mysql-reader', 'different-role'), leaseId.replace('org/database/', 'prod/database/')]) {
			await expect(client.databaseRevoke({ ...db, leaseId: id })).rejects.toMatchObject({ kind: 'invalid-input', outcome: 'not-sent' });
		}
		expect(getToken).not.toHaveBeenCalled();
		expect(fetch).not.toHaveBeenCalled();
	});

	it('requires a verifiable issuance receipt, never logs values and does not retry', async () => {
		for (const body of [
			{ ...issued, lease_id: '' }, { ...issued, lease_id: 'database/creds/other/OtherLease' }, { ...issued, lease_duration: 0 },
			{ ...issued, data: { username: credentials.username, private_key: secret } }, { ...issued, wrap_info: { token: secret } },
		]) {
			const fetch = vi.fn(async () => Response.json(body));
			const error = await fixture(fetch).databaseIssue(db).catch((err) => err);
			expect(error).toMatchObject({ kind: 'invalid-response', status: 200, outcome: 'unknown' });
			expect(`${error}${JSON.stringify(error)}`).not.toContain(secret);
			expect(fetch).toHaveBeenCalledOnce();
		}
	});

	it('does not turn async acknowledgement or plugin error into successful revocation', async () => {
		for (const status of [202, 400, 403, 500]) {
			const fetch = vi.fn(async () => Response.json({ errors: [secret, leaseId] }, { status }));
			const error = await fixture(fetch).databaseRevoke({ ...db, leaseId }).catch((err) => err);
			expect(error).toMatchObject({ kind: 'http', status, outcome: status === 403 ? 'rejected' : 'unknown' });
			expect(`${error}${JSON.stringify(error)}`).not.toContain(leaseId);
			expect(fetch).toHaveBeenCalledOnce();
		}
	});
});
