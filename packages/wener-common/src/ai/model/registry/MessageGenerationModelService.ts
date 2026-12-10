import {
	generateMessage,
	type MessageGenerationOptions,
	type MessageGenerationRequest,
	type MessageGenerationTarget,
} from '@wener/client/ai/message-generation';
import type { ModelServiceRequestOptions, ModelStreamPart } from '../IModelService';
import { ModelService } from './ModelService';

export interface MessageGenerationModelServiceOptions {
	model: string;
	target: MessageGenerationTarget;
	fetch?: MessageGenerationOptions['fetch'];
	/** Optional message-generation client implementation. */
	generate?: typeof generateMessage;
}

export class MessageGenerationModelService extends ModelService {
	constructor({ model, target, fetch, generate = generateMessage }: MessageGenerationModelServiceOptions) {
		const destination = { ...target, headers: { ...target.headers } };
		const run: typeof generateMessage = fetch
			? (request, options) => generate(request, { ...options, fetch })
			: generate;
		super({
			'message-generation': (input, { signal }) =>
				run({ ...input, model, target: destination, stream: false }, signal ? { signal } : {}),
			'message-streaming': (input, options) =>
				streamMessages(run, { ...input, model, target: destination, stream: true }, options),
		});
	}
}

/** Convert the existing executor's incremental callback without duplicating codecs or transport. */
function streamMessages(
	generate: typeof generateMessage,
	request: MessageGenerationRequest,
	{ signal }: ModelServiceRequestOptions,
): AsyncIterable<ModelStreamPart> {
	return {
		[Symbol.asyncIterator]() {
			const controller = new AbortController();
			const pending: ModelStreamPart[] = [];
			const waiters: {
				resolve: (result: IteratorResult<ModelStreamPart>) => void;
				reject: (error: unknown) => void;
			}[] = [];
			let finished = false;
			let started = false;
			let failed = false;
			let queuedBytes = 0; // UTF-16 payload estimate: two bytes per JS string code unit.
			let failure: unknown;
			let closed = false;
			const dequeue = () => {
				const value = pending.shift()!;
				if (value.type === 'text-delta') queuedBytes -= value.delta.length * 2;
				return value;
			};
			const settle = () => {
				while (waiters.length && (pending.length || finished || closed)) {
					const waiter = waiters.shift()!;
					if (pending.length) waiter.resolve({ done: false, value: dequeue() });
					else if (failed && !closed) waiter.reject(failure);
					else waiter.resolve({ done: true, value: undefined });
				}
			};
			const fail = (error: unknown, discard = false) => {
				if (closed || failed) return;
				failed = true;
				failure = error;
				if (discard) pending.length = queuedBytes = 0;
				finished = true;
				detachAbort();
				settle();
			};
			const abort = () => {
				fail(signal?.reason, true);
				controller.abort(signal?.reason);
			};
			const detachAbort = () => signal?.removeEventListener('abort', abort);
			const start = () => {
				started = true;
				signal?.addEventListener('abort', abort, { once: true });
				void Promise.resolve()
					.then(() => {
						controller.signal.throwIfAborted();
						return generate(request, {
							signal: controller.signal,
							onText: (delta) => {
								controller.signal.throwIfAborted();
								const value = { type: 'text-delta', delta } as const;
								const waiter = waiters.shift();
								if (waiter) return waiter.resolve({ done: false, value });
								if (pending.length >= 256 || queuedBytes + delta.length * 2 > 1024 * 1024) {
									const error = new Error('Message generation stream buffer limit exceeded');
									fail(error, true);
									controller.abort(error);
									throw error;
								}
								queuedBytes += delta.length * 2;
								pending.push(value);
							},
						});
					})
					.then(
						(result) => {
							detachAbort();
							if (closed || failed) return;
							pending.push({ type: 'finish', result });
							finished = true;
							settle();
						},
						(error) => fail(error),
					);
			};
			return {
				next(): Promise<IteratorResult<ModelStreamPart>> {
					if (closed) return Promise.resolve({ done: true, value: undefined });
					signal?.throwIfAborted();
					if (pending.length) return Promise.resolve({ done: false, value: dequeue() });
					if (failed) return Promise.reject(failure);
					if (finished) return Promise.resolve({ done: true, value: undefined });
					return new Promise((resolve, reject) => {
						waiters.push({ resolve, reject });
						if (!started) start();
					});
				},
				return(): Promise<IteratorResult<ModelStreamPart>> {
					closed = true;
					finished = true;
					pending.length = queuedBytes = 0;
					detachAbort();
					controller.abort();
					settle();
					return Promise.resolve({ done: true, value: undefined });
				},
			};
		},
	};
}
