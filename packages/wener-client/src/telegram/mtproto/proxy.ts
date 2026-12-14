import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { createConnection, isIP, type Socket } from 'node:net';
import type { TransportAddress } from 'teleproto';

export type TelegramMtprotoProxy = { host: string; port: number } & (
	| { type: 'http' | 'https' | 'socks5'; username?: string; password?: string }
	| { type: 'mtproxy'; secret: string }
);

type TunnelProxy = Exclude<TelegramMtprotoProxy, { type: 'mtproxy' }>;

export async function openTelegramProxy(
	proxy: TunnelProxy,
	target: TransportAddress,
	signal: AbortSignal,
	rejected: () => Error,
): Promise<Socket> {
	signal.throwIfAborted();
	if (proxy.type === 'socks5') {
		// RFC 1929 stores each credential length in a single byte.
		if (Buffer.byteLength(proxy.username ?? '') > 255 || Buffer.byteLength(proxy.password ?? '') > 255) {
			throw rejected();
		}
		const { SocksClient } = await import('socks');
		signal.throwIfAborted();
		// Own the socket before dialing so cancellation also interrupts the SOCKS authentication exchange.
		const handshake = new AbortController();
		const socket = createConnection({ host: proxy.host, port: proxy.port, signal: handshake.signal });
		const abort = () => handshake.abort();
		const timer = setTimeout(abort, 4_000);
		signal.addEventListener('abort', abort, { once: true });
		try {
			await once(socket, 'connect');
			const tunnel = await SocksClient.createConnection({
				proxy: { host: proxy.host, port: proxy.port, type: 5, userId: proxy.username, password: proxy.password },
				command: 'connect',
				destination: target,
				existing_socket: socket,
				timeout: 4_000,
			});
			signal.throwIfAborted();
			return tunnel.socket;
		} catch (error) {
			socket.destroy();
			if (
				error instanceof Error &&
				/(?:Authentication failed|no accepted authentication type|Socks5 proxy rejected connection)/iu.test(
					error.message,
				)
			)
				throw rejected();
			throw error;
		} finally {
			// The handshake deadline must not affect the resulting MTProto stream.
			clearTimeout(timer);
			signal.removeEventListener('abort', abort);
		}
	}

	const authority = `${isIP(target.host) === 6 ? `[${target.host}]` : target.host}:${target.port}`;
	const headers: Record<string, string> = { Host: authority };
	if (proxy.username !== undefined) {
		if (proxy.username.includes(':')) throw rejected();
		const credentials = `${proxy.username}:${proxy.password ?? ''}`;
		headers['Proxy-Authorization'] = `Basic ${Buffer.from(credentials).toString('base64')}`;
	}
	return new Promise<Socket>((resolve, reject) => {
		const makeRequest = proxy.type === 'https' ? httpsRequest : httpRequest;
		const request = makeRequest({
			hostname: proxy.host,
			port: proxy.port,
			path: authority,
			method: 'CONNECT',
			headers,
			agent: false,
			// TLS authenticates the proxy's name, not the Telegram DC in the HTTP Host header.
			...(proxy.type === 'https' && { servername: isIP(proxy.host) ? '' : proxy.host }),
		});
		const abort = () => request.destroy(new Error('Telegram proxy connection cancelled'));
		const timer = setTimeout(abort, 4_000);
		const cleanup = () => {
			clearTimeout(timer);
			signal.removeEventListener('abort', abort);
		};
		request.once('error', (error) => {
			cleanup();
			reject(error);
		});
		request.once('connect', (response, socket: Socket, head) => {
			cleanup();
			if (signal.aborted || response.statusCode !== 200) {
				socket.destroy();
				reject(
					response.statusCode === 407 || response.statusCode === 403
						? rejected()
						: new Error('Telegram proxy connection failed'),
				);
				return;
			}
			if (head.length) socket.unshift(head);
			resolve(socket);
		});
		signal.addEventListener('abort', abort, { once: true });
		if (signal.aborted) abort();
		else request.end();
	});
}
