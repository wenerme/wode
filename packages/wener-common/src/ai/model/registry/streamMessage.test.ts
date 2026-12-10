import { describe, expect, expectTypeOf, it, vi } from 'vitest';
import { type IModelService, MessageGenerationModelService, ModelService, type ModelStreamPart } from './index';

const input = { messages: [{ role: 'user', content: [{ type: 'text' as const, text: 'hello' }] }] };
const target = { api: 'openai' as const, baseUrl: 'https://example.test/v1' };
const encoder = new TextEncoder();
const chunk = (text: string) =>
	encoder.encode(
		`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text }, finish_reason: null }] })}\n\n`,
	);

describe('public model message streams', () => {
	it('yields incremental text before completion and retains the final result', async () => {
		let source!: ReadableStreamDefaultController<Uint8Array>;
		const body = new ReadableStream<Uint8Array>({
			start(controller) {
				source = controller;
			},
		});
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValue(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
		const service: IModelService = new MessageGenerationModelService({ model: 'chat', target, fetch });
		const stream = service.streamMessage(input);
		expectTypeOf(stream).toEqualTypeOf<AsyncIterable<ModelStreamPart>>();
		expect(fetch).not.toHaveBeenCalled();
		const iterator = stream[Symbol.asyncIterator]();
		const first = iterator.next();
		source.enqueue(chunk('first'));
		expect(await first).toEqual({ done: false, value: { type: 'text-delta', delta: 'first' } });
		source.enqueue(chunk(' second'));
		expect((await iterator.next()).value).toEqual({ type: 'text-delta', delta: ' second' });
		source.enqueue(encoder.encode('data: {"choices":[{"index":0,"delta":{},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'));
		source.close();
		expect((await iterator.next()).value).toMatchObject({ type: 'finish', result: { text: 'first second' } });
		expect(await iterator.next()).toEqual({ done: true, value: undefined });
		expect(JSON.parse(String(fetch.mock.calls[0][1]?.body)).stream).toBe(true);
	});

	it.each(['return', 'abort'])('settles reads during initialization on %s and closes the late iterator once', async (mode) => {
		let release!: () => void;
		const gate = new Promise<void>((resolve) => { release = resolve; });
		const close = vi.fn(async () => ({ done: true as const, value: undefined }));
		const next = vi.fn(async () => ({ done: true as const, value: undefined }));
		const signals: AbortSignal[] = [];
		const service = new ModelService({
			'message-streaming': async (_, { signal }) => {
				signals.push(signal!);
				await gate;
				return { [Symbol.asyncIterator]: () => ({ next, return: close }) };
			},
		});
		const controller = new AbortController();
		const stream = service.streamMessage(input, { signal: controller.signal });
		const iterator = stream[Symbol.asyncIterator]();
		const reads = Promise.allSettled([iterator.next(), iterator.next()]);
		const other = stream[Symbol.asyncIterator]();
		const independent = mode === 'return' ? other.next() : undefined;
		if (mode === 'return') await iterator.return?.();
		else controller.abort('stop');
		const outcome = mode === 'return' ? { status: 'fulfilled', value: { done: true, value: undefined } } : { status: 'rejected', reason: 'stop' };
		expect(await reads).toEqual([outcome, outcome]);
		expect(signals[0].aborted).toBe(true);
		if (independent) expect(signals[1].aborted).toBe(false);
		release();
		await independent;
		await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
		await iterator.return?.();
		expect(close).toHaveBeenCalledOnce();
		expect(next).toHaveBeenCalledTimes(independent ? 1 : 0);
	});

	it.each(['count', 'size'])('aborts a slow consumer on queued %s overflow', async (limit) => {
		const large = 'x'.repeat(524289);
		let signal!: AbortSignal;
		const service = new MessageGenerationModelService({ model: 'chat', target, generate: async (_, options) => {
			signal = options!.signal!;
			options!.onText!(large);
			for (let i = 0; i < 257; i++) options!.onText!(limit === 'size' ? large : 'x');
			throw new Error('expected overflow');
		} });
		const iterator = service.streamMessage(input)[Symbol.asyncIterator]();
		expect((await iterator.next()).value).toEqual({ type: 'text-delta', delta: large });
		expect(signal.aborted).toBe(true);
		expect(signal.reason.message).toBe('Message generation stream buffer limit exceeded');
		await expect(iterator.next()).rejects.toBe(signal.reason);
		await expect(iterator.next()).rejects.toBe(signal.reason);
	});

	it('preserves undefined rejection for pending and subsequent reads', async () => {
		const service = new MessageGenerationModelService({ model: 'chat', target, generate: () => Promise.reject(undefined) });
		const iterator = service.streamMessage(input)[Symbol.asyncIterator]();
		await expect(iterator.next()).rejects.toBeUndefined();
		await expect(iterator.next()).rejects.toBeUndefined();
	});

	it('cancels the transport when the consumer stops early', async () => {
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(chunk('first'));
			},
			cancel,
		});
		let signal: AbortSignal | undefined;
		const fetch: typeof globalThis.fetch = async (_url, options) => {
			signal = options?.signal ?? undefined;
			return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
		};
		const service = new MessageGenerationModelService({ model: 'chat', target, fetch });
		for await (const part of service.streamMessage(input)) {
			expect(part.type).toBe('text-delta');
			break;
		}
		expect(signal?.aborted).toBe(true);
		expect(cancel).toHaveBeenCalledOnce();
	});

	it('settles concurrent reads in order and detaches the abort listener on completion', async () => {
		const { signal } = new AbortController();
		const add = vi.spyOn(signal, 'addEventListener');
		const remove = vi.spyOn(signal, 'removeEventListener');
		const service = new MessageGenerationModelService({
			model: 'chat',
			target,
			generate: async (_request, options) => {
				options?.onText?.('first');
				options?.onText?.(' second');
				return { text: 'first second', response: { choices: [] }, diagnostics: [] };
			},
		});
		const iterator = service.streamMessage(input, { signal })[Symbol.asyncIterator]();
		const [first, second, finish, done] = await Promise.all([
			iterator.next(),
			iterator.next(),
			iterator.next(),
			iterator.next(),
		]);
		expect(first.value).toEqual({ type: 'text-delta', delta: 'first' });
		expect(second.value).toEqual({ type: 'text-delta', delta: ' second' });
		expect(finish.value).toMatchObject({ type: 'finish', result: { text: 'first second' } });
		expect(done.done).toBe(true);
		expect(add).toHaveBeenCalledWith('abort', expect.any(Function), { once: true });
		expect(remove).toHaveBeenCalledWith('abort', add.mock.calls[0][1]);
	});

	it('rejects a pending read on abort and releases the upstream reader', async () => {
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>({ cancel });
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValue(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
		const controller = new AbortController();
		const service = new MessageGenerationModelService({ model: 'chat', target, fetch });
		const iterator = service.streamMessage(input, { signal: controller.signal })[Symbol.asyncIterator]();
		const next = iterator.next();
		await vi.waitFor(() => expect(body.locked).toBe(true));
		controller.abort(new Error('stopped'));
		await expect(next).rejects.toThrow('stopped');
		expect(cancel).toHaveBeenCalledOnce();
		await vi.waitFor(() => expect(body.locked).toBe(false));
	});

	it('cancels a pending transport when the iterator is closed', async () => {
		const cancel = vi.fn();
		const body = new ReadableStream<Uint8Array>({ cancel });
		let signal: AbortSignal | undefined;
		const fetch: typeof globalThis.fetch = async (_url, options) => {
			signal = options?.signal ?? undefined;
			return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
		};
		const service = new MessageGenerationModelService({ model: 'chat', target, fetch });
		const iterator = service.streamMessage(input)[Symbol.asyncIterator]();
		const next = iterator.next();
		await vi.waitFor(() => expect(body.locked).toBe(true));
		await iterator.return?.();
		await expect(next).resolves.toEqual({ done: true, value: undefined });
		await vi.waitFor(() => expect(signal?.aborted).toBe(true));
		await vi.waitFor(() => expect(cancel).toHaveBeenCalledOnce());
	});

	it('rejects already aborted requests before starting the handler', async () => {
		const generate = vi.fn();
		const controller = new AbortController();
		controller.abort(new Error('stopped'));
		const service = new MessageGenerationModelService({ model: 'chat', target, generate });
		await expect(async () => {
			for await (const _ of service.streamMessage(input, { signal: controller.signal })) {
				/* consume */
			}
		}).rejects.toThrow('stopped');
		expect(generate).not.toHaveBeenCalled();
	});

	it('propagates stream failures and closes injected iterators on early return', async () => {
		const service = new MessageGenerationModelService({
			model: 'chat',
			target,
			generate: async () => {
				throw new Error('failed');
			},
		});
		await expect(async () => {
			for await (const _ of service.streamMessage(input)) {
				/* consume */
			}
		}).rejects.toThrow('failed');
		const close = vi.fn();
		const injected = new ModelService({
			'message-streaming': async function* () {
				try {
					yield { type: 'text-delta', delta: 'hello' };
				} finally {
					close();
				}
			},
		});
		for await (const _ of injected.streamMessage(input)) break;
		expect(close).toHaveBeenCalledOnce();
	});

	it('delivers buffered deltas before reporting an ordinary upstream error', async () => {
		const failure = new Error('fixture failed');
		const service = new MessageGenerationModelService({
			model: 'chat',
			target,
			generate: async (_request, options) => {
				options?.onText?.('A');
				options?.onText?.('B');
				throw failure;
			},
		});
		const iterator = service.streamMessage(input)[Symbol.asyncIterator]();
		await expect(iterator.next()).resolves.toEqual({ done: false, value: { type: 'text-delta', delta: 'A' } });
		await expect(iterator.next()).resolves.toEqual({ done: false, value: { type: 'text-delta', delta: 'B' } });
		await expect(iterator.next()).rejects.toBe(failure);
	});
});
