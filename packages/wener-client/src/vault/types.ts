export type VaultJsonValue = null | boolean | number | string | VaultJsonObject | VaultJsonValue[];
export type VaultJsonObject = { [key: string]: VaultJsonValue };
export type VaultErrorKind =
	| 'invalid-input' | 'invalid-json' | 'too-large' | 'auth' | 'aborted' | 'timeout'
	| 'transport' | 'http' | 'invalid-response' | 'cas-conflict' | 'version-unavailable';
export type VaultOutcome = 'not-sent' | 'rejected' | 'unknown';

export class VaultError extends Error {
	readonly kind: VaultErrorKind;
	readonly status?: number;
	readonly requestId?: string;
	readonly outcome: VaultOutcome;

	constructor(kind: VaultErrorKind, details: { status?: number; requestId?: string; outcome?: VaultOutcome } = {}) {
		super(`Vault: ${kind}${details.outcome === 'unknown' ? ' (request outcome unknown)' : ''}`);
		this.name = 'VaultError';
		this.kind = kind;
		this.status = details.status;
		this.requestId = details.requestId;
		this.outcome = details.outcome ?? 'not-sent';
	}
}

export interface VaultClientOptions {
	baseUrl: string;
	fetch: (url: string, init: RequestInit) => Promise<Response>;
	getToken?: (options: { signal: AbortSignal }) => string | undefined | Promise<string | undefined>;
	namespace?: string;
	allowHttpLoopback?: boolean;
	timeoutMs?: number;
}
export interface VaultRequestOptions {
	signal?: AbortSignal;
	timeoutMs?: number;
}
export interface VaultVersion {
	number: number;
	createdAt?: string;
	deletedAt?: string;
	destroyed?: boolean;
}
export interface VaultWriteResult {
	requestId?: string;
	version?: number;
}
export interface VaultDatabaseRole {
	mount: string;
	role: string;
}
export interface VaultDatabaseCredentials {
	username: string;
	password: string;
}
export interface VaultDatabaseStaticResult {
	credentials: VaultDatabaseCredentials;
	ttlSeconds?: number;
}
export interface VaultDatabaseIssueResult {
	credentials: VaultDatabaseCredentials;
	lease: { id: string; ttlSeconds: number; renewable: boolean };
}
type Key = { mount: string; path: string };
type Engine = { engineVersion: 1 | 2 };
type Write<T = Key> = (input: T, options?: VaultRequestOptions) => Promise<VaultWriteResult>;
type HistoryWrite = Write<Key & { versions: number[] }>;
export interface VaultClient {
	status(options?: VaultRequestOptions): Promise<{
		httpStatus: number;
		initialized: boolean;
		sealed: boolean;
		standby: boolean;
		performanceStandby?: boolean;
		version?: string;
	}>;
	whoami(options?: VaultRequestOptions): Promise<{ policies: string[]; ttlSeconds: number; renewable: boolean }>;
	kvList(input: Engine & { mount: string; path?: string }, options?: VaultRequestOptions): Promise<{ keys: string[] }>;
	kvMetadata(input: Key, options?: VaultRequestOptions): Promise<{
		currentVersion: number;
		oldestVersion: number;
		versions: Record<string, VaultVersion>;
	}>;
	kvRead(input: Key & Engine & { version?: number }, options?: VaultRequestOptions): Promise<{
		data: VaultJsonObject;
		version?: VaultVersion;
	}>;
	kvCreate: Write<Key & { data: VaultJsonObject }>;
	kvPut: Write<Key & Engine & { data: VaultJsonObject; cas?: number }>;
	kvPatch: Write<Key & { patch: VaultJsonObject; cas: number }>;
	kvDeleteLatest: Write;
	kvDeleteVersions: HistoryWrite;
	kvUndeleteVersions: HistoryWrite;
	kvDestroyVersions: HistoryWrite;
	kvPurgeMetadata: Write;
	kvDeleteV1: Write;
	databaseStaticCredentials(input: VaultDatabaseRole, options?: VaultRequestOptions): Promise<VaultDatabaseStaticResult>;
	/** Creates a database account and lease, despite using HTTP GET. */
	databaseIssue(input: VaultDatabaseRole, options?: VaultRequestOptions): Promise<VaultDatabaseIssueResult>;
	databaseRevoke: Write<VaultDatabaseRole & { leaseId: string }>;
}
