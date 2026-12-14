import WebSocket, { type RawData } from 'ws';
import {
	type FeishuWsEventSource,
	type FeishuWsSocket,
	type FeishuWsSocketFactory,
	type OpenFeishuWsEventSourceOptions,
	openFeishuWsEventSource,
} from './client';
import { FEISHU_WS_MAX_FRAME_BYTES } from './proto';

function rawDataToUint8Array(data: RawData): Uint8Array {
	if (Array.isArray(data)) {
		const merged = Buffer.concat(data);
		return new Uint8Array(merged.buffer, merged.byteOffset, merged.byteLength);
	}
	if (Buffer.isBuffer(data)) {
		return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	}
	return new Uint8Array(data);
}

/**
 * Node `ws`-backed WebSocket factory for Feishu long-lived event connections.
 * Constructing the factory is side-effect free; sockets are only opened on invocation.
 */
export function createNodeFeishuWsSocketFactory(): FeishuWsSocketFactory {
	return (url, options): FeishuWsSocket => {
		const maxPayload = options.maxPayloadBytes ?? FEISHU_WS_MAX_FRAME_BYTES;
		const ws = new WebSocket(url, { maxPayload });
		const opens = new Set<() => void>();
		const messages = new Set<(data: Uint8Array) => void>();
		const errors = new Set<(info?: { status?: number }) => void>();
		const closes = new Set<(info?: { code?: number }) => void>();
		let closing = false;
		let resolveClosed!: () => void;
		const closed = new Promise<void>((resolve) => {
			resolveClosed = resolve;
		});
		let closeTimer: ReturnType<typeof setTimeout> | undefined;

		const emitError = (info?: { status?: number }) => {
			if (closing) return;
			for (const listener of errors) listener(info);
		};

		// Keep an error sink for the entire socket lifetime so aborting a CONNECTING handshake never throws unhandled.
		ws.on('error', () => emitError());

		ws.on('unexpected-response', (request, response) => {
			const status = response.statusCode;
			response.on('error', () => {});
			request.on('error', () => {});
			response.resume();
			emitError({ status: typeof status === 'number' && status >= 100 && status <= 599 ? status : undefined });
			response.destroy();
			request.destroy();
			ws.terminate();
		});

		ws.on('open', () => {
			if (closing) return;
			for (const listener of opens) listener();
		});

		ws.on('message', (data: RawData) => {
			if (closing) return;
			const bytes = rawDataToUint8Array(data);
			for (const listener of messages) listener(bytes);
		});

		ws.once('close', (code) => {
			if (closeTimer) {
				clearTimeout(closeTimer);
				closeTimer = undefined;
			}
			resolveClosed();
			if (!closing) {
				for (const listener of closes) listener({ code });
			}
			opens.clear();
			messages.clear();
			errors.clear();
			closes.clear();
		});

		const on = <T>(listeners: Set<T>, listener: T): (() => void) => {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		};

		return {
			get readyState() {
				return ws.readyState;
			},
			send(data) {
				if (closing || ws.readyState !== WebSocket.OPEN) {
					throw new Error('Feishu WebSocket is not open');
				}
				ws.send(data, (error) => {
					if (error) emitError();
				});
			},
			close() {
				if (!closing) {
					closing = true;
					if (ws.readyState === WebSocket.CONNECTING) {
						ws.terminate();
					} else if (ws.readyState === WebSocket.OPEN) {
						ws.close();
						closeTimer = setTimeout(() => ws.terminate(), 250);
						closeTimer.unref?.();
					} else if (ws.readyState === WebSocket.CLOSED) {
						resolveClosed();
					}
				}
				return closed;
			},
			onOpen: (listener) => on(opens, listener),
			onMessage: (listener) => on(messages, listener),
			onError: (listener) => on(errors, listener),
			onClose: (listener) => on(closes, listener),
		};
	};
}

export type OpenNodeFeishuWsEventSourceOptions = Omit<OpenFeishuWsEventSourceOptions, 'createWebSocket'> & {
	createWebSocket?: FeishuWsSocketFactory;
};

/** Open a Feishu WebSocket event stream using the Node `ws` transport by default. */
export function openNodeFeishuWsEventSource(options: OpenNodeFeishuWsEventSourceOptions): Promise<FeishuWsEventSource> {
	return openFeishuWsEventSource({
		...options,
		createWebSocket: options.createWebSocket ?? createNodeFeishuWsSocketFactory(),
	});
}
