import type { CliServiceConfig } from '../config';
import type { ServiceConfigAdmission } from '../config/assertServiceProviderConfig';
import type { SqlAdapterFactory } from '../sql/types';
import type { RedisAdapterFactory } from '../redis';
import type { EdgeTtsSocketFactory } from '@wener/client/tts';
import type { IFileSystem } from '../../fs/IFileSystem';
import type { ServiceCapability, ServiceRegistry } from '../registry';

/** Static provider information shared by service discovery consumers. */
export interface ServiceProviderMetadata {
	title?: string;
	description?: string;
	documentationUrl?: string;
	examples?: readonly { command: string; description?: string }[];
}

export interface ServiceInputValidator<I> {
	safeParse(value: unknown): { success: true; data: I } | { success: false; error?: unknown };
}

/** The helper captures the capability/input pair before operations are collected. */
/** `S` is the service interface the operation invokes; `capability` is its runtime key. */
export interface ServiceOperation<S = unknown, O = unknown> {
	readonly capability: ServiceCapability<S>;
	readonly tool: ServiceTool;
	readonly input: ServiceInputValidator<unknown>;
	readonly policy?: ServiceOperationPolicy;
	execute(registry: ServiceRegistry, name: string, input: unknown, options?: ServiceCallOptions): Promise<O>;
}

export type ServiceWriteRisk = 'write' | 'high-risk-write';

/** Local, pure hooks. Not inferred from or sent to a remote runtime. */
export interface ServiceOperationPolicy {
	/** Extra confirmation for a configured variant of an already declared write. Never lowers the base risk. */
	requiresHighRiskConfirmation?(config: Readonly<CliServiceConfig>): boolean;
	/** Reject unsafe input with a fixed, non-sensitive error before loading a client. */
	preflight?(input: unknown): void;
	/** CLI-only compatibility profile. No I/O, configuration resolution, or mutation. */
	prepareCliInput?(input: unknown): unknown;
}

/** A finer-grained selector for a provider alias that identifies a backend variant. */
export interface ServiceProviderAliasSelection {
	readonly key: string;
	readonly optionsSchema?: ServiceOptionsSchema;
	matches(config: Readonly<CliServiceConfig>): boolean;
}

export type SelectServiceProviderAlias = (alias: string) => ServiceProviderAliasSelection | undefined;

export interface ResolvedServiceContext {
	services: Readonly<Record<string, CliServiceConfig>>;
	configuredServices?: Readonly<Record<string, CliServiceConfig>>;
}

export interface ServiceTool {
	title?: string;
	description?: string;
	inputSchema: Record<string, unknown>;
	outputSchema?: Record<string, unknown>;
	annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean; supportsDryRun?: boolean; writeRisk?: ServiceWriteRisk };
}
export interface ServiceOptionsSchema {
	safeParse(value: unknown): { success: true; data: unknown } | { success: false; error?: unknown };
	jsonSchema?: Record<string, unknown>;
	toJSONSchema?(options: { io: 'input' }): Record<string, unknown>;
}
export interface ServiceMethodContract {
	description?: string;
	inputSchema?: Record<string, unknown>;
	outputSchema?: Record<string, unknown>;
	inputType?: string;
	outputType?: string;
}
export interface ServiceContract {
	methods: Record<string, ServiceMethodContract>;
}
export interface ServiceSchema {
	service?: { id?: string; name?: string; provider?: string; readOnly?: boolean };
	/** Execution identities the selected service accepts; absent means no identity selection. */
	identities?: readonly string[];
	/** The service enforces `ServiceCallOptions.principal` before sending any request. */
	principalBinding?: true;
	tools: Record<string, ServiceTool>;
}
export interface ServiceCallOptions {
	signal?: AbortSignal;
	/** Requested execution identity; the runtime only checks it against the service declaration. */
	identity?: string;
	/**
	 * The caller this call must run as; the provider refuses any other caller before sending a request.
	 * Opaque to the runtime, which only requires the service to declare principal binding.
	 */
	principal?: string;
}

/** 与 wcli schema/call 的参数结构一致；transport 和认证由宿主提供。 */
export interface ServiceRuntimeClient {
	getSchema(input: { params: { service: string } }, options?: ServiceCallOptions): Promise<ServiceSchema>;
	call(
		input: { params: { service: string }; body: { toolName: string; input: unknown; identity?: string; principal?: string } },
		options?: ServiceCallOptions,
	): Promise<unknown>;
}
export interface ServiceClient {
	getSchema(options?: ServiceCallOptions): Promise<ServiceSchema>;
	call(tool: string, input: unknown, options?: ServiceCallOptions): Promise<unknown>;
	close?(): void | Promise<void>;
}
export interface ServiceProviderContext {
	name: string;
	config: CliServiceConfig;
	context: ResolvedServiceContext;
	fetch: typeof globalThis.fetch;
	sqlDriver?: SqlAdapterFactory;
	redisDriver?: RedisAdapterFactory;
	edgeTtsSocketFactory?: EdgeTtsSocketFactory;
	/** Host port for local paths; browser hosts leave it unset. */
	createLocalFileSystem?: LocalFileSystemFactory;
	/** Host-owned ports for this provider; never derived from a remote request body. */
	hostPorts?: ServiceHostPorts;
	getEnv?(name: string): string | undefined;
}

/** Provider-specific host data, validated by the provider that reads it. */
export type ServiceHostPorts = Readonly<Record<string, unknown>>;
/** Host ports keyed by canonical provider name. */
export type ServiceProviderPorts = Readonly<Record<string, ServiceHostPorts>>;

/** Fixed message for a requested identity the selected service does not declare. */
export const SERVICE_IDENTITY_UNSUPPORTED = 'Selected service does not support identity selection';
/** Fixed message for a principal binding the selected service does not declare. */
export const SERVICE_PRINCIPAL_UNSUPPORTED = 'Selected service does not support principal binding';
const SERVICE_OPTION_CONFLICT = 'Conflicting service call context';

/**
 * Merge a per-call value with the client-wide one. Both may be given only when they agree, so a
 * caller cannot silently lose the stricter setting.
 */
export function mergeServiceCallValue(label: 'identity' | 'principal', base?: string, call?: string): string | undefined {
	if (base !== undefined && call !== undefined && base !== call) throw new Error(`${SERVICE_OPTION_CONFLICT}: ${label}`);
	return call ?? base;
}

/** Creates a filesystem confined to `root`; supplied by hosts with local disk access. */
export type LocalFileSystemFactory = (options: { root: string }) => IFileSystem | Promise<IFileSystem>;
export interface ServiceProvider extends ServiceProviderMetadata, ServiceConfigAdmission {
	name: string;
	/** Typed adapters resolve references when loading a capability, after schema discovery. */
	deferConfigResolution?: boolean;
	/** A CLI host must not dispatch this provider through its injected remote runtime. */
	localRuntimeOnly?: boolean;
	aliases?: readonly string[];
	selectAlias?: SelectServiceProviderAlias;
	capabilities?: readonly string[];
	/** Execution identities accepted by `ServiceCallOptions.identity`; the provider validates each call. */
	identities?: readonly string[];
	/** The provider enforces `ServiceCallOptions.principal`. */
	principalBinding?: boolean;
	optionsSchema?: ServiceOptionsSchema;
	contract?: ServiceContract;
	/** Static discovery metadata; adapters return independent clones from getSchema. */
	tools?: Record<string, ServiceTool>;
	/** Non-serializable local operation hooks, kept separate from catalog metadata. */
	operationPolicies?: Readonly<Record<string, ServiceOperationPolicy>>;
	create(context: ServiceProviderContext): ServiceClient | Promise<ServiceClient>;
}
