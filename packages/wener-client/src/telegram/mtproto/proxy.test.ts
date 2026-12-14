import { EventEmitter } from 'node:events';
import { beforeEach, expect, it, vi } from 'vitest';
import { openTelegramProxy } from './proxy';

const { httpRequest, httpsRequest, dial, socksHandshake } = vi.hoisted(() => ({
	httpRequest: vi.fn(),
	httpsRequest: vi.fn(),
	dial: vi.fn(),
	socksHandshake: vi.fn(),
}));
vi.mock('node:http', () => ({ request: httpRequest }));
vi.mock('node:https', () => ({ request: httpsRequest }));
vi.mock('node:net', async (importOriginal) => ({
	...(await importOriginal<typeof import('node:net')>()),
	createConnection: dial,
}));
vi.mock('socks', () => ({ SocksClient: { createConnection: socksHandshake } }));

beforeEach(() => vi.resetAllMocks());

it.each(['username', 'password'] as const)('rejects an oversized SOCKS5 %s before dialing', async (field) => {
	await expect(
		openTelegramProxy(
			{ type: 'socks5', host: 'proxy.example.test', port: 1080, [field]: '界'.repeat(85) + 'x' },
			{ host: '192.0.2.1', port: 443 },
			new AbortController().signal,
			() => new Error('Proxy rejected'),
		),
	).rejects.toThrow(/^Proxy rejected$/u);
	expect(dial).not.toHaveBeenCalled();
});

it('allows SOCKS5 credentials of exactly 255 UTF-8 bytes', async () => {
	const socket = Object.assign(new EventEmitter(), { destroy: vi.fn() });
	const credential = '界'.repeat(85);
	dial.mockImplementationOnce(() => {
		queueMicrotask(() => socket.emit('connect'));
		return socket;
	});
	socksHandshake.mockResolvedValueOnce({ socket });
	await expect(
		openTelegramProxy(
			{ type: 'socks5', host: 'proxy.example.test', port: 1080, username: credential, password: credential },
			{ host: '192.0.2.1', port: 443 },
			new AbortController().signal,
			() => new Error('Proxy rejected'),
		),
	).resolves.toBe(socket);
	expect(socksHandshake).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			proxy: expect.objectContaining({ userId: credential, password: credential }),
		}),
	);
});

it.each([
	'Received invalid Socks5 initial handshake (no accepted authentication type)',
	'Socks5 Authentication failed',
	'Socks5 proxy rejected connection - NotAllowed',
])('classifies SOCKS5 rejection without exposing the handshake error (%#)', async (message) => {
	const socket = Object.assign(new EventEmitter(), { destroy: vi.fn() });
	dial.mockImplementationOnce(() => {
		queueMicrotask(() => socket.emit('connect'));
		return socket;
	});
	socksHandshake.mockRejectedValueOnce(new Error(message));
	const rejected = new Error('Proxy rejected');
	await expect(
		openTelegramProxy(
			{ type: 'socks5', host: 'proxy.example.test', port: 1080 },
			{ host: '192.0.2.1', port: 443 },
			new AbortController().signal,
			() => rejected,
		),
	).rejects.toBe(rejected);
	expect(socket.destroy).toHaveBeenCalledOnce();
});

it.each(['http', 'https'] as const)('rejects a colon in the %s Basic username before sending CONNECT', async (type) => {
	const rejected = new Error('Proxy rejected');
	await expect(
		openTelegramProxy(
			{ type, host: 'proxy.example.test', port: 8443, username: 'fixture:user', password: 'fixture-pass' },
			{ host: '192.0.2.1', port: 443 },
			new AbortController().signal,
			() => rejected,
		),
	).rejects.toBe(rejected);
	expect(httpRequest).not.toHaveBeenCalled();
	expect(httpsRequest).not.toHaveBeenCalled();
});

it('uses the HTTPS proxy name as SNI while sending the Telegram DC as the CONNECT target', async () => {
	const client = Object.assign(new EventEmitter(), { end: vi.fn(), destroy: vi.fn() });
	const socket = { unshift: vi.fn() };
	httpsRequest.mockReturnValueOnce(client);
	const result = openTelegramProxy(
		{ type: 'https', host: 'proxy.example.test', port: 8443, username: 'fixture-user', password: 'fixture:pass' },
		{ host: '192.0.2.1', port: 443 },
		new AbortController().signal,
		() => new Error('Proxy rejected'),
	);
	expect(httpsRequest).toHaveBeenCalledExactlyOnceWith({
		servername: 'proxy.example.test',
		hostname: 'proxy.example.test',
		port: 8443,
		path: '192.0.2.1:443',
		headers: {
			Host: '192.0.2.1:443',
			'Proxy-Authorization': `Basic ${Buffer.from('fixture-user:fixture:pass').toString('base64')}`,
		},
		method: 'CONNECT',
		agent: false,
	});
	const head = Buffer.from('fixture payload');
	client.emit('connect', { statusCode: 200 }, socket, head);
	await expect(result).resolves.toBe(socket);
	expect(socket.unshift).toHaveBeenCalledExactlyOnceWith(head);
});
