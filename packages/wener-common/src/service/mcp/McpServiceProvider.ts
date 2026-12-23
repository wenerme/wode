import type { McpConnection, McpServerConfig } from '@wener/client/mcp';
import { z } from 'zod';
import { CliConfigError, type CliServiceConfig, type ConfigEnvLookup, previewConfigUrl, resolveCliServiceConfigEnv } from '../config';
import type { ServiceProviderDefinition } from '../registry';
import {
	type IMcpService,
	McpCallToolInputSchema,
	McpEmptyInputSchema,
	McpListResourcesOutputSchema,
	McpListToolsOutputSchema,
	McpReadResourceInputSchema,
	McpServiceCapability,
} from './McpServiceContract';
import { McpOperations } from './operations';

const timeout = z.number().int().positive().max(300_000);
const strings = z.record(z.string(), z.string());
const endpoint = z.url({ protocol: /^https?$/u });
const configEndpoint = z.string().refine((value) => {
	try {
		const preview = previewConfigUrl(value);
		return preview === undefined || endpoint.safeParse(preview).success;
	} catch { return false; }
}, 'Expected an HTTP(S) endpoint');
export const McpServiceOptionsSchema = z.discriminatedUnion('transport', [
	z.strictObject({
		transport: z.literal('http'), url: configEndpoint.optional().describe('HTTP(S) endpoint; defaults to service baseUrl.'),
		headers: strings.meta({ 'x-sensitive': true }).optional(), timeout: timeout.optional(),
	}),
	z.strictObject({
		transport: z.literal('stdio'), command: z.string().regex(/\S/u), args: z.array(z.string()).optional(),
		env: strings.meta({ 'x-sensitive': true }).optional(), cwd: z.string().min(1).optional(), timeout: timeout.optional(),
	}),
]);
export type McpServiceOptions = z.infer<typeof McpServiceOptionsSchema>;

type McpAuthorization = { getEnv?: ConfigEnvLookup };

export type McpHostPorts = {
	connect(config: McpServerConfig, signal: AbortSignal): Promise<McpConnection>;
	/** Explicit environment source for an embedded host that does not supply an authorization callback. */
	getEnv?: ConfigEnvLookup;
	authorize?(input: { name: string; config: Readonly<CliServiceConfig>; transport: McpServiceOptions['transport'] }): Promise<McpAuthorization | void> | McpAuthorization | void;
};

function parseOptions(config: CliServiceConfig): McpServiceOptions {
	const parsed = McpServiceOptionsSchema.safeParse(config.options);
	if (!parsed.success) throw new Error('Invalid MCP options');
	return parsed.data;
}

function connectionOptions(config: CliServiceConfig): McpServiceOptions {
	const options = parseOptions(config);
	if (options.transport === 'stdio') {
		if (config.baseUrl || config.headers) throw new Error('HTTP settings are not valid for MCP stdio');
		return options;
	}
	if (options.url && config.baseUrl && options.url !== config.baseUrl) throw new Error('Conflicting MCP endpoints');
	const url = endpoint.safeParse(options.url ?? config.baseUrl);
	if (!url.success) throw new Error('MCP HTTP requires an HTTP(S) endpoint');
	const headers = new Headers();
	try {
		for (const source of [config.headers, options.headers]) {
			for (const [key, value] of Object.entries(source ?? {})) headers.set(key, value);
		}
	} catch {
		throw new Error('Invalid MCP HTTP headers');
	}
	return { ...options, url: url.data, headers: Object.fromEntries(headers) };
}

type CallOptions = NonNullable<Parameters<IMcpService['status']>[1]>;

function createMcpService({
	name,
	config: input,
	connect,
	authorize,
	getEnv,
}: {
	name: string;
	config: CliServiceConfig;
	connect: McpHostPorts['connect'];
	authorize?: McpHostPorts['authorize'];
	getEnv?: ConfigEnvLookup;
}): IMcpService {
	const config = structuredClone(input);
	const declared = parseOptions(config);
	const readOnly = config.readOnly !== false;
	const lifecycle = new AbortController();
	const work = new Set<Promise<unknown>>();
	let closing: Promise<void> | undefined;
	async function close() {
		closing ??= (async () => {
			lifecycle.abort();
			if (!work.size) return;
			// Native stdio has its own 1s exit deadline; don't trust arbitrary host close implementations.
			let timer: ReturnType<typeof setTimeout> | undefined;
			try {
				await Promise.race([Promise.allSettled(work), new Promise<void>((resolve) => { timer = setTimeout(resolve, 1_100); })]);
			} finally {
				clearTimeout(timer);
			}
		})();
		await closing;
	}
	async function run<T>(options: CallOptions | undefined, invoke: (client: McpConnection, signal: AbortSignal) => Promise<T>) {
		const limit = declared.timeout ?? 30_000;
		const requested = timeout.safeParse(options?.context?.timeoutMs ?? limit);
		if (!requested.success) throw new Error('Invalid MCP timeout');
		const timeoutMs = Math.min(limit, requested.data);
		const controller = new AbortController();
		const { signal } = controller;
		const abort = () => controller.abort();
		if (lifecycle.signal.aborted || options?.signal?.aborted) throw new DOMException('MCP cancelled', 'AbortError');
		lifecycle.signal.addEventListener('abort', abort, { once: true });
		options?.signal?.addEventListener('abort', abort, { once: true });
		let timedOut = false;
		const timer = setTimeout(() => {
			timedOut = true;
			abort();
		}, timeoutMs);
		const cancelled = Promise.withResolvers<never>();
		const cancel = () => cancelled.reject(signal.reason);
		signal.addEventListener('abort', cancel, { once: true });
		async function execute() {
			signal.throwIfAborted();
			const scope = await authorize?.({ name, config: structuredClone(config), transport: declared.transport });
			signal.throwIfAborted();
			// An authorization decision binds the raw snapshot and its own environment source. Never use
			// an ambient lookup (which can include project dotenv) when an authorizer is present.
			const lookup = authorize ? scope?.getEnv?.bind(scope) : getEnv;
			const settings = connectionOptions(resolveCliServiceConfigEnv(config, lookup, { provider: 'mcp' }));
			signal.throwIfAborted();
			const client = await connect({ ...settings, timeout: timeoutMs }, signal);
			try {
				signal.throwIfAborted();
				return await Promise.race([invoke(client, signal), cancelled.promise]);
			} finally {
				await client.close().catch(() => undefined);
			}
		}
		const task = Promise.resolve().then(execute);
		work.add(task); // Track initialization and late shutdown, not only time spent waiting for the caller's result.
		const remove = () => { work.delete(task); };
		void task.then(remove, remove);
		try {
			// Bound even a non-cooperative connect/close. A late connection still enters the finally above.
			return await Promise.race([task, cancelled.promise]);
		} catch (error) {
			if (error instanceof CliConfigError) throw error;
			if (timedOut) throw new Error('MCP request timed out');
			if (signal.aborted) throw new DOMException('MCP cancelled', 'AbortError');
			throw new Error('MCP request failed');
		} finally {
			clearTimeout(timer);
			signal.removeEventListener('abort', cancel);
			lifecycle.signal.removeEventListener('abort', abort);
			options?.signal?.removeEventListener('abort', abort);
		}
	}
	return {
		type: 'mcp', readOnly, close, [Symbol.asyncDispose]: close,
		async status(input, options) {
			McpEmptyInputSchema.parse(input);
			return run(options, async (client) => ({ serverInfo: client.serverInfo ?? null }));
		},
		async listTools(input, options) {
			McpEmptyInputSchema.parse(input);
			return run(options, async (client, signal) =>
				McpListToolsOutputSchema.parse(await client.listTools(signal)));
		},
		async listResources(input, options) {
			McpEmptyInputSchema.parse(input);
			return run(options, async (client, signal) =>
				McpListResourcesOutputSchema.parse(await client.listResources(signal)));
		},
		async readResource(input, options) {
			const { uri } = McpReadResourceInputSchema.parse(input);
			return run(options, (client, signal) => client.readResource(uri, signal));
		},
		async callTool(input, options) {
			if (readOnly) throw new Error('Selected service is read-only');
			const { name: toolName, arguments: args } = McpCallToolInputSchema.parse(input);
			return run(options, (client, signal) => client.callTool(toolName, args, signal));
		},
	};
}

export const McpServiceProvider: ServiceProviderDefinition<IMcpService> = {
	name: 'mcp', title: 'MCP', provides: [McpServiceCapability],
	description: 'Inspect MCP servers and resources or explicitly invoke a tool via a host connection.',
	optionsSchema: McpServiceOptionsSchema,
	configResolution: 'provider',
	operations: McpOperations,
	create({ name, config, hostPorts, getEnv }) {
		if (typeof hostPorts?.connect !== 'function') throw new CliConfigError('MCP transport is unavailable; configure an MCP host or remote service runtime');
		const authorize = hostPorts.authorize;
		if (authorize !== undefined && typeof authorize !== 'function') throw new CliConfigError('Invalid MCP host authorization port');
		const scopedEnv = hostPorts.getEnv;
		if (scopedEnv !== undefined && typeof scopedEnv !== 'function') throw new CliConfigError('Invalid MCP host environment port');
		return {
			mcp: createMcpService({
				name,
				config,
				connect: hostPorts.connect as McpHostPorts['connect'],
				authorize: authorize as McpHostPorts['authorize'],
				getEnv: (scopedEnv as ConfigEnvLookup | undefined) ?? getEnv,
			}),
		};
	},
};
