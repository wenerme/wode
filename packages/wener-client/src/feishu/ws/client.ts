import type { FetchLike } from '@wener/utils';
import { type FeishuDomain, getFeishuEndpoints } from '../server/endpoints';
import { isRecord } from '../server/types';
import {
	decodeFeishuWsFrame,
	encodeFeishuWsFrame,
	FEISHU_WS_MAX_FRAME_BYTES,
	type FeishuWsFrame,
	type FeishuWsHeader,
} from './proto';

/** Control vs Data frame methods in Feishu `pbbp2.Frame`. */
export const FeishuWsFrameType = {
	Control: 0,
	Data: 1,
} as const;

export const FeishuWsMessageType = {
	Event: 'event',
	Card: 'card',
	Ping: 'ping',
	Pong: 'pong',
} as const;

export const FeishuWsHeaderKey = {
	Type: 'type',
	MessageId: 'message_id',
	Sum: 'sum',
	Seq: 'seq',
	TraceId: 'trace_id',
	BizRt: 'biz_rt',
	HandshakeStatus: 'handshake-status',
	HandshakeMsg: 'handshake-msg',
	HandshakeAuthErrCode: 'handshake-autherrcode',
} as const;

export const FeishuWsErrorCode = {
	Ok: 0,
	SystemBusy: 1,
	Forbidden: 403,
	AuthFailed: 514,
	InternalError: 1000040343,
	ExceedConnLimit: 1000040350,
} as const;

export const FEISHU_WS_MAX_ENDPOINT_RESPONSE_BYTES = 64 * 1024;
export const FEISHU_WS_MAX_FRAGMENTS = 64;
export const FEISHU_WS_MAX_FRAGMENT_MESSAGE_BYTES = 4 * 1024 * 1024;
export const FEISHU_WS_MAX_PENDING_FRAGMENTS = 256;
export const FEISHU_WS_MAX_TOTAL_FRAGMENT_BYTES = 16 * 1024 * 1024;
export const FEISHU_WS_DEFAULT_FRAGMENT_TTL_MS = 10_000;
export const FEISHU_WS_DEFAULT_PING_INTERVAL_MS = 120_000;
export const FEISHU_WS_MIN_PING_INTERVAL_MS = 5_000;
export const FEISHU_WS_MAX_PING_INTERVAL_MS = 3_600_000;
export const FEISHU_WS_DEFAULT_HANDSHAKE_TIMEOUT_MS = 15_000;
export const FEISHU_WS_DEFAULT_MAX_QUEUE_SIZE = 1024;

const FEISHU_EVENT_TYPE_PATTERN = /^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*){1,12}$/u;
const FEISHU_EVENT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/u;
const HOSTNAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/u;
const INT32_PATTERN = /^-?\d{1,10}$/u;
const NON_NEG_INT_PATTERN = /^\d{1,10}$/u;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export interface FeishuWsClientConfig {
	pingIntervalMs: number;
	reconnectCount: number;
	reconnectIntervalMs: number;
	reconnectNonceMs: number;
}

export interface FeishuWsEndpoint {
	url: string;
	serviceId: number;
	deviceId?: string;
	clientConfig: FeishuWsClientConfig;
}

/** Business event emitted by the Feishu WebSocket adapter; never carries transport headers, auth frames or URLs. */
export interface FeishuWsPublicEvent {
	type: string;
	id?: string;
	data: Record<string, unknown>;
}

/** Transport-agnostic binary WebSocket abstraction (browser-safe). */
export interface FeishuWsSocket {
	readonly readyState: number;
	send(data: Uint8Array): void;
	close(): Promise<void>;
	onOpen(listener: () => void): () => void;
	onMessage(listener: (data: Uint8Array) => void): () => void;
	onError(listener: (info?: { status?: number }) => void): () => void;
	onClose(listener: (info?: { code?: number }) => void): () => void;
}

export type FeishuWsSocketFactory = (url: string, options: { maxPayloadBytes: number }) => FeishuWsSocket;

export class FeishuWsError extends Error {
	override name = 'FeishuWsError';
	readonly status?: number;
	readonly code?: number;
	readonly retryable: boolean;

	constructor(message: string, detail: { status?: number; code?: number; retryable?: boolean } = {}) {
		super(message);
		this.status = detail.status;
		this.code = detail.code;
		this.retryable = detail.retryable ?? false;
	}
}

export interface DiscoverFeishuWsEndpointOptions {
	domain?: FeishuDomain;
	appId: string;
	appSecret: string;
	fetch?: FetchLike;
	signal?: AbortSignal;
	timeoutMs?: number;
}

export interface OpenFeishuWsEventSourceOptions {
	domain?: FeishuDomain;
	appId: string;
	appSecret: string;
	fetch?: FetchLike;
	createWebSocket: FeishuWsSocketFactory;
	signal?: AbortSignal;
	endpointTimeoutMs?: number;
	handshakeTimeoutMs?: number;
	/** Override ping interval in ms (primarily for tests); clamped to at least 10ms when set. */
	pingIntervalMsOverride?: number;
	/** Optional liveness watchdog window in ms after sending ping; 0/undefined disables it. */
	pingTimeoutMs?: number;
	fragmentTtlMs?: number;
	maxQueueSize?: number;
	now?: () => number;
}

export interface FeishuWsEventSource {
	readonly clientConfig: Readonly<FeishuWsClientConfig>;
	read(signal: AbortSignal): Promise<FeishuWsPublicEvent | undefined>;
	/** Idempotent; clears timers, fragment cache, pending reads and closes the underlying socket. */
	close(): Promise<void>;
	[Symbol.asyncIterator](): AsyncIterableIterator<FeishuWsPublicEvent>;
}

function unrefTimer(timer: ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>): void {
	if (typeof (timer as { unref?: unknown }).unref === 'function') {
		(timer as { unref: () => void }).unref();
	}
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function safeInteger(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isSafeInteger(value) ? value : undefined;
}

function parseClientConfig(raw: unknown, current?: FeishuWsClientConfig): FeishuWsClientConfig {
	const base: FeishuWsClientConfig = current ?? {
		pingIntervalMs: FEISHU_WS_DEFAULT_PING_INTERVAL_MS,
		reconnectCount: -1,
		reconnectIntervalMs: 120_000,
		reconnectNonceMs: 30_000,
	};
	if (!isRecord(raw)) return { ...base };

	const pingSec =
		typeof raw.PingInterval === 'number' && Number.isFinite(raw.PingInterval) ? raw.PingInterval : undefined;
	const reconnectCount = safeInteger(raw.ReconnectCount);
	const reconnectSec =
		typeof raw.ReconnectInterval === 'number' && Number.isFinite(raw.ReconnectInterval)
			? raw.ReconnectInterval
			: undefined;
	const nonceSec =
		typeof raw.ReconnectNonce === 'number' && Number.isFinite(raw.ReconnectNonce) ? raw.ReconnectNonce : undefined;

	return {
		pingIntervalMs:
			pingSec !== undefined && pingSec > 0
				? clamp(Math.round(pingSec * 1000), FEISHU_WS_MIN_PING_INTERVAL_MS, FEISHU_WS_MAX_PING_INTERVAL_MS)
				: base.pingIntervalMs,
		reconnectCount: reconnectCount !== undefined ? clamp(reconnectCount, -1, 10_000) : base.reconnectCount,
		reconnectIntervalMs:
			reconnectSec !== undefined && reconnectSec > 0
				? clamp(Math.round(reconnectSec * 1000), 1_000, FEISHU_WS_MAX_PING_INTERVAL_MS)
				: base.reconnectIntervalMs,
		reconnectNonceMs:
			nonceSec !== undefined && nonceSec >= 0
				? clamp(Math.round(nonceSec * 1000), 0, FEISHU_WS_MAX_PING_INTERVAL_MS)
				: base.reconnectNonceMs,
	};
}

function isBrandWsHost(hostname: string, domain: FeishuDomain): boolean {
	if (!HOSTNAME_PATTERN.test(hostname)) return false;
	const suffix = domain === 'feishu' ? 'feishu.cn' : 'larksuite.com';
	return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

/**
 * Strictly validate a Feishu/Lark WebSocket endpoint URL returned by `/callback/ws/endpoint`.
 * Rejects non-wss schemes, credentials, non-default ports, and hosts outside the selected brand
 * to prevent SSRF or credential/ticket exfiltration. Error messages never echo the URL.
 */
export function validateFeishuWsUrl(
	rawUrl: unknown,
	domain: FeishuDomain,
): { url: string; serviceId: number; deviceId?: string } {
	if (typeof rawUrl !== 'string' || !rawUrl || rawUrl.length > 4096) {
		throw new FeishuWsError('Feishu WebSocket endpoint URL rejected', { retryable: false });
	}
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw new FeishuWsError('Feishu WebSocket endpoint URL rejected', { retryable: false });
	}
	if (
		parsed.protocol !== 'wss:' ||
		parsed.username !== '' ||
		parsed.password !== '' ||
		(parsed.port !== '' && parsed.port !== '443') ||
		!isBrandWsHost(parsed.hostname.toLowerCase(), domain)
	) {
		throw new FeishuWsError('Feishu WebSocket endpoint URL rejected', { retryable: false });
	}
	const rawServiceId = parsed.searchParams.get('service_id');
	if (!rawServiceId || !INT32_PATTERN.test(rawServiceId)) {
		throw new FeishuWsError('Feishu WebSocket endpoint is missing a valid service_id', { retryable: false });
	}
	const serviceId = Number(rawServiceId);
	if (!Number.isInteger(serviceId) || serviceId < -2_147_483_648 || serviceId > 2_147_483_647) {
		throw new FeishuWsError('Feishu WebSocket endpoint is missing a valid service_id', { retryable: false });
	}
	const deviceId = parsed.searchParams.get('device_id') ?? undefined;
	return { url: parsed.toString(), serviceId, ...(deviceId ? { deviceId } : {}) };
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
	if (!response.body || typeof response.body.getReader !== 'function') {
		const text = await response.text();
		if (textEncoder.encode(text).byteLength > maxBytes) {
			throw new FeishuWsError('Feishu WebSocket endpoint response exceeds size limit', { retryable: false });
		}
		return text;
	}
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				throw new FeishuWsError('Feishu WebSocket endpoint response exceeds size limit', { retryable: false });
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}
	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}
	try {
		return textDecoder.decode(merged);
	} catch {
		throw new FeishuWsError('Feishu WebSocket endpoint response is not valid UTF-8', { retryable: false });
	}
}

function formatEndpointFailure(detail: { status?: number; code?: number }): string {
	const parts = [
		detail.status !== undefined ? `HTTP ${detail.status}` : undefined,
		detail.code !== undefined ? `code=${detail.code}` : undefined,
	].filter(Boolean);
	return `Feishu WebSocket endpoint discovery failed${parts.length ? ` (${parts.join(', ')})` : ''}`;
}

/** Call `POST /callback/ws/endpoint` and validate the returned `wss:` URL and `ClientConfig`. */
export async function discoverFeishuWsEndpoint(options: DiscoverFeishuWsEndpointOptions): Promise<FeishuWsEndpoint> {
	const domain = options.domain ?? 'feishu';
	const endpoints = getFeishuEndpoints(domain);
	const appId = options.appId.trim();
	const appSecret = options.appSecret.trim();
	if (!appId || !appSecret) {
		throw new FeishuWsError('Feishu WebSocket requires appId and appSecret', { retryable: false });
	}
	options.signal?.throwIfAborted();

	const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
	const timeoutMs = options.timeoutMs ?? FEISHU_WS_DEFAULT_HANDSHAKE_TIMEOUT_MS;
	const timeoutSignal = AbortSignal.timeout(timeoutMs);
	const requestSignal = options.signal ? AbortSignal.any([options.signal, timeoutSignal]) : timeoutSignal;

	let response: Response;
	try {
		response = await fetcher(`${endpoints.openOrigin}/callback/ws/endpoint`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json; charset=utf-8',
				locale: 'en',
			},
			body: JSON.stringify({ AppID: appId, AppSecret: appSecret }),
			redirect: 'error',
			signal: requestSignal,
		});
	} catch {
		if (options.signal?.aborted) throw options.signal.reason;
		throw new FeishuWsError('Feishu WebSocket endpoint discovery request failed', { retryable: true });
	}

	let rawText: string;
	try {
		rawText = await readBoundedText(response, FEISHU_WS_MAX_ENDPOINT_RESPONSE_BYTES);
	} catch (error) {
		if (options.signal?.aborted) throw options.signal.reason;
		if (error instanceof FeishuWsError) throw error;
		throw new FeishuWsError('Feishu WebSocket endpoint discovery response could not be read', { retryable: true });
	}

	let parsed: unknown;
	try {
		parsed = JSON.parse(rawText);
	} catch {
		const status = response.status;
		throw new FeishuWsError(formatEndpointFailure({ status }), {
			status,
			retryable: status >= 500,
		});
	}

	const record = isRecord(parsed) ? parsed : {};
	const code = safeInteger(record.code);
	if (!response.ok) {
		throw new FeishuWsError(formatEndpointFailure({ status: response.status, code }), {
			status: response.status,
			code,
			retryable: response.status >= 500 || code === FeishuWsErrorCode.InternalError,
		});
	}
	if (code !== FeishuWsErrorCode.Ok) {
		throw new FeishuWsError(formatEndpointFailure({ code }), {
			status: response.status,
			code,
			retryable: code === FeishuWsErrorCode.InternalError,
		});
	}

	const data = isRecord(record.data) ? record.data : undefined;
	if (!data) {
		throw new FeishuWsError('Feishu WebSocket endpoint response is missing data', { retryable: false });
	}

	const validated = validateFeishuWsUrl(data.URL, domain);
	const clientConfig = parseClientConfig(data.ClientConfig);

	return {
		...validated,
		clientConfig,
	};
}

interface PendingFragment {
	readonly sum: number;
	readonly parts: Array<Uint8Array | undefined>;
	received: number;
	totalBytes: number;
	readonly createdAt: number;
}

export interface FeishuWsFragmentLimits {
	maxFragments?: number;
	maxMessageBytes?: number;
	maxPendingMessages?: number;
	maxTotalBytes?: number;
	ttlMs?: number;
	now?: () => number;
}

/** Bounded, expiring reassembler for multi-frame Feishu WebSocket payloads. */
export class FeishuWsFragmentAssembler {
	private readonly entries = new Map<string, PendingFragment>();
	private totalBytes = 0;
	private readonly maxFragments: number;
	private readonly maxMessageBytes: number;
	private readonly maxPendingMessages: number;
	private readonly maxTotalBytes: number;
	private readonly ttlMs: number;
	private readonly now: () => number;

	constructor(limits: FeishuWsFragmentLimits = {}) {
		this.maxFragments = limits.maxFragments ?? FEISHU_WS_MAX_FRAGMENTS;
		this.maxMessageBytes = limits.maxMessageBytes ?? FEISHU_WS_MAX_FRAGMENT_MESSAGE_BYTES;
		this.maxPendingMessages = limits.maxPendingMessages ?? FEISHU_WS_MAX_PENDING_FRAGMENTS;
		this.maxTotalBytes = limits.maxTotalBytes ?? FEISHU_WS_MAX_TOTAL_FRAGMENT_BYTES;
		this.ttlMs = limits.ttlMs ?? FEISHU_WS_DEFAULT_FRAGMENT_TTL_MS;
		this.now = limits.now ?? Date.now;
	}

	get pendingCount(): number {
		return this.entries.size;
	}

	get bufferedBytes(): number {
		return this.totalBytes;
	}

	prune(): void {
		const cutoff = this.now() - this.ttlMs;
		for (const [key, entry] of this.entries) {
			if (entry.createdAt <= cutoff) {
				this.totalBytes -= entry.totalBytes;
				this.entries.delete(key);
			}
		}
	}

	merge(input: { messageId: string; sum: number; seq: number; payload: Uint8Array }): Uint8Array | undefined {
		const { messageId, sum, seq, payload } = input;
		if (!messageId || messageId.length > 256) {
			throw new FeishuWsError('Invalid event fragment message_id', { retryable: false });
		}
		if (
			!Number.isInteger(sum) ||
			sum < 1 ||
			sum > this.maxFragments ||
			!Number.isInteger(seq) ||
			seq < 0 ||
			seq >= sum
		) {
			throw new FeishuWsError('Invalid event fragment bounds', { retryable: false });
		}
		if (payload.byteLength > this.maxMessageBytes) {
			throw new FeishuWsError('Event fragment exceeds message size limit', { retryable: false });
		}
		if (sum === 1 && seq === 0) {
			return payload;
		}

		this.prune();

		let entry = this.entries.get(messageId);
		if (!entry) {
			if (this.entries.size >= this.maxPendingMessages) {
				throw new FeishuWsError('Event fragment cache capacity exceeded', { retryable: false });
			}
			entry = {
				sum,
				parts: new Array<Uint8Array | undefined>(sum),
				received: 0,
				totalBytes: 0,
				createdAt: this.now(),
			};
			this.entries.set(messageId, entry);
		} else if (entry.sum !== sum) {
			this.totalBytes -= entry.totalBytes;
			this.entries.delete(messageId);
			throw new FeishuWsError('Conflicting event fragment sum', { retryable: false });
		}

		const previous = entry.parts[seq];
		const delta = payload.byteLength - (previous?.byteLength ?? 0);
		if (entry.totalBytes + delta > this.maxMessageBytes || this.totalBytes + delta > this.maxTotalBytes) {
			this.totalBytes -= entry.totalBytes;
			this.entries.delete(messageId);
			throw new FeishuWsError('Reassembled event exceeds size limit', { retryable: false });
		}

		if (previous === undefined) {
			entry.received++;
		}
		entry.parts[seq] = payload.slice();
		entry.totalBytes += delta;
		this.totalBytes += delta;

		if (entry.received < entry.sum) {
			return undefined;
		}

		const merged = new Uint8Array(entry.totalBytes);
		let offset = 0;
		for (const part of entry.parts) {
			if (!part) {
				this.totalBytes -= entry.totalBytes;
				this.entries.delete(messageId);
				throw new FeishuWsError('Incomplete event fragment buffer', { retryable: false });
			}
			merged.set(part, offset);
			offset += part.byteLength;
		}
		this.totalBytes -= entry.totalBytes;
		this.entries.delete(messageId);
		return merged;
	}

	clear(): void {
		this.entries.clear();
		this.totalBytes = 0;
	}
}

/**
 * Extract a clean business-only `FeishuWsPublicEvent` from a JSON event payload.
 * Drops frame headers, schema headers (including verification `token`), URLs and auth data.
 */
export function parseFeishuWsEventPayload(payload: Uint8Array): FeishuWsPublicEvent | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(textDecoder.decode(payload));
	} catch {
		return undefined;
	}
	if (!isRecord(parsed)) return undefined;

	// Schema 2.0: { schema: "2.0", header: { event_type, event_id, token, ... }, event: { ... } }
	if (isRecord(parsed.header) && typeof parsed.header.event_type === 'string') {
		const type = parsed.header.event_type;
		if (type.length > 128 || !FEISHU_EVENT_TYPE_PATTERN.test(type)) return undefined;
		if (!isRecord(parsed.event)) return undefined;
		const rawId = parsed.header.event_id;
		const id = typeof rawId === 'string' && FEISHU_EVENT_ID_PATTERN.test(rawId) ? rawId : undefined;
		return {
			type,
			...(id ? { id } : {}),
			data: parsed.event,
		};
	}

	// Schema 1.0: { uuid, token, type: "event_callback", event: { type, ... } }
	if (isRecord(parsed.event) && typeof parsed.event.type === 'string') {
		const type = parsed.event.type;
		if (type.length > 128 || !FEISHU_EVENT_TYPE_PATTERN.test(type)) return undefined;
		const rawId = parsed.uuid;
		const id = typeof rawId === 'string' && FEISHU_EVENT_ID_PATTERN.test(rawId) ? rawId : undefined;
		return {
			type,
			...(id ? { id } : {}),
			data: parsed.event,
		};
	}

	return undefined;
}

function findHeader(headers: readonly FeishuWsHeader[], key: string): string | undefined {
	for (const header of headers) {
		if (header.key === key) return header.value;
	}
	return undefined;
}

function buildPingFrame(serviceId: number): Uint8Array {
	return encodeFeishuWsFrame({
		seqId: 0n,
		logId: 0n,
		service: serviceId,
		method: FeishuWsFrameType.Control,
		headers: [{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Ping }],
	});
}

function buildAckFrame(frame: FeishuWsFrame, code: number, bizRtMs: number): Uint8Array {
	const ackHeaders: FeishuWsHeader[] = [
		...frame.headers,
		{ key: FeishuWsHeaderKey.BizRt, value: String(Math.max(0, Math.round(bizRtMs))) },
	];
	return encodeFeishuWsFrame({
		seqId: frame.seqId,
		logId: frame.logId,
		service: frame.service,
		method: frame.method,
		headers: ackHeaders,
		payloadEncoding: frame.payloadEncoding,
		payloadType: frame.payloadType,
		logIdNew: frame.logIdNew,
		payload: textEncoder.encode(JSON.stringify({ code })),
	});
}

function parseFragmentHeaderInt(raw: string | undefined): number | undefined {
	if (raw === undefined || !NON_NEG_INT_PATTERN.test(raw)) return undefined;
	const value = Number(raw);
	return Number.isSafeInteger(value) ? value : undefined;
}

function waitForSocketOpen(
	socket: FeishuWsSocket,
	handshakeTimeoutMs: number,
	signal: AbortSignal | undefined,
): Promise<void> {
	signal?.throwIfAborted();
	if (socket.readyState === 1) return Promise.resolve();
	return new Promise<void>((resolve, reject) => {
		let settled = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const cleanup = () => {
			if (timer) {
				clearTimeout(timer);
				timer = undefined;
			}
			offOpen();
			offError();
			offClose();
			signal?.removeEventListener('abort', onAbort);
		};
		const fail = (error: unknown) => {
			if (settled) return;
			settled = true;
			cleanup();
			void socket.close().catch(() => undefined);
			reject(error);
		};
		const onAbort = () => {
			fail(signal?.reason ?? new Error('Aborted'));
		};
		const offOpen = socket.onOpen(() => {
			if (settled) return;
			settled = true;
			cleanup();
			resolve();
		});
		const offError = socket.onError((info) => {
			fail(new FeishuWsError('Feishu WebSocket connection failed', { status: info?.status, retryable: true }));
		});
		const offClose = socket.onClose(() => {
			fail(new FeishuWsError('Feishu WebSocket closed during handshake', { retryable: true }));
		});

		if (handshakeTimeoutMs > 0) {
			timer = setTimeout(() => {
				fail(new FeishuWsError('Feishu WebSocket handshake timed out', { retryable: true }));
			}, handshakeTimeoutMs);
			unrefTimer(timer);
		}
		if (signal) {
			if (signal.aborted) {
				onAbort();
				return;
			}
			signal.addEventListener('abort', onAbort, { once: true });
		}
	});
}

/**
 * Establish a Feishu/Lark WebSocket event stream: discovers and validates the endpoint,
 * connects, maintains ping/pong heartbeats, reassembles fragmented events, sends ACK frames,
 * and exposes clean `FeishuWsPublicEvent` items via `read(signal)` or async iteration.
 */
export async function openFeishuWsEventSource(options: OpenFeishuWsEventSourceOptions): Promise<FeishuWsEventSource> {
	options.signal?.throwIfAborted();
	const endpoint = await discoverFeishuWsEndpoint({
		domain: options.domain,
		appId: options.appId,
		appSecret: options.appSecret,
		fetch: options.fetch,
		signal: options.signal,
		timeoutMs: options.endpointTimeoutMs,
	});
	options.signal?.throwIfAborted();

	const handshakeTimeoutMs = options.handshakeTimeoutMs ?? FEISHU_WS_DEFAULT_HANDSHAKE_TIMEOUT_MS;
	let socket: FeishuWsSocket;
	try {
		socket = options.createWebSocket(endpoint.url, { maxPayloadBytes: FEISHU_WS_MAX_FRAME_BYTES });
	} catch {
		throw new FeishuWsError('Feishu WebSocket connection failed', { retryable: true });
	}

	const now = options.now ?? Date.now;
	const fragmentTtlMs = options.fragmentTtlMs ?? FEISHU_WS_DEFAULT_FRAGMENT_TTL_MS;
	const maxQueueSize = options.maxQueueSize ?? FEISHU_WS_DEFAULT_MAX_QUEUE_SIZE;
	const pingIntervalOverride =
		options.pingIntervalMsOverride !== undefined ? Math.max(10, Math.round(options.pingIntervalMsOverride)) : undefined;
	const pingTimeoutMs = options.pingTimeoutMs && options.pingTimeoutMs > 0 ? options.pingTimeoutMs : 0;

	let clientConfig: FeishuWsClientConfig = { ...endpoint.clientConfig };
	const assembler = new FeishuWsFragmentAssembler({ ttlMs: fragmentTtlMs, now });
	const queue: FeishuWsPublicEvent[] = [];

	interface PendingRead {
		resolve: (value: FeishuWsPublicEvent | undefined) => void;
		reject: (reason: unknown) => void;
		cleanup: () => void;
	}
	let waiter: PendingRead | undefined;
	let closed = false;
	let remoteEnded = false;
	let terminalError: Error | undefined;
	let closePromise: Promise<void> | undefined;
	let pingTimer: ReturnType<typeof setTimeout> | undefined;
	let livenessTimer: ReturnType<typeof setTimeout> | undefined;
	let sweepTimer: ReturnType<typeof setInterval> | undefined;

	const clearTimers = () => {
		if (pingTimer) {
			clearTimeout(pingTimer);
			pingTimer = undefined;
		}
		if (livenessTimer) {
			clearTimeout(livenessTimer);
			livenessTimer = undefined;
		}
		if (sweepTimer) {
			clearInterval(sweepTimer);
			sweepTimer = undefined;
		}
	};

	const clearLiveness = () => {
		if (livenessTimer) {
			clearTimeout(livenessTimer);
			livenessTimer = undefined;
		}
	};

	const settleWaiterValue = (value: FeishuWsPublicEvent | undefined) => {
		if (!waiter) return;
		const current = waiter;
		waiter = undefined;
		current.cleanup();
		current.resolve(value);
	};

	const settleWaiterError = (error: Error) => {
		if (!waiter) return;
		const current = waiter;
		waiter = undefined;
		current.cleanup();
		current.reject(error);
	};

	const enqueueEvent = (event: FeishuWsPublicEvent): boolean => {
		if (closed || remoteEnded) return false;
		if (waiter) {
			settleWaiterValue(event);
			return true;
		}
		if (queue.length >= maxQueueSize) {
			return false;
		}
		queue.push(event);
		return true;
	};

	const failTransport = (error: Error) => {
		if (closed || remoteEnded) return;
		remoteEnded = true;
		terminalError ??= error;
		clearTimers();
		assembler.clear();
		void socket.close().catch(() => undefined);
		if (queue.length === 0) {
			settleWaiterError(terminalError);
		}
	};

	const endTransport = () => {
		if (closed || remoteEnded) return;
		remoteEnded = true;
		clearTimers();
		assembler.clear();
		if (queue.length === 0) {
			if (terminalError) settleWaiterError(terminalError);
			else settleWaiterValue(undefined);
		}
	};

	const sendFrame = (bytes: Uint8Array) => {
		if (closed || remoteEnded || socket.readyState !== 1) return;
		try {
			socket.send(bytes);
		} catch {
			failTransport(new FeishuWsError('Feishu WebSocket send failed', { retryable: true }));
		}
	};

	const schedulePing = () => {
		if (closed || remoteEnded) return;
		const delay = pingIntervalOverride ?? clientConfig.pingIntervalMs;
		pingTimer = setTimeout(() => {
			pingTimer = undefined;
			sendPing();
		}, delay);
		unrefTimer(pingTimer);
	};

	const sendPing = () => {
		if (closed || remoteEnded) return;
		if (socket.readyState === 1) {
			sendFrame(buildPingFrame(endpoint.serviceId));
			if (pingTimeoutMs > 0) {
				clearLiveness();
				livenessTimer = setTimeout(() => {
					livenessTimer = undefined;
					failTransport(new FeishuWsError('Feishu WebSocket ping timed out', { retryable: true }));
				}, pingTimeoutMs);
				unrefTimer(livenessTimer);
			}
		}
		schedulePing();
	};

	const handleControlFrame = (frame: FeishuWsFrame) => {
		const messageType = findHeader(frame.headers, FeishuWsHeaderKey.Type);
		if (messageType !== FeishuWsMessageType.Pong || !frame.payload || frame.payload.byteLength === 0) return;
		try {
			const parsed = JSON.parse(textDecoder.decode(frame.payload));
			clientConfig = parseClientConfig(parsed, clientConfig);
		} catch {
			// Ignore malformed pong payloads without crashing or leaking data.
		}
	};

	const handleDataFrame = (frame: FeishuWsFrame) => {
		const messageType = findHeader(frame.headers, FeishuWsHeaderKey.Type);
		if (messageType !== FeishuWsMessageType.Event) return;
		const payload = frame.payload;
		if (!payload || payload.byteLength === 0) return;

		const rawSum = findHeader(frame.headers, FeishuWsHeaderKey.Sum);
		const rawSeq = findHeader(frame.headers, FeishuWsHeaderKey.Seq);
		const rawMessageId = findHeader(frame.headers, FeishuWsHeaderKey.MessageId);

		let sum: number;
		let seq: number;
		let messageId: string;

		if (rawSum === undefined && rawSeq === undefined) {
			sum = 1;
			seq = 0;
			messageId = rawMessageId || String(frame.seqId);
		} else {
			const parsedSum = parseFragmentHeaderInt(rawSum);
			const parsedSeq = parseFragmentHeaderInt(rawSeq);
			if (parsedSum === undefined || parsedSeq === undefined || !rawMessageId) return;
			sum = parsedSum;
			seq = parsedSeq;
			messageId = rawMessageId;
		}

		const startedAt = now();
		let merged: Uint8Array | undefined;
		try {
			merged = assembler.merge({ messageId, sum, seq, payload });
		} catch {
			// Drop malformed/oversized/out-of-bounds fragments safely.
			return;
		}
		if (!merged) return;

		const event = parseFeishuWsEventPayload(merged);
		if (!event) return;

		// Enqueue before sending 200 ACK; on queue overflow, return 500 ACK so Feishu redelivers and disconnect.
		if (!enqueueEvent(event)) {
			sendFrame(buildAckFrame(frame, 500, now() - startedAt));
			failTransport(new FeishuWsError('Feishu WebSocket event queue overflow', { retryable: true }));
			return;
		}
		sendFrame(buildAckFrame(frame, 200, now() - startedAt));
	};

	// Attach message handler before handshake completes so frames arriving in the same tick as `open` are never missed.
	const offMessage = socket.onMessage((data) => {
		if (closed || remoteEnded) return;
		clearLiveness();
		let frame: FeishuWsFrame;
		try {
			frame = decodeFeishuWsFrame(data);
		} catch {
			// Drop malformed protobuf frames without crashing the connection or leaking raw data.
			return;
		}
		if (frame.method === FeishuWsFrameType.Control) {
			handleControlFrame(frame);
		} else if (frame.method === FeishuWsFrameType.Data) {
			handleDataFrame(frame);
		}
	});

	try {
		await waitForSocketOpen(socket, handshakeTimeoutMs, options.signal);
	} catch (error) {
		offMessage();
		assembler.clear();
		queue.length = 0;
		throw error;
	}

	const offError = socket.onError((info) => {
		failTransport(new FeishuWsError('Feishu WebSocket transport failed', { status: info?.status, retryable: true }));
	});

	const offClose = socket.onClose(() => {
		endTransport();
	});

	// Sweep expired incomplete fragments periodically so partial traffic cannot leak memory.
	sweepTimer = setInterval(() => assembler.prune(), Math.max(1_000, fragmentTtlMs));
	unrefTimer(sweepTimer);

	// Send initial ping immediately after open (matching official Feishu WS SDK behavior).
	sendPing();

	const close = (): Promise<void> => {
		if (closePromise) return closePromise;
		closed = true;
		clearTimers();
		offMessage();
		offError();
		offClose();
		assembler.clear();
		queue.length = 0;
		settleWaiterValue(undefined);
		closePromise = socket.close().catch(() => undefined);
		return closePromise;
	};

	const read = (signal: AbortSignal): Promise<FeishuWsPublicEvent | undefined> => {
		if (signal.aborted) return Promise.reject(signal.reason);
		if (queue.length > 0) {
			return Promise.resolve(queue.shift()!);
		}
		if (closed) {
			return Promise.resolve(undefined);
		}
		if (remoteEnded) {
			return terminalError ? Promise.reject(terminalError) : Promise.resolve(undefined);
		}
		if (waiter) {
			return Promise.reject(
				new FeishuWsError('Concurrent read on Feishu WebSocket event source is not supported', { retryable: false }),
			);
		}
		return new Promise<FeishuWsPublicEvent | undefined>((resolve, reject) => {
			const onAbort = () => {
				if (waiter) {
					waiter = undefined;
				}
				reject(signal.reason);
			};
			signal.addEventListener('abort', onAbort, { once: true });
			waiter = {
				resolve,
				reject,
				cleanup: () => signal.removeEventListener('abort', onAbort),
			};
		});
	};

	const source: FeishuWsEventSource = {
		get clientConfig() {
			return clientConfig;
		},
		read,
		close,
		async *[Symbol.asyncIterator]() {
			const controller = new AbortController();
			try {
				for (;;) {
					const event = await read(controller.signal);
					if (!event) break;
					yield event;
				}
			} finally {
				await close();
			}
		},
	};

	return source;
}
