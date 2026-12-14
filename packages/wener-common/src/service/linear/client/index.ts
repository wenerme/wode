import { assertDryRunSupported } from '../../runtime/dryRun';
import type { ServiceCallOptions, ServiceRuntimeClient } from '../../runtime/types';
import type { ILinearServiceContract } from '../LinearServiceContract';

/** Transport operations share the canonical contract; lifecycle belongs to the runtime owner. */
export type LinearServiceClient = ILinearServiceContract;

/** The runtime owner retains responsibility for registry and transport lifecycle. */
export async function createLinearServiceToolClient(
	runtime: ServiceRuntimeClient,
	service: string,
	options: ServiceCallOptions = {},
): Promise<LinearServiceClient> {
	const params = { service };
	options.signal?.throwIfAborted();
	const schema = await runtime.getSchema({ params }, options);
	options.signal?.throwIfAborted();
	const tools = schema.tools;
	const invoke =
		(toolName: string) =>
		async (input: unknown = {}, callOptions: ServiceCallOptions = {}) => {
			assertDryRunSupported(tools[toolName]?.annotations?.supportsDryRun, input);
			const signals = [options.signal, callOptions.signal].filter((value): value is AbortSignal => Boolean(value));
			const signal = signals.length ? AbortSignal.any(signals) : undefined;
			signal?.throwIfAborted();
			const result = await runtime.call({ params, body: { toolName, input } }, { signal });
			signal?.throwIfAborted();
			return result;
		};
	const client = Object.create(null) as Record<string, unknown>;
	for (const toolName of Object.keys(tools)) {
		client[toolName] = invoke(toolName);
	}
	// Preserve compatibility with older remote runtimes that expose only `getViewer`.
	if (!Object.hasOwn(client, 'whoami') && Object.hasOwn(client, 'getViewer')) {
		client.whoami = client.getViewer;
	}
	return new Proxy(client, {
		get(target, key) {
			if (key === 'then' || typeof key === 'symbol') return undefined;
			if (Object.hasOwn(target, key)) return target[key];
			throw new Error('Service operation unavailable; inspect the service schema');
		},
	}) as LinearServiceClient;
}
