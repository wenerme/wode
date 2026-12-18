import { type createTransport, encodeVaultKvMount, pathSegments } from './transport';
import { type VaultClient, type VaultDatabaseRole, VaultError, type VaultJsonObject } from './types';

export const VAULT_DATABASE_ROLE_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/u;

function databasePath({ mount, role }: VaultDatabaseRole, collection: 'creds' | 'static-creds') {
	if (typeof role !== 'string' || !VAULT_DATABASE_ROLE_PATTERN.test(role)) throw new VaultError('invalid-input');
	return `${encodeVaultKvMount(mount)}/${collection}/${pathSegments(role)}`;
}

function matchingLeaseId(input: VaultDatabaseRole, value: unknown): value is string {
	const prefix = `${input.mount}/creds/${input.role}/`;
	return typeof value === 'string' && value.startsWith(prefix) && /^[A-Za-z0-9]{1,128}(?:\.[A-Za-z0-9]{1,64})?$/u.test(value.slice(prefix.length));
}

function check(value: unknown): asserts value {
	if (!value) throw new VaultError('invalid-response');
}

function object(raw: unknown): VaultJsonObject {
	check(raw !== null && typeof raw === 'object' && !Array.isArray(raw));
	return raw as VaultJsonObject;
}

function response(raw: unknown) {
	const body = object(raw);
	check(!body.errors && !body.wrap_info);
	const data = object(body.data);
	const { username, password } = data;
	check(typeof username === 'string' && username.length > 0 && typeof password === 'string' && password.length > 0);
	return { body, data, credentials: { username, password } };
}

function ttl(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function createVaultDatabaseClient(request: ReturnType<typeof createTransport>): Pick<VaultClient, 'databaseStaticCredentials' | 'databaseIssue' | 'databaseRevoke'> {
	return {
		async databaseStaticCredentials(input, options) {
			return request({ method: 'GET', path: databasePath(input, 'static-creds') }, options, (raw) => {
				const { data, credentials } = response(raw);
				check(data.ttl === undefined || ttl(data.ttl));
				return { credentials, ...(data.ttl !== undefined && { ttlSeconds: data.ttl }) };
			});
		},
		async databaseIssue({ mount, role }, options) {
			const input = { mount, role };
			return request({ method: 'GET', path: databasePath(input, 'creds'), mayPartiallyApply: true }, options, (raw) => {
				const { body, credentials } = response(raw);
				const { lease_id, lease_duration, renewable } = body;
				check(matchingLeaseId(input, lease_id) && ttl(lease_duration) && lease_duration > 0 && typeof renewable === 'boolean');
				return { credentials, lease: { id: lease_id, ttlSeconds: lease_duration, renewable } };
			});
		},
		async databaseRevoke({ mount, role, leaseId }, options) {
			const input = { mount, role };
			databasePath(input, 'creds'); // Validate the configured mount and role before comparing the lease prefix.
			if (!matchingLeaseId(input, leaseId)) throw new VaultError('invalid-input');
			return request({ method: 'PUT', path: `sys/leases/revoke/${pathSegments(leaseId)}`, body: { sync: true }, mayPartiallyApply: true }, options, (_, status) => {
				check(status === 204); // Do not report an asynchronously accepted revocation as complete.
				return {};
			});
		},
	};
}
