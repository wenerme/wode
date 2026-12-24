import { parentPort, workerData } from 'node:worker_threads';
import { connect, deferred, NatsConnectionImpl } from '@nats-io/transport-node';
import type { NatsWorkerCommand, NatsWorkerData, NatsWorkerEvent } from './nats';

const port = parentPort!;
const { options, maxReplyBytes }: NatsWorkerData = workerData;
const send = (event: NatsWorkerEvent) => port.postMessage(event);

async function checkedFlush(connection: NatsConnectionImpl, publish?: () => void) {
	if (connection.isClosed()) throw new Error('NATS operation failed');
	// NATS 3.5.0 exposes these internals through its transport entrypoint.
	// status() is an async iterator: -ERR and PONG in one parser turn can
	// otherwise resolve flush before the status consumer detects rejection.
	// Use this connection's synchronous status dispatch and the exact deferred
	// resolved by the matching PONG. This connection has one in-flight command.
	const protocol = connection.protocol;
	const dispatch = protocol.dispatchStatus;
	const pong = deferred<void>();
	let observing = true;
	const resolve = pong.resolve;
	pong.resolve = (value) => {
		observing = false;
		resolve(value);
	};
	function reject() {
		if (!observing) return;
		observing = false;
		pong.reject(new Error('NATS operation failed'));
	}
	protocol.dispatchStatus = (status) => {
		if (status.type === 'error' || status.type === 'disconnect') reject();
		dispatch.call(protocol, status);
	};
	// With reconnect disabled, SDK close does not necessarily reject pongs.
	// Never wait for the business deadline when the transport is already gone.
	void connection.closed().then(reject, reject);
	try {
		publish?.();
		await protocol.flush(pong);
	} finally {
		observing = false;
		protocol.dispatchStatus = dispatch;
	}
}

try {
	const connection = await connect({
		servers: [options.server],
		name: options.clientName,
		timeout: options.connectTimeoutMs,
		reconnect: false,
		ignoreClusterUpdates: true,
		tls: options.tls,
		...(options.token ? { token: options.token } : {}),
		...(options.username ? { user: options.username, pass: options.password } : {}),
	});
	if (!(connection instanceof NatsConnectionImpl)) throw new Error('Unexpected NATS transport');
	send({ type: 'ready' });
	port.on('message', async (command: NatsWorkerCommand) => {
		try {
			if (command.type === 'flush') {
				await checkedFlush(connection);
				send({ type: 'ok' });
			} else if (command.type === 'publish') {
				await checkedFlush(connection, () => connection.publish(command.subject, command.data));
				send({ type: 'ok' });
			} else {
				const reply = await connection.request(command.subject, command.data, { timeout: command.timeout });
				if (reply.data.byteLength > maxReplyBytes) send({ type: 'reply-too-large' });
				else send({ type: 'reply', data: new Uint8Array(reply.data) });
			}
		} catch {
			send({ type: 'failed' });
		}
	});
} catch {
	send({ type: 'failed' });
}
