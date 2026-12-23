import {
	decodeFeishuWsFrame,
	encodeFeishuWsFrame,
	FeishuWsErrorCode,
	type FeishuWsFrame,
	FeishuWsFrameType,
	FeishuWsHeaderKey,
	FeishuWsMessageType,
	type FeishuWsSocket,
	type FeishuWsSocketFactory,
	type OpenFeishuWsEventSourceOptions,
} from '@wener/client/feishu/ws';
import { createMemoryCliConfigStore } from 'common/context';
import { describe, expect, it, vi } from 'vitest';
import { createFeishuHostExtension } from '../commands/feishu-host';
import { createCli } from '../createCli';
import { createNativeFeishuEventSourceFactory } from './feishu-event';

type MockFetch = NonNullable<OpenFeishuWsEventSourceOptions['fetch']>;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function createInMemoryWsFactory(onOpenSocket: (push: (frame: Uint8Array) => void, sent: FeishuWsFrame[]) => void): {
	factory: FeishuWsSocketFactory;
	sent: FeishuWsFrame[];
	urls: string[];
	closedCount: () => number;
} {
	const sent: FeishuWsFrame[] = [];
	const urls: string[] = [];
	let closed = 0;

	const factory: FeishuWsSocketFactory = (url) => {
		urls.push(url);
		let readyState = 0;
		const opens = new Set<() => void>();
		const messages = new Set<(data: Uint8Array) => void>();
		const errors = new Set<(info?: { status?: number }) => void>();
		const closes = new Set<(info?: { code?: number }) => void>();
		const push = (bytes: Uint8Array) => {
			if (readyState !== 1) return;
			for (const listener of messages) listener(bytes);
		};
		queueMicrotask(() => {
			if (readyState !== 0) return;
			readyState = 1;
			for (const listener of opens) listener();
			onOpenSocket(push, sent);
		});
		const on = <T>(set: Set<T>, fn: T) => {
			set.add(fn);
			return () => {
				set.delete(fn);
			};
		};
		return {
			get readyState() {
				return readyState;
			},
			send(data) {
				sent.push(decodeFeishuWsFrame(data));
			},
			async close() {
				if (readyState === 3) return;
				readyState = 3;
				closed++;
				for (const listener of closes) listener({ code: 1000 });
			},
			onOpen: (fn) => on(opens, fn),
			onMessage: (fn) => on(messages, fn),
			onError: (fn) => on(errors, fn),
			onClose: (fn) => on(closes, fn),
		} satisfies FeishuWsSocket;
	};

	return { factory, sent, urls, closedCount: () => closed };
}

describe('createNativeFeishuEventSourceFactory wired into woctl feishu event listen', () => {
	it('streams filtered JSONL events over WebSocket without leaking secrets, URLs or headers', async () => {
		const mockWs = createInMemoryWsFactory((push) => {
			push(
				encodeFeishuWsFrame({
					seqId: 1n,
					logId: 1n,
					service: 5,
					method: FeishuWsFrameType.Data,
					headers: [
						{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Event },
						{ key: FeishuWsHeaderKey.MessageId, value: 'm_skip' },
						{ key: FeishuWsHeaderKey.Sum, value: '1' },
						{ key: FeishuWsHeaderKey.Seq, value: '0' },
					],
					payload: encoder.encode(
						JSON.stringify({
							schema: '2.0',
							header: { event_id: 'evt_skip', event_type: 'im.chat.updated_v1', token: 'hidden_v_tok' },
							event: { chat_id: 'oc_skip' },
						}),
					),
				}),
			);
			push(
				encodeFeishuWsFrame({
					seqId: 2n,
					logId: 2n,
					service: 5,
					method: FeishuWsFrameType.Data,
					headers: [
						{ key: FeishuWsHeaderKey.Type, value: FeishuWsMessageType.Event },
						{ key: FeishuWsHeaderKey.MessageId, value: 'm_hit' },
						{ key: FeishuWsHeaderKey.Sum, value: '1' },
						{ key: FeishuWsHeaderKey.Seq, value: '0' },
					],
					payload: encoder.encode(
						JSON.stringify({
							schema: '2.0',
							header: { event_id: 'evt_hit', event_type: 'im.message.receive_v1', token: 'hidden_v_tok_2' },
							event: { message: { message_id: 'om_hit' } },
						}),
					),
				}),
			);
		});

		const config = createMemoryCliConfigStore({
			defaults: { feishu: 'work' },
			services: [
				{
					name: 'work',
					type: 'feishu',
					readOnly: true,
					options: { domain: 'feishu', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}', webhookUrl: '${env.UNUSED}' },
				},
			],
		});
		const secret = 'native_secret_never_show';
		const getEnv = vi.fn((name: string) => (name === 'APP_ID' ? 'cli_native_app' : secret));
		const mockFetch = vi.fn<MockFetch>(async () =>
			Response.json({
				code: 0,
				data: {
					URL: 'wss://msg-frontier.feishu.cn/ws/v2?service_id=5&access_key=ticket_never_show',
					ClientConfig: { PingInterval: 120 },
				},
			}),
		);

		const eventSource = createNativeFeishuEventSourceFactory({
			config,
			getEnv,
			fetch: mockFetch,
			createWebSocket: mockWs.factory,
		});
		// Constructing the factory must not read env or contact network
		expect(getEnv).not.toHaveBeenCalled();
		expect(mockFetch).not.toHaveBeenCalled();

		const cli = createCli({
			config,
			getEnv,
			outputDefaults: { format: 'json', compact: true },
			hostExtensions: [createFeishuHostExtension({ eventSource })],
		});
		const stdout: string[] = [];
		const stderr: string[] = [];
		const io = {
			signal: new AbortController().signal,
			stdout: (line: string) => stdout.push(line),
			stderr: (line: string) => stderr.push(line),
		};

		// --as user must be rejected before reading credentials
		await expect(cli.execute(['feishu', 'event', 'listen', '--as', 'user'], io)).rejects.toThrow(
			'app-level source, not a user identity',
		);
		expect(getEnv).not.toHaveBeenCalled();

		await cli.execute(['feishu', 'event', 'listen', '--type', 'im.message.receive_v1', '--limit', '1'], io);

		expect(stdout.map((line) => JSON.parse(line))).toEqual([
			{ type: 'im.message.receive_v1', id: 'evt_hit', data: { message: { message_id: 'om_hit' } } },
		]);
		expect(stderr.map((line) => JSON.parse(line))).toEqual([
			{ status: 'connected', attempt: 1 },
			{ status: 'stopped', reason: 'limit' },
		]);
		// Initial ping + 2 event ACKs sent, socket cleanly closed
		const ackFrames = mockWs.sent.filter((frame) => frame.method === FeishuWsFrameType.Data);
		expect(ackFrames).toHaveLength(2);
		expect(JSON.parse(decoder.decode(ackFrames[1]!.payload))).toEqual({ code: 200 });
		expect(mockWs.closedCount()).toBe(1);

		const allOutput = [...stdout, ...stderr].join('\n');
		expect(allOutput).not.toMatch(/native_secret_never_show|ticket_never_show|hidden_v_tok|wss:/u);
	});

	it('stops immediately without retrying on fatal endpoint errors and exposes only the numeric code', async () => {
		const config = createMemoryCliConfigStore({
			defaults: { feishu: 'work' },
			services: [
				{
					name: 'work',
					type: 'feishu',
					readOnly: true,
					options: { domain: 'feishu', appId: '${env.APP_ID}', appSecret: '${env.APP_SECRET}' },
				},
			],
		});
		const secret = 'fatal_secret_xyz';
		const mockFetch = vi.fn<MockFetch>(async () =>
			Response.json({ code: FeishuWsErrorCode.ExceedConnLimit, msg: `secret ${secret} detail` }),
		);
		const eventSource = createNativeFeishuEventSourceFactory({
			config,
			getEnv: (name) => (name === 'APP_ID' ? 'cli_app' : secret),
			fetch: mockFetch,
		});
		const cli = createCli({
			config,
			hostExtensions: [createFeishuHostExtension({ eventSource })],
		});
		const stderr: string[] = [];
		const io = {
			signal: new AbortController().signal,
			stdout: () => {},
			stderr: (line: string) => stderr.push(line),
		};

		const run = cli.execute(['feishu', 'event', 'listen', '--reconnect', '3', '--reconnect-delay', '10'], io);
		await expect(run).rejects.toThrow(`Feishu event source failed (code=${FeishuWsErrorCode.ExceedConnLimit})`);
		await expect(run).rejects.not.toThrow(secret);
		expect(mockFetch).toHaveBeenCalledTimes(1);
		expect(stderr.map((line) => JSON.parse(line))).toEqual([
			{ status: 'stopped', reason: 'fatal', code: FeishuWsErrorCode.ExceedConnLimit },
		]);
	});

	it('rejects missing credentials without retrying or leaking env values', async () => {
		const config = createMemoryCliConfigStore({
			defaults: { feishu: 'work' },
			services: [
				{
					name: 'work',
					type: 'feishu',
					readOnly: true,
					options: { domain: 'feishu', appIdEnv: 'APP_ID', appSecretEnv: 'APP_SECRET' },
				},
			],
		});
		const mockFetch = vi.fn<MockFetch>();
		const eventSource = createNativeFeishuEventSourceFactory({
			config,
			getEnv: () => undefined,
			fetch: mockFetch,
		});
		const cli = createCli({
			config,
			hostExtensions: [createFeishuHostExtension({ eventSource })],
		});
		await expect(
			cli.execute(['feishu', 'event', 'listen', '--reconnect', '3'], {
				signal: new AbortController().signal,
				stdout: () => {},
			}),
		).rejects.toThrow('Feishu event source failed');
		expect(mockFetch).not.toHaveBeenCalled();
	});

	it('lists expanded offline event types aligned with lark-cli', async () => {
		const config = createMemoryCliConfigStore({ services: [] });
		const cli = createCli({ config, hostExtensions: [createFeishuHostExtension()] });
		const stdout: string[] = [];
		await cli.execute(['feishu', 'event', 'types', '--json'], {
			signal: new AbortController().signal,
			stdout: (line) => stdout.push(line),
		});
		const types = (JSON.parse(stdout.join('')) as Array<{ type: string; description: string }>).map(
			(item) => item.type,
		);
		expect(types).toEqual(
			expect.arrayContaining([
				'im.message.receive_v1',
				'im.chat.disbanded_v1',
				'calendar.calendar.event.changed_v4',
				'task.task.update_user_access_v2',
				'drive.notice.comment_add_v1',
				'approval.instance.status_changed_v4',
				'mail.message.receive_v1',
				'card.action.trigger',
			]),
		);
		expect(new Set(types).size).toBe(types.length);
	});
});
