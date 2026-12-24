import { defineServiceCapability } from '../registry/ServiceCapability';
import { type INatsServiceContract, NatsMaxMessageBytes } from './NatsServiceContract';

export interface INatsService extends AsyncDisposable, INatsServiceContract {
	readonly type: 'nats';
	readonly readOnly: boolean;
	close(): Promise<void>;
}

export const NatsServiceCapability = defineServiceCapability<INatsService>('nats');

export class NatsReplyTooLargeError extends Error {
	constructor() { super(`NATS reply exceeds ${NatsMaxMessageBytes} bytes`); }
}

export interface NatsConnection {
	flush(): Promise<void>;
	/** Publish and await a protocol flush, failing on a server rejection before its PONG. */
	publish(subject: string, data: Uint8Array): Promise<void>;
	request(subject: string, data: Uint8Array, timeoutMs: number): Promise<Uint8Array>;
}

/** Owns the transport from the start of dialing, not just after the handshake. */
export interface NatsConnectionAttempt {
	readonly connection: Promise<NatsConnection>;
	/** Idempotent; cancel pending dialing/handshake and release all transport resources. */
	close(): Promise<void>;
}

export interface NatsConnectionOptions {
	server: string;
	connectTimeoutMs: number;
	clientName?: string;
	token?: string;
	username?: string;
	password?: string;
	tls?: { handshakeFirst?: boolean } | null;
}

export type NatsHostPorts = { connect(options: NatsConnectionOptions, signal: AbortSignal): NatsConnectionAttempt };
