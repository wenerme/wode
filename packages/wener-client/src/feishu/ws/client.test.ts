import type { AddressInfo } from 'node:net';
import type { FetchLike } from '@wener/utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type RawData, WebSocketServer } from 'ws';
import {
	discoverFeishuWsEndpoint,
	FeishuWsError,
	FeishuWsErrorCode,
	FeishuWsFragmentAssembler,
	FeishuWsFrameType,
	FeishuWsHeaderKey,
	FeishuWsMessageType,
	type FeishuWsSocketFactory,
	parseFeishuWsEventPayload,
	validateFeishuWsUrl,
} from './client';
import { createNodeFeishuWsSocketFactory, openNodeFeishuWsEventSource } from './node';
import { decodeFeishuWsFrame, encodeFeishuWsFrame, type FeishuWsFrame } from './proto';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const servers: WebSocketServer[] = [];

afterEach(async () => {
	await Promise.all(
		servers.splice(0).map(
			(server) =>
				new Promise<void>((resolve) => {
					for (const client of server.clients) client.terminate();
					server.close(() => resolve());
				}),
		),
	);
});

async function startMockWsServer() {
	const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
	servers.push(wss);
	await new Promise<void>((resolve) => wss.once('listening', resolve));
	const { port } = wss.address() as AddressInfo;
	return { wss, localUrl: `ws://127.0.0.1:${port}` };
}

function redirectWsToLocal(localUrl: string, onUrl?: (url: string) => void): FeishuWsSocketFactory {
	const nodeFactory = createNodeFeishuWsSocketFactory();
	return (url, options) => {
		onUrl?.(url);
		return nodeFactory(localUrl, options);
	};
}

function rawToBytes(data: RawData): Uint8Array {
	if (Array.isArray(data)) return Buffer.concat(data);
	if (Buffer.isBuffer(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
	return new Uint8Array(data);
}

describe('validateFeishuWsUrl & discoverFeishuWsEndpoint', () => {
	it('accepts valid brand wss URLs and extracts service_id and device_id', () => {
		const feishu = validateFeishuWsUrl(
			'wss://msg-frontier.feishu.cn/ws/v2?fpid=493&access_key=tok&device_id=dev_1&service_id=42',
			'feishu',
		);
		expect(feishu.serviceId).toBe(42);
		expect(feishu.deviceId).toBe('dev_1');

		const lark = validateFeishuWsUrl('wss://msg-frontier.larksuite.com:443/ws/v2?service_id=99', 'lark');
		expect(lark.serviceId).toBe(99);
	});

	it.each([
		['ws://msg-frontier.feishu.cn/ws/v2?service_id=1', 'feishu'],
		['https://msg-frontier.feishu.cn/ws/v2?service_id=1', 'feishu'],
		['wss://msg-frontier.larksuite.com/ws/v2?service_id=1', 'feishu'],
		['wss://msg-frontier.feishu.cn/ws/v2?service_id=1', 'lark'],
		['wss://msg-frontier.larkoffice.com/ws/v2?service_id=1', 'feishu'],
		['wss://evil-feishu.cn/ws/v2?service_id=1', 'feishu'],
		['wss://feishu.cn.attacker.test/ws/v2?service_id=1', 'feishu'],
		['wss://127.0.0.1/ws/v2?service_id=1', 'feishu'],
		['wss://user:pass@msg-frontier.feishu.cn/ws/v2?service_id=1', 'feishu'],
		['wss://msg-frontier.feishu.cn:8443/ws/v2?service_id=1', 'feishu'],
		['wss://msg-frontier.feishu.cn/ws/v2?device_id=1', 'feishu'],
		['wss://msg-frontier.feishu.cn/ws/v2?service_id=abc', 'feishu'],
	] as const)('rejects unsafe URL %s for %s without echoing URL or ticket', (url, domain) => {
		const withSecret = `${url}&ticket=secret_ticket_xyz`;
		let caught: unknown;
		try {
			validateFeishuWsUrl(withSecret, domain);
		} catch (error) {
			caught = error;
		}
		expect(caught).toBeInstanceOf(FeishuWsError);
		expect((caught as Error).message).not.toMatch(/secret_ticket_xyz|attacker|127\.0\.0\.1|larksuite|feishu\.cn/u);
	});

	it('posts credentials to the brand endpoint, parses ClientConfig, and never leaks secrets or upstream text on error', async () => {
		const secret = 'cli_secret_do_not_leak';
		const calls: Array<{ url: string; method?: string; body?: string; redirect?: RequestRedirect }> = [];
		const okFetch = vi.fn<FetchLike>(async (input, init) => {
			calls.push({
				url: String(input),
				method: init?.method,
				body: String(init?.body ?? ''),
				redirect: init?.redirect,
			});
			return Response.json({
				code: 0,
				msg: 'ok',
				data: {
					URL: 'wss://msg-frontier.larksuite.com/ws/v2?device_id=d1&service_id=7&access_key=secret_key',
					ClientConfig: {
						PingInterval: 90,
						ReconnectCount: 5,
						ReconnectInterval: 60,
						ReconnectNonce: 15,
					},
				},
			});
		});

		const endpoint = await discoverFeishuWsEndpoint({
			domain: 'lark',
			appId: 'cli_a1b2c3d4',
			appSecret: secret,
			fetch: okFetch,
		});
		expect(calls).toEqual([
			{
				url: 'https://open.larksuite.com/callback/ws/endpoint',
				method: 'POST',
				body: JSON.stringify({ AppID: 'cli_a1b2c3d4', AppSecret: secret }),
				redirect: 'error',
			},
		]);
		expect(endpoint.serviceId).toBe(7);
		expect(endpoint.clientConfig).toEqual({
			pingIntervalMs: 90_000,
			reconnectCount: 5,
			reconnectIntervalMs: 60_000,
			reconnectNonceMs: 15_000,
		});

		// Auth error (non-retryable) must not leak secret or upstream msg
		const authFailFetch = vi.fn<FetchLike>(async () =>
			Response.json({ code: FeishuWsErrorCode.AuthFailed, msg: `bad secret ${secret} wss://leak.test` }),
		);
		let authErr: unknown;
		try {
			await discoverFeishuWsEndpoint({ appId: 'cli_a', appSecret: secret, fetch: authFailFetch });
		} catch (error) {
			authErr = error;
		}
		expect(authErr).toBeInstanceOf(FeishuWsError);
		expect((authErr as FeishuWsError).code).toBe(FeishuWsErrorCode.AuthFailed);
		expect((authErr as FeishuWsError).retryable).toBe(false);
		expect((authErr as Error).message).toContain('code=514');
		expect((authErr as Error).message).not.toContain(secret);
		expect((authErr as Error).message).not.toContain('leak.test');

		// Internal error (retryable)
		const retryableFetch = vi.fn<FetchLike>(async () =>
			Response.json({ code: FeishuWsErrorCode.InternalError, msg: 'try again' }),
		);
		await expect(
			discoverFeishuWsEndpoint({ appId: 'cli_a', appSecret: secret, fetch: retryableFetch }),
		).rejects.toMatchObject({ code: FeishuWsErrorCode.InternalError, retryable: true });

		// Oversized endpoint response rejected
		const hugeFetch = vi.fn<FetchLike>(async () => new Response('x'.repeat(70 * 1024)));
		await expect(discoverFeishuWsEndpoint({ appId: 'cli_a', appSecret: secret, fetch: hugeFetch })).rejects.toThrow(
			'size limit',
		);
	});
});

describe('FeishuWsFragmentAssembler & parseFeishuWsEventPayload', () => {
	it('reassembles out-of-order fragments, rejects invalid bounds, enforces size limits and expires stale entries', () => {
		let now = 1_000;
		const assembler = new FeishuWsFragmentAssembler({
			maxFragments: 4,
			maxMessageBytes: 32,
			maxTotalBytes: 40,
			ttlMs: 5_000,
			now: () => now,
		});

		expect(assembler.merge({ messageId: 'single', sum: 1, seq: 0, payload: encoder.encode('hello') })).toEqual(
			encoder.encode('hello'),
		);
		expect(assembler.pendingCount).toBe(0);

		expect(assembler.merge({ messageId: 'm1', sum: 3, seq: 2, payload: encoder.encode('!') })).toBeUndefined();
		expect(assembler.merge({ messageId: 'm1', sum: 3, seq: 0, payload: encoder.encode('hel') })).toBeUndefined();
		const merged = assembler.merge({ messageId: 'm1', sum: 3, seq: 1, payload: encoder.encode('lo') });
		expect(decoder.decode(merged)).toBe('hello!');
		expect(assembler.pendingCount).toBe(0);
		expect(assembler.bufferedBytes).toBe(0);

		// Invalid bounds
		expect(() => assembler.merge({ messageId: 'bad', sum: 0, seq: 0, payload: new Uint8Array(1) })).toThrow();
		expect(() => assembler.merge({ messageId: 'bad', sum: 5, seq: 0, payload: new Uint8Array(1) })).toThrow();
		expect(() => assembler.merge({ messageId: 'bad', sum: 2, seq: 2, payload: new Uint8Array(1) })).toThrow();
		expect(() => assembler.merge({ messageId: 'bad', sum: 2, seq: -1, payload: new Uint8Array(1) })).toThrow();

		// Conflicting sum clears entry
		expect(assembler.merge({ messageId: 'conflict', sum: 2, seq: 0, payload: new Uint8Array(4) })).toBeUndefined();
		expect(() => assembler.merge({ messageId: 'conflict', sum: 3, seq: 1, payload: new Uint8Array(4) })).toThrow();
		expect(assembler.pendingCount).toBe(0);

		// Message size overflow clears entry
		expect(assembler.merge({ messageId: 'big', sum: 2, seq: 0, payload: new Uint8Array(20) })).toBeUndefined();
		expect(() => assembler.merge({ messageId: 'big', sum: 2, seq: 1, payload: new Uint8Array(20) })).toThrow();
		expect(assembler.pendingCount).toBe(0);

		// TTL expiry
		expect(assembler.merge({ messageId: 'stale', sum: 2, seq: 0, payload: new Uint8Array(4) })).toBeUndefined();
		expect(assembler.pendingCount).toBe(1);
		now += 6_000;
		assembler.prune();
		expect(assembler.pendingCount).toBe(0);
		expect(assembler.bufferedBytes).toBe(0);
	});

	it('strips schema headers and verification tokens from business events', () => {
		const v2 = parseFeishuWsEventPayload(
			encoder.encode(
				JSON.stringify({
					schema: '2.0',
					header: {
						event_id: 'evt_123',
						event_type: 'im.message.receive_v1',
						token: 'verify_secret_token',
						app_id: 'cli_123',
					},
					event: { message: { message_id: 'om_1', content: '{"text":"hi"}' } },
				}),
			),
		);
		expect(v2).toEqual({
			type: 'im.message.receive_v1',
			id: 'evt_123',
			data: { message: { message_id: 'om_1', content: '{"text":"hi"}' } },
		});
		expect(JSON.stringify(v2)).not.toContain('verify_secret_token');

		const v1 = parseFeishuWsEventPayload(
			encoder.encode(
				JSON.stringify({
					uuid: 'uuid_456',
					token: 'v1_secret_token',
					type: 'event_callback',
					event: { type: 'approval.instance.status_v4', instance_code: 'inst_1' },
				}),
			),
		);
		expect(v1).toEqual({
			type: 'approval.instance.status_v4',
			id: 'uuid_456',
			data: { type: 'approval.instance.status_v4', instance_code: 'inst_1' },
		});
		expect(JSON.stringify(v1)).not.toContain('v1_secret_token');

		expect(parseFeishuWsEventPayload(encoder.encode('not-json'))).toBeUndefined();
		expect(
			parseFeishuWsEventPayload(encoder.encode(JSON.stringify({ header: { event_type: 'INVALID!' }, event: {} }))),
		).toBeUndefined();
	});
});

describe('openNodeFeishuWsEventSource end-to-end with mock WebSocketServer', () => {
	it('performs ping/pong config update, reassembles single & fragmented events with ACK, and leaks no secrets', async () => {
		const { wss, localUrl } = await startMockWsServer();
		const receivedByServer: FeishuWsFrame[] = [];
		const pingReceived = Promise.withResolvers<FeishuWsFrame>();
		const acksReceived: FeishuWsFrame[] = [];
		const twoAcks = Promise.withResolvers<void>();

		wss.on('connection', (socket) => {
			socket.on('message', (raw) => {
				const frame = decodeFeishuWsFrame(rawToBytes(raw));
				receivedByServer.push(frame);
				const type = frame.headers.find((h) => h.key === FeishuWsHeaderKey.Type)?.value;
				if (frame.method === FeishuWsFrameType.Control && type === FeishuWsMessageType.Ping) {
					pingReceived.resolve(frame);
					// Respond with pong carrying updated ClientConfig
					socket.send(
						encodeFeishuWsFrame({
							seqId: 0n,
							logId: 0n,
							service: frame.service,
							method: FeishuWsFrameType.Control,
							headers: [{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Pong }],
							payload: encoder.encode(JSON.stringify({ PingInterval: 45, ReconnectCount: 10 })),
						}),
					);
					// Send a corrupted frame (must be safely ignored)
					socket.send(Uint8Array.from([0xff, 0xff, 0xff]));
					// Send a non-event card frame (must not leak as public event)
					socket.send(
						encodeFeishuWsFrame({
							seqId: 10n,
							logId: 10n,
							service: 77,
							method: FeishuWsFrameType.Data,
							headers: [
								{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Card },
								{ key: FeishuWsHeaderKey.MessageId, value: 'card_1' },
								{ key: FeishuWsHeaderKey.Sum, value: '1' },
								{ key: FeishuWsHeaderKey.Seq, value: '0' },
							],
							payload: encoder.encode(JSON.stringify({ secret_card: 'ignore' })),
						}),
					);
					// Send a single-frame business event with 64-bit LogID and sensitive frame headers
					socket.send(
						encodeFeishuWsFrame({
							seqId: 100n,
							logId: 9_007_199_254_740_999n,
							service: 77,
							method: FeishuWsFrameType.Data,
							headers: [
								{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Event },
								{ key: FeishuWsHeaderKey.MessageId, value: 'msg_single' },
								{ key: FeishuWsHeaderKey.Sum, value: '1' },
								{ key: FeishuWsHeaderKey.Seq, value: '0' },
								{ key: FeishuWsHeaderKey.TraceId, value: 'trace_private_hdr' },
							],
							payload: encoder.encode(
								JSON.stringify({
									schema: '2.0',
									header: {
										event_id: 'evt_one',
										event_type: 'im.message.receive_v1',
										token: 'verify_tok_hidden',
									},
									event: { message: { message_id: 'om_1', text: 'hello' } },
								}),
							),
						}),
					);
					// Send a 3-fragment event out of order (splitting multi-byte UTF-8 across fragments)
					const fragmentedBytes = encoder.encode(
						JSON.stringify({
							schema: '2.0',
							header: {
								event_id: 'evt_two',
								event_type: 'task.task.update_user_access_v2',
								token: 'verify_tok_hidden_2',
							},
							event: { task_guid: 'tg_1', summary: '飞书长连接分片重组测试事件' },
						}),
					);
					const cut1 = Math.floor(fragmentedBytes.byteLength / 3);
					const cut2 = Math.floor((fragmentedBytes.byteLength * 2) / 3);
					const parts = [
						fragmentedBytes.subarray(0, cut1),
						fragmentedBytes.subarray(cut1, cut2),
						fragmentedBytes.subarray(cut2),
					];
					for (const seq of [2, 0, 1]) {
						socket.send(
							encodeFeishuWsFrame({
								seqId: BigInt(200 + seq),
								logId: 2000n,
								service: 77,
								method: FeishuWsFrameType.Data,
								headers: [
									{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Event },
									{ key: FeishuWsHeaderKey.MessageId, value: 'msg_frag' },
									{ key: FeishuWsHeaderKey.Sum, value: '3' },
									{ key: FeishuWsHeaderKey.Seq, value: String(seq) },
								],
								payload: parts[seq],
							}),
						);
					}
				} else if (frame.method === FeishuWsFrameType.Data) {
					acksReceived.push(frame);
					if (acksReceived.length === 2) twoAcks.resolve();
				}
			});
		});

		let seenWsUrl = '';
		const mockFetch = vi.fn<FetchLike>(async () =>
			Response.json({
				code: 0,
				data: {
					URL: 'wss://msg-frontier.feishu.cn/ws/v2?service_id=77&device_id=dev_9&access_key=ticket_secret_999',
					ClientConfig: { PingInterval: 120, ReconnectCount: -1, ReconnectInterval: 120, ReconnectNonce: 30 },
				},
			}),
		);

		const controller = new AbortController();
		const source = await openNodeFeishuWsEventSource({
			domain: 'feishu',
			appId: 'cli_test_app',
			appSecret: 'secret_value_999',
			fetch: mockFetch,
			createWebSocket: redirectWsToLocal(localUrl, (url) => {
				seenWsUrl = url;
			}),
			signal: controller.signal,
		});

		expect(seenWsUrl).toContain('wss://msg-frontier.feishu.cn/ws/v2');
		const ping = await pingReceived.promise;
		expect(ping.method).toBe(FeishuWsFrameType.Control);
		expect(ping.service).toBe(77);

		const first = await source.read(controller.signal);
		const second = await source.read(controller.signal);
		await twoAcks.promise;

		expect(first).toEqual({
			type: 'im.message.receive_v1',
			id: 'evt_one',
			data: { message: { message_id: 'om_1', text: 'hello' } },
		});
		expect(second).toEqual({
			type: 'task.task.update_user_access_v2',
			id: 'evt_two',
			data: { task_guid: 'tg_1', summary: '飞书长连接分片重组测试事件' },
		});

		const serializedEvents = JSON.stringify([first, second]);
		expect(serializedEvents).not.toMatch(
			/trace_private_hdr|verify_tok_hidden|ticket_secret_999|secret_value_999|msg-frontier|access_key/u,
		);

		// Pong updated ClientConfig
		expect(source.clientConfig.pingIntervalMs).toBe(45_000);
		expect(source.clientConfig.reconnectCount).toBe(10);

		// Both events acknowledged with code: 200 and intact 64-bit LogID
		expect(acksReceived).toHaveLength(2);
		expect(acksReceived[0]!.logId).toBe(9_007_199_254_740_999n);
		expect(JSON.parse(decoder.decode(acksReceived[0]!.payload))).toEqual({ code: 200 });
		expect(acksReceived[0]!.headers.some((h) => h.key === FeishuWsHeaderKey.BizRt)).toBe(true);
		expect(JSON.parse(decoder.decode(acksReceived[1]!.payload))).toEqual({ code: 200 });

		// Idempotent close
		await Promise.all([source.close(), source.close()]);
		expect(await source.read(controller.signal)).toBeUndefined();
	});

	it('cancels pending read on AbortSignal and releases pending read on idempotent close', async () => {
		const { wss, localUrl } = await startMockWsServer();
		wss.on('connection', () => {});

		const mockFetch = vi.fn<FetchLike>(async () =>
			Response.json({
				code: 0,
				data: {
					URL: 'wss://msg-frontier.feishu.cn/ws/v2?service_id=12',
					ClientConfig: { PingInterval: 120 },
				},
			}),
		);

		const source = await openNodeFeishuWsEventSource({
			appId: 'cli_a',
			appSecret: 'sec_a',
			fetch: mockFetch,
			createWebSocket: redirectWsToLocal(localUrl),
		});

		const readAbort = new AbortController();
		const cancelReason = new Error('stop read');
		const pendingRead = source.read(readAbort.signal);
		readAbort.abort(cancelReason);
		await expect(pendingRead).rejects.toBe(cancelReason);

		// Pending read resolves to undefined when close() is called
		const readSignal = new AbortController().signal;
		const secondRead = source.read(readSignal);
		await source.close();
		await expect(secondRead).resolves.toBeUndefined();
		await source.close();
	});

	it('sends 500 ACK (never 200) and disconnects when the inbound event queue overflows', async () => {
		const { wss, localUrl } = await startMockWsServer();
		const acks: Array<{ seqId: bigint; code: number }> = [];
		const twoAcks = Promise.withResolvers<void>();
		const closed = Promise.withResolvers<void>();

		wss.on('connection', (socket) => {
			socket.on('close', () => closed.resolve());
			socket.on('message', (raw) => {
				const frame = decodeFeishuWsFrame(rawToBytes(raw));
				const type = frame.headers.find((h) => h.key === FeishuWsHeaderKey.Type)?.value;
				if (frame.method === FeishuWsFrameType.Control && type === FeishuWsMessageType.Ping) {
					for (const idx of [1, 2]) {
						socket.send(
							encodeFeishuWsFrame({
								seqId: BigInt(idx),
								logId: BigInt(idx),
								service: 12,
								method: FeishuWsFrameType.Data,
								headers: [
									{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Event },
									{ key: FeishuWsHeaderKey.MessageId, value: `msg_${idx}` },
									{ key: FeishuWsHeaderKey.Sum, value: '1' },
									{ key: FeishuWsHeaderKey.Seq, value: '0' },
								],
								payload: encoder.encode(
									JSON.stringify({
										schema: '2.0',
										header: { event_id: `evt_${idx}`, event_type: 'im.message.receive_v1' },
										event: { seq: idx },
									}),
								),
							}),
						);
					}
				} else if (frame.method === FeishuWsFrameType.Data) {
					const body = JSON.parse(decoder.decode(frame.payload)) as { code: number };
					acks.push({ seqId: frame.seqId, code: body.code });
					if (acks.length === 2) twoAcks.resolve();
				}
			});
		});

		const mockFetch = vi.fn<FetchLike>(async () =>
			Response.json({
				code: 0,
				data: {
					URL: 'wss://msg-frontier.feishu.cn/ws/v2?service_id=12',
					ClientConfig: { PingInterval: 120 },
				},
			}),
		);

		const source = await openNodeFeishuWsEventSource({
			appId: 'cli_a',
			appSecret: 'sec_a',
			fetch: mockFetch,
			createWebSocket: redirectWsToLocal(localUrl),
			maxQueueSize: 1,
		});

		await twoAcks.promise;
		await closed.promise;

		expect(acks).toEqual([
			{ seqId: 1n, code: 200 },
			{ seqId: 2n, code: 500 },
		]);

		const signal = new AbortController().signal;
		expect(await source.read(signal)).toEqual({
			type: 'im.message.receive_v1',
			id: 'evt_1',
			data: { seq: 1 },
		});
		await expect(source.read(signal)).rejects.toThrow('event queue overflow');
		await source.close();
	});
});
