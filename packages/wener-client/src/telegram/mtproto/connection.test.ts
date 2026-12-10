import { once } from 'node:events';
import { createServer } from 'node:http';
import { createServer as createTcpServer, type Socket } from 'node:net';
import { expect, it, vi } from 'vitest';
import { loginTelegramMtproto } from './index';

it('uses the real teleproto HTTP transport in process and handles a proxy refusal before generating a QR', async () => {
	const server = createServer();
	const requests: string[] = [];
	const sockets = new Set<Socket>();
	server.on('connection', (socket) => {
		sockets.add(socket);
		socket.on('close', () => sockets.delete(socket));
	});
	server.on('connect', (request, socket) => {
		requests.push(request.method!);
		socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		if (!address || typeof address === 'string') throw new Error('Proxy fixture must bind a TCP port');
		const onQr = vi.fn();
		await expect(
			loginTelegramMtproto({
				apiId: 123,
				apiHash: 'f'.repeat(32),
				signal: AbortSignal.timeout(5_000),
				proxy: { type: 'http', host: '127.0.0.1', port: address.port },
				onQr,
				password: vi.fn(),
			}),
		).rejects.toMatchObject({
			code: 'PROXY_REJECTED',
			message: 'Telegram proxy refused the connection; check its settings or credentials',
		});
		expect(requests).toEqual(['CONNECT']);
		expect(onQr).not.toHaveBeenCalled();
	} finally {
		for (const socket of sockets) socket.destroy();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
});

it('reports SOCKS5 no acceptable authentication method as PROXY_REJECTED', async () => {
	const sockets = new Set<Socket>();
	const server = createTcpServer((socket) => {
		sockets.add(socket);
		socket.once('close', () => sockets.delete(socket));
		socket.once('data', () => socket.end(Buffer.from([0x05, 0xff])));
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	try {
		const address = server.address();
		if (!address || typeof address === 'string') throw new Error('Proxy fixture must bind a TCP port');
		const onQr = vi.fn();
		await expect(
			loginTelegramMtproto({
				apiId: 123,
				apiHash: 'f'.repeat(32),
				signal: AbortSignal.timeout(5_000),
				proxy: { type: 'socks5', host: '127.0.0.1', port: address.port },
				onQr,
				password: vi.fn(),
			}),
		).rejects.toMatchObject({ code: 'PROXY_REJECTED' });
		expect(onQr).not.toHaveBeenCalled();
	} finally {
		for (const socket of sockets) socket.destroy();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
});

it.each(['http', 'socks5'] as const)('closes a pending %s proxy handshake when the caller cancels', async (type) => {
	const waiting = Promise.withResolvers<void>();
	const disconnected = Promise.withResolvers<void>();
	const sockets = new Set<Socket>();
	const server = createTcpServer((socket) => {
		sockets.add(socket);
		socket.once('data', () => waiting.resolve());
		socket.once('close', () => {
			sockets.delete(socket);
			disconnected.resolve();
		});
	});
	server.listen(0, '127.0.0.1');
	await once(server, 'listening');
	const controller = new AbortController();
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const addr = server.address();
		if (!addr || typeof addr === 'string') throw new Error('Proxy fixture must bind a TCP port');
		const onQr = vi.fn();
		const result = loginTelegramMtproto({
			apiId: 123,
			apiHash: 'f'.repeat(32),
			signal: controller.signal,
			proxy: { type, host: '127.0.0.1', port: addr.port },
			onQr,
			password: vi.fn(),
		});
		await Promise.race([
			waiting.promise,
			result.then(() => {
				throw new Error('Expected a pending proxy handshake');
			}),
		]);
		const cancelled = expect(result).rejects.toThrow('Cancelled');
		controller.abort(new Error('Cancelled'));
		await cancelled;
		await Promise.race([
			disconnected.promise,
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(new Error('Proxy socket remained open')), 1_000);
			}),
		]);
		expect(onQr).not.toHaveBeenCalled();
	} finally {
		clearTimeout(timer);
		controller.abort(new Error('Cancelled'));
		for (const socket of sockets) socket.destroy();
		await new Promise<void>((resolve) => server.close(() => resolve()));
	}
});
