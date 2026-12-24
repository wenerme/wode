import { Worker } from 'node:worker_threads';
import { type NatsConnection, type NatsConnectionOptions, type NatsHostPorts, NatsMaxMessageBytes, NatsReplyTooLargeError } from '@wener/common/service/nats';

// The Node bundle emits its worker next to the native CLI chunks. The source
// and Bun executable use the TS entrypoint (embedded by compile.ts for AOT).
declare const __WOCTL_BUILT_NATS_WORKER__: boolean;

export type NatsWorkerCommand =
	| { type: 'flush' }
	| { type: 'publish'; subject: string; data: Uint8Array }
	| { type: 'request'; subject: string; data: Uint8Array; timeout: number };

export type NatsWorkerEvent =
	| { type: 'ready' }
	| { type: 'ok' }
	| { type: 'reply'; data: Uint8Array }
	| { type: 'reply-too-large' }
	| { type: 'failed' };

export type NatsWorkerData = { options: NatsConnectionOptions; maxReplyBytes: number };

export const createNativeNatsConnection: NatsHostPorts['connect'] = (options, signal) => {
	signal.throwIfAborted();
	const worker = new Worker(
		typeof __WOCTL_BUILT_NATS_WORKER__ !== 'undefined'
			? new URL('./nats-worker.js', import.meta.url)
			: new URL('./nats-worker.ts', import.meta.url),
		{ workerData: { options, maxReplyBytes: NatsMaxMessageBytes } satisfies NatsWorkerData, execArgv: [], env: {}, stdout: true, stderr: true },
	);
	worker.stdout?.resume();
	worker.stderr?.resume();
	const ready = Promise.withResolvers<NatsConnection>();
	// The handle can be closed before its caller starts awaiting the connection.
	void ready.promise.catch(() => undefined);
	let pending: PromiseWithResolvers<Uint8Array | undefined> | undefined;
	let opened = false;
	let exited = false;
	let closing: Promise<void> | undefined;
	let connectTimer: ReturnType<typeof setTimeout> | undefined;

	function fail() {
		const error = new Error(opened ? 'NATS operation failed' : 'NATS connection failed');
		ready.reject(error);
		pending?.reject(error);
		pending = undefined;
	}
	function cleanup() {
		clearTimeout(connectTimer);
		signal.removeEventListener('abort', abort);
	}
	function close(): Promise<void> {
		if (!closing) {
			cleanup();
			fail();
			// Stock SDK exposes no pre-handshake socket handle. The worker owns
			// the SDK and all of its sockets; await termination/exit, not a race
			// against connect() that leaves a socket alive until the SDK timeout.
			closing = exited ? Promise.resolve() : worker.terminate().then(() => undefined);
		}
		return closing;
	}
	function abort() {
		void close().catch(() => undefined);
	}
	function command(input: NatsWorkerCommand) {
		if (closing || exited || !opened || pending) return Promise.reject(new Error('NATS operation failed'));
		const result = Promise.withResolvers<Uint8Array | undefined>();
		pending = result;
		try {
			worker.postMessage(input);
		} catch {
			abort();
		}
		return result.promise;
	}
	const connection: NatsConnection = {
		async flush() { await command({ type: 'flush' }); },
		async publish(subject, data) { await command({ type: 'publish', subject, data }); },
		async request(subject, data, timeout) {
			const reply = await command({ type: 'request', subject, data, timeout });
			if (!reply) throw new Error('NATS operation failed');
			return reply;
		},
	};
	worker.on('message', (event: NatsWorkerEvent) => {
		if (closing || exited) return;
		if (event.type === 'ready') {
			opened = true;
			clearTimeout(connectTimer);
			ready.resolve(connection);
		} else if (event.type === 'failed') {
			abort();
		} else if (event.type === 'reply-too-large') {
			pending?.reject(new NatsReplyTooLargeError());
			pending = undefined;
			abort();
		} else {
			const result = pending;
			pending = undefined;
			result?.resolve(event.type === 'reply' ? event.data : undefined);
		}
	});
	// Do not surface SDK error messages or worker exception text (may contain
	// credentials, subjects or remote error text). Always consume error events.
	worker.on('error', abort);
	worker.once('exit', () => {
		exited = true;
		cleanup();
		fail();
	});
	signal.addEventListener('abort', abort, { once: true });
	connectTimer = setTimeout(abort, options.connectTimeoutMs);
	if (signal.aborted) abort();
	return { connection: ready.promise, close };
};
