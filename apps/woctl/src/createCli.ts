import type {
	MessageGenerationOptions,
	MessageGenerationRequest,
	MessageGenerationResult,
} from '@wener/client/ai/message-generation';
import type { EdgeTtsSocketFactory } from '@wener/client/tts';
import {
	Cli,
	type CliCommand,
	type CliCommandDefinition,
	type CliContext,
	type CliOptions,
	type CliOutputDefaults,
	type CliSuggestionVisibility,
	type CliTable,
	type CliTerminalInfo,
	CliUsageError,
	resolveCliOutputSelection,
	splitCliCommandLine,
} from '@wener/common/cli';
import { redact } from '@wener/common/redact';
import { type AgentInfo, detectAgent } from '@wener/common/runtime/agent';
import { hasServiceSecretReference, isConfigRecord, normalizeLegacyServiceEnvOptions } from '@wener/common/service/config';
import {
	ApolloCliDefinition,
	createOpenObserveServiceToolClient,
	createServiceRuntime,
	OpenObserveCliDefinition,
	type ServiceProvider,
	ServiceProviderRegistry,
	type ServiceRuntimeClient,
	type SqlAdapterFactory,
} from '@wener/common/service';
import {
	type CatalogPage,
	type ConfiguredServiceCatalog,
	createConfiguredServiceCatalog,
	createMemoryServiceCatalog,
	type IServiceCatalog,
} from '@wener/common/service/catalog';
import {
	assertServiceCliExposedConfig,
	createServiceCliCommand,
	parseServiceCliIdentity,
	ServiceCliHighRiskOption,
	serviceCliConfirmWrite,
	type ServiceCliAdHocConnection,
	type ServiceCliBinding,
	type ServiceCliByteSource,
	type ServiceCliClientFactory,
	type ServiceCliDefinition,
	type ServiceCliIdentityDeclaration,
	type ServiceCliListFilesOptions,
	type ServiceCliPaths,
	ServiceCliRedactOption,
	type ServiceCliRegistrationOptions,
	type ServiceCliRenameOptions,
	type ServiceCliRenameResult,
	type ServiceCliWriteOptions,
	type ServiceCliWritePolicy,
	type ServiceCliXlsx,
} from '@wener/common/service/cli';
import type { RedisAdapterFactory } from '@wener/common/service/redis';
import {
	getServiceOptionsJsonSchema,
	hasDryRunFlag,
	isDryRunBypass,
	type LocalFileSystemFactory,
	SERVICE_DRY_RUN_UNSUPPORTED,
	SERVICE_IDENTITY_UNSUPPORTED,
	type ServiceProviderPorts,
	type ServiceSchema,
	selectProviderService,
} from '@wener/common/service/runtime';
import { createRemoteServiceToolClient } from '@wener/common/service/runtime/client';
import {
	type CliConfig,
	CliConfigError,
	CliConfigNameSchema,
	type CliConfigStore,
	type CliServiceConfig,
	describeCliContext,
	type ResolvedCliContext,
	resolveCliContext,
} from 'common/context';
import { BuiltinHostExtensions, BuiltinServiceCliBindings } from './builtin/cli';
import { createCliCatalog, describeServiceProvider, formatServiceProviderTypeScript } from './catalog';
import { createCliLogger, GlobalCliOptions, type LogLevel } from './cli/options';
import {
	openCommandBytes,
	optionStrings,
	writeCommandOutput as output,
	readCommandBytes,
	readCommandText as readText,
	setConfigEntry,
	optionString as text,
	validateCommandOutputTarget,
	writeCommandOutputToFile,
} from './command-utils';
import { createAiCatalogCommands } from './commands/ai-catalog';
import { createCatalogCommand } from './commands/catalog';
import { createDiagnosticsCommands } from './commands/diagnostics';
import {
	confirmConfiguredServiceWrite,
	configuredServiceWriteRisk,
	preflightConfiguredServiceOperation,
	type ConfiguredServiceOperation,
} from './commands/configured-service-operation';
import { createMcpCommand } from './commands/mcp';
import { createPromptCommand } from './commands/prompt';
import { createRenderCommands } from './commands/render';
import { getCapabilityServiceRows, matchesDefaultService, selectCapabilityService } from './commands/service-capability';
import { createServiceExtraCommands } from './commands/service-extra';
import { APP_NAME, ENV, LEGACY_ENV } from './const';
import { createBuiltinProviders, SystemCliDefinition, VERSION } from './core';
import { createFetchCommand } from './services/fetch';
import { createImageCommand, createVideoCommand } from './services/media';
import { createSearchCommand } from './services/search';
import { type VideoReceiptObserver, VideoReceiptPort, type VideoTask, VideoTaskSchema } from '@wener/common/service/video';
import { createTtsCommand } from './services/tts';
import { createVaultCommand, type CliVaultHost } from './services/vault';

/** Application metadata; provider names need not match command names or aliases. */
export interface WoctlCommand extends Omit<CliCommand<CliExecution>, 'commands'> {
	serviceProvider?: string;
	serviceCapability?: string;
	hostCapability?: string;
	adHocOptions?: readonly string[];
	/** Runs without loading configuration; its help and execution never need a configured service. */
	offline?: boolean;
	commands?: readonly WoctlCommand[];
}

export interface WocliDescribeOptions {
	context?: string;
	argv?: readonly string[];
}

export interface CliHost {
	config: CliConfigStore;
	runtime?: ServiceRuntimeClient;
	providers?: readonly ServiceProvider[];
	serviceCliBindings?: readonly ServiceCliBinding[];
	capabilities?: readonly string[];
	commands?: readonly WoctlCommand[];
	info?: Record<string, unknown>;
	fetch?: typeof globalThis.fetch;
	sqlDriver?: SqlAdapterFactory;
	redisDriver?: RedisAdapterFactory;
	edgeTtsSocketFactory?: EdgeTtsSocketFactory;
	/** Local disk access for the fs service; browser hosts leave it unset. */
	createLocalFileSystem?: LocalFileSystemFactory;
	/** Provider-specific host capabilities; one with a builtin extension's name replaces it. */
	hostExtensions?: readonly CliHostExtension[];
	/** A stable revision of the loaded configuration, bound into provider ports (for example auth grants). */
	getConfigRevision?(config: CliConfig): string | undefined;
	/** Vault's trusted local source and secret delivery; ordinary CLI I/O never implies this authority. */
	vault?: CliVaultHost;
	env?: Readonly<Record<string, string | undefined>>;
	getEnv?(name: string): string | undefined;
	term?: CliTerminalInfo;
	/** Default presentation for standard data commands, independent of the terminal and service data. */
	outputDefaults?: CliOutputDefaults;
	generate?(request: MessageGenerationRequest, options: MessageGenerationOptions): Promise<MessageGenerationResult>;
	readText?(value: string, options: { signal: AbortSignal; maxBytes: number }): Promise<string>;
	/** Binary `@file`/`-` input with the same size bound as readText. */
	readBytes?(value: string, options: { signal: AbortSignal; maxBytes: number }): Promise<Uint8Array>;
	/** Ranged `@file` input for large uploads: opened without reading, then read in slices; browser hosts leave it unset. */
	openBytes?(value: string, options: { signal: AbortSignal; noFollow?: boolean }): Promise<ServiceCliByteSource>;
	renderDocument?(source: string, options: import('./commands/render').DocumentRenderOptions): Promise<string>;
	/** Optional native legacy Word converter; OOXML parsing itself is browser-safe. */
	convertLegacyWordToDocx?(data: Uint8Array, options: { signal: AbortSignal }): Promise<Uint8Array>;
	/** Read referenced local Markdown images; hosts decide how references are resolved and confined. */
	loadMarkdownImage?(
		href: string,
		options: import('./terminal-render').MarkdownImageLoadOptions,
	): Promise<import('common/tui').TerminalMarkdownImage | undefined>;
	/** Optional native conversion for terminal protocols that only accept PNG. */
	convertTerminalImageToPng?(data: Uint8Array, signal: AbortSignal): Promise<Uint8Array | undefined>;
	writeText?(path: string, content: string, options: { signal: AbortSignal }): Promise<void>;
	/** Binary file output; `existing` chooses between creating a new file, replacing one, or the plain write. */
	writeBytes?(
		path: string,
		content: Uint8Array,
		options: { signal: AbortSignal } & Omit<ServiceCliWriteOptions, 'signal'>,
	): Promise<void>;
	/** Path arithmetic of the file system `writeBytes` writes to; browser hosts leave it unset. */
	paths?: ServiceCliPaths;
	/** The `existing` policies `writeBytes` keeps; a command that needs another is refused before any service access. */
	writePolicies?: readonly ServiceCliWritePolicy[];
	/** XLSX workbook codec (bytes to cell values and back) for service commands; browser hosts leave it unset. */
	xlsx?: ServiceCliXlsx;
	/** Atomically move a regular file within a folder under an existing-entry policy; browser hosts leave it unset. */
	renameFile?(
		from: string,
		to: string,
		options: { signal: AbortSignal } & Omit<ServiceCliRenameOptions, 'signal'>,
	): Promise<ServiceCliRenameResult>;
	/** Remove one regular file (links and other entries refused); browser hosts leave it unset. */
	removeFile?(path: string, options: { signal: AbortSignal }): Promise<void>;
	/** Local file listing (a file as itself, a folder walked without following links); browser hosts leave it unset. */
	listFiles?(path: string, options: ServiceCliListFilesOptions & { signal: AbortSignal }): Promise<string[]>;
}
/** A bundle of provider-specific host capabilities: local commands and data ports for that provider. */
export interface CliHostExtension {
	name: string;
	commands?(): readonly WoctlCommand[];
	/** Ports keyed by provider name; only that provider receives its entry. */
	providerPorts?(scope: CliHostExtensionScope): ServiceProviderPorts | undefined;
}

interface CliHostExtensionScope {
	readonly context: string;
	readonly revision?: string;
	/** Original store-owned load object. Extensions may use its identity but must not modify it. */
	readonly config?: CliConfig;
}

function hostProviderPorts(
	extensions: readonly CliHostExtension[],
	scope: CliHostExtensionScope,
): ServiceProviderPorts | undefined {
	const merged: Record<string, ServiceProviderPorts[string]> = {};
	for (const extension of extensions) {
		for (const [provider, port] of Object.entries(extension.providerPorts?.(scope) ?? {})) {
			// Two extensions must not silently replace each other's ports for one provider.
			if (Object.hasOwn(merged, provider)) throw new CliUsageError('Conflicting host provider ports');
			merged[provider] = port;
		}
	}
	return Object.keys(merged).length ? merged : undefined;
}

export interface CliExecution extends CliContext {
	host: CliHost;
	selectedContext: string;
	/** Agent metadata derived only from this execution's environment snapshot. */
	agentInfo?: AgentInfo;
	configRevision?: string;
	configError?: CliConfigError;
	log(level: LogLevel, message: string): void;
	getConfigContext(options?: CliOptions): ResolvedCliContext;
	getServiceCatalog(options?: CliOptions, adHoc?: CliAdHocService): ConfiguredServiceCatalog;
	/** User configuration before automatic project contributions. */
	getUserConfigContext?(options?: CliOptions): ResolvedCliContext;
	resolveServiceProvider?(name: string): string | undefined;
	getServiceSelectionKey?(type: string): string;
	matchesServiceType?(config: Readonly<CliServiceConfig>, type: string): boolean;
	getServiceOperation?(provider: string, tool: string): ConfiguredServiceOperation | undefined;
	getServiceOptionsSchema?(name: string): Record<string, unknown> | undefined;
	getServiceCapabilities?(provider: string): readonly string[];
	withServices<T>(
		options: CliOptions,
		run: (runtime: ServiceRuntimeClient, context: ResolvedCliContext) => Promise<T>,
		adHoc?: CliAdHocService,
		videoReceipt?: { service: string; accept(task: VideoTask): void },
	): Promise<T>;
}

interface CliAdHocService {
	name: string;
	config: CliServiceConfig;
	getEnv?: ServiceCliAdHocConnection['getEnv'];
}

// Resolved views clone their configuration records. Compare own data, not object identity or display metadata.
function sameServiceConfig(left: unknown, right: unknown): boolean {
	if (Object.is(left, right)) return true;
	if (Array.isArray(left) || Array.isArray(right)) {
		if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
	} else if (!isConfigRecord(left) || !isConfigRecord(right)) return false;
	const a = left as Record<string, unknown>;
	const b = right as Record<string, unknown>;
	const keys = Object.keys(a);
	return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameServiceConfig(a[key], b[key]));
}

export function createWoctlServiceCommand<S>(
	definition: ServiceCliDefinition<S>,
	provider = definition.name,
	createClient?: ServiceCliClientFactory<S>,
	registration?: ServiceCliRegistrationOptions,
): WoctlCommand {
	const capability = registration?.capability;
	// A definition that names a credential option fails at registration, before any command runs.
	assertServiceCliExposedConfig(definition.exposedConfig);
	const adHocDefinition = definition.adHoc;
	const adHocOptions = Object.freeze([...(adHocDefinition?.options ?? [])]);
	const selectionContext = (resolved: ResolvedCliContext, options: CliOptions, context: CliExecution) => {
		const user = context.getUserConfigContext?.(options);
		if (!user || user === resolved) return resolved;
		const canonical = (type: string) => context.resolveServiceProvider?.(type) ?? type;
		const hasLocalSecret = (snapshot: ResolvedCliContext) => Object.values(snapshot.configuredServices ?? snapshot.services).some((entry) => {
			const matches = capability ? context.getServiceCapabilities?.(entry.provider)?.includes(capability) : canonical(entry.provider) === canonical(provider);
			return matches && hasServiceSecretReference(entry);
		});
		// Project layers must not influence the candidate set or defaults when choosing a credential-bearing connection.
		return hasLocalSecret(user) || hasLocalSecret(resolved) ? user : resolved;
	};
	const adHocConnection = (options: CliOptions, context: CliExecution): CliAdHocService | undefined => {
		if (!adHocDefinition || !adHocOptions.some((name) => options[name] !== undefined)) return undefined;
		const connection = adHocDefinition.create(options);
		const canonicalProvider = context.resolveServiceProvider?.(provider) ?? provider;
		const name = text(options, 'service') ?? connection.name ?? canonicalProvider;
		if (!CliConfigNameSchema.safeParse(name).success) throw new CliUsageError('Invalid ad hoc service name');
		const config = {
			provider: canonicalProvider,
			readOnly: connection.readOnly ?? true,
			options: connection.options ?? {},
		};
		return { name, config, getEnv: connection.getEnv };
	};
	return {
		...(capability ? { serviceCapability: capability } : { serviceProvider: provider }),
		...(adHocDefinition ? { adHocOptions } : {}),
		...createServiceCliCommand<S, CliExecution>(definition, {
			options: [
				{ name: 'service', description: 'Select a service by name' },
				...(capability ? [{ name: 'provider', description: 'Filter configured services by provider type' }] : []),
				{
					name: 'list-services',
					type: 'boolean',
					description: capability
						? `List enabled services supporting ${capability} in the current context`
						: 'List available services of the same type in the current context',
				},
				{ name: 'output-file', description: 'Write the formatted result to a file; - writes to stdout' },
			],
			readText,
			readBytes: readCommandBytes,
			openBytes: (value, context: CliExecution, openOptions) =>
				openCommandBytes(value, context, openOptions?.noFollow ? { noFollow: true } : {}),
			// Progress goes to stderr only, so --json output stays clean.
			progress: (message, context: CliExecution) => context.stderr?.(`${message}\n`),
			// A list printed without its cursor: the line says how to read on (the exit status is 3).
			notice: (message, context: CliExecution) => context.stderr?.(`${message}\n`),
			writeBytes: (path, content, context: CliExecution, writeOptions) => {
				if (!context.host.writeBytes) throw new CliUsageError('Host does not support binary file output');
				return context.host.writeBytes(path, content, {
					signal: writeOptions?.signal ?? context.signal,
					...(writeOptions?.existing ? { existing: writeOptions.existing } : {}),
				});
			},
			paths: (context: CliExecution) => context.host.paths,
			xlsx: (context: CliExecution) => context.host.xlsx,
			// The caller's own signal only: a commit or cleanup must finish after the command is cancelled.
			renameFile: (from, to, context: CliExecution, renameOptions) =>
				context.host.renameFile!(from, to, {
					existing: renameOptions.existing,
					signal: renameOptions.signal ?? AbortSignal.timeout(30_000),
				}),
			removeFile: (path, context: CliExecution, removeOptions) =>
				context.host.removeFile!(path, { signal: removeOptions?.signal ?? AbortSignal.timeout(30_000) }),
			listFiles: (path, context: CliExecution, listOptions) =>
				context.host.listFiles!(path, {
					...listOptions,
					signal: listOptions.signal ? AbortSignal.any([context.signal, listOptions.signal]) : context.signal,
				}),
			writePolicies: (context: CliExecution) => context.host.writePolicies ?? [],
			// The port functions above are wrappers; only what this host really has reaches a command.
			available: (port, context: CliExecution) => Boolean(context.host[port]),
			async root(options, context: CliExecution, help) {
				if (!options['list-services']) {
					context.stdout(help);
					return;
				}
				const adHoc = adHocConnection(options, context);
				if (adHoc) {
					const service = await context.getServiceCatalog(options, adHoc).catalog.getService({ key: adHoc.name }, { signal: context.signal });
					if (!service) throw new CliUsageError('Unknown service');
					await writeCommandOutputToFile(
						[
							{
								name: service.key,
								provider: service.type,
								readOnly: service.readonly,
								default: true,
								adHoc: true,
							},
						],
						options,
						context,
					);
					return;
				}
				const resolved = selectionContext(context.getConfigContext(options), options, context);
				if (capability) {
					await writeCommandOutputToFile(getCapabilityServiceRows(context, options, capability, resolved), options, context);
					return;
				}
				const canonical = (name: string) => context.resolveServiceProvider?.(name) ?? name;
				const defaults = new Set(
					Object.entries(resolved.defaults)
						.filter(([name]) => canonical(name) === canonical(provider))
						.map(([, name]) => name),
				);
				await writeCommandOutputToFile(
					Object.entries(resolved.services)
						.filter(([, config]) => canonical(config.provider) === canonical(provider))
						.map(([name, config]) => ({
							name,
							provider: canonical(config.provider),
							readOnly: config.readOnly,
							default: defaults.has(name),
						})),
					options,
					context,
				);
			},
			async run(operation, options, context, prepare) {
				validateCommandOutputTarget(options, context);
				const adHoc = adHocConnection(options, context);
				// Service selection reads configuration only; it never builds a runtime or provider ports.
				const select = (effective: ResolvedCliContext) => {
					const resolved = adHoc ? effective : selectionContext(effective, options, context);
					const resolveProviderName = (name: string) => context.resolveServiceProvider?.(name) ?? name;
					const canonicalProvider = resolveProviderName(provider);
					if (
						!capability &&
						!text(options, 'service') &&
						!Object.values(resolved.services).some(
							(config) => resolveProviderName(config.provider) === canonicalProvider,
						)
					)
						throw new CliUsageError(unconfiguredProviderMessage(canonicalProvider));
					const service =
						adHoc?.name ??
						(capability
							? selectCapabilityService(context, resolved, capability, options)
							: selectProviderService(resolved, {
									provider: canonicalProvider,
									explicit: text(options, 'service'),
									resolveProviderName,
									defaults: resolved.defaults,
								}));
					const config = resolved.services[service];
					if (resolved !== effective) {
						// Selecting from the trusted user view must not authorize a different merged service at dispatch.
						if (!Object.hasOwn(effective.services, service)) {
							if (Object.hasOwn(effective.configuredServices ?? {}, service))
								throw new CliUsageError('Selected service is disabled');
							throw new CliUsageError('Unknown service');
						}
						const actual = effective.services[service];
						if (resolveProviderName(actual.provider) !== resolveProviderName(config.provider))
							throw new CliUsageError('Project configuration cannot change the selected service provider');
						if (!sameServiceConfig(config, actual))
							throw new CliUsageError('Selected service requires trusted user service configuration');
					}
					// Only the configuration options the definition declares reach the command, and only options the
					// provider's schema defines; the schema is read from the registry, never from the runtime.
					const exposed = definition.exposedConfig ?? [];
					if (exposed.length) {
						const properties = context.getServiceOptionsSchema?.(config.provider)?.properties;
						const known = properties && typeof properties === 'object' ? Object.keys(properties) : [];
						assertServiceCliExposedConfig(exposed, new Set(known));
					}
					const declared = exposed.filter((name) => Object.hasOwn(config.options ?? {}, name));
					const picked = Object.fromEntries(declared.map((name) => [name, config.options?.[name]]));
					return { service, serviceConfig: config, readOnly: config.readOnly !== false, config: Object.freeze(picked) };
				};
				const identity = parseServiceCliIdentity(definition.identity, options);
				const dryRun = operation.supportsDryRun === true && options['dry-run'] === true;
				const configured = context.getConfigContext(options);
				const { service, serviceConfig, readOnly, config } = select(adHoc ? withAdHocService(configured, adHoc) : configured);
				const write = async (result: unknown) => {
					const tabular = ['table', 'wide'].includes(resolveCliOutputSelection(options).format);
					await writeCommandOutputToFile(
						result,
						options,
						context,
						tabular && operation.table ? operation.table(result) : undefined,
					);
				};
				// A local run (a preview, an offline lookup) happens before any runtime exists: no runtime, provider ports,
				// schema read, client or call.
				if (operation.localOptions?.some((name) => options[name] === true)) {
					context.signal.throwIfAborted();
					const prepared = await prepare({ readOnly, identity, config });
					if (!prepared.local) throw new Error('Local preview entry is missing');
					await write(await prepared.local({ signal: context.signal }));
					return;
				}
				// 参数准备先于获取 client；帮助和无效输入不会创建服务连接。
				await context.withServices(
					options,
					async (runtime) => {
						if (operation.mutating && !dryRun && readOnly) throw new CliUsageError('Selected service is read-only');
						const writeRisk = operation.tool && !dryRun
							? confirmConfiguredServiceWrite(context.getServiceOperation?.(serviceConfig.provider, operation.tool),
								serviceConfig, options, `${definition.name} ${operation.name}`)
							: undefined;
						// Identity and preview support come from the selected runtime and are checked before any input is read,
						// for read-only and writable services alike. A preview without declared tools fails closed.
						// Options that make the command call further tools (for example --wait) need them declared too.
						const optionTools = Object.entries(operation.optionTools ?? {}).filter(([name]) => options[name] === true);
						if (identity !== undefined || dryRun || optionTools.length) {
							const schema = await runtime.getSchema({ params: { service } }, { signal: context.signal });
							if (identity !== undefined) assertServiceIdentity(schema, identity);
							if (dryRun) assertServiceDryRun(schema, operation.dryRunTools);
							for (const [name, tools] of optionTools) assertServiceOptionTools(schema, name, tools);
						}
						const invoke = await prepare({ readOnly, writeRisk, identity, config });
						const clientOptions = { signal: context.signal, ...(identity === undefined ? {} : { identity }) };
						const client = createClient
							? await createClient(runtime, service, { ...clientOptions, readOnly })
							: await createRemoteServiceToolClient<S>(runtime, service, clientOptions);
						await write(await invoke(client, { signal: context.signal }));
					},
					adHoc,
				);
			},
		}),
	};
}

function parseKeyValueOptions(
	values: readonly string[],
	label: string,
	parseJson: boolean,
	dotNotation = false,
): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	for (const value of values) {
		const separator = value.indexOf('=');
		if (separator <= 0) throw new CliUsageError(`--${label} requires key=value`);
		const key = value.slice(0, separator).trim();
		const raw = value.slice(separator + 1);
		const parts = dotNotation ? key.split('.') : [key];
		if (
			!key ||
			parts.some(
				(part) => !/^[A-Za-z_][A-Za-z0-9_-]*$/u.test(part) || ['__proto__', 'constructor', 'prototype'].includes(part),
			)
		)
			throw new CliUsageError(`--${label} requires a valid key`);
		if (!parseJson) {
			setNestedOption(result, parts, raw);
			continue;
		}
		let parsed: unknown;
		try {
			parsed = raw.startsWith('json:') ? JSON.parse(raw.slice('json:'.length)) : JSON.parse(raw);
		} catch {
			parsed = raw;
		}
		setNestedOption(result, parts, parsed);
	}
	return result;
}

function setNestedOption(target: Record<string, unknown>, parts: readonly string[], value: unknown): void {
	let current = target;
	for (const part of parts.slice(0, -1)) {
		const existing = current[part];
		if (existing === undefined) current[part] = {};
		else if (!existing || typeof existing !== 'object' || Array.isArray(existing))
			throw new CliUsageError('Conflicting service option paths');
		current = current[part] as Record<string, unknown>;
	}
	const leaf = parts.at(-1)!;
	if (Object.hasOwn(current, leaf)) throw new CliUsageError(`Duplicate service option key: ${parts.join('.')}`);
	current[leaf] = value;
}

async function collectCatalogItems<T>(read: (cursor?: string) => Promise<CatalogPage<T>>): Promise<T[]> {
	const items: T[] = [];
	let cursor: string | undefined;
	do {
		const page = await read(cursor);
		items.push(...page.items);
		cursor = page.nextCursor;
	} while (cursor !== undefined);
	return items;
}

export function createCli(host: CliHost) {
	const providers = new ServiceProviderRegistry([...createBuiltinProviders(host.info), ...(host.providers ?? [])]);
	const resolveServiceProvider = (name: string) => providers.resolveName(name) ?? (host.runtime ? name : undefined);
	const getServiceCapabilities = (name: string): readonly string[] => {
		const canonical = providers.resolveName(name);
		return canonical ? (providers.get(canonical).capabilities ?? []) : [];
	};
	const serviceSelectors = {
		resolveServiceProvider,
		getServiceCapabilities,
		matchesServiceType: (config: Readonly<CliServiceConfig>, type: string) => providers.matchesServiceType(config, type),
	};
	let typeCatalog: IServiceCatalog | undefined;
	function registeredTypes(): IServiceCatalog {
		if (typeCatalog) return typeCatalog;
		const store = createMemoryServiceCatalog();
		for (const provider of providers.listProviders()) {
			const entry = { type: provider.name, title: provider.title, description: provider.description };
			try {
				// Use published documents only. Legacy converters run for an explicitly selected type, not on inventory.
				store.registerServiceSchema({ ...entry, publicConfigSchema: provider.optionsSchema?.jsonSchema });
			} catch {
				// An unexportable optional schema must not drop its type or hide other registrations.
				store.registerServiceSchema(entry);
			}
		}
		return (typeCatalog = store.catalog);
	}
	function createDiscovery(resolved: ResolvedCliContext): ConfiguredServiceCatalog {
		return createConfiguredServiceCatalog(resolved, {
			resolveProviderName: resolveServiceProvider,
			getProviderCapabilities: getServiceCapabilities,
			matchesDefault: (config, key) => matchesDefaultService(serviceSelectors, config, key),
			types: { listServiceSchema: (input, options) => registeredTypes().listServiceSchema(input, options) },
		});
	}
	const getServiceOperation = (provider: string, toolName: string): ConfiguredServiceOperation | undefined => {
		const entry = providers.find(provider);
		if (!entry?.tools || !Object.hasOwn(entry.tools, toolName)) return undefined;
		return { tool: entry.tools[toolName], policy: entry.operationPolicies?.[toolName] };
	};
	const cli = new Cli<CliExecution>(APP_NAME, { options: GlobalCliOptions });
	const serviceCliBindings = [...BuiltinServiceCliBindings, ...(host.serviceCliBindings ?? [])];
	const overrides = new Set(host.hostExtensions?.map((extension) => extension.name));
	const hostExtensions: readonly CliHostExtension[] = [
		...BuiltinHostExtensions.filter((extension) => !overrides.has(extension.name)),
		...(host.hostExtensions ?? []),
	];
	/** Identity options are declared by each provider's CLI definition; `service call --as` reuses them. */
	const identityDeclarations = new Map<string, ServiceCliIdentityDeclaration>();
	/** Provider-owned pure checks for generic `service call` inputs, keyed by provider then tool. */
	const preflights = new Map<string, NonNullable<ServiceCliDefinition<unknown>['preflight']>>();
	for (const binding of serviceCliBindings) {
		const { metadata } = binding;
		if (metadata.definition.identity) identityDeclarations.set(metadata.provider.name, metadata.definition.identity);
		const preflight = binding.register((definition) => definition.preflight);
		if (preflight) preflights.set(metadata.provider.name, preflight);
	}
	async function serviceTypeInfo(type: string, options: CliOptions, context: CliExecution): Promise<void> {
		const canonical = providers.resolveName(type);
		if (canonical === undefined) throw new Error('Unknown service provider');
		const { items: [schema] } = await registeredTypes().listServiceSchema({ type: canonical }, { signal: context.signal });
		if (!schema) throw new Error('Unknown service provider');
		const provider = providers.get(schema.type);
		const metadata = describeServiceProvider({ ...provider, optionsSchema: providers.getOptionsSchema(type) });
		if (options.typescript === true) {
			context.stdout(formatServiceProviderTypeScript(metadata));
			return;
		}
		output({ aliases: [], capabilities: [], ...metadata }, options, context);
	}
	const registrations: Array<{ method: 'add' | 'merge'; command: WoctlCommand }> = [];
	function add(command: WoctlCommand) {
		const snapshot = snapshotCommand(command);
		cli.add(snapshot);
		registrations.push({ method: 'add', command: snapshot });
	}
	function merge(command: WoctlCommand) {
		const snapshot = snapshotCommand(command);
		cli.merge(snapshot);
		registrations.push({ method: 'merge', command: snapshot });
	}
	add({
		name: 'version',
		description: 'Show version',
		run: (_input, context) => {
			context.stdout(VERSION);
		},
	});
	const diagnostics = createDiagnosticsCommands({
		supportsProvider: (provider) => resolveServiceProvider(provider) !== undefined,
	});
	add(diagnostics.info);
	const aiCatalog = createAiCatalogCommands(() => providers.list());
	for (const command of aiCatalog) add(command);
	async function change(
		context: CliExecution,
		options: CliOptions,
		edit: (config: CliConfig) => void,
		selected = text(options, 'context'),
	) {
		context.signal.throwIfAborted();
		const config = await context.host.config.load({ context: selected });
		edit(config);
		context.signal.throwIfAborted();
		await context.host.config.save(config);
		output({ saved: true }, options, context);
	}
	add({
		name: 'context',
		description: 'Manage execution contexts',
		commands: [
			{
				name: 'list',
				description: 'List contexts',
				async run({ options }, context) {
					const config = await context.host.config.load({ context: text(options, 'context') });
					output(
						Object.entries(config.contexts).map(([name, entry]) => ({
							name,
							title: entry.title,
							current: name === config.currentContext,
						})),
						options,
						context,
					);
				},
			},
			{
				name: 'show',
				arguments: '[name]',
				description: 'Show the merged context with credentials hidden',
				async run({ args, options }, context) {
					const selected = args[0] ?? text(options, 'context');
					output(describeCliContext(context.getConfigContext({ context: selected })), options, context);
				},
			},
			{
				name: 'create',
				arguments: '<name>',
				description: 'Create a context',
				async run({ args, options }, context) {
					context.signal.throwIfAborted();
					if (context.host.config.createContext) {
						await context.host.config.createContext(args[0], { context: text(options, 'context') });
						output({ saved: true }, options, context);
						return;
					}
					await change(context, options, (config) => {
						if (Object.hasOwn(config.contexts, args[0])) throw new CliUsageError('Context already exists');
						setConfigEntry(config.contexts, args[0], { services: {}, defaults: {} });
					});
				},
			},
			{
				name: 'use',
				arguments: '<name>',
				description: 'Switch the default context',
				run: ({ args, options }, context) =>
					change(
						context,
						options,
						(config) => {
							resolveCliContext(config, args[0]);
							config.currentContext = args[0];
						},
						args[0],
					),
			},
			{
				name: 'remove',
				arguments: '<name>',
				description: 'Remove a context other than the current one',
				run: ({ args, options }, context) =>
					change(
						context,
						options,
						(config) => {
							resolveCliContext(config, args[0]);
							if (config.currentContext === args[0]) throw new CliUsageError('Cannot remove the current context');
							delete config.contexts[args[0]];
						},
						args[0],
					),
			},
		],
	});
	add({
		name: 'service',
		aliases: ['svc'],
		description: 'Configure, discover and call services',
		commands: [
			{
				name: 'providers',
				description: 'List service provider plugins',
				offline: true,
				async run({ options }, context) {
					const types = await collectCatalogItems((cursor) => registeredTypes().listServiceSchema({ cursor }, { signal: context.signal }));
					output(
						types.map(({ type: name }) => ({ name })),
						options,
						context,
					);
				},
			},
			{
				name: 'type',
				arguments: '[type]',
				description: 'Show service type metadata and options schema',
				offline: true,
				options: [
					{ name: 'typescript', type: 'boolean', description: 'Render the options schema as a TypeScript interface' },
				],
				commands: [
					{
						name: 'list',
						description: 'List registered service types',
						offline: true,
						async run({ options }, context) {
							const types = await collectCatalogItems((cursor) => registeredTypes().listServiceSchema({ cursor }, { signal: context.signal }));
							const value = types.sort((a, b) => a.type.localeCompare(b.type, 'en')).map(({ type, publicConfigSchema }) => {
								const provider = providers.get(type);
								return {
									name: type,
									aliases: provider.aliases ?? [],
									capabilities: provider.capabilities ?? [],
									options: publicConfigSchema !== undefined ? 'yes' : 'no',
									methods: provider.contract ? Object.keys(provider.contract.methods).length : 0,
								};
							});
							const format =
								options.json === true ? 'json' : typeof options.output === 'string' ? options.output : 'table';
							const table = ['table', 'wide', 'describe'].includes(format)
								? {
										kind: 'list' as const,
										headers: ['TYPE', 'ALIASES', 'CAPABILITIES', 'OPTIONS', 'METHODS'],
										columnOptions: [
											{ key: 'name' },
											{ key: 'aliases' },
											{ key: 'capabilities' },
											{ key: 'options' },
											{ key: 'methods' },
										],
										rows: value.map((item) => [
											item.name,
											item.aliases.join(', '),
											item.capabilities.join(', '),
											item.options,
											item.methods,
										]),
									}
								: undefined;
							output(value, options, context, table);
						},
					},
					{
						name: 'info',
						arguments: '<type>',
						description: 'Show registered service type information',
						offline: true,
						run({ args, options }, context) {
							return serviceTypeInfo(args[0], options, context);
						},
					},
				],
				async run({ args, options }, context) {
					if (!args[0]) throw new CliUsageError('Service type name is required');
					await serviceTypeInfo(args[0], options, context);
				},
			},
			{
				name: 'get',
				arguments: '<name>',
				description: 'Show a service catalog entry without connection settings',
				async run({ args, options }, context) {
					const { catalog } = context.getServiceCatalog(options);
					const entry = await catalog.getService({ key: args[0] }, { signal: context.signal });
					if (!entry) throw new CliUsageError('Unknown service');
					output(entry, options, context);
				},
			},
			{
				name: 'list',
				description:
					'List configured services with their resolved provider, capabilities, default and ambiguity status',
				async run({ options }, context) {
					const { catalog, getEntry } = context.getServiceCatalog(options);
					const items = await collectCatalogItems((cursor) => catalog.listService({ cursor }, { signal: context.signal }));
					const rows = items.map((item) => {
						const entry = getEntry(item.id)!;
						return {
							name: entry.name,
							provider: entry.configuredProvider,
							...(entry.canonicalProvider && entry.canonicalProvider !== entry.configuredProvider
								? { type: entry.canonicalProvider }
								: {}),
							status: entry.status,
							capabilities: entry.capabilities,
							disabled: !entry.enabled,
							readOnly: entry.readOnly,
							default: entry.isDefault,
							ambiguous: entry.ambiguous,
							title: item.title,
						};
					});
					const { format, fields } = resolveCliOutputSelection(options);
					if ((format === 'table' || format === 'wide') && !fields) {
						const showTitle = rows.some((row) => row.title?.trim());
						const presentation: CliTable = {
							headers: ['NAME', 'PROVIDER', 'CAPABILITIES', 'FLAGS', ...(showTitle ? ['TITLE'] : [])],
							rows: rows.map((row) => [
								row.name,
								row.type ? `${row.provider} → ${row.type}` : row.provider,
								row.capabilities.join(', ') || '-',
								[
									row.disabled ? 'disabled' : undefined,
									row.status === 'unknown' ? 'unknown provider' : undefined,
									row.readOnly ? 'read-only' : 'writable',
									row.default ? 'default' : undefined,
									row.ambiguous ? 'ambiguous' : undefined,
								]
									.filter(Boolean)
									.join(', '),
								...(showTitle ? [row.title?.trim().replace(/\s+/gu, ' ')] : []),
							]),
							countLabel: rows.length === 1 ? 'service' : 'services',
						};
						output(rows, options, context, presentation);
					} else {
						// Exports and explicit field selection keep the original data and keys.
						output(rows, options, context);
					}
				},
			},
			{
				name: 'add',
				arguments: '<name>',
				description: 'Add a service to the current context',
				options: [
					{ name: 'type', description: 'Service type, such as system, http or openobserve' },
					{ name: 'base-url', description: 'Service base URL' },
					{ name: 'id', description: 'Remote service ID; defaults to the service name' },
					{ name: 'title', description: 'Human-readable service title' },
					{ name: 'description', description: 'Human-readable service description' },
					{ name: 'header', repeatable: true, description: 'HTTP header as key=value; repeatable' },
					{
						name: 'option',
						repeatable: true,
						description: 'Provider option as key=value; dot paths create nested objects; JSON values may use json:',
					},
					{ name: 'writable', type: 'boolean', description: 'Allow write operations for this service' },
					{ name: 'disabled', type: 'boolean', description: 'Disable the service after adding it' },
				],
				run: ({ args, options }, context) =>
					change(context, options, (config) => {
						const type = text(options, 'type');
						if (!type) throw new CliUsageError('--type is required');
						providers.get(type); // Reject unknown types even if they have no options schema.
						const selected = resolveCliContext(config, text(options, 'context'));
						if (Object.hasOwn(selected.configuredServices ?? selected.services, args[0]))
							throw new CliUsageError('Service already exists');
						const baseUrl = text(options, 'base-url');
						if (type === 'http' && !baseUrl) throw new CliUsageError('HTTP service requires --base-url');
						const serviceOptions = normalizeLegacyServiceEnvOptions(providers.get(type).name, parseKeyValueOptions(
							optionStrings(options, 'option'),
							'option',
							true,
							true,
						) as NonNullable<CliServiceConfig['options']>) ?? {};
						const optionResult = providers.getOptionsSchema(type)?.safeParse(serviceOptions);
						if (optionResult && !optionResult.success)
							throw new CliUsageError(`Invalid options for service type: ${type}`);
						setConfigEntry(config.contexts[selected.name].services, args[0], {
							type,
							provider: type,
							...(baseUrl === undefined ? {} : { baseUrl }),
							...(text(options, 'id') === undefined ? {} : { id: text(options, 'id') }),
							...(text(options, 'title') === undefined ? {} : { title: text(options, 'title') }),
							...(text(options, 'description') === undefined ? {} : { description: text(options, 'description') }),
							...(Object.keys(parseKeyValueOptions(optionStrings(options, 'header'), 'header', false)).length
								? {
										headers: parseKeyValueOptions(optionStrings(options, 'header'), 'header', false) as Record<
											string,
											string
										>,
									}
								: {}),
							...(Object.keys(serviceOptions).length ? { options: serviceOptions } : {}),
							readOnly: options.writable !== true,
							...(options.disabled === true ? { disabled: true } : {}),
						});
					}),
			},
			{
				name: 'remove',
				arguments: '<name>',
				description: 'Remove a service defined in the current context',
				run: ({ args, options }, context) =>
					change(context, options, (config) => {
						const selected = resolveCliContext(config, text(options, 'context'));
						if (!Object.hasOwn(config.contexts[selected.name].services, args[0]))
							throw new CliUsageError('Service is not configured in this context');
						delete config.contexts[selected.name].services[args[0]];
					}),
			},
			{
				name: 'schema',
				arguments: '<service>',
				description: 'Show service tool definitions',
				async run({ args, options }, context) {
					await context.withServices(options, async (runtime) => {
						output(
							await runtime.getSchema({ params: { service: args[0] } }, { signal: context.signal }),
							options,
							context,
						);
					});
				},
			},
			{
				name: 'call',
				arguments: '<service> <tool>',
				description: 'Call a service tool',
				options: [
					ServiceCliRedactOption,
					{ name: 'input', aliases: ['i'], description: 'JSON, @file, or - to read stdin; defaults to {}' },
					{ name: 'yes', type: 'boolean', description: 'Confirm a write operation' },
					ServiceCliHighRiskOption,
					{ name: 'dry-run', type: 'boolean', description: 'Require preview mode; input must contain dryRun: true' },
					{ name: 'as', description: 'Select the execution identity when the service declares identities' },
				],
				async run({ args, options }, context) {
					if (args[1] === 'generate-video') throw new CliUsageError('Use video gen to capture the video task receipt');
					const source = text(options, 'input') ?? '{}';
					const deferred = source.startsWith('@') || source === '-';
					const parse = async () => {
						try {
							return JSON.parse(await readText(source, context));
						} catch (error) {
							if (error instanceof SyntaxError) throw new CliUsageError('--input must be valid JSON');
							throw error;
						}
					};
					const inlineInput: unknown = deferred ? undefined : await parse();
					await context.withServices(options, async (runtime, selected) => {
						const serviceConfig = selected.services[args[0]];
						const provider = resolveServiceProvider(serviceConfig?.provider ?? '');
						const declaration = provider === undefined ? undefined : identityDeclarations.get(provider);
						const identity = parseServiceCliIdentity(declaration, options, 'as');
						const operation = serviceConfig && getServiceOperation(serviceConfig.provider, args[1]);
						const localRisk = serviceConfig && configuredServiceWriteRisk(operation, serviceConfig);
						const label = `${provider ?? 'Service'} ${args[1]}`;
						if (localRisk && operation?.tool.annotations?.supportsDryRun !== true)
							serviceCliConfirmWrite(localRisk, options, serviceConfig.readOnly !== false, label);
						const schema = await runtime.getSchema({ params: { service: args[0] } }, { signal: context.signal });
						if (identity !== undefined) assertServiceIdentity(schema, identity);
						const tool = Object.hasOwn(schema.tools, args[1]) ? schema.tools[args[1]] : undefined;
						if (!tool) throw new CliUsageError('Unknown service operation');
						const supportsDryRun = tool.annotations?.supportsDryRun === true &&
							(!operation || operation.tool.annotations?.supportsDryRun === true);
						const previewRequested = options['dry-run'] === true;
						if (previewRequested && !supportsDryRun)
							throw new CliUsageError('Selected service operation does not support --dry-run');
						// Deferred input is read before a write only when the caller explicitly selected preview mode.
						const readForDryRun = deferred && previewRequested;
						const input = readForDryRun ? await parse() : inlineInput;
						const preview = isDryRunBypass(supportsDryRun, input);
						if (previewRequested && !preview) throw new CliUsageError('--dry-run requires input with dryRun: true');
						if (!preview && (localRisk || tool.annotations?.writeRisk || tool.annotations?.readOnlyHint !== true)) {
							const risk = localRisk === 'high-risk-write' || tool.annotations?.writeRisk === 'high-risk-write'
								? 'high-risk-write' : localRisk ?? tool.annotations?.writeRisk;
							if (risk) serviceCliConfirmWrite(risk, options, serviceConfig?.readOnly !== false, label);
							else {
								if (serviceConfig?.readOnly !== false) throw new CliUsageError('Selected service is read-only');
								if (options.yes !== true) throw new CliUsageError('Service write operations require --yes');
							}
						}
						const callInput = deferred && !readForDryRun ? await parse() : input;
						// The provider's own pure check runs after the input is read and before any runtime receives it.
						const preflight = provider === undefined ? undefined : preflights.get(provider);
						if (preflight && Object.hasOwn(preflight, args[1])) preflight[args[1]](callInput);
						const body = {
							toolName: args[1],
							input: callInput,
							...(identity === undefined ? {} : { identity }),
						};
						const result = await runtime.call({ params: { service: args[0] }, body }, { signal: context.signal });
						output(options.redact === true ? redact(result) : result, options, context);
					});
				},
			},
		],
	});
	add(createWoctlServiceCommand(SystemCliDefinition));
	for (const binding of serviceCliBindings) add(binding.register(createWoctlServiceCommand));
	for (const extension of hostExtensions) for (const command of extension.commands?.() ?? []) merge(command);
	add(createSearchCommand());
	add(createFetchCommand());
	add(createImageCommand());
	add(createVideoCommand());
	add(createTtsCommand());
	add(
		createWoctlServiceCommand(OpenObserveCliDefinition, 'openobserve', (runtime, service, { readOnly, signal }) =>
			createOpenObserveServiceToolClient(runtime, service, { signal, readOnly }),
		),
	);
	add(createWoctlServiceCommand(ApolloCliDefinition, 'apollo'));
	merge({ name: 'service', description: 'Service configuration and calls', commands: createServiceExtraCommands() });
	merge({
		name: 'context',
		aliases: ['ctx'],
		description: 'Manage execution contexts and the AI catalog',
		commands: aiCatalog,
	});
	merge({ name: 'context', description: 'Manage execution contexts', commands: [diagnostics.contextCheck] });
	merge({
		name: 'service',
		description: 'Configure, discover and call services',
		commands: [diagnostics.serviceVerify],
	});
	add(createMcpCommand());
	add(createVaultCommand());
	add(createPromptCommand());
	for (const command of createRenderCommands()) add(command);
	for (const command of host.commands ?? []) add(command);
	add(createCatalogCommand({ catalog }));
	cli.seal();

	/** A path is offline when the command it resolves to (through merged trees) declares `offline`. */
	function isOfflinePath(path: readonly string[]): boolean {
		if (!path.length) return false;
		let level: readonly WoctlCommand[] = registrations.map(({ command }) => command);
		let found: WoctlCommand | undefined;
		for (const name of path) {
			const matches = level.filter((command) => command.name === name || command.aliases?.includes(name));
			if (!matches.length) return false;
			found = matches.find((command) => command.offline) ?? matches[0];
			level = matches.flatMap((command) => command.commands ?? []);
		}
		return found?.offline === true;
	}

	function catalog() {
		return createCliCatalog({
			name: APP_NAME,
			version: VERSION,
			globalOptions: cli.describeOptions(),
			commands: cli.describe(),
			providers: providers.listProviders(),
			registrations,
		});
	}

	let preflightRoots: readonly CliCommandDefinition[] | undefined;
	const diagnosticRoots = () => (preflightRoots ??= cli.describe());
	function preflightSuggestions() {
		return createPreflightSuggestionVisibility(diagnosticRoots(), registrations, new Set(host.capabilities ?? []));
	}

	async function prepare(input: WocliDescribeOptions, signal?: AbortSignal, stderr?: (text: string) => void) {
		signal?.throwIfAborted();
		const argv = normalizeArgv(input.argv ?? []);
		// Parser errors precede config I/O. Only suggest entries whose visibility is already known.
		let visibility: Required<CliSuggestionVisibility> | undefined;
		const suggestions = () => (visibility ??= preflightSuggestions());
		const parsed = cli.parse(argv, {
			suggestionVisibility: {
				command: (path, command) => suggestions().command(path, command),
				option: (path, option) => suggestions().option(path, option),
			},
		});
		const staticCatalog = parsed.path[0] === 'catalog';
		const offline = isOfflinePath(parsed.path);
		const log = createCliLogger(parsed.options, staticCatalog ? undefined : host.env, stderr);
		const argumentContext = text(parsed.options, 'context');
		const targetContext =
			parsed.path[0] === 'context' && ['show', 'use', 'remove'].includes(parsed.path[1]) ? parsed.args[0] : undefined;
		if (
			input.context !== undefined &&
			[argumentContext, targetContext].some((value) => value !== undefined && value !== input.context)
		)
			throw new CliUsageError('Explicit context conflicts with argv context');
		const selected =
			targetContext ??
			input.context ??
			argumentContext ??
			(staticCatalog ? undefined : host.env?.[ENV.context] || host.env?.[LEGACY_ENV.context] || undefined);
		let config: CliConfig | undefined;
		let resolved: ResolvedCliContext | undefined;
		let error: CliConfigError | undefined;
		if (!staticCatalog && !offline) {
			try {
				config = await host.config.load({ context: selected });
				signal?.throwIfAborted();
				resolved = resolveCliContext(config, selected);
			} catch (cause) {
				signal?.throwIfAborted();
				if (!(cause instanceof CliConfigError)) throw cause;
				error = cause;
			}
		}
		signal?.throwIfAborted();
		const available = new Set(
			Object.values(resolved?.services ?? {}).flatMap((service) => {
				const provider = resolveServiceProvider(service.provider);
				return provider === undefined ? [] : [provider];
			}),
		);
		const hostCapabilities = new Set(host.capabilities ?? []);
		const capabilities = new Set(
			Object.values(resolved?.services ?? {}).flatMap((service) => getServiceCapabilities(service.provider)),
		);
		const hasAi = Object.keys(resolved?.providers ?? {}).length > 0;
		// Root discovery stays context-specific, but explicitly requested, installed domains
		// must remain reachable for help and actionable missing-connection errors.
		const requested = error ? undefined : registrations.find(({ command }) => command.name === parsed.path[0])?.command;
		const requestedProvider = requested?.serviceProvider && resolveServiceProvider(requested.serviceProvider);
		const missingProvider = requestedProvider && !available.has(requestedProvider) ? requestedProvider : undefined;
		const requestedAdHoc = requested?.adHocOptions?.some((name) => parsed.options[name] !== undefined);
		const tree = new Cli<CliExecution>(APP_NAME, {
			options: GlobalCliOptions.map((option) =>
				option.name === 'context' ? { ...option, default: selected } : option,
			),
		});
		for (const { method, command } of registrations) {
			const explicit = command === requested;
			const requestedBranch = explicit || (method === 'merge' && command.name === requested?.name);
			const commandProviders =
				requestedBranch && missingProvider ? new Set([...available, missingProvider]) : available;
			const commandCapabilities =
				explicit && requested?.serviceCapability
					? new Set([...capabilities, requested.serviceCapability])
					: capabilities;
			const filtered = filterCommand(command, commandProviders, hasAi, true, commandCapabilities, hostCapabilities);
			if (filtered)
				tree[method](
					explicit && missingProvider && !requestedAdHoc && !offline
						? withCommandSetupHint(filtered, parsed.path, unconfiguredProviderMessage(missingProvider))
						: filtered,
				);
		}
		tree.seal();
		const selectedContext = resolved?.name ?? '<unavailable>';
		log('debug', `context=${selectedContext} services=${Object.keys(resolved?.configuredServices ?? {}).length}`);
		function getConfigContext(options: CliOptions = {}): ResolvedCliContext {
			signal?.throwIfAborted();
			if (error) throw error;
			if (!resolved) throw new CliConfigError('Configuration snapshot is unavailable');
			const requested = text(options, 'context');
			if (requested !== undefined && requested !== resolved.name)
				throw new CliUsageError('Cannot change context within one command snapshot');
			return resolved;
		}
		let userConfigContext: ResolvedCliContext | undefined;
		function getUserConfigContext(options?: CliOptions): ResolvedCliContext {
			const resolved = getConfigContext(options);
			return (userConfigContext ??= (config && host.config.resolveUserContext?.(config)) ?? resolved);
		}
		let discovery: ConfiguredServiceCatalog | undefined;
		function getServiceCatalog(options?: CliOptions, adHoc?: CliAdHocService): ConfiguredServiceCatalog {
			const original = getConfigContext(options);
			return adHoc ? createDiscovery(withAdHocService(original, adHoc)) : (discovery ??= createDiscovery(original));
		}
		const snapshotStore: CliConfigStore = {
			async load(options) {
				getConfigContext(options);
				if (!config) throw new CliConfigError('Configuration snapshot is unavailable');
				return config;
			},
			async save(next) {
				getConfigContext();
				if (next !== config) throw new CliConfigError('Save requires the original command edit snapshot');
				await host.config.save(next);
				signal?.throwIfAborted();
			},
			...(host.config.createContext
				? {
						async createContext(name: string, options?: { context?: string }) {
							const current = getConfigContext(options);
							await host.config.createContext?.(name, { context: current.name });
							signal?.throwIfAborted();
						},
					}
				: {}),
		};
		return {
			config,
			configRevision: config ? host.getConfigRevision?.(config) : undefined,
			argv,
			parsed,
			tree,
			error,
			selectedContext,
			log,
			getConfigContext,
			getUserConfigContext,
			getServiceCatalog,
			getServiceOptionsSchema(name: string) {
				return getServiceOptionsJsonSchema(providers.getOptionsSchema(name));
			},
			host: { ...host, config: snapshotStore },
		};
	}

	return {
		catalog,
		/** Native bootstrap needs all dispatch names, but may suggest only config-independent visible roots. */
		rootCommandManifest() {
			const roots = diagnosticRoots();
			const visibility = preflightSuggestions();
			const registered = roots.flatMap(({ name, aliases }) => [name, ...(aliases ?? [])]);
			const visible = roots.flatMap((command) =>
				command.hidden || !visibility.command([], command) ? [] : [command.name, ...(command.aliases ?? [])],
			);
			return { registered, visible };
		},
		async serviceCatalog({ context, signal }: { context?: string; signal?: AbortSignal } = {}): Promise<IServiceCatalog> {
			return (await prepare({ context }, signal)).getServiceCatalog().catalog;
		},
		async describe(options: WocliDescribeOptions = {}) {
			return (await prepare(options)).tree.describe();
		},
		async execute(argv: readonly string[], io: CliContext) {
			const snapshot = await prepare({ argv }, io.signal, io.stderr);
			const recoveryHelp = snapshot.error && (snapshot.parsed.options.help || !snapshot.parsed.path.length);
			if (snapshot.error && !recoveryHelp && !['info', 'version'].includes(snapshot.parsed.path[0]))
				throw snapshot.error;
			if (recoveryHelp) {
				const diagnostic = 'Configuration unavailable; showing core commands only. Check the selected configuration.';
				(io.stderr ?? io.stdout)(diagnostic);
			}
			const env = io.env ?? snapshot.host.env;
			const term = io.term ?? snapshot.host.term;
			const agentInfo = detectAgent(env, { stdoutIsTTY: term?.stdoutIsTTY });
			const context: CliExecution = {
				...io,
				term,
				env,
				agentInfo,
				outputDefaults: io.outputDefaults ?? host.outputDefaults ?? (agentInfo ? { format: 'json', compact: true } : undefined),
				host: snapshot.host,
				selectedContext: snapshot.selectedContext,
				configRevision: snapshot.configRevision,
				configError: snapshot.error,
				log: snapshot.log,
				getConfigContext: snapshot.getConfigContext,
				getUserConfigContext: snapshot.getUserConfigContext,
				getServiceCatalog: snapshot.getServiceCatalog,
				getServiceOptionsSchema: snapshot.getServiceOptionsSchema,
				...serviceSelectors,
				getServiceSelectionKey: (type) => providers.selectionKey(type),
				getServiceOperation,
				async withServices(options, run, adHoc, videoReceipt) {
					io.signal.throwIfAborted();
					const original = snapshot.getConfigContext(options);
					const resolved = adHoc ? withAdHocService(original, adHoc) : original;
					const remote = adHoc ? undefined : host.runtime;
					const userContext = snapshot.getUserConfigContext(options);
					const getEnv = host.getEnv ?? ((name: string) => host.env?.[name]);
					let ports = adHoc || remote ? undefined : hostProviderPorts(hostExtensions, {
						context: resolved.name,
						revision: snapshot.configRevision,
						config: snapshot.config,
					});
					if (videoReceipt) {
						const configured = resolved.services[videoReceipt.service];
						const entry = configured && providers.find(configured.provider);
						if (remote || adHoc || !entry?.localRuntimeOnly || !entry.tools?.['generate-video']) {
							throw new CliUsageError('Video acceptance requires a configured local video provider');
						}
						let accepted = false;
						const capture: VideoReceiptObserver = (service, task) => {
							if (accepted || service !== videoReceipt.service) return;
							const receipt = VideoTaskSchema.parse(task);
							if (receipt.ref.service !== service || receipt.ref.binding.provider !== entry.name) return;
							accepted = true;
							videoReceipt.accept(receipt);
						};
						ports = { ...ports, [entry.name]: { ...ports?.[entry.name], [VideoReceiptPort]: capture } };
					}
					const local = remote
						? undefined
						: createServiceRuntime({
								context: resolved,
								providers,
								fetch: host.fetch,
								sqlDriver: host.sqlDriver,
								redisDriver: host.redisDriver,
								edgeTtsSocketFactory: host.edgeTtsSocketFactory,
								createLocalFileSystem: host.createLocalFileSystem,
								providerPorts: ports,
								getEnv: adHoc?.getEnv ? (name) => adHoc.getEnv!(name) ?? getEnv(name) : getEnv,
							});
					const runtime = remote ?? local;
					if (!runtime) throw new Error('Service runtime unavailable');
					// 对注入的远程 runtime 同样执行目录和只读检查；服务端仍负责最终授权。
					const selected = (name: string) => {
						if (!Object.hasOwn(resolved.services, name)) {
							if (Object.hasOwn(resolved.configuredServices ?? {}, name))
								throw new CliUsageError('Selected service is disabled');
							throw new CliUsageError('Unknown service');
						}
						const service = resolved.services[name];
						const effective = providers.find(service.provider);
						const userServices = userContext.configuredServices ?? userContext.services;
						const userService = Object.hasOwn(userServices, name) ? userServices[name] : undefined;
						const userProvider = userService && providers.find(userService.provider);
						const localSecret = hasServiceSecretReference(service);
						const originalSecret = userService && userService !== service && hasServiceSecretReference(userService);
						if (remote && (effective?.localRuntimeOnly || userProvider?.localRuntimeOnly || localSecret || originalSecret))
							throw new CliUsageError('Selected service requires an authorized local runtime');
						if ((userProvider?.localRuntimeOnly || originalSecret) && userProvider !== effective)
							throw new CliUsageError('Project configuration cannot change the selected service provider');
						if (originalSecret && !localSecret)
							throw new CliUsageError('Project configuration cannot remove a local credential reference');
						if (!remote && !effective) providers.get(service.provider);
						return service;
					};
					const guarded: ServiceRuntimeClient = {
						async getSchema(input, callOptions) {
							selected(input.params.service);
							return runtime.getSchema(input, callOptions);
						},
						async call(input, callOptions) {
							if (input.body.toolName === 'generate-video' && videoReceipt?.service !== input.params.service) {
								throw new CliUsageError('Use video gen to capture the video task receipt');
							}
							const config = selected(input.params.service);
							if (input.body.toolName === 'generate-video' || input.body.toolName === 'video-task') {
								const userServices = userContext.configuredServices ?? userContext.services;
								const original = Object.hasOwn(userServices, input.params.service) ? userServices[input.params.service] : undefined;
								if (!original || !sameServiceConfig(original, config)) {
									throw new CliUsageError('Video task services must come unchanged from trusted user configuration');
								}
							}
							const schema = await runtime.getSchema({ params: input.params }, callOptions);
							if (!Object.hasOwn(schema.tools, input.body.toolName))
								throw new CliUsageError('Unknown service operation');
							const annotations = schema.tools[input.body.toolName].annotations;
							const operation = getServiceOperation(config.provider, input.body.toolName);
							const localRisk = configuredServiceWriteRisk(operation, config);
							const supportsDryRun = annotations?.supportsDryRun === true &&
								(!operation || operation.tool.annotations?.supportsDryRun === true);
							// A preview is checked against the declaration read for this very dispatch, on writable
							// services too: an earlier check does not survive a downgraded runtime.
							if (hasDryRunFlag(input.body.input) && !supportsDryRun)
								throw new CliUsageError(SERVICE_DRY_RUN_UNSUPPORTED);
							if (!isDryRunBypass(supportsDryRun, input.body.input)) {
								const risk = localRisk === 'high-risk-write' || annotations?.writeRisk === 'high-risk-write'
									? 'high-risk-write' : localRisk ?? annotations?.writeRisk;
								if (risk) serviceCliConfirmWrite(risk, options, config.readOnly !== false,
									`${resolveServiceProvider(config.provider) ?? 'Service'} ${input.body.toolName}`);
								else if (config.readOnly !== false && annotations?.readOnlyHint !== true)
									throw new CliUsageError('Selected service is read-only');
							}
							preflightConfiguredServiceOperation(operation, input.body.input);
							io.signal.throwIfAborted();
							return runtime.call(input, callOptions);
						},
					};
					try {
						return await run(guarded, resolved);
					} finally {
						await local?.close();
					}
				},
			};
			context.log('info', `execute ${snapshot.parsed.path.join(' ') || 'help'}`);
			return (await snapshot.tree.execute(recoveryHelp ? ['--help'] : snapshot.argv, context)) ?? { exitCode: 0 };
		},
		async executeLine(line: string, io: CliContext) {
			return this.execute(splitCliCommandLine(line), io);
		},
	};
}

/** The configured context with an ad hoc service added, as both an enabled and a configured service. */
function withAdHocService(context: ResolvedCliContext, adHoc: CliAdHocService): ResolvedCliContext {
	return {
		...context,
		services: { ...context.services, [adHoc.name]: adHoc.config },
		configuredServices: { ...(context.configuredServices ?? context.services), [adHoc.name]: adHoc.config },
	};
}

/** The selected runtime must declare the requested identity; an older runtime fails closed. */
function assertServiceIdentity(schema: ServiceSchema, identity: string): void {
	if (!schema.identities?.includes(identity)) throw new CliUsageError(SERVICE_IDENTITY_UNSUPPORTED);
}

/** Every tool a preview may dispatch must declare dry-run support on the selected runtime. */
function assertServiceDryRun(schema: ServiceSchema, tools: readonly string[] | undefined): void {
	const supported =
		Boolean(tools?.length) &&
		tools!.every(
			(name) => Object.hasOwn(schema.tools, name) && schema.tools[name].annotations?.supportsDryRun === true,
		);
	if (!supported) throw new CliUsageError(SERVICE_DRY_RUN_UNSUPPORTED);
}

/** Every tool an option adds must exist on the selected runtime, checked before the command writes. */
function assertServiceOptionTools(schema: ServiceSchema, option: string, tools: readonly string[]): void {
	if (!tools.every((name) => Object.hasOwn(schema.tools, name)))
		throw new CliUsageError(`Selected service operation does not support --${option}`);
}

function unconfiguredProviderMessage(provider: string): string {
	return (
		`No enabled ${provider} service is configured in the selected context. ` +
		`Add one with "woctl service add <name> --type ${provider}"; inspect required options with "woctl service type ${provider}".`
	);
}

function withCommandSetupHint(command: WoctlCommand, path: readonly string[], hint: string): WoctlCommand {
	if (path.length <= 1) return { ...command, description: `${command.description}\n\n${hint}` };
	return {
		...command,
		commands: command.commands?.map((child) =>
			child.name === path[1] ? withCommandSetupHint(child, path.slice(1), hint) : child,
		),
	};
}
export type WocliCli = ReturnType<typeof createCli>;

function normalizeArgv(argv: readonly string[]): readonly string[] {
	return argv.length === 1 && ['--version', '-v'].includes(argv[0]) ? ['version'] : argv;
}

function snapshotCommand(command: WoctlCommand): WoctlCommand {
	return Object.freeze({
		...command,
		aliases: Object.freeze([...(command.aliases ?? [])]),
		summary: command.summary ? Object.freeze([...command.summary]) : undefined,
		examples: command.examples
			? Object.freeze(command.examples.map((example) => Object.freeze({ ...example })))
			: undefined,
		options: Object.freeze(
			(command.options ?? []).map((option) =>
				Object.freeze({
					...option,
					aliases: Object.freeze([...(option.aliases ?? [])]),
				}),
			),
		),
		commands: Object.freeze((command.commands ?? []).map(snapshotCommand)),
	});
}

const LocalPromptOptionNames = new Set(['output', 'json', 'var', 'input']);

function createPreflightSuggestionVisibility(
	roots: readonly CliCommandDefinition[],
	registrations: readonly { command: WoctlCommand }[],
	hostCapabilities: ReadonlySet<string>,
): Required<CliSuggestionVisibility> {
	const conditionalPaths = new Set<string>();
	const promptAiOptions = new Set(
		roots.find(({ name }) => name === 'prompt')?.options?.filter((option) => !LocalPromptOptionNames.has(option.name)),
	);
	function knownRetained(fragment: WoctlCommand): boolean {
		if (
			fragment.serviceProvider ||
			fragment.serviceCapability ||
			(fragment.hostCapability && !hostCapabilities.has(fragment.hostCapability))
		) return false;
		return !fragment.commands?.length || Boolean(fragment.run || fragment.runRaw) || fragment.commands.some(knownRetained);
	}
	function visit(fragment: WoctlCommand, siblings: readonly CliCommandDefinition[], parent: string): void {
		// Classify the already assembled tree. Replaying filtered registrations can bind an alias to a different target.
		for (const command of siblings) {
			if (
				command.name !== fragment.name &&
				!command.aliases?.includes(fragment.name) &&
				!(parent && fragment.aliases?.includes(command.name))
			) continue;
			const path = parent ? `${parent} ${command.name}` : command.name;
			// Even a visible base can inherit a conditional fragment's hidden flag or help scope.
			if (!knownRetained(fragment)) conditionalPaths.add(path);
			else for (const child of fragment.commands ?? []) visit(child, command.commands ?? [], path);
		}
	}
	for (const { command } of registrations) visit(command, roots, '');
	function knownPath(path: readonly string[]): boolean {
		return path.every((_, index) => !conditionalPaths.has(path.slice(0, index + 1).join(' ')));
	}
	return {
		command: (path, command) => knownPath([...path, command.name]),
		option: (path, option) => knownPath(path) && !promptAiOptions.has(option),
	};
}

function filterCommand(
	command: WoctlCommand,
	available: ReadonlySet<string>,
	hasAi: boolean,
	root = false,
	capabilities: ReadonlySet<string> = new Set(),
	hostCapabilities: ReadonlySet<string> = new Set(),
): WoctlCommand | undefined {
	if (command.serviceProvider && !available.has(command.serviceProvider)) return undefined;
	if (command.serviceCapability && !capabilities.has(command.serviceCapability)) return undefined;
	if (command.hostCapability && !hostCapabilities.has(command.hostCapability)) return undefined;
	const commands = (command.commands ?? []).flatMap((child) => {
		const filtered = filterCommand(child, available, hasAi, false, capabilities, hostCapabilities);
		return filtered ? [filtered] : [];
	});
	if (command.commands?.length && !commands.length && !command.run && !command.runRaw) return undefined;
	if (root && command.name === 'prompt' && !hasAi)
		return {
			...command,
			commands,
			run: undefined,
			runRaw: undefined,
			arguments: undefined,
			usage: undefined,
			description: 'Manage and render local prompt presets',
			options: command.options?.filter((option) => LocalPromptOptionNames.has(option.name)),
		};
	return { ...command, commands };
}
