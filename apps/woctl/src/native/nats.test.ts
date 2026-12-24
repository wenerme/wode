import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { normalizeCliServices } from '@wener/common/service/config';
import { NatsServiceCapability, NatsServiceProvider } from '@wener/common/service/nats';
import { ServiceRegistry } from '@wener/common/service/registry';
import { expect, it } from 'vitest';
import { createNativeNatsConnection } from './nats';

it('rejects an already cancelled connection before loading the transport', () => {
	expect(() => createNativeNatsConnection({ server: 'invalid', connectTimeoutMs: 100 }, AbortSignal.abort())).toThrow();
});

function registryFor(baseUrl: string, options: Record<string, unknown> = {}) {
	const services = normalizeCliServices([{ name: 'fixture', type: 'nats', readOnly: false, baseUrl, options }]);
	const registry = new ServiceRegistry({ context: { services }, providerPorts: { nats: { connect: createNativeNatsConnection } } });
	registry.register(NatsServiceProvider);
	return { registry, load: () => registry.load(NatsServiceCapability, 'fixture') };
}

async function socketFixture(onSocket: (socket: Socket) => void = () => {}) {
	const connected = Promise.withResolvers<Socket>();
	const disconnected = Promise.withResolvers<void>();
	const sockets = new Set<Socket>();
	const server = createServer((socket) => {
		sockets.add(socket);
		socket.on('error', () => {});
		socket.once('close', () => { sockets.delete(socket); disconnected.resolve(); });
		socket.resume();
		connected.resolve(socket);
		onSocket(socket);
	});
	server.listen({ host: '127.0.0.1', port: 0 });
	await once(server, 'listening');
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('Expected a loopback port');
	return {
		baseUrl: `nats://127.0.0.1:${address.port}`,
		connected: connected.promise,
		disconnected: disconnected.promise,
		async close() {
			for (const socket of sockets) socket.destroy();
			await new Promise<void>((resolve) => server.close(() => resolve()));
		},
	};
}

async function within<T>(promise: Promise<T>, ms = 4000): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([promise, new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error('Loopback fixture did not settle')), ms);
		})]);
	} finally { clearTimeout(timer); }
}

it.each(['abort', 'connect timeout', 'operation timeout', 'service close'] as const)(
	'%s tears down a TCP socket waiting for the initial INFO', async (action) => {
		const server = await socketFixture();
		const { registry, load } = registryFor(server.baseUrl, { connectTimeoutMs: action === 'connect timeout' ? 1800 : 12000, timeoutMs: 12000 });
		const controller = new AbortController();
		try {
			const service = await load();
			const operation = service.ping({}, { signal: controller.signal, ...(action === 'operation timeout' ? { context: { timeoutMs: 1800 } } : {}) });
			const rejected = expect(operation).rejects.toThrow();
			await within(server.connected);
			if (action === 'abort') controller.abort();
			if (action === 'service close') await within(service.close());
			await within(Promise.all([rejected, server.disconnected]));
		} finally {
			controller.abort();
			await registry.close();
			await server.close();
		}
	}, 15000,
);

it('cancels a handshake-first TLS socket before any TLS reply', async () => {
	const hello = Promise.withResolvers<void>();
	const server = await socketFixture((socket) => socket.once('data', () => hello.resolve()));
	const controller = new AbortController();
	const { registry, load } = registryFor(server.baseUrl, { connectTimeoutMs: 12000, timeoutMs: 12000, tls: { mode: 'required', handshakeFirst: true } });
	try {
		const operation = (await load()).ping({}, { signal: controller.signal });
		const rejected = expect(operation).rejects.toThrow();
		await within(hello.promise);
		controller.abort();
		await within(Promise.all([rejected, server.disconnected]));
	} finally { controller.abort(); await registry.close(); await server.close(); }
}, 15000);

async function protocolFixture(result: 'silent' | 'err-first' | 'pong-first' | 'err-only' | 'disconnect' | 'pong-close') {
	const handshake = Promise.withResolvers<void>();
	const fixture = await socketFixture((socket) => {
		socket.write(`INFO ${JSON.stringify({ server_id: 'fixture', version: '2.10.0', proto: 1, host: '127.0.0.1', port: 4222, max_payload: 1048576, headers: true })}\r\n`);
		let input = '';
		let pings = 0;
		socket.on('data', (data) => {
			input += data.toString('utf8');
			let end: number;
			while ((end = input.indexOf('\r\n')) >= 0) {
				const line = input.slice(0, end);
				input = input.slice(end + 2);
				if (line !== 'PING') continue;
				if (++pings === 1) {
					handshake.resolve();
					if (result !== 'silent') socket.write('PONG\r\n');
				} else {
					if (result === 'disconnect' || result === 'pong-close') {
						if (result === 'pong-close') socket.end('PONG\r\n');
						else socket.end();
						return;
					}
					const error = '-ERR \'Permissions Violation for Publish to "fixture.deny"\'\r\n';
					socket.write(result === 'err-only' ? error : result === 'err-first' ? `${error}PONG\r\n` : `PONG\r\n${error}`);
				}
			}
		});
	});
	return { ...fixture, handshake: handshake.promise };
}

it('cancels in the protocol handshake after CONNECT/PING, without cancelling another dial', async () => {
	const blocked = await protocolFixture('silent');
	const other = await protocolFixture('pong-first');
	const controller = new AbortController();
	const options = { connectTimeoutMs: 12000 };
	const pending = createNativeNatsConnection({ ...options, server: blocked.baseUrl }, controller.signal);
	const progressing = createNativeNatsConnection({ ...options, server: other.baseUrl }, new AbortController().signal);
	try {
		await within(blocked.handshake);
		controller.abort();
		await expect(pending.connection).rejects.toThrow();
		await within(Promise.all([blocked.disconnected, pending.close()]));
		const conn = await within(progressing.connection);
		await expect(conn.publish('fixture.deny', new TextEncoder().encode('message'))).resolves.toBeUndefined();
	} finally {
		await Promise.all([pending.close(), progressing.close()]);
		await Promise.all([blocked.close(), other.close()]);
	}
}, 15000);

it.each(['err-first', 'pong-first', 'err-only', 'pong-close'] as const)('respects the exact flush boundary for a %s reply', async (result) => {
	const server = await protocolFixture(result);
	const { registry, load } = registryFor(server.baseUrl);
	try {
		const operation = (await load()).publish({ subject: 'fixture.deny', data: 'message' });
		if (result === 'err-first' || result === 'err-only') await expect(operation).rejects.toThrow(/^NATS operation failed$/);
		else await expect(operation).resolves.toEqual({ subject: 'fixture.deny', bytes: 7 });
		await within(server.disconnected);
	} finally { await registry.close(); await server.close(); }
}, 15000);

it.each(['ping', 'publish'] as const)('rejects %s on known disconnect before PONG rather than waiting for the deadline', async (method) => {
	const server = await protocolFixture('disconnect');
	const { registry, load } = registryFor(server.baseUrl, { timeoutMs: 12000 });
	try {
		const service = await load();
		const operation = method === 'ping' ? service.ping() : service.publish({ subject: 'fixture.deny', data: 'message' });
		await within(expect(operation).rejects.toThrow(/^NATS operation failed$/));
		await within(server.disconnected);
	} finally { await registry.close(); await server.close(); }
}, 15000);

function replyFixture(payload: string) {
	return socketFixture((socket) => {
		socket.write(`INFO ${JSON.stringify({ server_id: 'fixture', version: '2.10.0', proto: 1, host: '127.0.0.1', port: 4222, max_payload: 1048576, headers: true })}\r\n`);
		let input = '';
		let sid: string | undefined;
		socket.on('data', (data) => {
			input += data.toString('utf8');
			let end: number;
			while ((end = input.indexOf('\r\n')) >= 0) {
				const line = input.slice(0, end);
				input = input.slice(end + 2);
				if (line === 'PING') socket.write('PONG\r\n');
				const subscription = /^SUB \S+ (\d+)$/u.exec(line);
				if (subscription) sid = subscription[1];
				const request = /^PUB fixture\.reply (\S+) \d+$/u.exec(line);
				if (request && sid) {
					const header = `NATS/1.0\r\nX-Fixture: ${'a'.repeat(200_000)}\r\n\r\n`;
					socket.write(`HMSG ${request[1]} ${sid} ${header.length} ${header.length + payload.length}\r\n${header}${payload}\r\n`);
				}
			}
		});
	});
}

it('copies only the reply view across the worker boundary, excluding SDK headers/backing bytes', async () => {
	const server = await replyFixture('hi');
	const attempt = createNativeNatsConnection({ server: server.baseUrl, connectTimeoutMs: 5000 }, new AbortController().signal);
	try {
		const connection = await within(attempt.connection);
		const data = await within(connection.request('fixture.reply', new TextEncoder().encode('request'), 5000));
		expect(new TextDecoder().decode(data)).toBe('hi');
		expect(data.byteOffset).toBe(0);
		expect(data.buffer.byteLength).toBe(2);
	} finally { await attempt.close(); await server.close(); }
}, 15000);

it('rejects an oversized reply before crossing the worker boundary', async () => {
	const server = await replyFixture('x'.repeat(65537));
	const { registry, load } = registryFor(server.baseUrl);
	try {
		await expect((await load()).request({ subject: 'fixture.reply', data: 'request' })).rejects.toThrow('NATS reply exceeds 65536 bytes');
		await within(server.disconnected);
	} finally { await registry.close(); await server.close(); }
}, 15000);

const natsServer = process.env.WOCTL_TEST_NATS_SERVER;

it.skipIf(!natsServer)('runs Core NATS against its own temporary loopback server', async () => {
	const { connect } = await import('@nats-io/transport-node');
	const token = randomUUID();
	const child = spawn(natsServer!, ['-a', '127.0.0.1', '-p', '-1', '--auth', token], {
		env: {}, stdio: ['ignore', 'ignore', 'pipe'], timeout: 10000, killSignal: 'SIGKILL',
	});
	const exited = once(child, 'close');
	try {
		let baseUrl: string | undefined;
		const lines = createInterface({ input: child.stderr });
		for await (const line of lines) {
			const match = /Listening for client connections on 127\.0\.0\.1:(\d+)/u.exec(line);
			if (match) baseUrl = `nats://127.0.0.1:${match[1]}`;
			if (line.includes('Server is ready')) break;
		}
		if (!baseUrl || child.exitCode !== null || child.signalCode) throw new Error('Loopback fixture failed to start');
		const services = normalizeCliServices([{ name: 'fixture', type: 'nats', readOnly: false, baseUrl, options: { token: '${env.FIXTURE_TOKEN}' } }]);
		const registry = new ServiceRegistry({
			context: { services }, providerPorts: { nats: { connect: createNativeNatsConnection } }, getEnv: () => token,
		});
		registry.register(NatsServiceProvider);
		const peer = await connect({ servers: [baseUrl], token, reconnect: false, timeout: 1500 });
		try {
			const received: string[] = [];
			peer.subscribe('fixture.echo', { callback: (error, msg) => {
				if (error) return;
				received.push(msg.string());
				if (msg.reply) msg.respond('收到');
			} });
			await peer.flush();
			const nats = await registry.load(NatsServiceCapability, 'fixture');
			expect(await nats.ping()).toMatchObject({ ok: true });
			expect(await nats.publish({ subject: 'fixture.echo', data: '你好' })).toMatchObject({ bytes: 6 });
			expect(await nats.request({ subject: 'fixture.echo', data: 'hello' })).toMatchObject({ reply: '收到' });
			expect(received).toEqual(['你好', 'hello']);
		} finally {
			await registry.close();
			await peer.close();
		}
	} finally {
		child.kill();
		await exited;
	}
}, 15000);

it.skipIf(!natsServer)('rejects a real NATS server permission -ERR instead of issuing a publish receipt', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'woctl-nats-fixture-'));
	const password = randomUUID();
	const config = join(dir, 'nats.conf');
	await writeFile(config, `authorization { users = [{user: "fixture", password: "${password}", permissions: {publish: {allow: ["fixture.allowed"]}, subscribe: {allow: ["_INBOX.>"]}}}] }`);
	const child = spawn(natsServer!, ['-a', '127.0.0.1', '-p', '-1', '-c', config], {
		env: {}, stdio: ['ignore', 'ignore', 'pipe'], timeout: 15000, killSignal: 'SIGKILL',
	});
	const exited = once(child, 'close');
	try {
		let baseUrl: string | undefined;
		for await (const line of createInterface({ input: child.stderr })) {
			const match = /Listening for client connections on 127\.0\.0\.1:(\d+)/u.exec(line);
			if (match) baseUrl = `nats://127.0.0.1:${match[1]}`;
			if (line.includes('Server is ready')) break;
		}
		if (!baseUrl || child.exitCode !== null || child.signalCode) throw new Error('Loopback fixture failed to start');
		const { registry, load } = registryFor(baseUrl, { username: 'fixture', password });
		try {
			const nats = await load();
			await expect(nats.publish({ subject: 'fixture.allowed', data: 'ok' })).resolves.toMatchObject({ bytes: 2 });
			await expect(nats.publish({ subject: 'fixture.denied', data: 'bad' })).rejects.toThrow(/^NATS operation failed$/);
			await expect(nats.request({ subject: 'fixture.denied', data: 'bad' })).rejects.toThrow(/^NATS operation failed$/);
		} finally { await registry.close(); }
	} finally {
		child.kill();
		await exited;
		await rm(dir, { recursive: true, force: true });
	}
}, 20000);
