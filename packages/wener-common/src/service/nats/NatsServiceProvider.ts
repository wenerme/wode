import type { ServiceProviderDefinition } from '../registry';
import { NatsServiceOptionsSchema, NatsTimeoutSchema, resolveNatsConfig } from './config';
import { type INatsService, type NatsConnection, type NatsConnectionAttempt, type NatsHostPorts, NatsReplyTooLargeError, NatsServiceCapability } from './INatsService';
import { NatsMaxMessageBytes, NatsMessageInputSchema, NatsPingInputSchema, type NatsServiceCallOptions } from './NatsServiceContract';
import { NatsOperations } from './operations';

export const NatsServiceProvider: ServiceProviderDefinition<INatsService> = {
	name: 'nats',
	title: 'NATS',
	description: 'Check Core NATS connectivity, publish a message or request a single reply.',
	examples: [{ command: 'woctl nats ping', description: 'Measure a protocol round trip.' }],
	provides: [NatsServiceCapability],
	optionsSchema: NatsServiceOptionsSchema,
	operations: NatsOperations,
	create(context) {
		if (typeof context.hostPorts?.connect !== 'function') throw new Error('NATS transport unavailable');
		const connect = context.hostPorts.connect as NatsHostPorts['connect'];
		const { connection, timeoutMs } = resolveNatsConfig(context);
		const readOnly = context.config.readOnly !== false;
		const lifetime = new AbortController();
		const active = new Set<Promise<unknown>>();

		// Isolate each call: cancelling a request must never close another caller's socket.
		async function run<T>(options: NatsServiceCallOptions | undefined, invoke: (conn: NatsConnection, timeout: number) => Promise<T>) {
			if (lifetime.signal.aborted) throw new Error('NATS service is closed');
			options?.signal?.throwIfAborted();
			const timeout = NatsTimeoutSchema.parse(options?.context?.timeoutMs ?? timeoutMs);
			const deadline = AbortSignal.timeout(timeout);
			const signal = AbortSignal.any([deadline, lifetime.signal, ...(options?.signal ? [options.signal] : [])]);
			let attempt: NatsConnectionAttempt | undefined;
			let conn: NatsConnection | undefined;
			let closing: Promise<void> | undefined;
			function closeConnection() {
				const owned = attempt;
				if (!owned) return Promise.resolve();
				return closing ??= Promise.resolve().then(() => owned.close());
			}
			const cancelled = Promise.withResolvers<never>();
			const abort = () => {
				cancelled.reject(signal.reason);
				void closeConnection().catch(() => undefined);
			};
			signal.addEventListener('abort', abort, { once: true });
			const work = Promise.resolve().then(async () => {
				signal.throwIfAborted();
				attempt = connect({ ...connection, connectTimeoutMs: Math.min(connection.connectTimeoutMs, timeout) }, signal);
				conn = await attempt.connection;
				signal.throwIfAborted();
				return invoke(conn, timeout);
			});
			const result = (async () => {
				try {
					const value = await Promise.race([work, cancelled.promise]);
					await Promise.race([closeConnection(), cancelled.promise]);
					signal.throwIfAborted();
					return value;
				} catch (error) {
					// Await real cleanup on failure/cancellation too. A broken injected
					// transport must not hold the service forever; it owns hard teardown.
					let cleanupTimer: ReturnType<typeof setTimeout> | undefined;
					try {
						await Promise.race([
							closeConnection().catch(() => undefined),
							new Promise<void>((resolve) => { cleanupTimer = setTimeout(resolve, 1000); }),
						]);
					} finally {
						clearTimeout(cleanupTimer);
					}
					if (deadline.aborted) throw new Error('NATS operation timed out');
					if (lifetime.signal.aborted) throw new Error('NATS service is closed');
					options?.signal?.throwIfAborted();
					if (error instanceof NatsReplyTooLargeError) throw new NatsReplyTooLargeError();
					throw new Error(conn ? 'NATS operation failed' : 'NATS connection failed');
				} finally {
					signal.removeEventListener('abort', abort);
				}
			})();
			active.add(result);
			try { return await result; } finally { active.delete(result); }
		}

		function message(input: unknown) {
			if (readOnly) throw new Error('Selected service is read-only');
			const { subject, data } = NatsMessageInputSchema.parse(input);
			return { subject, data: new TextEncoder().encode(data) };
		}
		async function close() {
			lifetime.abort();
			await Promise.allSettled(active);
		}
		const nats: INatsService = {
			type: 'nats', readOnly, close, [Symbol.asyncDispose]: close,
			async ping(input, options) {
				NatsPingInputSchema.parse(input);
				return run(options, async (conn) => {
					const start = performance.now();
					await conn.flush();
					return { ok: true as const, rttMs: performance.now() - start };
				});
			},
			async publish(input, options) {
				const { subject, data } = message(input);
				return run(options, async (conn) => {
					await conn.publish(subject, data);
					return { subject, bytes: data.byteLength };
				});
			},
			async request(input, options) {
				const { subject, data } = message(input);
				const reply = await run(options, (conn, timeout) => conn.request(subject, data, timeout));
				if (reply.byteLength > NatsMaxMessageBytes) throw new NatsReplyTooLargeError();
				return { subject, bytes: data.byteLength, reply: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(reply) };
			},
		};
		return { nats };
	},
};
