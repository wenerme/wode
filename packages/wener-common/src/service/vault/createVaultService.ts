import { createVaultClient, validateVaultOrigin, VaultError } from '@wener/client/vault';
import { CliConfigError, type CliServiceConfig, resolveConfigCredential, resolveConfigEnvString } from '../config';
import { parseVaultServiceOptions } from './config';
import type { IVaultService, VaultServiceHostPort } from './IVaultService';
import {
	type VaultDatabaseOperation, type VaultOperation, type VaultServiceCallOptions, VaultServiceContract as contract, type VaultServiceInputs,
	VaultDatabaseRevokeInputSchema, VaultDatabaseRoleInputSchema,
} from './VaultServiceContract';

interface VaultServiceOptions {
	name: string;
	config: Readonly<CliServiceConfig>;
	host: VaultServiceHostPort;
	fetch?: typeof globalThis.fetch;
}

const denied = 'Vault connection not authorized';
const denialReasons = new Map([
	['runtime', 'untrusted credential runtime'],
	['source', 'untrusted or changed configuration source'],
	['target', 'invalid HTTPS origin or namespace'],
	['scope', 'origin or namespace mismatch'],
] as const);
// Preserve only our fixed diagnostic, never a host exception's mutable message, cause or properties.
const diagnostics = new WeakMap<object, string>();

export function vaultAuthorizationError(reason: 'runtime' | 'source' | 'target' | 'scope') {
	const detail = denialReasons.get(reason);
	const message = detail ? `${denied}: ${detail}` : denied;
	const error = new Error(message);
	diagnostics.set(error, message);
	return error;
}

async function connect({ name, config, host, fetch = globalThis.fetch }: VaultServiceOptions) {
	// Parse the same snapshot presented for authorization, never the caller's mutable config after an await.
	const snapshot = structuredClone(config);
	const { auth, mounts, namespace } = parseVaultServiceOptions(snapshot);
	const readOnly = snapshot.readOnly !== false;
	const baseUrl = snapshot.baseUrl!;
	try {
		const scope = await host.authorize({ name, config: snapshot });
		if (typeof scope?.authorizeOrigin !== 'function') throw new Error();
		const allowHttpLoopback = scope.allowHttpLoopback === true;
		const getEnv = scope.getEnv?.bind(scope);
		const origin = validateVaultOrigin(resolveConfigEnvString(baseUrl, getEnv, { url: true }), { allowHttpLoopback });
		if (scope.authorizeOrigin(origin, namespace) !== true) throw vaultAuthorizationError('scope');
		const getSecret = scope.getSecret?.bind(scope);
		const client = createVaultClient({
			baseUrl: origin, namespace, allowHttpLoopback, fetch,
			getToken: auth && (({ signal }) => resolveConfigCredential(auth.token, { getEnv, getSecret, signal })),
		});
		return { client, mounts, readOnly };
	} catch (error) {
		throw new CliConfigError(typeof error === 'object' && error !== null ? diagnostics.get(error) ?? denied : denied);
	}
}

function request(options?: VaultServiceCallOptions) {
	return { signal: options?.signal, timeoutMs: options?.context?.timeoutMs };
}

type KvOperation = Exclude<VaultOperation, VaultDatabaseOperation | 'status' | 'whoami'>;
type Mounts = ReturnType<typeof parseVaultServiceOptions>['mounts'];

function validateEmpty(operation: 'status' | 'whoami', input: unknown) {
	if (!contract[operation]['~orpc'].inputSchema?.safeParse(input).success) throw new VaultError('invalid-input');
}

function checkAccess(operation: VaultOperation, readOnly: boolean) {
	if (!Object.hasOwn(contract, operation)) throw new Error('Unknown Vault operation');
	const { readOnlyHint, writeRisk } = contract[operation]['~orpc'].meta;
	if (readOnly && (readOnlyHint !== true || writeRisk)) throw new Error('Selected service is read-only');
}

function createRoute(mounts: Mounts, readOnly: boolean) {
	return function route<K extends KvOperation>(operation: K, input: unknown) {
		checkAccess(operation, readOnly);
		const result = contract[operation]['~orpc'].inputSchema?.safeParse(input);
		if (!result?.success) throw new VaultError('invalid-input');
		const alias = result.data.mount;
		const mount = requireMount(mounts, alias);
		if (mount.engine !== 'kv') throw new Error('Operation requires a Vault KV mount');
		const { path, version } = mount;
		if (operation === 'kvRead') {
			if (version === 1 && 'version' in result.data && result.data.version !== undefined) throw new Error('KV v1 does not support version');
		} else if (operation === 'kvPut') {
			const cas = 'cas' in result.data ? result.data.cas : undefined;
			if (version === 1 && cas !== undefined) throw new Error('KV v1 does not support CAS');
			if (version === 2 && cas === undefined) throw new Error('KV v2 replacement requires CAS');
		} else if (operation !== 'kvList') {
			const required = operation === 'kvDeleteV1' ? 1 : 2;
			if (version !== required) throw new Error(`Operation requires KV v${required}`);
		}
		// The indexed schema validates this operation's inputs; only the alias changes for transport.
		return { params: { ...result.data, mount: path } as VaultServiceInputs[K], engineVersion: version };
	};
}

function requireMount(mounts: Mounts, alias: string): Mounts[string] {
	if (!Object.hasOwn(mounts, alias)) throw new Error('Vault mount is not configured');
	return mounts[alias];
}

function databaseRole(mounts: Mounts, readOnly: boolean, operation: VaultDatabaseOperation, input: unknown) {
	checkAccess(operation, readOnly);
	const parsed = VaultDatabaseRoleInputSchema.safeParse(input);
	if (!parsed.success) throw new VaultError('invalid-input');
	const mount = requireMount(mounts, parsed.data.mount);
	if (mount.engine !== 'database') throw new Error('Operation requires a Vault Database mount');
	const alias = parsed.data.role;
	if (!Object.hasOwn(mount.roles, alias)) throw new Error('Vault database role is not configured');
	const role = mount.roles[alias];
	const kind = operation === 'databaseStaticCredentials' ? 'static' : 'dynamic';
	if (role.kind !== kind) throw new Error(`Operation requires a ${kind} Vault database role`);
	return { mount: mount.path, role: role.name };
}

function revokeInput(input: unknown) {
	const parsed = VaultDatabaseRevokeInputSchema.safeParse(input);
	if (!parsed.success) throw new VaultError('invalid-input');
	const { leaseId, ...role } = parsed.data;
	return { leaseId, role };
}

/** Check the role before the CLI opens the protected lease receipt used by revoke. */
export function preflightVaultDatabaseRole(config: Readonly<CliServiceConfig>, operation: VaultDatabaseOperation, input: unknown): void {
	databaseRole(parseVaultServiceOptions(config).mounts, config.readOnly !== false, operation, input);
}

export function preflightVaultOperation(config: Readonly<CliServiceConfig>, operation: VaultOperation, input: unknown): void {
	const { mounts } = parseVaultServiceOptions(config);
	const readOnly = config.readOnly !== false;
	if (operation === 'status' || operation === 'whoami') validateEmpty(operation, input);
	else if (operation === 'databaseStaticCredentials' || operation === 'databaseIssue') databaseRole(mounts, readOnly, operation, input);
	else if (operation === 'databaseRevoke') databaseRole(mounts, readOnly, operation, revokeInput(input).role);
	else createRoute(mounts, readOnly)(operation, input);
}

export async function createVaultService(options: VaultServiceOptions): Promise<IVaultService> {
	const { client, mounts, readOnly } = await connect(options);
	const route = createRoute(mounts, readOnly);
	return {
		type: 'vault', readOnly,
		async status(input, options) {
			validateEmpty('status', input);
			return client.status(request(options));
		},
		async whoami(input, options) {
			validateEmpty('whoami', input);
			return client.whoami(request(options));
		},
		async kvList(input, options) {
			const { params, engineVersion } = route('kvList', input);
			return client.kvList({ ...params, engineVersion }, request(options));
		},
		async kvMetadata(input, options) {
			return client.kvMetadata(route('kvMetadata', input).params, request(options));
		},
		async kvRead(input, options) {
			const { params, engineVersion } = route('kvRead', input);
			return client.kvRead({ ...params, engineVersion }, request(options));
		},
		async kvCreate(input, options) {
			return client.kvCreate(route('kvCreate', input).params, request(options));
		},
		async kvPut(input, options) {
			const { params, engineVersion } = route('kvPut', input);
			return client.kvPut({ ...params, engineVersion }, request(options));
		},
		async kvPatch(input, options) {
			return client.kvPatch(route('kvPatch', input).params, request(options));
		},
		async kvDeleteLatest(input, options) {
			return client.kvDeleteLatest(route('kvDeleteLatest', input).params, request(options));
		},
		async kvDeleteVersions(input, options) {
			return client.kvDeleteVersions(route('kvDeleteVersions', input).params, request(options));
		},
		async kvUndeleteVersions(input, options) {
			return client.kvUndeleteVersions(route('kvUndeleteVersions', input).params, request(options));
		},
		async kvDestroyVersions(input, options) {
			return client.kvDestroyVersions(route('kvDestroyVersions', input).params, request(options));
		},
		async kvPurgeMetadata(input, options) {
			return client.kvPurgeMetadata(route('kvPurgeMetadata', input).params, request(options));
		},
		async kvDeleteV1(input, options) {
			return client.kvDeleteV1(route('kvDeleteV1', input).params, request(options));
		},
		async databaseStaticCredentials(input, options) {
			return client.databaseStaticCredentials(databaseRole(mounts, readOnly, 'databaseStaticCredentials', input), request(options));
		},
		async databaseIssue(input, options) {
			return client.databaseIssue(databaseRole(mounts, readOnly, 'databaseIssue', input), request(options));
		},
		async databaseRevoke(input, options) {
			const { leaseId, role } = revokeInput(input);
			return client.databaseRevoke({ ...databaseRole(mounts, readOnly, 'databaseRevoke', role), leaseId }, request(options));
		},
	};
}
