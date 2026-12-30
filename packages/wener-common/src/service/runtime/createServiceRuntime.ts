import type { SqlAdapterFactory } from '../sql/types';
import type { RedisAdapterFactory } from '../redis';
import type { EdgeTtsSocketFactory } from '@wener/client/tts';
import { resolveCliServiceConfigEnv } from '../config';
import { assertServiceProviderConfig } from '../config/assertServiceProviderConfig';
import { getEnabledService } from './getEnabledService';
import { assertDryRunSupported, isDryRunBypass } from './dryRun';
import type { ServiceProviderRegistry } from './ServiceProviderRegistry';
import {
	type LocalFileSystemFactory,
	type ResolvedServiceContext,
	mergeServiceCallValue,
	SERVICE_IDENTITY_UNSUPPORTED,
	SERVICE_PRINCIPAL_UNSUPPORTED,
	type ServiceClient,
	type ServiceProviderPorts,
	type ServiceRuntimeClient,
} from './types';

/** 一个执行 context 一个 runtime；懒创建 client，关闭权由宿主持有。 */
export function createServiceRuntime(options: {
	context: ResolvedServiceContext;
	providers: ServiceProviderRegistry;
	fetch?: typeof globalThis.fetch;
	sqlDriver?: SqlAdapterFactory;
	redisDriver?: RedisAdapterFactory;
	edgeTtsSocketFactory?: EdgeTtsSocketFactory;
	createLocalFileSystem?: LocalFileSystemFactory;
	/** Host ports keyed by canonical provider name; each provider receives only its own entry. */
	providerPorts?: ServiceProviderPorts;
	getEnv?(name: string): string | undefined;
}): ServiceRuntimeClient & { close(): Promise<void> } {
	const context: ResolvedServiceContext = structuredClone({
		services: options.context.services,
		...(options.context.configuredServices ? { configuredServices: options.context.configuredServices } : {}),
	});
	const clients = new Map<string, Promise<ServiceClient>>();
	let closed = false;
	async function client(name: string): Promise<ServiceClient> {
		if (closed) throw new Error('Service runtime is closed');
		const config = getEnabledService(context, name);
		let pending = clients.get(name);
		if (!pending) {
			const provider = options.providers.get(config.provider);
			pending = Promise.resolve().then(async () => {
				const localSecret = await assertServiceProviderConfig(config, provider);
				const providerResolution = provider.deferConfigResolution || localSecret;
				return provider.create({
					name,
					config: providerResolution ? config : resolveCliServiceConfigEnv(config, options.getEnv, { provider: provider.name }),
					context,
					fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
					sqlDriver: options.sqlDriver,
					redisDriver: options.redisDriver,
					edgeTtsSocketFactory: options.edgeTtsSocketFactory,
					createLocalFileSystem: options.createLocalFileSystem,
					hostPorts: options.providerPorts?.[provider.name],
					getEnv: localSecret ? undefined : options.getEnv,
				});
			});
			clients.set(name, pending);
		}
		return pending;
	}
	return {
		async getSchema({ params }, callOptions) {
			callOptions?.signal?.throwIfAborted();
			const result = await (await client(params.service)).getSchema(callOptions);
			callOptions?.signal?.throwIfAborted();
			const { identities, principalBinding } = options.providers.get(getEnabledService(context, params.service).provider);
			return {
				...result,
				...(identities?.length ? { identities: [...identities] } : {}),
				...(principalBinding ? { principalBinding: true as const } : {}),
			};
		},
		async call({ params, body }, callOptions) {
			callOptions?.signal?.throwIfAborted();
			const identity = mergeServiceCallValue('identity', callOptions?.identity, body.identity);
			const principal = mergeServiceCallValue('principal', callOptions?.principal, body.principal);
			if (identity !== undefined || principal !== undefined) {
				const provider = options.providers.get(getEnabledService(context, params.service).provider);
				if (identity !== undefined && (typeof identity !== 'string' || !provider.identities?.includes(identity)))
					throw new Error(SERVICE_IDENTITY_UNSUPPORTED);
				if (principal !== undefined && (typeof principal !== 'string' || provider.principalBinding !== true))
					throw new Error(SERVICE_PRINCIPAL_UNSUPPORTED);
				callOptions = {
					...callOptions,
					...(identity === undefined ? {} : { identity }),
					...(principal === undefined ? {} : { principal }),
				};
			}
			const service = await client(params.service);
			const schema = await service.getSchema(callOptions);
			callOptions?.signal?.throwIfAborted();
			if (!Object.hasOwn(schema.tools, body.toolName)) throw new Error('Unknown service operation; inspect its schema');
			const tool = schema.tools[body.toolName];
			// Every preview needs the tool's current declaration, whatever the service's read-only setting.
			assertDryRunSupported(tool.annotations?.supportsDryRun, body.input);
			if (
				context.services[params.service].readOnly !== false &&
				(tool.annotations?.writeRisk !== undefined || tool.annotations?.readOnlyHint !== true) &&
				!isDryRunBypass(tool.annotations?.supportsDryRun, body.input)
			)
				throw new Error('Selected service is read-only');
			const result = await service.call(body.toolName, body.input, callOptions);
			callOptions?.signal?.throwIfAborted();
			return result;
		},
		async close() {
			if (closed) return;
			closed = true;
			const settled = await Promise.allSettled(clients.values());
			const results = await Promise.allSettled(
				settled.flatMap((entry) =>
					entry.status === 'fulfilled' ? [Promise.resolve().then(() => entry.value.close?.())] : [],
				),
			);
			const failed = results.find((entry) => entry.status === 'rejected');
			if (failed?.status === 'rejected') throw failed.reason;
		},
	};
}
