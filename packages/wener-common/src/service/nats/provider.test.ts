import { expect, it, vi } from 'vitest';
import { Cli, type CliContext } from '../../cli';
import { createServiceCliCommand } from '../cli/createServiceCliCommand';
import { normalizeCliServices } from '../config';
import { ServiceRegistry } from '../registry';
import { createServiceProviderAdapter } from '../runtime/createServiceProviderAdapter';
import { createServiceRuntime } from '../runtime/createServiceRuntime';
import { ServiceProviderRegistry } from '../runtime/ServiceProviderRegistry';
import { NatsServiceCliBinding } from './cli';
import { type NatsConnection, type NatsHostPorts, NatsServiceCapability, NatsServiceOptionsSchema, NatsServiceProvider } from './index';

const input = { subject: 'fixture.echo', data: '中文' };
const params = { service: 'bus' };
function setup(readOnly?: boolean, baseUrl = 'tls://localhost:4222', options: Record<string, unknown> = { token: '${env.FIXTURE_TOKEN}' }) {
	const conn = {
		flush: vi.fn(async () => {}), publish: vi.fn(async () => {}), close: vi.fn(async () => {}),
		request: vi.fn(async (): Promise<Uint8Array> => new TextEncoder().encode('reply')),
	};
	const connect = vi.fn<NatsHostPorts['connect']>(() => ({ connection: Promise.resolve(conn), close: conn.close }));
	const getEnv = vi.fn(() => 'fixture-secret');
	const services = normalizeCliServices([{ name: 'bus', type: 'nats', baseUrl, readOnly, options }]);
	const common = { context: { services }, providerPorts: { nats: { connect } }, getEnv };
	const registry = new ServiceRegistry(common);
	registry.register(NatsServiceProvider);
	const runtime = createServiceRuntime({ ...common, providers: new ServiceProviderRegistry([createServiceProviderAdapter(NatsServiceProvider)]) });
	return { runtime, registry, conn, connect, getEnv, load: () => registry.load(NatsServiceCapability, 'bus') };
}

it('discovers without resolving env or connecting; only ping is read-only', async () => {
	const { runtime, getEnv, connect } = setup();
	const { tools } = await runtime.getSchema({ params });
	expect(Object.keys(tools)).toEqual(['ping', 'publish', 'request']);
	expect(Object.values(tools).map((tool) => tool.annotations?.readOnlyHint)).toEqual([true, false, false]);
	expect(getEnv).not.toHaveBeenCalled();
	expect(connect).not.toHaveBeenCalled();
	await runtime.close();
});

it.each(['publish', 'request'] as const)('blocks %s on both runtime and typed service by default', async (toolName) => {
	const test = setup();
	await expect(test.runtime.call({ params, body: { toolName, input } })).rejects.toThrow('read-only');
	expect(test.getEnv).not.toHaveBeenCalled();
	const service = await test.load();
	await expect(service[toolName](input)).rejects.toThrow('read-only');
	expect(test.connect).not.toHaveBeenCalled();
	await test.runtime.close();
	await test.registry.close();
});

it('validates both caller paths before connecting', async () => {
	const test = setup(false);
	const service = await test.load();
	for (const invalid of [
		...['', '.a', 'a.', 'a..b', 'a.*', 'a.>', 'a b', 'a\r\nb', 'a\0b', '文'.repeat(86)].map((subject) => ({ ...input, subject })),
		{ ...input, data: '文'.repeat(22000) }, { ...input, data: '\ud800' },
	]) {
		await expect(service.request(invalid)).rejects.toThrow();
		await expect(test.runtime.call({ params, body: { toolName: 'publish', input: invalid } })).rejects.toThrow();
	}
	expect(test.connect).not.toHaveBeenCalled();
	await test.runtime.close();
	await test.registry.close();
});

it('maps credential references and TLS, flushes delivery, and rejects binary or oversized replies', async () => {
	const test = setup(false);
	const service = await test.load();
	expect(await service.ping()).toMatchObject({ ok: true });
	expect(test.connect.mock.calls[0]?.[0]).toMatchObject({ token: 'fixture-secret', tls: {}, server: 'nats://localhost:4222' });
	expect(await service.publish(input)).toEqual({ subject: input.subject, bytes: 6 });
	expect(test.conn.flush).toHaveBeenCalledTimes(1);
	expect(test.conn.publish).toHaveBeenCalledTimes(1);
	expect(await service.request(input)).toEqual({ subject: input.subject, bytes: 6, reply: 'reply' });
	test.conn.request.mockResolvedValueOnce(new Uint8Array(65537)).mockResolvedValueOnce(Uint8Array.of(255));
	await expect(service.request(input)).rejects.toThrow('exceeds');
	await expect(service.request(input)).rejects.toThrow();
	expect(test.conn.close).toHaveBeenCalledTimes(5);
	await test.registry.close();
	await expect(service.ping()).rejects.toThrow('closed');
});

it('rejects mixed credentials and unsafe addresses, sanitizes connection errors', async () => {
	expect(NatsServiceOptionsSchema.safeParse({ username: 'fixture', password: '${env.PW}', token: '${env.TOKEN}' }).success).toBe(false);
	expect(NatsServiceOptionsSchema.safeParse({ tls: { mode: 'required', rejectUnauthorized: false } }).success).toBe(false);
	for (const address of ['nats://name:pass@localhost', 'nats://localhost/path', 'https://localhost']) {
		const test = setup(false, address);
		await expect(test.load()).rejects.toThrow();
		expect(test.connect).not.toHaveBeenCalled();
	}
	const test = setup(false, 'nats://localhost', { username: 'fixture', password: '${env.PW}', tls: { mode: 'disabled' } });
	test.connect.mockImplementationOnce(() => ({ connection: Promise.reject(new Error('fixture-secret')), close: test.conn.close }));
	await expect((await test.load()).ping()).rejects.toThrow(/^NATS connection failed$/);
	expect(test.connect.mock.calls[0]?.[0]).toMatchObject({ username: 'fixture', password: 'fixture-secret', tls: null });
	await test.registry.close();
});

it('closes the attempt while dialing, never publishes after cancellation and bounds waiting for replies', async () => {
	const test = setup(false);
	const service = await test.load();
	const pending = Promise.withResolvers<NatsConnection>();
	test.connect.mockReturnValueOnce({ connection: pending.promise, close: test.conn.close });
	const controller = new AbortController();
	const publish = service.publish(input, { signal: controller.signal });
	await Promise.resolve();
	controller.abort();
	await expect(publish).rejects.toThrow();
	expect(test.conn.close).toHaveBeenCalledTimes(1);
	pending.resolve(test.conn);
	await Promise.resolve();
	expect(test.conn.close).toHaveBeenCalledTimes(1);
	expect(test.conn.publish).not.toHaveBeenCalled();
	test.conn.request.mockReturnValue(new Promise(() => {}));
	await expect(service.request(input, { context: { timeoutMs: 20 } })).rejects.toThrow('timed out');
	expect(test.conn.close).toHaveBeenCalledTimes(2);
	const inflight = service.request(input);
	await vi.waitFor(() => expect(test.conn.request).toHaveBeenCalledTimes(2));
	await service.close();
	await expect(inflight).rejects.toThrow('closed');
	expect(test.conn.close).toHaveBeenCalledTimes(3);
});

it('waits for owned cancellation cleanup and does not issue a receipt on a rejected publish', async () => {
	const test = setup(false);
	const service = await test.load();
	test.conn.publish.mockRejectedValueOnce(new Error('fixture remote error'));
	await expect(service.publish(input)).rejects.toThrow(/^NATS operation failed$/);
	expect(test.conn.close).toHaveBeenCalledTimes(1);
	const pending = Promise.withResolvers<NatsConnection>();
	const release = Promise.withResolvers<void>();
	test.connect.mockReturnValueOnce({ connection: pending.promise, close: () => release.promise });
	const controller = new AbortController();
	const operation = service.ping({}, { signal: controller.signal });
	let settled = false;
	const rejection = operation.catch(() => { settled = true; });
	await vi.waitFor(() => expect(test.connect).toHaveBeenCalledTimes(2));
	controller.abort();
	await Promise.resolve();
	expect(settled).toBe(false);
	release.resolve();
	await rejection;
	expect(settled).toBe(true);
	await test.registry.close();
});

it('bounds waiting for an unresponsive transport close during both timeout and service shutdown', async () => {
	const test = setup();
	test.conn.close.mockImplementation(() => new Promise(() => {}));
	const service = await test.load();
	await expect(service.ping({}, { context: { timeoutMs: 25 } })).rejects.toThrow('timed out');
	const pending = service.ping();
	const rejected = expect(pending).rejects.toThrow('closed');
	await vi.waitFor(() => expect(test.conn.close).toHaveBeenCalledTimes(2));
	await service.close();
	await rejected;
	await test.registry.close();
});

it.each(['request', 'publish'])('requires --yes before invoking %s through the CLI binding', async (name) => {
	const test = setup(false);
	const cli = new Cli<CliContext>('test');
	cli.add(NatsServiceCliBinding.register((definition, _provider, factory) => createServiceCliCommand(definition, {
		readText: async () => { throw new Error('No file input'); },
		async run(_operation, _options, context: CliContext, prepare) {
			const invoke = await prepare();
			const client = await factory!(test.runtime, 'bus', { readOnly: false });
			context.stdout(JSON.stringify(await invoke(client, {})));
		},
	})));
	const stdout = vi.fn();
	const context = { stdout, signal: new AbortController().signal };
	const args = ['nats', name, input.subject, '--data', '@literal'];
	await expect(cli.execute(args, context)).rejects.toThrow('--yes');
	expect(test.connect).not.toHaveBeenCalled();
	await cli.execute([...args, '--yes'], context);
	expect(test.conn[name as 'publish' | 'request'].mock.calls[0]?.slice(0, 2)).toEqual([input.subject, new TextEncoder().encode('@literal')]);
	await test.runtime.close();
});
