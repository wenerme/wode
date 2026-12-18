import { createVaultDatabaseClient } from './database';
import { createTransport, encodeVaultKvMount, pathSegments } from './transport';
import { type VaultClient, type VaultClientOptions, VaultError, type VaultJsonObject, type VaultVersion, type VaultWriteResult } from './types';

function valid(value: unknown): asserts value {
	if (!value) throw new VaultError('invalid-input');
}
function positive(value: unknown): value is number {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function isObject(value: unknown): value is VaultJsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function check(value: unknown): asserts value {
	if (!value) throw new VaultError('invalid-response');
}
function object(value: unknown) {
	check(isObject(value));
	return value;
}
function strings(value: unknown): string[] {
	check(Array.isArray(value) && value.every((x) => typeof x === 'string' && !/[\p{Cc}\p{Cf}]/u.test(x)));
	return value;
}
function integer(value: unknown) {
	check(value === 0 || positive(value));
	return value;
}
function version(value: unknown, number?: number): VaultVersion {
	const meta = object(value);
	const n = number ?? meta.version;
	check(positive(n));
	const result: VaultVersion = { number: n };
	for (const [key, target] of [['created_time', 'createdAt'], ['deletion_time', 'deletedAt']] as const) {
		const time = meta[key];
		if (time === undefined || time === '') continue;
		check(typeof time === 'string' && /^\d{4}-\d\d-\d\dT[\d:.+-]+Z?$/.test(time) && Number.isFinite(Date.parse(time)));
		result[target] = time;
	}
	if (meta.destroyed !== undefined) {
		check(typeof meta.destroyed === 'boolean');
		result.destroyed = meta.destroyed;
	}
	return result;
}
function receipt(raw: unknown, status: number): VaultWriteResult {
	if (status === 204) return {};
	const response = object(raw);
	check(!response.errors && !response.wrap_info);
	const result: VaultWriteResult = {};
	const id = response.request_id;
	if (typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) result.requestId = id;
	if (response.data != null) {
		const n = object(response.data).version;
		check(positive(n));
		result.version = n;
	}
	check(result.requestId || result.version);
	return result;
}

type Key = { mount: string; path: string };
function route(input: Key, prefix = '') {
	return `${encodeVaultKvMount(input.mount)}/${prefix}${pathSegments(input.path)}`;
}
function history(input: Key & { versions: number[] }, action: 'delete' | 'undelete' | 'destroy') {
	const { versions } = input;
	valid(Array.isArray(versions) && versions.length > 0 && versions.length <= 100 && versions.every(positive));
	valid(new Set(versions).size === versions.length);
	return { method: action === 'destroy' ? 'PUT' : 'POST', path: route(input, `${action}/`), body: { versions } } as const;
}

export function createVaultClient(config: VaultClientOptions): VaultClient {
	const request = createTransport(config);
	return {
		...createVaultDatabaseClient(request),
		status: (opts) => request({ method: 'GET', path: 'sys/health', health: true }, opts, (raw, httpStatus) => {
			const { initialized, sealed, standby, performance_standby, version } = object(raw);
			check(typeof initialized === 'boolean' && typeof sealed === 'boolean' && typeof standby === 'boolean');
			return {
				httpStatus, initialized, sealed, standby,
				...(typeof performance_standby === 'boolean' && { performanceStandby: performance_standby }),
				...(typeof version === 'string' && /^\d+\.\d+\.\d+[\w.+-]{0,64}$/.test(version) && { version }),
			};
		}),
		whoami: (opts) => request({ method: 'GET', path: 'auth/token/lookup-self' }, opts, (raw) => {
			const { policies, ttl, renewable } = object(object(raw).data);
			check(typeof renewable === 'boolean');
			return { policies: strings(policies), ttlSeconds: integer(ttl), renewable };
		}),
		async kvList({ mount, path, engineVersion }, opts) {
			valid(engineVersion === 1 || engineVersion === 2);
			const dir = path === undefined ? '' : `${pathSegments(path.replace(/\/$/u, ''))}/`;
			const target = `${encodeVaultKvMount(mount)}/${engineVersion === 2 ? 'metadata/' : ''}${dir}?list=true`;
			return request({ method: 'GET', path: target }, opts, (raw) => ({ keys: strings(object(object(raw).data).keys) }));
		},
		async kvMetadata(input, opts) {
			return request({ method: 'GET', path: route(input, 'metadata/') }, opts, (raw) => {
				const data = object(object(raw).data);
				const versions: Record<string, VaultVersion> = {};
				for (const [key, value] of Object.entries(object(data.versions))) {
					check(/^[1-9]\d*$/.test(key));
					versions[key] = version(value, Number(key));
				}
				return { currentVersion: integer(data.current_version), oldestVersion: integer(data.oldest_version), versions };
			});
		},
		async kvRead(input, opts) {
			const { engineVersion, version: n } = input;
			valid(engineVersion === 1 || engineVersion === 2);
			const readV2 = engineVersion === 2;
			valid(n === undefined || (readV2 && positive(n)));
			const path = route(input, readV2 ? 'data/' : '') + (n ? `?version=${n}` : '');
			return request({ method: 'GET', path, readV2 }, opts, (raw, status) => {
				const data = object(object(raw).data);
				if (!readV2) return { data };
				const info = version(data.metadata);
				check(n === undefined || info.number === n);
				if (info.destroyed || (data.data == null && info.deletedAt)) throw new VaultError('version-unavailable');
				check(status === 200);
				return { data: object(data.data), version: info };
			});
		},
		async kvCreate(input, opts) {
			const { data } = input;
			valid(isObject(data));
			return request({ method: 'POST', path: route(input, 'data/'), body: { data, options: { cas: 0 } }, cas: true }, opts, receipt);
		},
		async kvPut(input, opts) {
			const { data, cas, engineVersion } = input;
			valid(isObject(data));
			if (engineVersion === 1) {
				valid(cas === undefined);
				return request({ method: 'POST', path: route(input), body: data }, opts, receipt);
			}
			valid(engineVersion === 2 && positive(cas));
			return request({ method: 'POST', path: route(input, 'data/'), body: { data, options: { cas } }, cas: true }, opts, receipt);
		},
		async kvPatch(input, opts) {
			const { patch: data, cas } = input;
			valid(isObject(data) && positive(cas));
			return request({ method: 'PATCH', path: route(input, 'data/'), body: { data, options: { cas } }, cas: true }, opts, receipt);
		},
		kvDeleteLatest: async (key, opts) => request({ method: 'DELETE', path: route(key, 'data/') }, opts, receipt),
		kvDeleteVersions: async (input, opts) => request(history(input, 'delete'), opts, receipt),
		kvUndeleteVersions: async (input, opts) => request(history(input, 'undelete'), opts, receipt),
		kvDestroyVersions: async (input, opts) => request(history(input, 'destroy'), opts, receipt),
		kvPurgeMetadata: async (key, opts) => request({ method: 'DELETE', path: route(key, 'metadata/') }, opts, receipt),
		kvDeleteV1: async (key, opts) => request({ method: 'DELETE', path: route(key) }, opts, receipt),
	};
}
