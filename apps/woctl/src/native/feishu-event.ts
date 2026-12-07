import { FeishuWsError, type FeishuWsSocketFactory, type OpenFeishuWsEventSourceOptions } from '@wener/client/feishu/ws';
import { openNodeFeishuWsEventSource } from '@wener/client/feishu/ws/node';
import { FeishuServiceOptionsSchema } from '@wener/common/service/feishu';
import { type CliConfigStore, resolveCliContext } from 'common/context';
import type { FeishuEventSource, FeishuEventSourceFactory } from '../commands/feishu-event';

const DEFAULT_NATIVE_PING_TIMEOUT_MS = 30_000;

export interface NativeFeishuEventSourceOptions {
	config: Pick<CliConfigStore, 'load'>;
	getEnv: (name: string) => string | undefined;
	fetch?: OpenFeishuWsEventSourceOptions['fetch'];
	createWebSocket?: FeishuWsSocketFactory;
	pingTimeoutMs?: number;
}

/**
 * Native Node Feishu WebSocket event source factory.
 * Side-effect free until invoked: credentials are read on demand from config/env and never echoed in errors.
 */
export function createNativeFeishuEventSourceFactory(
	options: NativeFeishuEventSourceOptions,
): FeishuEventSourceFactory {
	return async ({ context, service, domain, signal }): Promise<FeishuEventSource> => {
		signal.throwIfAborted();
		const loaded = await options.config.load({ context });
		signal.throwIfAborted();
		const resolved = resolveCliContext(loaded, context);
		const entry = resolved.services[service];
		if (!entry || entry.type !== 'feishu') {
			throw new FeishuWsError('Feishu service is unavailable', { retryable: false });
		}
		const parsed = FeishuServiceOptionsSchema.safeParse(entry.options ?? {});
		if (!parsed.success || parsed.data.domain !== domain) {
			throw new FeishuWsError('Feishu service configuration is invalid', { retryable: false });
		}
		const { appIdEnv, appSecretEnv, timeoutMs } = parsed.data;
		const appId = appIdEnv ? options.getEnv(appIdEnv)?.trim() : undefined;
		const appSecret = appSecretEnv ? options.getEnv(appSecretEnv)?.trim() : undefined;
		if (!appId || !appSecret) {
			throw new FeishuWsError('Feishu event listen requires appIdEnv and appSecretEnv', { retryable: false });
		}
		const source = await openNodeFeishuWsEventSource({
			domain,
			appId,
			appSecret,
			signal,
			fetch: options.fetch,
			createWebSocket: options.createWebSocket,
			pingTimeoutMs: options.pingTimeoutMs ?? DEFAULT_NATIVE_PING_TIMEOUT_MS,
			...(timeoutMs !== undefined ? { endpointTimeoutMs: timeoutMs, handshakeTimeoutMs: timeoutMs } : {}),
		});
		return {
			read: (readSignal) => source.read(readSignal),
			close: () => source.close(),
		};
	};
}
